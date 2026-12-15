// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Descargas del navegador, vistas desde la carpeta Descargas.
 *
 * Los navegadores bajan cada archivo con un nombre temporal y, al terminar, lo renombran:
 *   Chrome, Edge, Brave: "Unconfirmed 123.crdownload" → "foto.jpg.crdownload" → "foto.jpg"
 *   Firefox:             "foto.jpg.part" (+ "foto.jpg" vacío) → "foto.jpg"
 * Cada plataforma vigila la carpeta (GNOME: Gio.FileMonitor; Windows: ReadDirectoryChangesW) y
 * le pasa aquí lo que ve: creado, cambiado, renombrado o borrado (solo nombres, sin rutas).
 * Este seguidor dice qué descargas están en curso y cuáles terminaron. Cancelar una descarga
 * borra su temporal; una que no cambia en un rato (en pausa) deja de mostrarse.
 *
 * Cuánto lleva: la plataforma pasa el tamaño del temporal cada vez que crece (`tamano`), y de
 * ahí sale la velocidad. El porcentaje solo se sabe si el navegador lo dice (`establecerProgreso`):
 * Chrome, Edge y Brave solo lo mandan en escritorios Unity o KDE, no en el GNOME de Ubuntu.
 *
 * Nunca abre los archivos. Los nombres nunca van al registro.
 */

import {DESCARGAS} from '../constantes.js';
import {formatearBytes} from './sistema.js';

/** Chrome usa este nombre hasta saber cómo se llama el archivo. */
const SIN_NOMBRE = /^unconfirmed \d+\.crdownload$/i;

/**
 * Si un archivo es una descarga a medio bajar, el nombre que tendrá al terminar.
 * @param {string} nombre
 * @returns {string|null} El nombre final ('' si aún no se sabe), o null si no es temporal.
 */
export function nombreFinal(nombre) {
    const punto = nombre.lastIndexOf('.');
    if (punto <= 0)
        return null;
    const extension = nombre.slice(punto + 1).toLowerCase();
    if (!DESCARGAS.EXTENSIONES_TEMPORALES.includes(extension))
        return null;
    if (SIN_NOMBRE.test(nombre))
        return '';
    return nombre.slice(0, punto);
}

/**
 * "45 % · 12,4 MB · 3,1 MB/s" (lo que se sepa).
 * @param {{progreso?: number|null, bytes?: number|null, velocidad?: number|null}} descarga
 * @returns {string}
 */
export function textoDescarga({progreso = null, bytes = null, velocidad = null}) {
    const partes = [];
    if (progreso !== null)
        partes.push(`${Math.floor(progreso * 100)} %`);
    if (bytes !== null)
        partes.push(formatearBytes(bytes));
    if (velocidad !== null)
        partes.push(`${formatearBytes(velocidad)}/s`);
    return partes.join(' · ') || 'Descargando…';
}

export class SeguidorDescargas {
    /**
     * @param {object} opciones
     * @param {{programar: Function, cancelar: Function}} opciones.programador
     * @param {(activas: DescargaActiva[]) => void} opciones.alCambiar
     * @param {(nombre: string) => void} opciones.alTerminar - El archivo ya bajó (su nombre en la carpeta).
     * @param {() => number} [opciones.ahora]
     */
    constructor({programador, alCambiar, alTerminar, ahora = () => Date.now()}) {
        this._programador = programador;
        this._alCambiar = alCambiar;
        this._alTerminar = alTerminar;
        this._ahora = ahora;
        /** @type {Map<string, {nombre: string, cambioMs: number, bytes: number|null, velocidad: number|null, muestra: {ms: number, bytes: number}|null}>} Por nombre temporal. */
        this._activas = new Map();
        this._progreso = null;
        this._idLimpieza = null;
    }

    /**
     * @typedef {object} DescargaActiva
     * @property {string} nombre - Como se llamará ('Descarga' si aún no se sabe).
     * @property {number|null} progreso - 0–1, si el navegador lo dice.
     * @property {number|null} bytes - Lo que lleva bajado.
     * @property {number|null} velocidad - Bytes por segundo.
     */

    /** @returns {DescargaActiva[]} La más nueva primero. */
    get activas() {
        const lista = [...this._activas.values()].reverse();
        // El progreso del navegador es de todas sus descargas: solo vale si hay una.
        const progreso = lista.length === 1 ? this._progreso : null;
        return lista.map(({nombre, bytes, velocidad}) => ({nombre, progreso, bytes, velocidad}));
    }

    /** @param {string} nombre - Un archivo nuevo en la carpeta. */
    creado(nombre) {
        this._tocar(nombre);
    }

    /** @param {string} nombre - Un archivo de la carpeta cambió (sigue bajando). */
    cambiado(nombre) {
        this._tocar(nombre);
    }

    /**
     * El temporal creció.
     * @param {string} nombre
     * @param {number} bytes - Su tamaño ahora.
     */
    tamano(nombre, bytes) {
        if (nombreFinal(nombre) === null || !Number.isFinite(bytes))
            return;
        this._tocar(nombre);
        const descarga = this._activas.get(nombre);
        const ahora = this._ahora();
        const {muestra} = descarga;
        if (!muestra || bytes < muestra.bytes) {
            // La primera medida (o volvió a empezar): aún no hay velocidad.
            descarga.muestra = {ms: ahora, bytes};
            descarga.velocidad = null;
        } else if (ahora - muestra.ms >= DESCARGAS.MUESTRA_VELOCIDAD_MS) {
            const medida = (bytes - muestra.bytes) / ((ahora - muestra.ms) / 1000);
            descarga.velocidad = descarga.velocidad === null ? medida
                : descarga.velocidad + (medida - descarga.velocidad) * DESCARGAS.SUAVIZADO_VELOCIDAD;
            descarga.muestra = {ms: ahora, bytes};
        }
        if (bytes === descarga.bytes)
            return;
        descarga.bytes = bytes;
        this._avisar();
    }

    /**
     * @param {string} desde
     * @param {string} hasta
     */
    renombrado(desde, hasta) {
        const activa = this._activas.has(desde) || nombreFinal(desde) !== null;
        if (!activa) {
            this._tocar(hasta);
            return;
        }
        const anterior = this._activas.get(desde);
        this._activas.delete(desde);
        if (nombreFinal(hasta) !== null) {
            // Chrome ya sabe cómo se llama: sigue bajando con su nombre (y con lo que llevaba).
            this._tocar(hasta, true, anterior);
            return;
        }
        this._avisar();
        this._alTerminar?.(hasta);
    }

    /** @param {string} nombre - Se borró: si era una descarga, se canceló. */
    borrado(nombre) {
        if (this._activas.delete(nombre))
            this._avisar();
    }

    /**
     * Cuánto lleva el navegador (si lo dice), de 0 a 1, o null.
     * @param {number|null} fraccion
     */
    establecerProgreso(fraccion) {
        const valor = Number.isFinite(fraccion) ? Math.min(1, Math.max(0, fraccion)) : null;
        if (valor === this._progreso)
            return;
        this._progreso = valor;
        if (this._activas.size > 0)
            this._avisar();
    }

    /** Olvida las descargas en curso (al apagar el ajuste). */
    limpiar() {
        this._cancelarLimpieza();
        const habia = this._activas.size > 0;
        this._activas.clear();
        this._progreso = null;
        if (habia)
            this._alCambiar?.([]);
    }

    destruir() {
        this._cancelarLimpieza();
        this._activas.clear();
        this._alCambiar = null;
        this._alTerminar = null;
    }

    /** Una descarga dio señales de vida (o empezó). `antes`: lo que se sabía con su nombre anterior. */
    _tocar(nombre, siempre = false, antes = null) {
        const final = nombreFinal(nombre);
        if (final === null)
            return;
        const previa = this._activas.get(nombre) ?? antes;
        const nueva = !this._activas.has(nombre);
        this._activas.set(nombre, {
            nombre: final || 'Descarga',
            cambioMs: this._ahora(),
            bytes: previa?.bytes ?? null,
            velocidad: previa?.velocidad ?? null,
            muestra: previa?.muestra ?? null,
        });
        if (nueva || siempre)
            this._avisar();
        else if (this._idLimpieza === null)
            this._programarLimpieza();
    }

    _avisar() {
        this._quitarQuietas();
        this._alCambiar?.(this.activas);
    }

    /** Quita las que llevan mucho sin cambiar y programa la próxima revisión. */
    _quitarQuietas() {
        const ahora = this._ahora();
        for (const [clave, {cambioMs}] of this._activas) {
            if (ahora - cambioMs >= DESCARGAS.SIN_CAMBIOS_MS)
                this._activas.delete(clave);
        }
        if (this._activas.size === 0)
            this._progreso = null;
        this._programarLimpieza();
    }

    _programarLimpieza() {
        this._cancelarLimpieza();
        if (this._activas.size === 0)
            return;
        const masVieja = Math.min(...[...this._activas.values()].map(({cambioMs}) => cambioMs));
        const espera = Math.max(0, masVieja + DESCARGAS.SIN_CAMBIOS_MS - this._ahora());
        // Temporizador de una sola vez: quitar la descarga que lleve rato quieta.
        this._idLimpieza = this._programador.programar(espera, () => {
            this._idLimpieza = null;
            const antes = this._activas.size;
            this._quitarQuietas();
            if (this._activas.size !== antes)
                this._alCambiar?.(this.activas);
        });
    }

    _cancelarLimpieza() {
        if (this._idLimpieza !== null) {
            this._programador.cancelar(this._idLimpieza);
            this._idLimpieza = null;
        }
    }
}
