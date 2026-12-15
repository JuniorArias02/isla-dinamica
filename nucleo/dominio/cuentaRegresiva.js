// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Cuentas regresivas: "Faltan 12 días" para un evento que el usuario marcó al crearlo.
 *
 * Se guardan en los ajustes como textos "AAAA-MM-DD|Título" (GSettings no guarda objetos).
 * Las de días ya pasados se olvidan solas. Aquí solo la lógica pura: agregar, quitar, elegir
 * la más cercana y su texto. El título nunca va al registro.
 */

import {CUENTA_REGRESIVA} from '../constantes.js';

const SEPARADOR = '|';
const MS_POR_DIA = 24 * 60 * 60 * 1000;
const FORMATO_DIA = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Medianoche local de una fecha. */
function inicioDelDia(fecha) {
    return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
}

/** "2026-12-25" de una fecha local. */
function textoDia(fecha) {
    const dos = numero => String(numero).padStart(2, '0');
    return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
}

/** Días enteros de `desde` a `hasta` (medianoches locales; redondeo por el cambio de hora). */
function diasEntre(desde, hasta) {
    return Math.round((inicioDelDia(hasta) - inicioDelDia(desde)) / MS_POR_DIA);
}

/** Un texto guardado como {linea, dia, titulo}, o null si está dañado. */
function leer(linea) {
    if (typeof linea !== 'string')
        return null;
    const corte = linea.indexOf(SEPARADOR);
    const titulo = corte < 0 ? '' : linea.slice(corte + 1).trim();
    const partes = FORMATO_DIA.exec(corte < 0 ? '' : linea.slice(0, corte));
    if (!partes || !titulo)
        return null;
    const [anio, mes, numero] = partes.slice(1).map(Number);
    const dia = new Date(anio, mes - 1, numero);
    if (dia.getMonth() !== mes - 1 || dia.getDate() !== numero)
        return null;
    return {linea, dia, titulo};
}

/** Las válidas y de hoy en adelante, de la más cercana a la más lejana. */
function vigentes(lista, ahora) {
    if (!Array.isArray(lista))
        return [];
    return lista.map(leer)
        .filter(cuenta => cuenta && diasEntre(ahora, cuenta.dia) >= 0)
        .sort((a, b) => a.dia - b.dia);
}

/**
 * Agrega la cuenta regresiva de un evento (sin repetirla). Se quitan las pasadas y, si
 * sobran, las más lejanas.
 * @param {unknown} lista - Lo guardado.
 * @param {{titulo: string, inicioMs: number}} evento
 * @param {Date} ahora
 * @returns {string[]} La lista para guardar.
 */
export function agregarCuentaRegresiva(lista, {titulo, inicioMs}, ahora) {
    const nueva = `${textoDia(new Date(inicioMs))}${SEPARADOR}${String(titulo ?? '').replace(/\s+/g, ' ').trim()}`;
    const lineas = vigentes([...(Array.isArray(lista) ? lista : []), nueva], ahora).map(({linea}) => linea);
    return [...new Set(lineas)].slice(0, CUENTA_REGRESIVA.MAXIMO);
}

/**
 * Quita una cuenta regresiva (y las pasadas).
 * @param {unknown} lista
 * @param {string} linea - La que se quita, tal como se guardó.
 * @param {Date} ahora
 * @returns {string[]}
 */
export function quitarCuentaRegresiva(lista, linea, ahora) {
    return vigentes(lista, ahora).map(cuenta => cuenta.linea).filter(otra => otra !== linea);
}

/**
 * "Hoy", "Mañana", "Falta 1 día"… como lo dice la isla.
 * @param {number} dias
 * @returns {string}
 */
export function textoCuentaRegresiva(dias) {
    if (dias <= 0)
        return 'Hoy';
    if (dias === 1)
        return 'Mañana';
    return `Faltan ${dias} días`;
}

/**
 * La cuenta regresiva más cercana, lista para mostrar.
 * @param {unknown} lista
 * @param {Date} ahora
 * @returns {{linea: string, titulo: string, dias: number, texto: string}|null}
 */
export function proximaCuentaRegresiva(lista, ahora) {
    const [cuenta] = vigentes(lista, ahora);
    if (!cuenta)
        return null;
    const dias = diasEntre(ahora, cuenta.dia);
    return {linea: cuenta.linea, titulo: cuenta.titulo, dias, texto: textoCuentaRegresiva(dias)};
}
