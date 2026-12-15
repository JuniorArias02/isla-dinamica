// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Atajo de teclado — código PURO (sin Windows ni interfaz, se prueba con Node).
 *
 *   atajoDeTecla(evento)    → la tecla que pulsó el usuario en Ajustes como texto ("Win+Alt+I"),
 *                             o null si no sirve de atajo (solo un modificador, una tecla rara…).
 *   combinacionDeAtajo(t)   → lo que pide RegisterHotKey: {modificadores, tecla}.
 *   textoDeAtajo(t)         → cómo se lee en pantalla ("Win + Alt + I").
 *
 * Se guarda el texto ("" = sin atajo). Las teclas salen de `evento.code` (la posición en el
 * teclado), así funciona igual con teclado español o inglés.
 */

/** Valores MOD_* de RegisterHotKey, en el orden en que se escriben. */
const MODIFICADORES = Object.freeze([
    {nombre: 'Win', propiedad: 'metaKey', valor: 0x8},
    {nombre: 'Ctrl', propiedad: 'ctrlKey', valor: 0x2},
    {nombre: 'Alt', propiedad: 'altKey', valor: 0x1},
    {nombre: 'Mayús', propiedad: 'shiftKey', valor: 0x4},
]);

/** Mayús sola no basta: Mayús + letra es escribir. */
const MODIFICADORES_SUFICIENTES = new Set(['Ctrl', 'Alt', 'Win']);

const CODIGO_VIRTUAL_F1 = 0x70;
const CODIGO_VIRTUAL_ESPACIO = 0x20;
const ULTIMA_TECLA_F = 12;

/**
 * Nombre y código de tecla virtual de Windows para un `evento.code`.
 * @param {string} codigo - "KeyI", "Digit3", "F5", "Space".
 * @returns {{nombre: string, virtual: number, funcion: boolean}|null}
 */
function teclaDeCodigo(codigo) {
    let partes = /^Key([A-Z])$/.exec(codigo) ?? /^Digit([0-9])$/.exec(codigo);
    if (partes)
        return {nombre: partes[1], virtual: partes[1].charCodeAt(0), funcion: false};
    partes = /^F([0-9]{1,2})$/.exec(codigo);
    if (partes && Number(partes[1]) >= 1 && Number(partes[1]) <= ULTIMA_TECLA_F)
        return {nombre: `F${partes[1]}`, virtual: CODIGO_VIRTUAL_F1 + Number(partes[1]) - 1, funcion: true};
    if (codigo === 'Space')
        return {nombre: 'Espacio', virtual: CODIGO_VIRTUAL_ESPACIO, funcion: false};
    return null;
}

/** "Espacio" → "Space", "I" → "KeyI"… (lo contrario de teclaDeCodigo). */
function codigoDeNombre(nombre) {
    if (/^[A-Z]$/.test(nombre))
        return `Key${nombre}`;
    if (/^[0-9]$/.test(nombre))
        return `Digit${nombre}`;
    if (nombre === 'Espacio')
        return 'Space';
    return nombre;
}

/**
 * @param {{code: string, ctrlKey: boolean, altKey: boolean, shiftKey: boolean, metaKey: boolean}} evento
 * @returns {string|null} "Ctrl+Alt+K", o null si no vale como atajo.
 */
export function atajoDeTecla(evento) {
    const tecla = teclaDeCodigo(evento?.code ?? '');
    if (!tecla)
        return null;
    const modificadores = MODIFICADORES.filter(({propiedad}) => evento[propiedad]).map(({nombre}) => nombre);
    // Una tecla F puede ir sola; una letra o un número necesitan Ctrl, Alt o Win.
    if (!tecla.funcion && !modificadores.some(nombre => MODIFICADORES_SUFICIENTES.has(nombre)))
        return null;
    return [...modificadores, tecla.nombre].join('+');
}

/**
 * @param {string} texto - Como lo guarda `atajoDeTecla` ("" = sin atajo).
 * @returns {{modificadores: number, tecla: number}|null}
 */
export function combinacionDeAtajo(texto) {
    const partes = String(texto ?? '').split('+').filter(Boolean);
    const tecla = teclaDeCodigo(codigoDeNombre(partes.pop() ?? ''));
    if (!tecla)
        return null;
    let modificadores = 0;
    for (const parte of partes) {
        const modificador = MODIFICADORES.find(({nombre}) => nombre === parte);
        if (!modificador)
            return null;
        modificadores |= modificador.valor;
    }
    return {modificadores, tecla: tecla.virtual};
}

/**
 * @param {string} texto
 * @returns {string} "Win + Alt + I", o "Ninguno".
 */
export function textoDeAtajo(texto) {
    return combinacionDeAtajo(texto) ? String(texto).split('+').join(' + ') : 'Ninguno';
}
