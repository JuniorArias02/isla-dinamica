// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Estilos de la isla: qué trae cada uno. Como en Ubuntu, lo que solo tiene sentido en
 * un estilo es un campo de su definición; nada de `if (estilo === ...)` repartidos.
 *
 * Nota de Windows: la ventana no puede desenfocar solo la forma de la isla (el Acrylic de
 * Windows se aplica a la ventana entera, que es un rectángulo transparente). Por eso el
 * vidrio (Liquid Glass y Agua) es translúcido con brillo y borde de luz, pero sin desenfocar
 * lo de detrás.
 */

import {ESTILOS_ISLA, FORMAS_ISLA, TEMAS_ISLA} from '../../logica/ajustes.js';
import {colorDeAcento, colorDeTinte, cssRgba} from '../../nucleo/presentacion/tinte.js';
import {
    OPACIDAD_TINTE_ABAJO, OPACIDAD_TINTE_ARRIBA, OPACIDAD_TINTE_SOLIDO_ABAJO, OPACIDAD_TINTE_SOLIDO_ARRIBA,
} from '../../logica/constantes.js';

const TINTE_VIDRIO = Object.freeze({arriba: OPACIDAD_TINTE_ARRIBA, abajo: OPACIDAD_TINTE_ABAJO});

/**
 * clase            → clases CSS de la raíz (todas las reglas del estilo cuelgan de ellas). Agua
 *                    lleva las del vidrio y la suya (estilos/agua.css cambia lo que hace falta).
 * tenirConPortada  → la isla toma el color de la carátula.
 * tinte            → opacidad de ese color arriba y abajo.
 * luzQueSigue      → el canto del vidrio brilla cerca del puntero (componentes/luzVidrio.js).
 * temas            → admite los temas de color (clase `isla-tema-<tema>`).
 * formas           → admite el redondeo elegido (clase `isla-forma-<forma>`).
 * puntosVerticales → los puntos de las páginas van en columna a la derecha.
 */
export const DEFINICIONES_ESTILOS = Object.freeze({
    [ESTILOS_ISLA.CLASICO]: Object.freeze({
        clase: 'isla-estilo-clasico', tenirConPortada: false, tinte: TINTE_VIDRIO,
        luzQueSigue: false, temas: false, formas: true, puntosVerticales: false,
    }),
    [ESTILOS_ISLA.CRISTAL]: Object.freeze({
        clase: 'isla-estilo-cristal', tenirConPortada: true, tinte: TINTE_VIDRIO,
        luzQueSigue: true, temas: false, formas: false, puntosVerticales: false,
    }),
    [ESTILOS_ISLA.SOLIDO]: Object.freeze({
        clase: 'isla-estilo-solido', tenirConPortada: true,
        tinte: Object.freeze({arriba: OPACIDAD_TINTE_SOLIDO_ARRIBA, abajo: OPACIDAD_TINTE_SOLIDO_ABAJO}),
        luzQueSigue: false, temas: true, formas: true, puntosVerticales: true,
    }),
    [ESTILOS_ISLA.AGUA]: Object.freeze({
        clase: 'isla-estilo-cristal isla-estilo-agua', tenirConPortada: true, tinte: TINTE_VIDRIO,
        luzQueSigue: true, temas: false, formas: false, puntosVerticales: false,
    }),
});

/** Todas las clases que pone algún estilo (para quitarlas al cambiar). */
const CLASES_ESTILOS = [...new Set(Object.values(DEFINICIONES_ESTILOS).flatMap(d => d.clase.split(' ')))];

/**
 * @param {string} estilo - Uno de ESTILOS_ISLA.
 * @returns {object} Su definición (uno desconocido usa el negro clásico).
 */
export function definicionDe(estilo) {
    return DEFINICIONES_ESTILOS[estilo] ?? DEFINICIONES_ESTILOS[ESTILOS_ISLA.CLASICO];
}

/**
 * Las clases de la raíz para un estilo, un tema y una forma (el tema y la forma solo si el
 * estilo los admite).
 * @param {string} estilo - Uno de ESTILOS_ISLA.
 * @param {string} tema - Uno de TEMAS_ISLA.
 * @param {string} forma - Una de FORMAS_ISLA.
 * @returns {{poner: string[], quitar: string[]}}
 */
export function clasesDeRaiz(estilo, tema, forma) {
    const definicion = definicionDe(estilo);
    const poner = definicion.clase.split(' ');
    const temaValido = Object.values(TEMAS_ISLA).includes(tema) ? tema : TEMAS_ISLA.OBSIDIANA;
    const formaValida = Object.values(FORMAS_ISLA).includes(forma) ? forma : FORMAS_ISLA.CAPSULA;
    if (definicion.temas)
        poner.push(`isla-tema-${temaValido}`);
    if (definicion.formas)
        poner.push(`isla-forma-${formaValida}`);
    if (definicion.puntosVerticales)
        poner.push('isla-puntos-verticales');
    const todas = [
        ...CLASES_ESTILOS,
        ...Object.values(TEMAS_ISLA).map(t => `isla-tema-${t}`),
        ...Object.values(FORMAS_ISLA).map(f => `isla-forma-${f}`),
        'isla-puntos-verticales',
    ];
    return {poner, quitar: todas.filter(clase => !poner.includes(clase))};
}

/**
 * Colores CSS que salen de la portada para un estilo.
 * @param {string} estilo
 * @param {{r: number, g: number, b: number}|null} colorPortada
 * @returns {{tinteArriba: string, tinteAbajo: string, acento: string|null}}
 */
export function coloresDeEstilo(estilo, colorPortada) {
    const transparente = 'rgba(0, 0, 0, 0)';
    const definicion = definicionDe(estilo);
    const tinte = definicion.tenirConPortada ? colorDeTinte(colorPortada) : null;
    const acento = colorDeAcento(colorPortada);
    return {
        tinteArriba: tinte ? cssRgba(tinte, definicion.tinte.arriba) : transparente,
        tinteAbajo: tinte ? cssRgba(tinte, definicion.tinte.abajo) : transparente,
        acento: acento ? cssRgba(acento) : null,
    };
}
