// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Caratula — portada de la canción, con una nota de relleno si no hay imagen.
 */

import {crear} from '../dom.js';
import {ICONOS, icono} from '../iconos.js';
import {latir} from './esqueleto.js';

export class Caratula {
    /** @param {string} [clases] - Tamaño ('isla-caratula-mini', 'isla-caratula-grande'). */
    constructor(clases = '') {
        this._imagen = crear('img', 'isla-caratula-imagen');
        this._imagen.alt = '';
        this._imagen.draggable = false;
        this._relleno = icono(ICONOS.NOTA, 'isla-caratula-relleno');
        this.elemento = crear('div', `isla-caratula ${clases}`, [this._relleno, this._imagen]);
        this._url = undefined;
        this._cargando = false;
    }

    /**
     * Mientras carga la canción: portada gris que late, sin la nota de relleno.
     * @param {boolean} cargando
     */
    establecerCargando(cargando) {
        if (cargando === this._cargando)
            return;
        this._cargando = cargando;
        this.elemento.classList.toggle('isla-caratula-cargando', cargando);
        latir(this.elemento, cargando);
    }

    destruir() {
        latir(this.elemento, false);
    }

    /** @param {string|null} url - Imagen (data: o archivo); null = nota de relleno. */
    actualizar(url) {
        if (url === this._url)
            return;
        this._url = url;
        this.elemento.classList.toggle('isla-caratula-vacia', !url);
        if (url)
            this._imagen.src = url;
        else
            this._imagen.removeAttribute('src');
    }
}
