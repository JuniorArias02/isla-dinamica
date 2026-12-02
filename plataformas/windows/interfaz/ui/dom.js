// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Ayudas para crear elementos (capa 1: presentación). Equivale a crear actores de St:
 * cada pieza visual se arma con `crear()` y se estiliza solo con clases CSS `isla-*`.
 */

/**
 * @param {string} etiqueta - 'div', 'span', 'button'...
 * @param {string} [clases] - Clases CSS separadas por espacios.
 * @param {Array<Node|string|null>} [hijos]
 * @returns {HTMLElement}
 */
export function crear(etiqueta, clases = '', hijos = []) {
    const elemento = document.createElement(etiqueta);
    if (clases)
        elemento.className = clases;
    for (const hijo of hijos) {
        if (hijo !== null && hijo !== undefined)
            elemento.append(hijo);
    }
    return elemento;
}

/**
 * Cambia el texto solo si es distinto (evita repintar en cada vista).
 * @param {HTMLElement} elemento
 * @param {string} texto
 */
export function ponerTexto(elemento, texto) {
    const valor = texto ?? '';
    if (elemento.textContent !== valor)
        elemento.textContent = valor;
}

/**
 * Muestra u oculta un elemento con la clase `isla-oculto`.
 * @param {HTMLElement} elemento
 * @param {boolean} visible
 */
export function mostrar(elemento, visible) {
    elemento.classList.toggle('isla-oculto', !visible);
}

/**
 * Un botón propio de la isla: el clic no cuenta además como toque en la isla
 * (equivale a la clase `isla-captura-clic` de Ubuntu).
 * @param {string} clases
 * @param {Array<Node|string>} hijos
 * @param {Function} alPulsar
 * @param {string} [etiquetaAccesible]
 * @returns {HTMLButtonElement}
 */
export function crearBoton(clases, hijos, alPulsar, etiquetaAccesible = '') {
    const boton = crear('button', `isla-boton isla-captura-clic ${clases}`, hijos);
    boton.type = 'button';
    if (etiquetaAccesible)
        boton.setAttribute('aria-label', etiquetaAccesible);
    boton.addEventListener('click', evento => {
        evento.stopPropagation();
        alPulsar(evento);
    });
    return boton;
}
