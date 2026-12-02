// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas de la física de los resortes (nucleo/presentacion/resortes.js).
 */

import {ejecutar, prueba, igual, verdadero} from '../utilidades.js';
import {duracionResorte, muestrasResorte, posicionResorte} from '../../nucleo/presentacion/resortes.js';
import {DURACION_MAXIMA_RESORTE_MS, RESORTES} from '../../nucleo/constantes.js';

ejecutar('Resortes', async () => {
    await prueba('empieza en 0 y termina en 1', () => {
        for (const resorte of Object.values(RESORTES)) {
            igual(posicionResorte(resorte, 0), 0);
            const {puntos} = muestrasResorte(resorte, 30);
            igual(puntos.length, 31);
            igual(puntos.at(-1), 1);
            verdadero(Math.abs(puntos.at(-2) - 1) < 0.02, `casi quieto al final: ${puntos.at(-2)}`);
        }
    });

    await prueba('la apertura rebota (se pasa de 1) más que el cierre', () => {
        const maximo = resorte => Math.max(...muestrasResorte(resorte, 60).puntos);
        verdadero(maximo(RESORTES.APERTURA_ANCHO) > 1.02, 'la apertura se pasa');
        verdadero(maximo(RESORTES.CIERRE) < maximo(RESORTES.APERTURA_ANCHO), 'el cierre rebota menos');
    });

    await prueba('la duración es razonable y nunca pasa del máximo', () => {
        for (const resorte of Object.values(RESORTES)) {
            const duracion = duracionResorte(resorte);
            verdadero(duracion > 150 && duracion <= DURACION_MAXIMA_RESORTE_MS, `duración ${duracion}`);
        }
    });
});
