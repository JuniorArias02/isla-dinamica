// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Resortes (núcleo) — la física de las animaciones con rebote, igual en las dos plataformas.
 *
 * Un resorte se describe como en RESORTES (constantes.js): `respuesta` (segundos que tarda
 * una oscilación) y `amortiguacion` (0–1; menos = más rebote). Aquí solo está la matemática;
 * cada motor de movimiento la usa a su manera:
 *   GNOME   (ui/movimiento.js) → posición en cada fotograma con Clutter.Timeline.
 *   Windows (ui/movimiento.js) → una curva CSS `linear(...)` con `muestrasResorte()`.
 */

import {AMPLITUD_ASENTADO_RESORTE, DURACION_MAXIMA_RESORTE_MS} from '../constantes.js';

/** Por encima de esto la fórmula se haría infinita (ver posicionResorte). */
const AMORTIGUACION_MAXIMA = 0.999;

/**
 * Tiempo (ms) que tarda un resorte en asentarse (su vaivén baja de AMPLITUD_ASENTADO_RESORTE).
 * @param {{respuesta: number, amortiguacion: number}} resorte
 * @returns {number}
 */
export function duracionResorte({respuesta, amortiguacion}) {
    const omega = (2 * Math.PI) / respuesta;
    const decaimiento = Math.min(amortiguacion, AMORTIGUACION_MAXIMA) * omega;
    return Math.min(DURACION_MAXIMA_RESORTE_MS, Math.round((Math.log(1 / AMPLITUD_ASENTADO_RESORTE) / decaimiento) * 1000));
}

/**
 * Posición (0 → 1, con rebote) de un resorte amortiguado en el instante t.
 * Solución analítica de x'' + 2ζω x' + ω² x = 0 partiendo de 0 hacia 1.
 * @param {{respuesta: number, amortiguacion: number}} resorte
 * @param {number} segundos
 * @returns {number}
 */
export function posicionResorte({respuesta, amortiguacion}, segundos) {
    const omega = (2 * Math.PI) / respuesta;
    const zeta = Math.min(amortiguacion, AMORTIGUACION_MAXIMA);
    const omegaAmortiguada = omega * Math.sqrt(1 - zeta * zeta);
    const envolvente = Math.exp(-zeta * omega * segundos);
    return 1 - envolvente * (
        Math.cos(omegaAmortiguada * segundos) +
        (zeta * omega / omegaAmortiguada) * Math.sin(omegaAmortiguada * segundos));
}

/**
 * La posición en `cantidad + 1` instantes repartidos en toda la duración; la última es 1.
 * @param {{respuesta: number, amortiguacion: number}} resorte
 * @param {number} cantidad - Tramos.
 * @returns {{puntos: number[], duracionMs: number}}
 */
export function muestrasResorte(resorte, cantidad) {
    const duracionMs = duracionResorte(resorte);
    const puntos = [];
    for (let i = 0; i <= cantidad; i++) {
        const segundos = (i / cantidad) * duracionMs / 1000;
        puntos.push(i === cantidad ? 1 : posicionResorte(resorte, segundos));
    }
    return {puntos, duracionMs};
}
