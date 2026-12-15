// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Bandeja de archivos (núcleo): lo que el usuario arrastra a la isla para tenerlo a mano.
 * Cada vez que suelta es un grupo (uno o varios archivos). Se guardan los últimos BANDEJA.MAXIMO
 * grupos, el más nuevo primero, y cada uno se quita solo a la hora. Solo se guarda DÓNDE está
 * cada archivo, en memoria: los archivos no se copian, no se mueven y nunca se borran. Los
 * nombres nunca van al registro.
 *
 *   agregar(archivos) → [{ruta, nombre, carpeta?, icono?}]. Si ya estaba ese mismo grupo,
 *                       sube al principio con su hora renovada.
 *   obtener(id) / quitar(id) / limpiar().
 *   entradas          → [{id, archivos, agregadaMs, venceMs}].
 *
 * `ruta` es lo que entiende cada plataforma (una URI en GNOME, una ruta en Windows) y `icono`,
 * su miniatura (un GIcon, un data URL…): el núcleo solo los guarda.
 */

import {BANDEJA} from '../constantes.js';

/**
 * Lo que dice una fila o el aviso: "foto.png", "foto.png y 1 más".
 * @param {{nombre: string}[]} archivos
 * @returns {string}
 */
export function nombreDeGrupo(archivos) {
    const primero = archivos[0]?.nombre ?? '';
    return archivos.length > 1 ? `${primero} y ${archivos.length - 1} más` : primero;
}

/**
 * "1 archivo", "3 archivos", "1 carpeta", "2 elementos" (si hay de las dos cosas).
 * @param {{carpeta?: boolean}[]} archivos
 * @returns {string}
 */
export function textoCantidad(archivos) {
    const carpetas = archivos.filter(archivo => archivo.carpeta).length;
    const total = archivos.length;
    if (carpetas === 0)
        return total === 1 ? '1 archivo' : `${total} archivos`;
    if (carpetas === total)
        return total === 1 ? '1 carpeta' : `${total} carpetas`;
    return `${total} elementos`;
}

/**
 * El nombre del archivo de un texto copiado que se guarda en la bandeja: sus primeras palabras
 * ("Reunión del lunes a las 3.txt"), sin lo que no vale en un nombre de archivo.
 * @param {string} texto
 * @returns {string}
 */
export function nombreDeTextoCopiado(texto) {
    const limpio = String(texto ?? '')
        .replace(/[\\/:*?"<>|]+/g, ' ')
        // Saltos de línea, tabuladores y demás espacios: uno solo.
        .replace(/\s+/g, ' ')
        .trim();
    let nombre = limpio.slice(0, BANDEJA.LARGO_NOMBRE_TEXTO);
    // Sin cortar una palabra a la mitad (si hay más de una).
    if (limpio.length > BANDEJA.LARGO_NOMBRE_TEXTO && nombre.includes(' '))
        nombre = nombre.slice(0, nombre.lastIndexOf(' '));
    nombre = nombre.replace(/^\.+/, '').trim();
    return `${nombre || 'Texto copiado'}.txt`;
}

export class BandejaArchivos {
    /**
     * @param {object} opciones
     * @param {import('../contratos.js').Programador} opciones.programador - Para quitar los grupos vencidos.
     * @param {Function} opciones.alCambiar - Recibe las entradas cada vez que cambian.
     * @param {() => number} [opciones.ahora] - Hora actual en ms (Date.now; las pruebas la cambian).
     */
    constructor({programador, alCambiar, ahora = () => Date.now()}) {
        this._programador = programador;
        this._alCambiar = alCambiar;
        this._ahora = ahora;
        this._entradas = [];
        this._siguienteId = 1;
        this._idVencimiento = null;
    }

    /** @returns {object[]} El grupo más nuevo primero. */
    get entradas() {
        return [...this._entradas];
    }

    /**
     * @param {{ruta: string, nombre: string, carpeta?: boolean, icono?: *}[]} archivos
     * @returns {object|null} El grupo guardado, o null si no había nada que guardar.
     */
    agregar(archivos) {
        const vistas = new Set();
        const limpios = [];
        for (const archivo of archivos ?? []) {
            const ruta = String(archivo?.ruta ?? '');
            if (!ruta || vistas.has(ruta))
                continue;
            vistas.add(ruta);
            limpios.push({
                ruta,
                nombre: String(archivo.nombre || ruta),
                carpeta: Boolean(archivo.carpeta),
                icono: archivo.icono ?? null,
            });
        }
        if (limpios.length === 0)
            return null;
        const archivosGrupo = limpios.slice(0, BANDEJA.MAXIMO_ARCHIVOS);
        const clave = archivosGrupo.map(archivo => archivo.ruta).join('\n');
        this._entradas = this._entradas.filter(otra => otra.clave !== clave);
        const ahora = this._ahora();
        const entrada = {
            id: this._siguienteId++,
            clave,
            archivos: archivosGrupo,
            agregadaMs: ahora,
            venceMs: ahora + BANDEJA.DURACION_MS,
        };
        this._entradas = [entrada, ...this._entradas].slice(0, BANDEJA.MAXIMO);
        this._cambio();
        return entrada;
    }

    /**
     * @param {number} id
     * @returns {object|null}
     */
    obtener(id) {
        return this._entradas.find(entrada => entrada.id === id) ?? null;
    }

    /** @param {number} id */
    quitar(id) {
        const antes = this._entradas.length;
        this._entradas = this._entradas.filter(entrada => entrada.id !== id);
        if (this._entradas.length !== antes)
            this._cambio();
    }

    limpiar() {
        if (this._entradas.length === 0)
            return;
        this._entradas = [];
        this._cambio();
    }

    destruir() {
        this._programador.cancelar(this._idVencimiento);
        this._idVencimiento = null;
        this._entradas = [];
        this._alCambiar = null;
    }

    // ───────────────────────── Privados ─────────────────────────

    /** Quita los grupos vencidos y programa (una sola vez) el próximo vencimiento. */
    _cambio() {
        const ahora = this._ahora();
        this._entradas = this._entradas.filter(entrada => entrada.venceMs > ahora);
        this._programador.cancelar(this._idVencimiento);
        this._idVencimiento = null;
        if (this._entradas.length > 0) {
            const espera = Math.max(0, Math.min(...this._entradas.map(entrada => entrada.venceMs)) - ahora);
            this._idVencimiento = this._programador.programar(espera, () => {
                this._idVencimiento = null;
                this._cambio();
            });
        }
        this._alCambiar?.(this.entradas);
    }
}
