// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas de los estilos de Windows: clases y colores de cada estilo. (El color de la portada
 * y el tinte son del núcleo: pruebas/nucleo/tinte.prueba.js.)
 */

import {ejecutar, prueba, igual, verdadero} from '../utilidades.js';
import {ESTILOS_ISLA} from '../../interfaz/logica/ajustes.js';
import {coloresDeEstilo, definicionDe} from '../../interfaz/ui/estilos/estilos.js';

const ROJO = {r: 220, g: 30, b: 40};

ejecutar('Estilos y tinte', async () => {
    await prueba('cada estilo tiene su clase y un estilo desconocido cae en el clásico', () => {
        igual(definicionDe(ESTILOS_ISLA.CRISTAL).clase, 'isla-estilo-cristal');
        igual(definicionDe('inventado').clase, 'isla-estilo-clasico');
    });

    await prueba('el clásico no se tiñe, el vidrio sí; los dos usan el acento', () => {
        const clasico = coloresDeEstilo(ESTILOS_ISLA.CLASICO, ROJO);
        const cristal = coloresDeEstilo(ESTILOS_ISLA.CRISTAL, ROJO);
        igual(clasico.tinteArriba, 'rgba(0, 0, 0, 0)');
        verdadero(cristal.tinteArriba !== 'rgba(0, 0, 0, 0)', 'el vidrio debe teñirse');
        verdadero(clasico.acento && cristal.acento, 'ambos con acento');
    });

    await prueba('sin portada no hay tinte ni acento', () => {
        const colores = coloresDeEstilo(ESTILOS_ISLA.CRISTAL, null);
        igual(colores.tinteAbajo, 'rgba(0, 0, 0, 0)');
        igual(colores.acento, null);
    });

});
