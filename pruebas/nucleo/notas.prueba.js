// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas de las notas rápidas (nucleo/dominio/notas.js).
 */

import {ejecutar, prueba, igual} from '../utilidades.js';
import {agregarNota, notasValidas, prepararNota, quitarNota} from '../../nucleo/dominio/notas.js';
import {NOTAS} from '../../nucleo/constantes.js';

ejecutar('Notas rápidas', async () => {
    await prueba('una nota nueva va arriba, sin espacios de más', () => {
        igual(agregarNota(['vieja'], '  comprar   pan \n'), ['comprar pan', 'vieja']);
    });

    await prueba('una nota vacía no se agrega', () => {
        igual(agregarNota(['vieja'], '   '), null);
        igual(agregarNota([], ''), null);
    });

    await prueba('una nota repetida sube al principio en vez de repetirse', () => {
        igual(agregarNota(['a', 'b', 'c'], 'c'), ['c', 'a', 'b']);
    });

    await prueba('con una más del máximo, se va la más vieja', () => {
        const llenas = Array.from({length: NOTAS.MAXIMO}, (_n, indice) => `nota ${indice}`);
        const nuevas = agregarNota(llenas, 'otra');
        igual(nuevas.length, NOTAS.MAXIMO);
        igual(nuevas[0], 'otra');
        igual(nuevas.includes(`nota ${NOTAS.MAXIMO - 1}`), false);
    });

    await prueba('una nota muy larga se corta (sin partir un emoji)', () => {
        const larga = '😀'.repeat(NOTAS.LARGO_MAXIMO + 20);
        igual(Array.from(prepararNota(larga)).length, NOTAS.LARGO_MAXIMO);
        igual(prepararNota(larga).endsWith('😀'), true);
    });

    await prueba('quitar una nota deja las demás en su orden', () => {
        igual(quitarNota(['a', 'b', 'c'], 'b'), ['a', 'c']);
        igual(quitarNota(['a'], 'z'), ['a']);
    });

    await prueba('lo que venga dañado de los ajustes se limpia', () => {
        igual(notasValidas(null), []);
        igual(notasValidas('hola'), []);
        igual(notasValidas(['a', 3, '', ' a ', null, 'b']), ['a', 'b']);
    });
});
