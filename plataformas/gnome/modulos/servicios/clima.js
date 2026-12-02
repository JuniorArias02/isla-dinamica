// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * ServicioClima — Capa 3: pide el clima de la ciudad elegida con Soup.
 *
 * Qué fuente usar (Open-Meteo y, si falla, MET Norway) y cómo leerla es del núcleo
 * (`nucleo/dominio/clima.js`); aquí solo va la red. Lo usa también prefs.js (`buscarLugares`), así que no importa nada del Shell.
 *
 * EXCEPCIÓN DOCUMENTADA a "nada de sondeo" (ver CLIMA en constantes.js): el clima no avisa
 * cuando cambia, así que se pide cada INTERVALO_ACTUALIZACION_MS con un temporizador de una
 * sola vez, que se vuelve a programar tras cada respuesta. Además se pide:
 *   - al volver la red (Gio.NetworkMonitor, si el último intento falló),
 *   - al abrir la isla si los datos ya son viejos (`refrescarSiViejo`, p. ej. tras suspender).
 *
 * Entrega a `alCambiar`: {estado, lugar, unidad, datos, actualizadoMs}. Si falla, conserva los
 * últimos datos buenos (la página los muestra con "Sin conexión").
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

import {interpretarBusqueda, pedirPronostico, urlBusqueda} from '../../nucleo/dominio/clima.js';
import {CLIMA, ESTADOS_CLIMA, UNIDADES_TEMPERATURA} from '../constantes.js';
import {protegido, registrarAviso, registrarDepuracion, registrarInfo} from '../registro.js';

/** Sin datos del usuario: solo el nombre del programa. */
const AGENTE = 'isla-dinamica';

/**
 * Pide un JSON.
 * @param {Soup.Session} sesion
 * @param {string} url
 * @param {Gio.Cancellable|null} cancelable
 * @returns {Promise<object>}
 */
function pedirJson(sesion, url, cancelable) {
    const mensaje = Soup.Message.new('GET', url);
    return new Promise((resolver, rechazar) => {
        sesion.send_and_read_async(mensaje, GLib.PRIORITY_DEFAULT, cancelable, (_sesion, resultado) => {
            try {
                const bytes = sesion.send_and_read_finish(resultado);
                const codigo = mensaje.get_status();
                if (codigo !== Soup.Status.OK)
                    throw new Error(`el servidor del clima respondió ${codigo}`);
                resolver(JSON.parse(new TextDecoder().decode(bytes.get_data())));
            } catch (error) {
                rechazar(error);
            }
        });
    });
}

/** @returns {Soup.Session} */
function crearSesion() {
    return new Soup.Session({user_agent: AGENTE, timeout: Math.round(CLIMA.TIEMPO_MAXIMO_PETICION_MS / 1000)});
}

/**
 * Busca ciudades por nombre (lo usa la ventana de ajustes).
 * @param {string} texto
 * @param {Gio.Cancellable|null} [cancelable]
 * @returns {Promise<object[]>} Lugares ({nombre, region, pais, latitud, longitud}).
 */
export async function buscarLugares(texto, cancelable = null) {
    const url = urlBusqueda(texto);
    if (!url)
        return [];
    return interpretarBusqueda(await pedirJson(crearSesion(), url, cancelable));
}

export class ServicioClima {
    /** @param {Function} alCambiar - Recibe el estado del clima. */
    constructor(alCambiar) {
        this._alCambiar = alCambiar;
        this._sesion = crearSesion();
        this._cancelable = null;
        this._activo = false;
        this._lugar = null;
        this._unidad = UNIDADES_TEMPERATURA.CELSIUS;
        this._datos = null;
        this._actualizadoMs = 0;
        this._estado = ESTADOS_CLIMA.SIN_LUGAR;
        /** Nombre de la fuente que respondió la última vez (para registrar solo los cambios). */
        this._fuente = null;
        this._idProxima = 0;
        this._idRed = 0;
        this._monitorRed = null;
    }

    iniciar() {
        this._monitorRed = Gio.NetworkMonitor.get_default();
        this._idRed = this._monitorRed.connect('network-changed', protegido('clima: cambió la red', (_monitor, disponible) => {
            if (disponible && this._estado === ESTADOS_CLIMA.ERROR)
                this.actualizar();
        }));
    }

    destruir() {
        if (this._idRed)
            this._monitorRed.disconnect(this._idRed);
        this._idRed = 0;
        this._monitorRed = null;
        this._cancelarProxima();
        this._cancelarPeticion();
        this._sesion.abort();
        this._alCambiar = () => {};
    }

    /**
     * Qué pedir (lo decide extension.js con los ajustes).
     * @param {{activo: boolean, lugar: object|null, unidad: string}} configuracion
     */
    configurar({activo, lugar, unidad}) {
        const cambioLugar = JSON.stringify(lugar) !== JSON.stringify(this._lugar) || unidad !== this._unidad;
        this._activo = activo;
        this._lugar = lugar;
        this._unidad = unidad;
        if (cambioLugar) {
            this._datos = null;
            this._actualizadoMs = 0;
            // Lo que se estaba pidiendo era de la ciudad anterior: se cancela.
            this._cancelarPeticion();
        }
        if (!activo) {
            this._cancelarProxima();
            this._cancelarPeticion();
            return;
        }
        if (!lugar) {
            this._fijarEstado(ESTADOS_CLIMA.SIN_LUGAR);
            return;
        }
        // Sin datos, o sin próxima actualización programada (estaba apagado): se pide ya.
        if (cambioLugar || !this._datos || !this._idProxima)
            this.actualizar();
        else
            this._emitir();
    }

    /** Pide el clima si lo que hay es más viejo que el intervalo (p. ej. tras suspender el PC). */
    refrescarSiViejo() {
        if (this._activo && this._lugar && Date.now() - this._actualizadoMs > CLIMA.INTERVALO_ACTUALIZACION_MS
            && this._estado !== ESTADOS_CLIMA.CARGANDO)
            this.actualizar();
    }

    async actualizar() {
        if (!this._activo || !this._lugar)
            return;
        this._cancelarProxima();
        this._cancelarPeticion();
        const cancelable = new Gio.Cancellable();
        this._cancelable = cancelable;
        this._fijarEstado(ESTADOS_CLIMA.CARGANDO);
        try {
            const {datos, fuente, fallos} = await pedirPronostico(this._lugar, this._unidad,
                url => pedirJson(this._sesion, url, cancelable), {cancelado: () => cancelable.is_cancelled()});
            if (cancelable.is_cancelled())
                return;
            this._anotarFuente(fuente, fallos);
            this._datos = datos;
            this._actualizadoMs = Date.now();
            this._fijarEstado(ESTADOS_CLIMA.LISTO);
            this._programar(CLIMA.INTERVALO_ACTUALIZACION_MS);
        } catch (error) {
            if (cancelable.is_cancelled())
                return;
            // Sin internet es normal (portátil sin wifi): aviso, no error.
            registrarAviso(`Clima: no se pudo actualizar (${error?.message ?? error})`);
            this._fijarEstado(ESTADOS_CLIMA.ERROR);
            this._programar(CLIMA.REINTENTO_TRAS_FALLO_MS);
        } finally {
            if (this._cancelable === cancelable)
                this._cancelable = null;
        }
    }

    /** Registra qué fuente respondió, solo cuando cambia (no en cada actualización). */
    _anotarFuente(fuente, fallos) {
        for (const fallo of fallos)
            registrarDepuracion(`Clima: ${fallo}`);
        if (fuente !== this._fuente)
            registrarInfo(`Clima: datos de ${fuente}.`);
        this._fuente = fuente;
    }

    _programar(esperaMs) {
        this._cancelarProxima();
        // Temporizador de una sola vez (se vuelve a programar tras cada respuesta).
        this._idProxima = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, Math.round(esperaMs / 1000), () => {
            this._idProxima = 0;
            protegido('clima: actualizar', () => this.actualizar())();
            return GLib.SOURCE_REMOVE;
        });
    }

    _cancelarProxima() {
        if (this._idProxima)
            GLib.source_remove(this._idProxima);
        this._idProxima = 0;
    }

    _cancelarPeticion() {
        this._cancelable?.cancel();
        this._cancelable = null;
    }

    _fijarEstado(estado) {
        this._estado = estado;
        this._emitir();
    }

    _emitir() {
        this._alCambiar({
            estado: this._estado,
            lugar: this._lugar,
            unidad: this._unidad,
            datos: this._datos,
            actualizadoMs: this._actualizadoMs,
        });
    }
}
