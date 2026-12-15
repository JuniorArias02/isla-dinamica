// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pantallas — núcleo (sin plataforma).
 *
 * Al conectar un monitor o un proyector, la isla dice su nombre y "Conectada", con dos
 * botones: Extender y Duplicar (el modo de ahora, marcado). Las que ya estaban al activar la
 * isla no se avisan. Los nombres de las pantallas nunca van al registro.
 */

/** Cómo se usan las pantallas (los modos de GNOME con Super + P). */
export const MODOS_PANTALLA = Object.freeze({
    EXTENDER: 'extender',
    DUPLICAR: 'duplicar',
    SOLO_EXTERNA: 'externa',
    SOLO_INTEGRADA: 'integrada',
});

/**
 * @typedef {object} Pantalla
 * @property {string} id - Su conector (HDMI-1, DP-2…).
 * @property {string} nombre - El que da el monitor ("Dell 27"…).
 * @property {boolean} integrada - La del portátil.
 */

/**
 * La pantalla externa que no estaba antes, o null. Sin lectura anterior (al activar la isla),
 * ninguna cuenta como nueva.
 * @param {Pantalla[]|null} anteriores
 * @param {Pantalla[]} actuales
 * @returns {Pantalla|null}
 */
export function pantallaNueva(anteriores, actuales) {
    if (!anteriores)
        return null;
    const conocidas = new Set(anteriores.map(pantalla => pantalla.id));
    return actuales.find(pantalla => !pantalla.integrada && !conocidas.has(pantalla.id)) ?? null;
}

/**
 * Lo que muestra el aviso.
 * @param {Pantalla} pantalla
 * @param {string|null} modo - Uno de MODOS_PANTALLA, o null si es otro (hecho a mano en Configuración).
 * @param {boolean} puedeCambiar - Si se puede elegir el modo (con una sola pantalla, no).
 * @returns {{icono: string, tono: string, titulo: string, detalle: string, botones: {id: string, texto: string, activo: boolean}[]}}
 */
export function datosAvisoPantalla(pantalla, modo, puedeCambiar) {
    return {
        icono: 'pantalla',
        tono: 'azul',
        // El nombre arriba (los botones dejan poco sitio): "Dell 27 / Conectada".
        titulo: pantalla.nombre || 'Pantalla',
        detalle: 'Conectada',
        botones: puedeCambiar
            ? [
                {id: MODOS_PANTALLA.EXTENDER, texto: 'Extender', activo: modo === MODOS_PANTALLA.EXTENDER},
                {id: MODOS_PANTALLA.DUPLICAR, texto: 'Duplicar', activo: modo === MODOS_PANTALLA.DUPLICAR},
            ]
            : [],
    };
}
