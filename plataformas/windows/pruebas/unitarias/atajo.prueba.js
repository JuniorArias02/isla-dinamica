// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas del atajo de teclado (interfaz/logica/atajo.js): de la tecla pulsada en Ajustes a
 * lo que pide RegisterHotKey de Windows.
 */

import {ejecutar, prueba, igual} from '../utilidades.js';
import {atajoDeTecla, combinacionDeAtajo, textoDeAtajo} from '../../interfaz/logica/atajo.js';

const tecla = (code, modificadores = {}) => ({code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...modificadores});

ejecutar('Atajo de teclado', async () => {
    await prueba('Win + Alt + I se guarda en orden y se lee con espacios', () => {
        const texto = atajoDeTecla(tecla('KeyI', {metaKey: true, altKey: true}));
        igual(texto, 'Win+Alt+I');
        igual(textoDeAtajo(texto), 'Win + Alt + I');
    });

    await prueba('una letra sola, con Mayús o solo un modificador no sirven', () => {
        igual(atajoDeTecla(tecla('KeyI')), null);
        igual(atajoDeTecla(tecla('KeyI', {shiftKey: true})), null);
        igual(atajoDeTecla(tecla('AltLeft', {altKey: true})), null);
        igual(atajoDeTecla(tecla('Semicolon', {ctrlKey: true})), null);
    });

    await prueba('una tecla F puede ir sola', () => {
        igual(atajoDeTecla(tecla('F9')), 'F9');
        igual(atajoDeTecla(tecla('F13')), null);
    });

    await prueba('a Windows le llegan los MOD_* y la tecla virtual', () => {
        igual(JSON.stringify(combinacionDeAtajo('Win+Alt+I')), JSON.stringify({modificadores: 0x1 | 0x8, tecla: 0x49}));
        igual(JSON.stringify(combinacionDeAtajo('Ctrl+Mayús+5')), JSON.stringify({modificadores: 0x2 | 0x4, tecla: 0x35}));
        igual(JSON.stringify(combinacionDeAtajo('F9')), JSON.stringify({modificadores: 0, tecla: 0x78}));
        igual(JSON.stringify(combinacionDeAtajo('Ctrl+Espacio')), JSON.stringify({modificadores: 0x2, tecla: 0x20}));
    });

    await prueba('sin atajo o texto dañado → nada', () => {
        igual(combinacionDeAtajo(''), null);
        igual(combinacionDeAtajo('Hiper+I'), null);
        igual(combinacionDeAtajo(null), null);
        igual(textoDeAtajo(''), 'Ninguno');
    });
});
