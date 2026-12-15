// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Estilos de la isla: qué trae cada diseño. Solo datos.
 *
 * Cada estilo es un paquete:
 *   clase            → clase CSS que se pone en las raíces (cápsula, tarjeta y vista abierta).
 *                      Todas las reglas del estilo cuelgan de ella. Puede llevar varias
 *                      separadas por espacios: Agua es "isla-cristal isla-agua" (usa las
 *                      reglas del Liquid Glass y agua.css cambia lo suyo).
 *   hoja             → su hoja de estilos en recursos/estilos/ (null = solo la base,
 *                      stylesheet.css).
 *   vidrio           → tipo de vidrio de verdad (TIPOS_VIDRIO, componentes/vidrio.js), o null.
 *   colorDeLaPortada → la isla se tiñe con el color de la carátula de la canción.
 *   tinte            → opacidad del tinte de la portada arriba y abajo (componentes/capaTinte.js).
 *   luzQueSigue      → el canto del vidrio brilla cerca del puntero (componentes/luzVidrio.js).
 *   temas            → admite los temas de color del ajuste "Tema" (clase `isla-tema-<tema>`).
 *   puntosVerticales → los puntos de las páginas van en columna a la derecha, no debajo.
 *   formas           → admite el ajuste "Forma" (clase `isla-forma-<forma>`). El vidrio no:
 *                      sus esquinas las dibuja componentes/vidrio.js.
 *
 * Para añadir un estilo: su valor en ESTILOS_ISLA (ajustes.js) y en el esquema, su
 * entrada aquí, su hoja en recursos/estilos/ y su opción en prefs.js.
 */

import {ESTILOS_ISLA, FORMAS_ISLA, TEMAS_ISLA} from '../../ajustes.js';
import {
    TIPOS_VIDRIO,
    OPACIDAD_TINTE_ABAJO, OPACIDAD_TINTE_ARRIBA, OPACIDAD_TINTE_SOLIDO_ABAJO, OPACIDAD_TINTE_SOLIDO_ARRIBA,
} from '../../constantes.js';

/**
 * @typedef {object} DefinicionEstilo
 * @property {string} nombre
 * @property {string|null} clase
 * @property {string|null} hoja
 * @property {string|null} vidrio
 * @property {boolean} colorDeLaPortada
 * @property {{arriba: number, abajo: number}} tinte
 * @property {boolean} luzQueSigue
 * @property {boolean} temas
 * @property {boolean} puntosVerticales
 * @property {boolean} formas
 */

const TINTE_VIDRIO = Object.freeze({arriba: OPACIDAD_TINTE_ARRIBA, abajo: OPACIDAD_TINTE_ABAJO});

/** @type {Object<string, DefinicionEstilo>} */
export const DEFINICIONES_ESTILOS = Object.freeze({
    [ESTILOS_ISLA.CRISTAL]: Object.freeze({
        nombre: 'Liquid Glass',
        clase: 'isla-cristal',
        hoja: 'cristal.css',
        vidrio: TIPOS_VIDRIO.CRISTAL,
        colorDeLaPortada: true,
        tinte: TINTE_VIDRIO,
        luzQueSigue: true,
        temas: false,
        puntosVerticales: false,
        formas: false,
    }),
    [ESTILOS_ISLA.CLASICO]: Object.freeze({
        nombre: 'Negro clásico',
        clase: null,
        hoja: null,
        vidrio: null,
        colorDeLaPortada: false,
        tinte: TINTE_VIDRIO,
        luzQueSigue: false,
        temas: false,
        puntosVerticales: false,
        formas: true,
    }),
    [ESTILOS_ISLA.SOLIDO]: Object.freeze({
        nombre: 'Sólido',
        clase: 'isla-solido',
        hoja: 'solido.css',
        vidrio: null,
        colorDeLaPortada: true,
        tinte: Object.freeze({arriba: OPACIDAD_TINTE_SOLIDO_ARRIBA, abajo: OPACIDAD_TINTE_SOLIDO_ABAJO}),
        luzQueSigue: false,
        temas: true,
        puntosVerticales: true,
        formas: true,
    }),
    [ESTILOS_ISLA.AGUA]: Object.freeze({
        nombre: 'Agua',
        clase: 'isla-cristal isla-agua',
        hoja: 'agua.css',
        vidrio: TIPOS_VIDRIO.AGUA,
        colorDeLaPortada: true,
        tinte: TINTE_VIDRIO,
        luzQueSigue: true,
        temas: false,
        puntosVerticales: false,
        formas: false,
    }),
});

/** El estilo que se usa si el ajuste tiene un valor desconocido. */
export const ESTILO_POR_DEFECTO = ESTILOS_ISLA.CRISTAL;

/** El tema que se usa si el ajuste tiene un valor desconocido. */
export const TEMA_POR_DEFECTO = TEMAS_ISLA.OBSIDIANA;

/**
 * @param {string} estilo - Valor de ESTILOS_ISLA.
 * @returns {DefinicionEstilo}
 */
export function definicionDe(estilo) {
    return DEFINICIONES_ESTILOS[estilo] ?? DEFINICIONES_ESTILOS[ESTILO_POR_DEFECTO];
}

/**
 * @param {string} tema - Valor de TEMAS_ISLA.
 * @returns {string} La clase CSS del tema (uno desconocido usa el tema por defecto).
 */
export function claseDeTema(tema) {
    const valido = Object.values(TEMAS_ISLA).includes(tema) ? tema : TEMA_POR_DEFECTO;
    return `isla-tema-${valido}`;
}

/** La forma que se usa si el ajuste tiene un valor desconocido. */
export const FORMA_POR_DEFECTO = FORMAS_ISLA.CAPSULA;

/**
 * @param {string} forma - Valor de FORMAS_ISLA.
 * @returns {string} La clase CSS de la forma (una desconocida usa la cápsula).
 */
export function claseDeForma(forma) {
    const valida = Object.values(FORMAS_ISLA).includes(forma) ? forma : FORMA_POR_DEFECTO;
    return `isla-forma-${valida}`;
}
