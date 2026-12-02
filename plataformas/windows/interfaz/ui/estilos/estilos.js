// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Estilos de la isla: qué trae cada uno. Como en Ubuntu, lo que solo tiene sentido en
 * un estilo es un campo de su definición; nada de `if (estilo === ...)` repartidos.
 *
 * Nota de Windows: la ventana no puede desenfocar solo la forma de la isla (el Acrylic de
 * Windows se aplica a la ventana entera, que es un rectángulo transparente). Por eso el
 * vidrio es translúcido con brillo y borde de luz, pero sin desenfocar lo de detrás.
 */

import {ESTILOS_ISLA} from '../../logica/ajustes.js';
import {colorDeAcento, colorDeTinte, cssRgba} from '../../nucleo/presentacion/tinte.js';
import {OPACIDAD_TINTE_ABAJO, OPACIDAD_TINTE_ARRIBA} from '../../logica/constantes.js';

/**
 * clase           → clase CSS de la raíz (todas las reglas del estilo cuelgan de ella).
 * tenirConPortada → la isla toma el color de la carátula.
 * nombre          → cómo se llama en el menú ("Cambiar a …").
 * alternativo     → el estilo al que cambia la opción del menú.
 * luzQueSigue     → el canto del vidrio brilla cerca del puntero (componentes/luzVidrio.js).
 */
export const DEFINICIONES_ESTILOS = Object.freeze({
    [ESTILOS_ISLA.CRISTAL]: Object.freeze({
        clase: 'isla-estilo-cristal', tenirConPortada: true, nombre: 'vidrio', alternativo: ESTILOS_ISLA.CLASICO,
        luzQueSigue: true,
    }),
    [ESTILOS_ISLA.CLASICO]: Object.freeze({
        clase: 'isla-estilo-clasico', tenirConPortada: false, nombre: 'negro clásico', alternativo: ESTILOS_ISLA.CRISTAL,
        luzQueSigue: false,
    }),
});

/**
 * @param {string} estilo - Uno de ESTILOS_ISLA.
 * @returns {{clase: string, tenirConPortada: boolean, nombre: string, alternativo: string, luzQueSigue: boolean}}
 */
export function definicionDe(estilo) {
    return DEFINICIONES_ESTILOS[estilo] ?? DEFINICIONES_ESTILOS[ESTILOS_ISLA.CLASICO];
}

/**
 * Colores CSS que salen de la portada para un estilo.
 * @param {string} estilo
 * @param {{r: number, g: number, b: number}|null} colorPortada
 * @returns {{tinteArriba: string, tinteAbajo: string, acento: string|null}}
 */
export function coloresDeEstilo(estilo, colorPortada) {
    const transparente = 'rgba(0, 0, 0, 0)';
    const tinte = definicionDe(estilo).tenirConPortada ? colorDeTinte(colorPortada) : null;
    const acento = colorDeAcento(colorPortada);
    return {
        tinteArriba: tinte ? cssRgba(tinte, OPACIDAD_TINTE_ARRIBA) : transparente,
        tinteAbajo: tinte ? cssRgba(tinte, OPACIDAD_TINTE_ABAJO) : transparente,
        acento: acento ? cssRgba(acento) : null,
    };
}
