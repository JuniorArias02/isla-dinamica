// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas de la curva de los resortes (la parte pura del motor de movimiento).
 */

import {ejecutar, prueba, igual, verdadero} from '../utilidades.js';
import {curvaResorte} from '../../interfaz/ui/movimiento.js';
import {DURACION_MAXIMA_RESORTE_MS, RESORTES} from '../../interfaz/logica/constantes.js';

/** Puntos de una curva "linear(0, 0.1, ..., 1)". */
const puntos = curva => curva.slice('linear('.length, -1).split(', ').map(Number);

ejecutar('Movimiento', async () => {
    await prueba('toda curva empieza cerca de 0 y termina exactamente en 1', () => {
        for (const resorte of Object.values(RESORTES)) {
            const valores = puntos(curvaResorte(resorte).curva);
            verdadero(valores[0] < 0.1, `inicio ${valores[0]}`);
            igual(valores.at(-1), 1);
        }
    });

    await prueba('la apertura rebota (se pasa de 1) y el cierre casi no', () => {
        const apertura = Math.max(...puntos(curvaResorte(RESORTES.APERTURA_ANCHO).curva));
        const cierre = Math.max(...puntos(curvaResorte(RESORTES.CIERRE).curva));
        verdadero(apertura > 1.02, `apertura ${apertura}`);
        verdadero(cierre < apertura, `cierre ${cierre}`);
    });

    await prueba('la duración es razonable y nunca pasa del máximo', () => {
        for (const resorte of Object.values(RESORTES)) {
            const {duracionMs} = curvaResorte(resorte);
            verdadero(duracionMs > 150 && duracionMs <= DURACION_MAXIMA_RESORTE_MS, `duración ${duracionMs}`);
        }
    });

    await prueba('la misma curva se calcula una sola vez', () => {
        verdadero(curvaResorte(RESORTES.CAPSULA) === curvaResorte(RESORTES.CAPSULA), 'misma referencia');
    });
});
