// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas de la bandeja de archivos (nucleo/dominio/bandeja.js).
 */

import {ejecutar, prueba, igual, verdadero} from '../utilidades.js';
import {BandejaArchivos, nombreDeGrupo, nombreDeTextoCopiado, textoCantidad} from '../../nucleo/dominio/bandeja.js';
import {BANDEJA} from '../../nucleo/constantes.js';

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
    const bandeja = new BandejaArchivos({
        programador: reloj.programador,
        ahora: reloj.ahora,
        alCambiar: entradas => avisos.push(entradas),
    });
    return {reloj, avisos, bandeja};
}

const archivo = nombre => ({ruta: `file:///tmp/${nombre}`, nombre});
const nombres = bandeja => bandeja.entradas.map(entrada => nombreDeGrupo(entrada.archivos));

ejecutar('Bandeja de archivos', async () => {
    await prueba('cada vez que sueltas es un grupo; el más nuevo va primero', () => {
        const {bandeja, avisos} = crear();
        bandeja.agregar([archivo('a.pdf')]);
        bandeja.agregar([archivo('b.png'), archivo('c.png')]);
        igual(nombres(bandeja), ['b.png y 1 más', 'a.pdf']);
        igual(avisos.length, 2);
    });

    await prueba('con el grupo 11.º se va el más viejo', () => {
        const {bandeja} = crear();
        for (let i = 1; i <= BANDEJA.MAXIMO + 1; i++)
            bandeja.agregar([archivo(`${i}.txt`)]);
        igual(bandeja.entradas.length, BANDEJA.MAXIMO);
        igual(nombres(bandeja)[0], '11.txt');
        verdadero(!nombres(bandeja).includes('1.txt'));
    });

    await prueba('soltar otra vez lo mismo no lo repite: sube arriba con la hora renovada', () => {
        const {bandeja, reloj} = crear();
        bandeja.agregar([archivo('a.pdf')]);
        bandeja.agregar([archivo('b.pdf')]);
        reloj.avanzar(10 * 60 * 1000);
        bandeja.agregar([archivo('a.pdf')]);
        igual(nombres(bandeja), ['a.pdf', 'b.pdf']);
        igual(bandeja.entradas[0].venceMs, reloj.ahora() + BANDEJA.DURACION_MS);
    });

    await prueba('rutas vacías o repetidas no cuentan; sin nada no se guarda', () => {
        const {bandeja, avisos} = crear();
        igual(bandeja.agregar([]), null);
        igual(bandeja.agregar([{ruta: '', nombre: 'x'}]), null);
        igual(avisos.length, 0);
        const grupo = bandeja.agregar([archivo('a.pdf'), archivo('a.pdf'), {ruta: '', nombre: 'y'}]);
        igual(grupo.archivos.length, 1);
    });

    await prueba('cada grupo se quita solo a la hora', () => {
        const {bandeja, reloj} = crear();
        bandeja.agregar([archivo('a.pdf')]);
        reloj.avanzar(30 * 60 * 1000);
        bandeja.agregar([archivo('b.pdf')]);
        reloj.avanzar(30 * 60 * 1000);
        igual(nombres(bandeja), ['b.pdf']);
        reloj.avanzar(30 * 60 * 1000);
        igual(bandeja.entradas.length, 0);
        igual(reloj.pendientes, 0);
    });

    await prueba('quitar, limpiar y destruir', () => {
        const {bandeja, reloj} = crear();
        const a = bandeja.agregar([archivo('a.pdf')]);
        bandeja.agregar([archivo('b.pdf')]);
        bandeja.quitar(a.id);
        igual(nombres(bandeja), ['b.pdf']);
        igual(bandeja.obtener(a.id), null);
        bandeja.limpiar();
        igual(bandeja.entradas.length, 0);
        bandeja.agregar([archivo('c.pdf')]);
        bandeja.destruir();
        igual(bandeja.entradas.length, 0);
        igual(reloj.pendientes, 0);
    });

    await prueba('textos: cuántos archivos o carpetas', () => {
        igual(textoCantidad([{}]), '1 archivo');
        igual(textoCantidad([{}, {}]), '2 archivos');
        igual(textoCantidad([{carpeta: true}]), '1 carpeta');
        igual(textoCantidad([{carpeta: true}, {carpeta: true}]), '2 carpetas');
        igual(textoCantidad([{carpeta: true}, {}]), '2 elementos');
        igual(nombreDeGrupo([{nombre: 'a'}, {nombre: 'b'}, {nombre: 'c'}]), 'a y 2 más');
    });
    await prueba('un texto copiado se guarda con sus primeras palabras como nombre', () => {
        igual(nombreDeTextoCopiado('Reunión el lunes'), 'Reunión el lunes.txt');
        igual(nombreDeTextoCopiado('a/b: c?\n\nd'), 'a b c d.txt');
        igual(nombreDeTextoCopiado('   '), 'Texto copiado.txt');
        igual(nombreDeTextoCopiado('...oculto'), 'oculto.txt');
        const largo = nombreDeTextoCopiado('palabra '.repeat(20));
        verdadero(largo.length <= BANDEJA.LARGO_NOMBRE_TEXTO + 4 && !largo.includes(' .txt'), largo);
    });
});
