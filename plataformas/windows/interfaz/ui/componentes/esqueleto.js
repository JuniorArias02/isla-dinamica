// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Esqueleto — barra gris redondeada que ocupa el lugar de un texto mientras carga la
 * canción (como en Ubuntu). Late solo mientras se ve: `establecerVisible(false)` y
 * `destruir()` detienen el latido.
 *
 *   ▬▬▬▬▬▬▬▬▬▬     (título)
 *   ▬▬▬▬▬▬         (artista)
 */

import {crear} from '../dom.js';
import {animarSinFin, detenerTodo} from '../movimiento.js';
import {DURACION_LATIDO_MS, OPACIDAD_LATIDO} from '../../logica/constantes.js';

/** OPACIDAD_LATIDO viene en la escala de Clutter (0–255). */
const OPACIDAD_MINIMA = OPACIDAD_LATIDO / 255;

/**
 * Hace latir (o deja de latir) un elemento: el esqueleto o la portada en gris.
 * @param {HTMLElement} elemento
 * @param {boolean} activo
 */
export function latir(elemento, activo) {
    if (activo)
        animarSinFin(elemento, [{opacity: 1}, {opacity: OPACIDAD_MINIMA}], {duracion: DURACION_LATIDO_MS});
    else
        detenerTodo(elemento);
}

export class Esqueleto {
    /** @param {string} [clases] - Tamaño ('isla-esqueleto-capsula', 'isla-esqueleto-titulo'...). */
    constructor(clases = '') {
        this.elemento = crear('span', `isla-esqueleto isla-oculto ${clases}`.trim());
        this._visible = false;
    }

    /** @param {boolean} visible */
    establecerVisible(visible) {
        if (visible === this._visible)
            return;
        this._visible = visible;
        this.elemento.classList.toggle('isla-oculto', !visible);
        latir(this.elemento, visible);
    }

    destruir() {
        latir(this.elemento, false);
    }
}
