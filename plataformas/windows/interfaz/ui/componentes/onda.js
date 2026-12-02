// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Onda — barritas que suben y bajan mientras suena la música.
 * Regla de rendimiento: la animación sin fin solo corre mientras suena y se ve;
 * `establecerActiva(false)` y `destruir()` la detienen.
 */

import {crear} from '../dom.js';
import {animarSinFin, detenerTodo} from '../movimiento.js';
import {BARRAS_ONDA, DURACION_ONDA_MS} from '../../logica/constantes.js';

/** Cada barra se mueve entre dos alturas distintas, para que no vayan a la par. */
const ALTURAS = [[0.35, 0.95], [0.55, 0.30], [0.25, 0.85], [0.70, 0.40]];

export class Onda {
    constructor() {
        this._barras = [];
        for (let i = 0; i < BARRAS_ONDA; i++)
            this._barras.push(crear('span', 'isla-onda-barra'));
        this.elemento = crear('div', 'isla-onda', this._barras);
        this._activa = false;
    }

    /** @param {boolean} activa - true mientras suena. */
    establecerActiva(activa) {
        if (activa === this._activa)
            return;
        this._activa = activa;
        this.elemento.classList.toggle('isla-onda-quieta', !activa);
        this._barras.forEach((barra, i) => {
            if (!activa) {
                detenerTodo(barra);
                return;
            }
            const [desde, hasta] = ALTURAS[i % ALTURAS.length];
            animarSinFin(barra, [{transform: `scaleY(${desde})`}, {transform: `scaleY(${hasta})`}], {
                duracion: DURACION_ONDA_MS + i * 70,
                retraso: -i * 90,
            });
        });
    }

    destruir() {
        this._barras.forEach(barra => detenerTodo(barra));
    }
}
