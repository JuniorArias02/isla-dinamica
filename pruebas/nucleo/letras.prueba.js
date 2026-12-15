// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas de las letras (nucleo/dominio/letras.js): direcciones de LRCLIB, lectura del
 * formato LRC, elección en una búsqueda y la línea que suena. Sin internet.
 */

import {ejecutar, prueba, igual, verdadero} from '../utilidades.js';
import {
    claveDeLetra, desdeMilisegundos, elegirDeBusqueda, interpretarObtener, leerLrc, lineaEn, sePuedeBuscar, urlBuscar, urlObtener,
} from '../../nucleo/dominio/letras.js';

const PISTA = {titulo: 'Canción & más', artista: 'Artista', album: 'Disco', duracionUs: 200_400_000};

ejecutar('Letras', async () => {
    await prueba('solo se busca con título, artista y duración', () => {
        verdadero(sePuedeBuscar(PISTA));
        verdadero(!sePuedeBuscar({...PISTA, artista: ''}), 'sin artista');
        verdadero(!sePuedeBuscar({...PISTA, duracionUs: 0}), 'sin duración');
        verdadero(!sePuedeBuscar(null), 'sin pista');
    });

    await prueba('direcciones: solo datos de la canción, codificados', () => {
        igual(urlObtener(PISTA),
            'https://lrclib.net/api/get?track_name=Canci%C3%B3n%20%26%20m%C3%A1s&artist_name=Artista&album_name=Disco&duration=200');
        igual(urlObtener({...PISTA, album: ''}), null);
        igual(urlBuscar({...PISTA, album: ''}),
            'https://lrclib.net/api/search?track_name=Canci%C3%B3n%20%26%20m%C3%A1s&artist_name=Artista');
    });

    await prueba('LRC: varias marcas por línea, etiquetas ignoradas y en orden', () => {
        const lineas = leerLrc('[ar:Artista]\n[00:12.50]Hola\n[00:05.1][01:00.123] Coro \n[00:20]\nsin marca');
        igual(lineas, [
            {ms: 5100, texto: 'Coro'},
            {ms: 12500, texto: 'Hola'},
            {ms: 20000, texto: ''},
            {ms: 60123, texto: 'Coro'},
        ]);
    });

    await prueba('línea que suena: −1 antes de la primera, la última al final', () => {
        const lineas = leerLrc('[00:01.00]a\n[00:03.00]b\n[00:05.00]c');
        igual(lineaEn(lineas, 0), -1);
        igual(lineaEn(lineas, 1000), 0);
        igual(lineaEn(lineas, 4999), 1);
        igual(lineaEn(lineas, 99999), 2);
        igual(lineaEn([], 1000), -1);
    });

    await prueba('respuestas: sin letra sincronizada o instrumental → null', () => {
        igual(interpretarObtener({syncedLyrics: '[00:01.00]a'}), {lineas: [{ms: 1000, texto: 'a'}]});
        igual(interpretarObtener({syncedLyrics: null, plainLyrics: 'a'}), null);
        igual(interpretarObtener({instrumental: true, syncedLyrics: ''}), null);
        igual(interpretarObtener(null), null);
    });

    await prueba('búsqueda: la de duración más parecida, dentro de la tolerancia', () => {
        const lista = [
            {duration: 230, syncedLyrics: '[00:01.00]lejos'},
            {duration: 202, syncedLyrics: '[00:01.00]cerca'},
            {duration: 200, syncedLyrics: null},
            {duration: 199, syncedLyrics: '[00:01.00]mejor'},
        ];
        igual(elegirDeBusqueda(lista, PISTA), {lineas: [{ms: 1000, texto: 'mejor'}]});
        igual(elegirDeBusqueda([{duration: 230, syncedLyrics: '[00:01.00]x'}], PISTA), null);
        igual(elegirDeBusqueda(null, PISTA), null);
    });

    await prueba('Windows: la duración en milisegundos pasa a microsegundos', () => {
        const pista = desdeMilisegundos({titulo: 'T', artista: 'A', album: 'D', duracionMs: 200_400, portada: 'x'});
        igual(JSON.stringify(pista), JSON.stringify({titulo: 'T', artista: 'A', album: 'D', duracionUs: 200_400_000}));
        igual(claveDeLetra(desdeMilisegundos({...PISTA, duracionMs: 200_400})), claveDeLetra(PISTA));
        igual(sePuedeBuscar(desdeMilisegundos(null)), false);
    });

    await prueba('clave: la misma canción da la misma clave', () => {
        igual(claveDeLetra(PISTA), claveDeLetra({...PISTA, duracionUs: 200_100_000}));
        verdadero(claveDeLetra(PISTA) !== claveDeLetra({...PISTA, titulo: 'Otra'}));
    });
});
