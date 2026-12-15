// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas del historial del portapapeles (nucleo/dominio/portapapeles.js).
 */

import {ejecutar, prueba, igual, verdadero} from '../utilidades.js';
import {HistorialPortapapeles, textoTiempoRestante, vistaPreviaTexto} from '../../nucleo/dominio/portapapeles.js';

/** Programador y reloj de mentira: el tiempo avanza a mano. */
function relojDePrueba() {
    let ahora = 1_000_000;
    let pendientes = [];
    let siguiente = 1;
    return {
        ahora: () => ahora,
        programador: {
            programar: (ms, funcion) => {
                pendientes.push({id: siguiente, cuando: ahora + ms, funcion});
                return siguiente++;
            },
            cancelar: id => {
                pendientes = pendientes.filter(pendiente => pendiente.id !== id);
            },
            monotonicoMs: () => ahora,
        },
        avanzar(ms) {
            ahora += ms;
            const vencidos = pendientes.filter(pendiente => pendiente.cuando <= ahora);
            pendientes = pendientes.filter(pendiente => pendiente.cuando > ahora);
            vencidos.forEach(pendiente => pendiente.funcion());
        },
        get pendientes() {
            return pendientes.length;
        },
    };
}

function crear() {
    const reloj = relojDePrueba();
    const avisos = [];
    const historial = new HistorialPortapapeles({
        programador: reloj.programador,
        ahora: reloj.ahora,
        alCambiar: entradas => avisos.push(entradas),
    });
    return {reloj, avisos, historial};
}

const textos = historial => historial.entradas.map(entrada => entrada.texto ?? entrada.huella);

ejecutar('Portapapeles', async () => {
    await prueba('la copia más nueva va primero; con la 11.ª se va la más vieja', () => {
        const {historial, avisos} = crear();
        for (let i = 1; i <= 11; i++)
            historial.agregar({tipo: 'texto', texto: `copia ${i}`});
        igual(historial.entradas.length, 10);
        igual(textos(historial)[0], 'copia 11');
        igual(textos(historial)[9], 'copia 2');
        igual(avisos.length, 11);
    });

    await prueba('copiar lo mismo otra vez no lo repite: sube al principio', () => {
        const {historial} = crear();
        historial.agregar({tipo: 'texto', texto: 'hola'});
        historial.agregar({tipo: 'texto', texto: 'adiós'});
        historial.agregar({tipo: 'texto', texto: 'hola'});
        igual(textos(historial), ['hola', 'adiós']);
    });

    await prueba('texto vacío o enorme no se guarda', () => {
        const {historial} = crear();
        igual(historial.agregar({tipo: 'texto', texto: '   \n '}), false);
        igual(historial.agregar({tipo: 'texto', texto: 'x'.repeat(100001)}), false);
        igual(historial.agregar({tipo: 'otro'}), false);
        igual(historial.entradas.length, 0);
    });

    await prueba('una imagen se borra sola a los 30 minutos; el texto se queda', () => {
        const {historial, reloj} = crear();
        historial.agregar({tipo: 'texto', texto: 'nota'});
        historial.agregar({tipo: 'imagen', imagen: {}, huella: 'abc', ancho: 10, alto: 10});
        igual(textos(historial), ['abc', 'nota']);
        reloj.avanzar(29 * 60 * 1000);
        igual(historial.entradas.length, 2);
        reloj.avanzar(60 * 1000);
        igual(textos(historial), ['nota']);
        igual(reloj.pendientes, 0);
    });

    await prueba('la misma imagen dos veces es una sola (por su huella)', () => {
        const {historial} = crear();
        historial.agregar({tipo: 'imagen', imagen: {}, huella: 'abc'});
        historial.agregar({tipo: 'texto', texto: 'nota'});
        historial.agregar({tipo: 'imagen', imagen: {}, huella: 'abc'});
        igual(textos(historial), ['abc', 'nota']);
    });

    await prueba('volver a pegar sube la copia; borrar una o todas', () => {
        const {historial} = crear();
        historial.agregar({tipo: 'texto', texto: 'uno'});
        historial.agregar({tipo: 'texto', texto: 'dos'});
        const uno = historial.entradas[1];
        igual(historial.usar(uno.id).texto, 'uno');
        igual(textos(historial), ['uno', 'dos']);
        historial.quitar(uno.id);
        igual(textos(historial), ['dos']);
        historial.limpiar();
        igual(historial.entradas.length, 0);
        igual(historial.usar(uno.id), null);
    });

    await prueba('vista previa y tiempo que le queda a una imagen', () => {
        igual(vistaPreviaTexto('  hola\n\n  mundo  '), 'hola mundo');
        verdadero(vistaPreviaTexto('a'.repeat(500)).length === 160);
        igual(textoTiempoRestante(1_000_000 + 25 * 60000 - 1, 1_000_000), '25 min');
        igual(textoTiempoRestante(1_000_000, 1_000_000), '1 min');
    });
});
