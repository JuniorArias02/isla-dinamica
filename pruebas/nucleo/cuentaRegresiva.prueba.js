// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas de las cuentas regresivas (nucleo/dominio/cuentaRegresiva.js).
 */

import {ejecutar, prueba, igual} from '../utilidades.js';
import {
    agregarCuentaRegresiva, proximaCuentaRegresiva, quitarCuentaRegresiva, textoCuentaRegresiva,
} from '../../nucleo/dominio/cuentaRegresiva.js';
import {CUENTA_REGRESIVA} from '../../nucleo/constantes.js';

const AHORA = new Date(2026, 11, 13, 22, 30);
const evento = (titulo, anio, mes, dia, hora = 9) => ({titulo, inicioMs: new Date(anio, mes, dia, hora).getTime()});

ejecutar('Cuentas regresivas', async () => {
    await prueba('se guarda como día y título', () => {
        igual(agregarCuentaRegresiva([], evento('  Navidad  ', 2026, 11, 25), AHORA), ['2026-12-25|Navidad']);
    });

    await prueba('faltan los días hasta ese día, sin importar la hora', () => {
        const lista = agregarCuentaRegresiva([], evento('Navidad', 2026, 11, 25, 0), AHORA);
        igual(proximaCuentaRegresiva(lista, AHORA), {linea: '2026-12-25|Navidad', titulo: 'Navidad', dias: 12, texto: 'Faltan 12 días'});
    });

    await prueba('hoy y mañana se dicen así', () => {
        igual(textoCuentaRegresiva(0), 'Hoy');
        igual(textoCuentaRegresiva(1), 'Mañana');
        igual(textoCuentaRegresiva(2), 'Faltan 2 días');
        igual(proximaCuentaRegresiva(['2026-12-13|Cita'], AHORA).texto, 'Hoy');
    });

    await prueba('se ve la más cercana y las pasadas se olvidan', () => {
        const lista = ['2027-01-06|Reyes', '2026-12-01|Pasada', '2026-12-25|Navidad'];
        igual(proximaCuentaRegresiva(lista, AHORA).titulo, 'Navidad');
        igual(agregarCuentaRegresiva(lista, evento('Fin de año', 2026, 11, 31), AHORA),
            ['2026-12-25|Navidad', '2026-12-31|Fin de año', '2027-01-06|Reyes']);
    });

    await prueba('no se repite', () => {
        igual(agregarCuentaRegresiva(['2026-12-25|Navidad'], evento('Navidad', 2026, 11, 25), AHORA), ['2026-12-25|Navidad']);
    });

    await prueba('con más del máximo, se quedan las más cercanas', () => {
        const lista = Array.from({length: CUENTA_REGRESIVA.MAXIMO}, (_c, indice) => `2027-02-${String(indice + 10)}|Lejana ${indice}`);
        const nuevas = agregarCuentaRegresiva(lista, evento('Cerca', 2026, 11, 20), AHORA);
        igual(nuevas.length, CUENTA_REGRESIVA.MAXIMO);
        igual(nuevas[0], '2026-12-20|Cerca');
        igual(nuevas.includes(`2027-02-${CUENTA_REGRESIVA.MAXIMO + 9}|Lejana ${CUENTA_REGRESIVA.MAXIMO - 1}`), false);
    });

    await prueba('quitar una deja las demás', () => {
        igual(quitarCuentaRegresiva(['2026-12-25|Navidad', '2027-01-06|Reyes'], '2026-12-25|Navidad', AHORA), ['2027-01-06|Reyes']);
    });

    await prueba('lo dañado se ignora', () => {
        igual(proximaCuentaRegresiva(['basura', '2026-02-31|Mal', '2026-12-20|', 7, null], AHORA), null);
        igual(proximaCuentaRegresiva(null, AHORA), null);
        igual(proximaCuentaRegresiva(['2026-12-20|A|B'], AHORA).titulo, 'A|B');
    });
});
