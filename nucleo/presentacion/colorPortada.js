// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Color de la portada (núcleo) — el color dominante de una carátula, a partir de sus píxeles.
 * Leer la imagen es de cada plataforma (GNOME: GdkPixbuf; Windows: un canvas); el cálculo es
 * el mismo. El tinte que sale de ese color está en tinte.js.
 */

import {PROPORCION_TRANSPARENTE_LOGO} from '../constantes.js';

/**
 * ¿Es un logo y no una portada? Cuando un navegador no tiene la portada (mientras la descarga,
 * o en una web sin portada), publica su logo, que tiene el fondo transparente. Las portadas
 * de verdad son opacas.
 * @param {Uint8Array|number[]} pixeles - Bytes RGBA, fila a fila.
 * @param {{ancho: number, alto: number, salto?: number}} forma
 * @returns {boolean}
 */
export function esLogoTransparente(pixeles, {ancho, alto, salto = ancho * 4}) {
    let transparentes = 0;
    for (let y = 0; y < alto; y++) {
        for (let x = 0; x < ancho; x++) {
            if (pixeles[y * salto + x * 4 + 3] < 200)
                transparentes++;
        }
    }
    return ancho * alto > 0 && transparentes / (ancho * alto) >= PROPORCION_TRANSPARENTE_LOGO;
}

/**
 * Color dominante de una imagen.
 * @param {Uint8Array|number[]} pixeles - Bytes RGB(A), fila a fila.
 * @param {object} forma
 * @param {number} forma.ancho
 * @param {number} forma.alto
 * @param {number} forma.canales - 3 (RGB) o 4 (RGBA).
 * @param {number} [forma.salto] - Bytes por fila (por defecto ancho × canales).
 * @returns {{r: number, g: number, b: number}|null} null si la imagen está vacía o es transparente.
 */
export function colorDominante(pixeles, {ancho, alto, canales, salto = ancho * canales}) {
    let suma = 0;
    let r = 0, g = 0, b = 0;
    for (let y = 0; y < alto; y++) {
        for (let x = 0; x < ancho; x++) {
            const i = y * salto + x * canales;
            if (canales === 4 && pixeles[i + 3] < 128)
                continue;
            const [pr, pg, pb] = [pixeles[i], pixeles[i + 1], pixeles[i + 2]];
            const maximo = Math.max(pr, pg, pb);
            const minimo = Math.min(pr, pg, pb);
            const saturacion = maximo === 0 ? 0 : (maximo - minimo) / maximo;
            const luz = (maximo + minimo) / 510;
            // Los colores vivos y de luz media mandan; grises, blancos y negros cuentan poco.
            const peso = 0.05 + saturacion * saturacion * (1 - Math.abs(luz - 0.5));
            r += pr * peso;
            g += pg * peso;
            b += pb * peso;
            suma += peso;
        }
    }
    if (suma === 0)
        return null;
    return {r: Math.round(r / suma), g: Math.round(g / suma), b: Math.round(b / suma)};
}
