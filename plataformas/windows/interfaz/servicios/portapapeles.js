// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitorPortapapeles (capa 3: servicios) — "Copiado" y, si el usuario lo encendió, el
 * historial del portapapeles. Evento `portapapeles` de la parte nativa (aviso
 * WM_CLIPBOARDUPDATE de Windows), que solo trae el TIPO y la app.
 *
 * Con "Historial del portapapeles" encendido se pide lo copiado (comando `portapapeles_leer`:
 * el texto, o la imagen como .bmp en base64) y se entrega a quien lo guarda, en memoria.
 * Nunca va al registro ni a disco. Lo que un gestor de contraseñas marca como privado, la
 * parte nativa no lo lee. Lo que pone la propia isla llega con `propio` y no se guarda otra vez.
 */

import {escuchar, invocar} from './puente.js';
import {MARGEN_REPETICION_PORTAPAPELES_MS, TIPOS_COPIA} from '../logica/constantes.js';
import {protegido, registrarError} from '../nucleo/registro.js';

export class MonitorPortapapeles {
    /**
     * @param {Function} alCopiar - Recibe {tipo: TIPOS_COPIA, aplicacion: string|null}.
     * @param {object} [historial]
     * @param {() => boolean} historial.activo - Si el usuario quiere guardar lo copiado.
     * @param {Function} historial.alLeer - Recibe {tipo: 'texto', texto} o
     *   {tipo: 'imagen', imagen: {bmp}, huella, ancho, alto}.
     */
    constructor(alCopiar, {activo = () => false, alLeer = null} = {}) {
        this._alCopiar = alCopiar;
        this._historialActivo = activo;
        this._alLeer = alLeer;
        this._ultimaMs = 0;
        this._dejarDeEscuchar = null;
    }

    async iniciar() {
        this._dejarDeEscuchar = await escuchar('portapapeles', protegido('portapapeles: evento', datos => {
            const ahora = Date.now();
            // Algunas apps avisan dos veces por copia: cuenta como una sola.
            if (ahora - this._ultimaMs < MARGEN_REPETICION_PORTAPAPELES_MS)
                return;
            this._ultimaMs = ahora;
            if (!datos?.propio && this._historialActivo())
                this._leer().catch(error => registrarError('portapapeles: leer lo copiado', error));
            const tipo = Object.values(TIPOS_COPIA).includes(datos?.tipo) ? datos.tipo : TIPOS_COPIA.OTRO;
            this._alCopiar({tipo, aplicacion: datos?.aplicacion || null});
        }));
    }

    /**
     * Vuelve a poner una copia del historial en el portapapeles (para pegarla con Ctrl+V).
     * @param {{tipo: string, texto?: string, imagen?: {bmp: string}}} entrada
     * @returns {Promise<boolean>}
     */
    escribir(entrada) {
        const datos = entrada.tipo === 'texto' ? {tipo: 'texto', texto: entrada.texto} : {tipo: 'imagen', bmp: entrada.imagen.bmp};
        return invocar('portapapeles_escribir', {entrada: datos}).then(Boolean);
    }

    /**
     * Pone archivos en el portapapeles (bandeja), como al copiarlos en el Explorador.
     * @param {string[]} rutas
     * @returns {Promise<boolean>}
     */
    escribirArchivos(rutas) {
        return invocar('portapapeles_escribir', {entrada: {tipo: 'archivos', rutas}}).then(Boolean);
    }

    destruir() {
        this._dejarDeEscuchar?.();
        this._dejarDeEscuchar = null;
        this._alLeer = null;
    }

    async _leer() {
        const copia = await invocar('portapapeles_leer');
        if (copia?.tipo === 'texto' && copia.texto)
            this._alLeer?.({tipo: 'texto', texto: copia.texto});
        else if (copia?.tipo === 'imagen' && copia.bmp)
            this._alLeer?.({tipo: 'imagen', imagen: {bmp: copia.bmp}, huella: copia.huella, ancho: copia.ancho, alto: copia.alto});
    }
}
