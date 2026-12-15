// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas del celular vinculado con KDE Connect (nucleo/dominio/telefono.js).
 */

import {ejecutar, prueba, igual} from '../utilidades.js';
import {
    avisoDeTelefono, contactosDeVcard, datosAvisoTelefono, elegirTelefono, mensajeDeKde, mismoTelefono, nombreDeNumero,
    textoBateria, textoRed,
} from '../../nucleo/dominio/telefono.js';

const celular = {id: 'abc', nombre: 'Mi celular', tipo: 'phone', alcanzable: true, bateria: 82, cargando: false, senal: 3, tipoRed: 'LTE'};

ejecutar('Celular (KDE Connect)', async () => {
    await prueba('avisa al llegar el celular, pero no si vuelve enseguida', () => {
        const telefono = elegirTelefono([celular]);
        igual(avisoDeTelefono(null, telefono), {tipo: 'conectado'});
        igual(avisoDeTelefono(null, telefono, {volvioEnseguida: true}), null);
        igual(avisoDeTelefono({...telefono, id: 'otro'}, telefono), {tipo: 'conectado'}, 'otro celular');
        igual(avisoDeTelefono(telefono, null), null);
        igual(avisoDeTelefono(telefono, {...telefono, senal: 1}), null, 'un cambio cualquiera no avisa');
        igual(datosAvisoTelefono(telefono, {tipo: 'conectado'}),
            {titulo: 'Mi celular', detalle: 'Conectado', bateria: 82, cargando: false, baja: false});
    });

    await prueba('batería baja: una vez al bajar del 20 % y otra del 10 %, sin cargar', () => {
        const con = bateria => ({...elegirTelefono([celular]), bateria});
        igual(avisoDeTelefono(con(21), con(20)), {tipo: 'bateria-baja', umbral: 20});
        igual(avisoDeTelefono(con(20), con(19)), null, 'ya avisó del 20');
        igual(avisoDeTelefono(con(11), con(10)), {tipo: 'bateria-baja', umbral: 10});
        igual(avisoDeTelefono(con(25), con(8)), {tipo: 'bateria-baja', umbral: 10}, 'saltó los dos: avisa del más bajo');
        igual(avisoDeTelefono({...con(21), cargando: true}, con(21)), null, 'al desenchufar no avisa');
        igual(avisoDeTelefono(con(21), {...con(19), cargando: true}), null, 'cargando no avisa');
        igual(avisoDeTelefono(con(null), con(15)), null, 'la batería que llega tarde no avisa');
        igual(datosAvisoTelefono(con(9), {tipo: 'bateria-baja'}).detalle, 'Batería baja');
    });

    await prueba('música del celular y conversaciones de SMS', () => {
        const mensaje = (conversacion, texto, numero, fecha, tipo = 1, leido = 0) =>
            [1, texto, [[numero]], fecha, tipo, leido, conversacion, 7, 1, []];
        const contactos = [{nombre: 'Ana', numeros: ['+57 300 123 4567']}];
        const telefono = elegirTelefono([{
            ...celular,
            musica: {titulo: ' Canción ', artista: 'Grupo', sonando: true},
            mensajes: [
                mensaje(1, 'Hola, ¿vienes?', '3001234567', 100),
                mensaje(2, 'Listo', '+1 555 0100', 300, 2, 1),
                mensaje(3, '', '999', 200),
                mensaje(4, 'viejo', '111', 50),
                'basura',
            ],
            contactos,
        }]);
        igual(telefono.musica, {titulo: 'Canción', artista: 'Grupo', sonando: true});
        igual(telefono.conversaciones, [
            {id: 2, contacto: '+1 555 0100', texto: 'Tú: Listo', fechaMs: 300, leida: true},
            {id: 3, contacto: '999', texto: 'Mensaje', fechaMs: 200, leida: false},
            {id: 1, contacto: 'Ana', texto: 'Hola, ¿vienes?', fechaMs: 100, leida: false},
        ], 'las 3 más nuevas, con el nombre si está en los contactos');
        igual(elegirTelefono([{...celular, musica: {titulo: ''}}]).musica, null);
        igual(mensajeDeKde([1, 'x']), null);
        igual(mismoTelefono(telefono, {...telefono, musica: {...telefono.musica, sonando: false}}), false);
    });

    await prueba('contactos de las tarjetas vCard', () => {
        const texto = 'BEGIN:VCARD\r\nVERSION:2.1\r\nFN:Juan\\, Pérez\r\nTEL;TYPE=cell:+57 300\r\n 765 4321\r\nEND:VCARD\r\n' +
            'BEGIN:VCARD\nFN:Sin número\nEND:VCARD\n';
        const contactos = contactosDeVcard(texto);
        igual(contactos, [{nombre: 'Juan, Pérez', numeros: ['+57 300765 4321']}]);
        igual(nombreDeNumero('3007654321', contactos), 'Juan, Pérez');
        igual(nombreDeNumero('12345', contactos), '12345', 'un número corto no se confunde');
        igual(nombreDeNumero('', contactos), 'Desconocido');
    });

    await prueba('elige el primer celular al alcance', () => {
        const tableta = {...celular, id: 't', tipo: 'tablet'};
        const lejos = {...celular, id: 'l', alcanzable: false};
        igual(elegirTelefono([tableta, lejos, celular]),
            {id: 'abc', nombre: 'Mi celular', bateria: 82, cargando: false, senal: 3, red: '4G', musica: null, conversaciones: []});
        igual(elegirTelefono([tableta, lejos]), null);
        igual(elegirTelefono([]), null);
        igual(elegirTelefono(null), null);
    });

    await prueba('lo que KDE Connect no sabe (-1, vacío) queda como desconocido', () => {
        const telefono = elegirTelefono([{...celular, bateria: -1, senal: -1, tipoRed: 'Unknown', nombre: ''}]);
        igual([telefono.bateria, telefono.senal, telefono.red, telefono.nombre], [null, null, null, 'Celular']);
        igual(elegirTelefono([{...celular, bateria: 140, senal: 9}]).bateria, 100);
        igual(elegirTelefono([{...celular, senal: 9}]).senal, 4);
    });

    await prueba('el tipo de red, en corto', () => {
        igual(textoRed('LTE'), '4G');
        igual(textoRed('HSPA'), '3G');
        igual(textoRed('edge'), '2G');
        igual(textoRed('5G'), '5G');
        igual(textoRed('WiMAX'), 'WiMAX');
        igual(textoRed(''), null);
    });

    await prueba('el texto de la batería', () => {
        igual(textoBateria({bateria: 82, cargando: false}), '82 %');
        igual(textoBateria({bateria: 82, cargando: true}), '82 % · Cargando');
        igual(textoBateria({bateria: null, cargando: false}), 'Batería desconocida');
    });

    await prueba('dos lecturas iguales no cuentan como cambio', () => {
        const a = elegirTelefono([celular]);
        igual(mismoTelefono(a, elegirTelefono([celular])), true);
        igual(mismoTelefono(a, elegirTelefono([{...celular, bateria: 81}])), false);
        igual(mismoTelefono(null, null), true);
        igual(mismoTelefono(a, null), false);
    });
});
