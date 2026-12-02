// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Color dominante de la portada (capa 3: servicios). El cálculo es del núcleo
 * (`colorDominante`); aquí solo se lee la imagen con un canvas pequeño.
 * Los colores ya calculados se guardan para no leer la misma portada dos veces.
 *
 * Imagen de relleno: cuando Chrome, Edge o Brave no tienen la portada (mientras la descargan,
 * o en una web sin portada), publican SU LOGO como portada. No es la de la canción: no se
 * muestra ni da color (como en Ubuntu). Se reconoce por su fondo transparente
 * (`esLogoTransparente`, del núcleo).
 */

import {LADO_MUESTRA_COLOR_PX, MAXIMO_COLORES_EN_CACHE} from '../logica/constantes.js';
import {registrarDepuracion} from '../nucleo/registro.js';
import {colorDominante, esLogoTransparente} from '../nucleo/presentacion/colorPortada.js';

export class ExtractorColor {
    constructor() {
        /** @type {Map<string, {color: {r: number, g: number, b: number}|null, relleno: boolean}>} */
        this._cache = new Map();
    }

    /**
     * Lo que ya se sabe de una portada, sin esperar (undefined si aún no se leyó).
     * @param {string|null} url
     * @returns {{color: object|null, relleno: boolean}|undefined}
     */
    conocida(url) {
        return url ? this._cache.get(url) : {color: null, relleno: false};
    }

    /**
     * @param {string|null} url - Imagen (data: URL).
     * @returns {Promise<{color: {r: number, g: number, b: number}|null, relleno: boolean}>}
     */
    async infoDe(url) {
        if (!url)
            return {color: null, relleno: false};
        if (this._cache.has(url))
            return this._cache.get(url);
        let info = {color: null, relleno: false};
        try {
            const imagen = new Image();
            imagen.src = url;
            await imagen.decode();
            const lienzo = document.createElement('canvas');
            lienzo.width = LADO_MUESTRA_COLOR_PX;
            lienzo.height = LADO_MUESTRA_COLOR_PX;
            const contexto = lienzo.getContext('2d', {willReadFrequently: true});
            contexto.drawImage(imagen, 0, 0, LADO_MUESTRA_COLOR_PX, LADO_MUESTRA_COLOR_PX);
            const {data} = contexto.getImageData(0, 0, LADO_MUESTRA_COLOR_PX, LADO_MUESTRA_COLOR_PX);
            const forma = {ancho: LADO_MUESTRA_COLOR_PX, alto: LADO_MUESTRA_COLOR_PX, canales: 4};
            if (esLogoTransparente(data, forma)) {
                registrarDepuracion('color de portada: es el logo del navegador (sin portada todavía)');
                info = {color: null, relleno: true};
            } else {
                info = {color: colorDominante(data, forma), relleno: false};
            }
        } catch (error) {
            registrarDepuracion(`color de portada: no se pudo leer la imagen (${error})`);
        }
        this._cache.set(url, info);
        if (this._cache.size > MAXIMO_COLORES_EN_CACHE)
            this._cache.delete(this._cache.keys().next().value);
        return info;
    }
}
