// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * BarraNivel — barra horizontal que se llena (volumen, brillo, progreso de la canción).
 * Pieza visual sin lógica: el relleno escala en X, así no recalcula el diseño de la página.
 */

import {crear} from '../dom.js';
import {animar} from '../movimiento.js';

export class BarraNivel {
    /** @param {string} [clases] - Clases extra (alto, color). */
    constructor(clases = '') {
        this._relleno = crear('div', 'isla-barra-relleno');
        this.elemento = crear('div', `isla-barra ${clases}`, [this._relleno]);
        this._fraccion = -1;
    }

    /**
     * @param {number} fraccion - 0–1.
     * @param {object} [opciones]
     * @param {number} [opciones.duracion=180] - 0 = al instante.
     */
    establecer(fraccion, {duracion = 180} = {}) {
        const valor = Math.min(1, Math.max(0, Number.isFinite(fraccion) ? fraccion : 0));
        if (valor === this._fraccion)
            return;
        this._fraccion = valor;
        animar(this._relleno, {transform: `scaleX(${valor})`}, {duracion});
    }
}
