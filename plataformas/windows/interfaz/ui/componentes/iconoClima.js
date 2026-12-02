// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * IconoClima — sol, nubes, lluvia... en color (`iconos/clima/<nombre>.svg`). A diferencia de
 * los iconos simbólicos (máscara del color del texto), estos llevan sus propios colores.
 */

import {crear} from '../dom.js';

/**
 * @param {string} [clases] - Tamaño ('isla-clima-icono-grande'...).
 * @returns {HTMLSpanElement}
 */
export function iconoClima(clases = '') {
    const elemento = crear('span', `isla-clima-icono ${clases}`.trim());
    elemento.setAttribute('aria-hidden', 'true');
    return elemento;
}

/**
 * @param {HTMLSpanElement} elemento - Creado con `iconoClima()`.
 * @param {string|null} nombre - Uno de ICONOS_CLIMA (nucleo/dominio/clima.js).
 */
export function cambiarIconoClima(elemento, nombre) {
    // El dibujo lo pone el CSS: `.isla-clima-icono[data-icono="sol"]` (estilos/base.css).
    if (elemento.dataset.icono !== (nombre ?? ''))
        elemento.dataset.icono = nombre ?? '';
}
