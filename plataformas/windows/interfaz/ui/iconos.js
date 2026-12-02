// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Catálogo de iconos propios (capa 1: presentación).
 *
 * Son los mismos SVG de Ubuntu (`iconos/*-symbolic.svg`, solo rellenos). Se pintan como
 * máscara CSS, así toman el `color` del CSS igual que los iconos simbólicos de GNOME.
 * Cada icono tiene su clase `isla-icono-<nombre>` en `estilos/base.css`.
 */

import {crear} from './dom.js';

export const ICONOS = Object.freeze({
    ANTERIOR: 'anterior',
    AURICULARES: 'auriculares',
    AVION: 'avion',
    BATERIA: 'bateria',
    BRILLO: 'brillo',
    CALENDARIO: 'calendario',
    CAMPANA: 'campana',
    CAPTURA: 'captura',
    CERRAR: 'cerrar',
    CHECK: 'check',
    DETENER: 'detener',
    ENVIAR: 'enviar',
    ESTUCHE: 'estuche',
    LUNA: 'luna',
    MAS: 'mas',
    MICROFONO: 'microfono',
    NOTA: 'nota',
    PAUSA: 'pausa',
    RAYO: 'rayo',
    REPRODUCIR: 'reproducir',
    RESPONDER: 'responder',
    SIGUIENTE: 'siguiente',
    TEMPORIZADOR: 'temporizador',
    VOLUMEN: 'volumen',
    VOLUMEN_SILENCIADO: 'volumen-silenciado',
});

/**
 * @param {string} nombre - Uno de ICONOS.
 * @param {string} [clases] - Clases extra (tamaño, color).
 * @returns {HTMLSpanElement}
 */
export function icono(nombre, clases = '') {
    const elemento = crear('span', `isla-icono isla-icono-${nombre} ${clases}`.trim());
    elemento.setAttribute('aria-hidden', 'true');
    return elemento;
}

/**
 * Cambia el icono de un elemento creado con `icono()`.
 * @param {HTMLSpanElement} elemento
 * @param {string} nombre - Uno de ICONOS.
 */
export function cambiarIcono(elemento, nombre) {
    for (const clase of [...elemento.classList]) {
        if (clase.startsWith('isla-icono-'))
            elemento.classList.remove(clase);
    }
    elemento.classList.add(`isla-icono-${nombre}`);
}
