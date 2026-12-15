// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Notas rápidas: textos cortos que el usuario apunta en la isla (página "Notas").
 *
 * Se guardan en los ajustes de cada plataforma (GNOME: GSettings; Windows: el almacenamiento de
 * la app), como una lista de textos, la más nueva primero. Aquí solo está la lógica pura:
 * agregar (sin repetir), quitar y limpiar lo que venga de los ajustes. Su texto nunca va al
 * registro.
 */

import {NOTAS} from '../constantes.js';

/**
 * Deja una nota lista para guardar: sin espacios de más y no más larga de lo permitido.
 * @param {string} texto
 * @returns {string}
 */
export function prepararNota(texto) {
    return Array.from(String(texto ?? '').replace(/\s+/g, ' ').trim()).slice(0, NOTAS.LARGO_MAXIMO).join('');
}

/**
 * Lo que venga de los ajustes, como lista válida de notas (textos sin repetir, como mucho
 * NOTAS.MAXIMO).
 * @param {unknown} valor
 * @returns {string[]}
 */
export function notasValidas(valor) {
    if (!Array.isArray(valor))
        return [];
    const vistas = new Set();
    const notas = [];
    for (const nota of valor) {
        const texto = typeof nota === 'string' ? prepararNota(nota) : '';
        if (!texto || vistas.has(texto))
            continue;
        vistas.add(texto);
        notas.push(texto);
    }
    return notas.slice(0, NOTAS.MAXIMO);
}

/**
 * Agrega una nota arriba. Si ya existía, sube al principio (no se repite). Con una más del
 * máximo, se va la más vieja.
 * @param {string[]} notas
 * @param {string} texto
 * @returns {string[]|null} La lista nueva, o null si no hay nada que agregar.
 */
export function agregarNota(notas, texto) {
    const nota = prepararNota(texto);
    if (!nota)
        return null;
    return notasValidas([nota, ...notasValidas(notas).filter(otra => otra !== nota)]);
}

/**
 * Quita una nota (por su texto: no se repiten).
 * @param {string[]} notas
 * @param {string} texto
 * @returns {string[]}
 */
export function quitarNota(notas, texto) {
    return notasValidas(notas).filter(nota => nota !== texto);
}
