// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitoresDdc — Capa 3: el brillo de los monitores externos por DDC/CI, la vía por la que el
 * PC habla con el menú del monitor. GNOME (Mutter) solo maneja la pantalla del portátil, así
 * que para los demás se usa el programa `ddcutil`, siempre en segundo plano (Gio.Subprocess,
 * nunca espera el hilo del escritorio).
 *
 *   detectar()          → [{id, bus, conector, modelo}] (`conector` con el nombre que le da
 *                          GNOME, "HDMI-1"; se recuerda hasta `olvidarDeteccion()`,
 *                          que se llama al conectar o quitar un monitor).
 *   leer()              → [{id, conector, modelo, nivel}] solo los que contestan.
 *   establecer(id, f)   → pone el brillo (0–1). Al arrastrar no se apilan: va el último.
 *   comprobarAcceso()   → {ddcutil, buses, acceso}: qué falta para que funcione (Ajustes).
 *
 * Las llamadas a `ddcutil` van de una en una (el canal del monitor es uno solo) y se cortan a
 * los BRILLO_DDC.TIEMPO_MAXIMO_MS. Lo usan la isla (por ServicioControles) y la ventana de
 * Ajustes: solo usa Gio y GLib.
 *
 * Privacidad: los nombres de los monitores no van al registro.
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {BRILLO_DDC} from '../constantes.js';
import {registrarAviso, registrarDepuracion} from '../registro.js';

Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');
Gio._promisify(Gio.File.prototype, 'enumerate_children_async');
Gio._promisify(Gio.FileEnumerator.prototype, 'next_files_async');

const PROGRAMA = 'ddcutil';
const CARPETA_DISPOSITIVOS = '/dev';
/** Conectores de la pantalla del portátil: esa la lleva GNOME. */
const CONECTORES_INTERNOS = /^(eDP|LVDS|DSI)-/;

// ───────────────────────── Lectura de lo que dice ddcutil (puro) ─────────────────────────

/**
 * Lee `ddcutil detect --brief`. Solo los bloques "Display N" (los "Invalid display" no
 * hablan DDC/CI) y sin la pantalla del portátil.
 * @param {string} texto
 * @returns {Array<{id: string, bus: number, conector: string, modelo: string}>} `conector`
 *   como lo llama GNOME ("HDMI-1").
 */
export function leerDeteccion(texto) {
    const monitores = [];
    for (const bloque of String(texto ?? '').split(/\n\s*\n/)) {
        const lineas = bloque.split('\n').map(linea => linea.trim()).filter(Boolean);
        if (!/^Display \d+$/.test(lineas[0] ?? ''))
            continue;
        const campo = nombre => lineas.find(linea => linea.startsWith(`${nombre}:`))?.slice(nombre.length + 1).trim() ?? '';
        const bus = Number(/\/dev\/i2c-(\d+)/.exec(campo('I2C bus'))?.[1]);
        if (!Number.isInteger(bus))
            continue;
        // "card1-HDMI-A-1" → "HDMI-A-1" (y en GNOME, "HDMI-1").
        const conector = conectorDeGnome(campo('DRM connector').replace(/^card\d+-/, ''));
        if (CONECTORES_INTERNOS.test(conector))
            continue;
        // "Fabricante:Modelo:Serie" → "Modelo".
        const modelo = campo('Monitor').split(':')[1]?.trim() ?? '';
        monitores.push({id: `ddc-${bus}`, bus, conector, modelo});
    }
    return monitores.slice(0, BRILLO_DDC.MAXIMO_MONITORES);
}

/**
 * Lee `ddcutil getvcp 10 --brief`: "VCP 10 C <actual> <máximo>".
 * @param {string} texto
 * @returns {number|null} 0–1, o null si el monitor no contestó.
 */
export function leerBrillo(texto) {
    const partes = /VCP\s+10\s+C\s+(\d+)\s+(\d+)/.exec(String(texto ?? ''));
    if (!partes)
        return null;
    const [actual, maximo] = [Number(partes[1]), Number(partes[2])];
    return maximo > 0 ? Math.min(1, actual / maximo) : null;
}

/**
 * El nombre que GNOME da a un conector ("HDMI-A-1" en el kernel es "HDMI-1" en Mutter).
 * @param {string} conector
 * @returns {string}
 */
export function conectorDeGnome(conector) {
    return String(conector ?? '').replace(/^HDMI-A-/, 'HDMI-');
}

// ───────────────────────── Con el sistema ─────────────────────────

/**
 * Qué hace falta para usar el brillo de los monitores (lo muestra la ventana de Ajustes).
 * @param {Gio.Cancellable} [cancelable]
 * @returns {Promise<{ddcutil: boolean, buses: number, acceso: boolean}>} `buses`: dispositivos
 *   /dev/i2c-*; 0 = falta el módulo i2c-dev. `acceso`: se puede escribir en alguno.
 */
export async function comprobarAcceso(cancelable = null) {
    const ddcutil = GLib.find_program_in_path(PROGRAMA) !== null;
    let buses = 0;
    let acceso = false;
    try {
        // Gio · File.enumerate_children_async en /dev con el permiso de cada archivo.
        const enumerador = await Gio.File.new_for_path(CARPETA_DISPOSITIVOS).enumerate_children_async(
            'standard::name,access::can-write', Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, cancelable);
        for (;;) {
            const infos = await enumerador.next_files_async(BRILLO_DDC.MAXIMO_BUSES, GLib.PRIORITY_DEFAULT, cancelable);
            if (infos.length === 0)
                break;
            for (const info of infos.filter(dato => /^i2c-\d+$/.test(dato.get_name()))) {
                buses++;
                acceso ||= info.get_attribute_boolean('access::can-write');
            }
        }
    } catch (error) {
        registrarDepuracion(`DDC: no se pudo mirar ${CARPETA_DISPOSITIVOS} (${error.message}).`);
    }
    return {ddcutil, buses, acceso};
}

export class MonitoresDdc {
    constructor() {
        this._cancelable = new Gio.Cancellable();
        /** @type {Promise<Array>|null} La última detección (se recuerda). */
        this._deteccion = null;
        /** Cola: cada llamada a ddcutil espera a la anterior. */
        this._cola = Promise.resolve();
        /** Brillo que poner cuando termine el anterior, por monitor (al arrastrar). */
        this._pendientes = new Map();
        this._poniendo = new Set();
        /** El aviso "ddcutil no funciona" sale una vez. */
        this._avisado = false;
        /** El `ddcutil` que corre ahora (se corta al apagar la isla). */
        this._proceso = null;
    }

    /** ¿Está instalado ddcutil? (sin él, no se intenta nada) */
    get disponible() {
        return GLib.find_program_in_path(PROGRAMA) !== null;
    }

    /** Un monitor se conectó o se quitó: la próxima lectura vuelve a buscar. */
    olvidarDeteccion() {
        this._deteccion = null;
    }

    /** @returns {Promise<Array<{id, bus, conector, modelo}>>} */
    detectar() {
        // Sin ddcutil no hay nada que buscar (ni que avisar): simplemente no hay monitores.
        if (!this.disponible)
            return Promise.resolve([]);
        if (!this._deteccion) {
            this._deteccion = this._correr(['detect', '--brief'])
                .then(texto => leerDeteccion(texto))
                .catch(error => {
                    this._avisar(error);
                    this._deteccion = null;
                    return [];
                });
        }
        return this._deteccion;
    }

    /** @returns {Promise<Array<{id, conector, modelo, nivel}>>} Solo los monitores que contestan. */
    async leer() {
        const leidos = [];
        for (const monitor of await this.detectar()) {
            try {
                const nivel = leerBrillo(await this._correr(['getvcp', BRILLO_DDC.CODIGO_VCP, '--brief', '--bus', String(monitor.bus)]));
                if (nivel !== null)
                    leidos.push({...monitor, nivel});
            } catch (error) {
                registrarDepuracion(`DDC: un monitor no contestó (${error.message}).`);
            }
        }
        return leidos;
    }

    /**
     * @param {string} id - De `detectar()` ("ddc-<bus>").
     * @param {number} fraccion - 0–1.
     */
    async establecer(id, fraccion) {
        if (this._poniendo.has(id)) {
            this._pendientes.set(id, fraccion);
            return;
        }
        this._poniendo.add(id);
        try {
            const monitor = (await this.detectar()).find(candidato => candidato.id === id);
            if (monitor) {
                const valor = String(Math.round(Math.min(1, Math.max(0, fraccion)) * 100));
                await this._correr(['setvcp', BRILLO_DDC.CODIGO_VCP, valor, '--bus', String(monitor.bus), '--noverify']);
            }
        } catch (error) {
            this._avisar(error);
        } finally {
            this._poniendo.delete(id);
            if (this._pendientes.has(id)) {
                const siguiente = this._pendientes.get(id);
                this._pendientes.delete(id);
                this.establecer(id, siguiente);
            }
        }
    }

    destruir() {
        this._cancelable.cancel();
        this._proceso?.force_exit();
        this._proceso = null;
        this._deteccion = null;
        this._pendientes.clear();
    }

    // ───────────────────────── Privados ─────────────────────────

    /**
     * Corre `ddcutil <argumentos>` cuando termine el anterior y devuelve lo que escribió.
     * @param {string[]} argumentos
     * @returns {Promise<string>}
     */
    _correr(argumentos) {
        const turno = this._cola.then(() => this._ejecutar(argumentos));
        this._cola = turno.catch(() => null);
        return turno;
    }

    async _ejecutar(argumentos) {
        if (this._cancelable.is_cancelled())
            throw new Error('la isla se apagó');
        // Gio · Subprocess: `ddcutil` con la salida en una tubería (no abre ninguna terminal).
        const proceso = Gio.Subprocess.new([PROGRAMA, ...argumentos],
            Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
        this._proceso = proceso;
        // Un monitor colgado no deja la cola parada: se corta pasado el tiempo máximo.
        let idLimite = GLib.timeout_add(GLib.PRIORITY_DEFAULT, BRILLO_DDC.TIEMPO_MAXIMO_MS, () => {
            idLimite = 0;
            proceso.force_exit();
            return GLib.SOURCE_REMOVE;
        });
        try {
            // Gio · Subprocess.communicate_utf8_async: espera a que termine sin bloquear.
            const [salida, errores] = await proceso.communicate_utf8_async(null, this._cancelable);
            if (!proceso.get_successful())
                throw new Error(errores?.trim().split('\n')[0] || `ddcutil terminó con ${proceso.get_exit_status()}`);
            return salida ?? '';
        } finally {
            if (idLimite)
                GLib.source_remove(idLimite);
            if (this._proceso === proceso)
                this._proceso = null;
        }
    }

    _avisar(error) {
        if (this._avisado || this._cancelable.is_cancelled())
            return;
        this._avisado = true;
        registrarAviso(`DDC: ddcutil no pudo hablar con los monitores (${error.message}).`);
    }
}
