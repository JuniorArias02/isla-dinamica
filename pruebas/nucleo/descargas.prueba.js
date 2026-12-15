// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas de las descargas del navegador (nucleo/dominio/descargas.js).
 */

import {ejecutar, prueba, igual} from '../utilidades.js';
import {SeguidorDescargas, nombreFinal, textoDescarga} from '../../nucleo/dominio/descargas.js';
import {DESCARGAS} from '../../nucleo/constantes.js';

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
    const terminadas = [];
    const seguidor = new SeguidorDescargas({
        programador: reloj.programador,
        ahora: reloj.ahora,
        alCambiar: activas => avisos.push(activas.map(({nombre}) => nombre)),
        alTerminar: nombre => terminadas.push(nombre),
    });
    return {reloj, avisos, terminadas, seguidor};
}

ejecutar('Descargas', async () => {
    await prueba('reconoce los temporales de cada navegador', () => {
        igual(nombreFinal('foto.jpg.crdownload'), 'foto.jpg');
        igual(nombreFinal('video.mp4.part'), 'video.mp4');
        igual(nombreFinal('Unconfirmed 123456.crdownload'), '');
        igual(nombreFinal('informe.PDF.Partial'), 'informe.PDF');
        igual(nombreFinal('foto.jpg'), null);
        igual(nombreFinal('.part'), null);
        igual(nombreFinal('notas.txt'), null);
    });

    await prueba('Chrome: empieza sin nombre, lo recibe y termina al renombrar', () => {
        const {seguidor, avisos, terminadas} = crear();
        seguidor.creado('Unconfirmed 42.crdownload');
        seguidor.renombrado('Unconfirmed 42.crdownload', 'foto.jpg.crdownload');
        seguidor.cambiado('foto.jpg.crdownload');
        seguidor.renombrado('foto.jpg.crdownload', 'foto.jpg');
        igual(avisos, [['Descarga'], ['foto.jpg'], []]);
        igual(terminadas, ['foto.jpg']);
    });

    await prueba('Firefox: el archivo vacío de al lado no cuenta como descarga', () => {
        const {seguidor, avisos, terminadas} = crear();
        seguidor.creado('video.mp4');
        seguidor.creado('video.mp4.part');
        seguidor.renombrado('video.mp4.part', 'video.mp4');
        igual(avisos, [['video.mp4'], []]);
        igual(terminadas, ['video.mp4']);
    });

    await prueba('cancelar (borrar el temporal) la quita sin avisar que terminó', () => {
        const {seguidor, avisos, terminadas} = crear();
        seguidor.creado('a.zip.crdownload');
        seguidor.borrado('a.zip.crdownload');
        igual(avisos, [['a.zip'], []]);
        igual(terminadas, []);
    });

    await prueba('una descarga quieta mucho rato deja de mostrarse', () => {
        const {seguidor, avisos, reloj} = crear();
        seguidor.creado('a.zip.part');
        reloj.avanzar(DESCARGAS.SIN_CAMBIOS_MS - 1000);
        seguidor.cambiado('a.zip.part');
        reloj.avanzar(2000);
        igual(seguidor.activas.length, 1, 'cambió hace poco: sigue');
        reloj.avanzar(DESCARGAS.SIN_CAMBIOS_MS);
        igual(seguidor.activas.length, 0);
        igual(avisos.at(-1), []);
        igual(reloj.pendientes, 0, 'sin temporizadores colgando');
    });

    await prueba('el progreso del navegador solo vale con una descarga', () => {
        const {seguidor} = crear();
        seguidor.creado('a.zip.part');
        seguidor.establecerProgreso(0.4);
        igual(seguidor.activas[0].progreso, 0.4);
        seguidor.creado('b.zip.part');
        igual(seguidor.activas.map(({progreso}) => progreso), [null, null]);
        seguidor.establecerProgreso(7);
        seguidor.borrado('b.zip.part');
        igual(seguidor.activas[0].progreso, 1);
    });

    await prueba('del tamaño del temporal sale lo bajado y la velocidad', () => {
        const {seguidor, reloj} = crear();
        seguidor.creado('Unconfirmed 7.crdownload');
        seguidor.tamano('Unconfirmed 7.crdownload', 1_000_000);
        igual(seguidor.activas[0].bytes, 1_000_000);
        igual(seguidor.activas[0].velocidad, null, 'con una sola medida no hay velocidad');
        reloj.avanzar(1000);
        seguidor.tamano('Unconfirmed 7.crdownload', 3_000_000);
        igual(seguidor.activas[0].velocidad, 2_000_000);
        // Al saber su nombre, sigue con lo que llevaba.
        seguidor.renombrado('Unconfirmed 7.crdownload', 'video.mp4.crdownload');
        igual(seguidor.activas[0].bytes, 3_000_000);
        reloj.avanzar(500);
        seguidor.tamano('video.mp4.crdownload', 3_500_000);
        igual(seguidor.activas[0].velocidad, 2_000_000, 'medio segundo es poco: no se mide aún');
        reloj.avanzar(500);
        seguidor.tamano('video.mp4.crdownload', 4_000_000);
        igual(seguidor.activas[0].velocidad, 2_000_000 + (1_000_000 - 2_000_000) * DESCARGAS.SUAVIZADO_VELOCIDAD);
        seguidor.tamano('notas.txt', 5);
        igual(seguidor.activas.length, 1, 'un archivo normal no cuenta');
    });

    await prueba('el texto de una descarga dice lo que se sabe', () => {
        igual(textoDescarga({progreso: 0.456, bytes: 13_002_342, velocidad: 3_250_000}), '45 % · 12,4 MB · 3,1 MB/s');
        igual(textoDescarga({bytes: 2048}), '2,0 KB');
        igual(textoDescarga({}), 'Descargando…');
    });

    await prueba('renombrar un archivo normal no es una descarga', () => {
        const {seguidor, avisos, terminadas} = crear();
        seguidor.renombrado('a.txt', 'b.txt');
        igual(avisos, []);
        igual(terminadas, []);
    });

    await prueba('limpiar (al apagar el ajuste) las quita y avisa', () => {
        const {seguidor, avisos, reloj} = crear();
        seguidor.creado('a.zip.part');
        seguidor.limpiar();
        igual(avisos.at(-1), []);
        igual(reloj.pendientes, 0);
    });

    await prueba('destruir no deja temporizadores', () => {
        const {seguidor, reloj} = crear();
        seguidor.creado('a.zip.part');
        seguidor.destruir();
        igual(reloj.pendientes, 0);
    });
});
