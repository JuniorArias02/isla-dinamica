// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Letras de canciones (núcleo). No toca la red: arma las direcciones de LRCLIB, lee sus
 * respuestas y dice qué línea toca en cada momento. La red la pone cada plataforma.
 *
 *   urlObtener(pista) / urlBuscar(pista) → qué pedir (solo título, artista, álbum y duración).
 *   interpretarObtener(json)             → letra sincronizada o null.
 *   elegirDeBusqueda(lista, pista)       → la mejor de una búsqueda (por duración).
 *   leerLrc(texto)                       → [{ms, texto}] ordenadas por tiempo.
 *   lineaEn(lineas, ms)                  → índice de la línea que suena (−1 antes de la primera).
 *   desdeMilisegundos(pista)             → la pista de Windows (duracionMs) con duracionUs.
 *
 * Privacidad: las letras y la canción nunca van al registro.
 */

import {LETRAS} from '../constantes.js';

const MS_POR_SEGUNDO = 1000;
const US_POR_SEGUNDO = 1_000_000;

/** [mm:ss], [mm:ss.xx] o [mm:ss.xxx] (puede haber varias al principio de una línea). */
const MARCA_TIEMPO = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

/**
 * Windows cuenta la duración en milisegundos; estas funciones, en microsegundos (MPRIS).
 * @param {object|null} pista - {titulo, artista, album, duracionMs}
 * @returns {object} {titulo, artista, album, duracionUs}
 */
export function desdeMilisegundos(pista) {
    return {
        titulo: pista?.titulo ?? '',
        artista: pista?.artista ?? '',
        album: pista?.album ?? '',
        duracionUs: (pista?.duracionMs ?? 0) * (US_POR_SEGUNDO / MS_POR_SEGUNDO),
    };
}

/**
 * ¿Se pueden buscar letras para esta pista? Hace falta título, artista y duración.
 * @param {object|null} pista - {titulo, artista, duracionUs}
 * @returns {boolean}
 */
export function sePuedeBuscar(pista) {
    return Boolean(pista?.titulo && pista?.artista && pista?.duracionUs > 0);
}

/**
 * Clave para recordar la letra de una canción.
 * @param {object} pista
 * @returns {string}
 */
export function claveDeLetra(pista) {
    return [pista.titulo, pista.artista, pista.album ?? '', Math.round(pista.duracionUs / US_POR_SEGUNDO)].join('\u0000');
}

function parametros(pares) {
    return pares.filter(([, valor]) => valor !== '' && valor !== null && valor !== undefined)
        .map(([nombre, valor]) => `${nombre}=${encodeURIComponent(valor)}`).join('&');
}

/**
 * Pedido exacto (con álbum y duración).
 * @param {object} pista
 * @returns {string|null}
 */
export function urlObtener(pista) {
    if (!sePuedeBuscar(pista) || !pista.album)
        return null;
    return `${LETRAS.URL_OBTENER}?${parametros([
        ['track_name', pista.titulo],
        ['artist_name', pista.artista],
        ['album_name', pista.album],
        ['duration', Math.round(pista.duracionUs / US_POR_SEGUNDO)],
    ])}`;
}

/**
 * Búsqueda por título y artista (si el pedido exacto no encuentra nada o no hay álbum).
 * @param {object} pista
 * @returns {string|null}
 */
export function urlBuscar(pista) {
    if (!sePuedeBuscar(pista))
        return null;
    return `${LETRAS.URL_BUSCAR}?${parametros([['track_name', pista.titulo], ['artist_name', pista.artista]])}`;
}

/**
 * @param {object|null} respuesta - JSON de /api/get.
 * @returns {{lineas: Array<{ms: number, texto: string}>}|null} null si no hay letra sincronizada.
 */
export function interpretarObtener(respuesta) {
    if (!respuesta || respuesta.instrumental || typeof respuesta.syncedLyrics !== 'string')
        return null;
    const lineas = leerLrc(respuesta.syncedLyrics);
    return lineas.length > 0 ? {lineas} : null;
}

/**
 * La mejor letra sincronizada de una búsqueda: la de duración más parecida (con tolerancia).
 * @param {object[]} lista - JSON de /api/search.
 * @param {object} pista
 * @returns {{lineas: Array<{ms: number, texto: string}>}|null}
 */
export function elegirDeBusqueda(lista, pista) {
    if (!Array.isArray(lista))
        return null;
    const duracion = pista.duracionUs / US_POR_SEGUNDO;
    const candidatas = lista
        .filter(item => typeof item?.syncedLyrics === 'string' && !item.instrumental &&
            Math.abs(Number(item.duration) - duracion) <= LETRAS.TOLERANCIA_DURACION_S)
        .sort((a, b) => Math.abs(a.duration - duracion) - Math.abs(b.duration - duracion));
    for (const candidata of candidatas) {
        const letra = interpretarObtener(candidata);
        if (letra)
            return letra;
    }
    return null;
}

/**
 * Lee una letra en formato LRC. Las etiquetas sin tiempo ([ar:…], [ti:…]) se ignoran.
 * @param {string} texto
 * @returns {Array<{ms: number, texto: string}>}
 */
export function leerLrc(texto) {
    const lineas = [];
    for (const cruda of String(texto).split(/\r?\n/)) {
        const marcas = [...cruda.matchAll(MARCA_TIEMPO)];
        if (marcas.length === 0)
            continue;
        const contenido = cruda.replace(MARCA_TIEMPO, '').trim();
        for (const [, minutos, segundos, fraccion = '0'] of marcas) {
            const milesimas = Number(fraccion.padEnd(3, '0').slice(0, 3));
            lineas.push({ms: (Number(minutos) * 60 + Number(segundos)) * MS_POR_SEGUNDO + milesimas, texto: contenido});
        }
    }
    return lineas.sort((a, b) => a.ms - b.ms);
}

/**
 * Índice de la línea que suena en `ms` (búsqueda binaria). −1 antes de la primera.
 * @param {Array<{ms: number}>} lineas
 * @param {number} ms
 * @returns {number}
 */
export function lineaEn(lineas, ms) {
    let bajo = 0;
    let alto = lineas.length - 1;
    let resultado = -1;
    while (bajo <= alto) {
        const medio = (bajo + alto) >> 1;
        if (lineas[medio].ms <= ms) {
            resultado = medio;
            bajo = medio + 1;
        } else {
            alto = medio - 1;
        }
    }
    return resultado;
}
