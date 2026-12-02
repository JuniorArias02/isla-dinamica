// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * AnilloProgreso — aro circular que se llena (batería, temporizador). Pieza visual sin lógica.
 * El color del aro lo pone el CSS (`--isla-color-aro`) según la clase del contenedor.
 */

import {crear} from '../dom.js';
import {animar} from '../movimiento.js';
import {DURACION_ANILLO_MS} from '../../logica/constantes.js';

const NS_SVG = 'http://www.w3.org/2000/svg';
const RADIO = 15.5;
const CIRCUNFERENCIA = 2 * Math.PI * RADIO;

export class AnilloProgreso {
    /**
     * @param {string} [clases] - Clases extra del contenedor (tamaño, color).
     * @param {Node|null} [centro] - Lo que va dentro del aro (un icono, un texto).
     */
    constructor(clases = '', centro = null) {
        const svg = document.createElementNS(NS_SVG, 'svg');
        svg.setAttribute('viewBox', '0 0 36 36');
        svg.classList.add('isla-anillo-svg');
        const fondo = document.createElementNS(NS_SVG, 'circle');
        const aro = document.createElementNS(NS_SVG, 'circle');
        for (const circulo of [fondo, aro]) {
            circulo.setAttribute('cx', '18');
            circulo.setAttribute('cy', '18');
            circulo.setAttribute('r', String(RADIO));
            svg.append(circulo);
        }
        fondo.classList.add('isla-anillo-fondo');
        aro.classList.add('isla-anillo-aro');
        aro.setAttribute('stroke-dasharray', String(CIRCUNFERENCIA));
        aro.style.strokeDashoffset = String(CIRCUNFERENCIA);

        this._aro = aro;
        this._fraccion = 0;
        this.elemento = crear('div', `isla-anillo ${clases}`, [svg, centro ? crear('div', 'isla-anillo-centro', [centro]) : null]);
    }

    /**
     * @param {number} fraccion - 0–1.
     * @param {object} [opciones]
     * @param {boolean} [opciones.animado=true]
     * @param {boolean} [opciones.desdeCero=false] - Vuelve a llenarse desde vacío (al aparecer).
     */
    establecer(fraccion, {animado = true, desdeCero = false} = {}) {
        const valor = Math.min(1, Math.max(0, Number.isFinite(fraccion) ? fraccion : 0));
        if (desdeCero)
            this._aro.style.strokeDashoffset = String(CIRCUNFERENCIA);
        else if (valor === this._fraccion)
            return;
        this._fraccion = valor;
        const destino = {'stroke-dashoffset': String(CIRCUNFERENCIA * (1 - valor))};
        animar(this._aro, destino, {duracion: animado ? DURACION_ANILLO_MS : 0});
    }
}
