// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas de los modelos de AirPods y Beats (nucleo/dominio/airpods.js).
 */

import {ejecutar, prueba, igual} from '../utilidades.js';
import {
    FORMAS, MODOS, PIEZA_DESCONECTADA, cambiosDeConexion, combinarBaterias, leerAnuncioProximidad, nivelMostrado,
    modeloDesdeIdHardware, modeloDesdeModalias, modeloDesdeProducto, modeloVisible,
} from '../../nucleo/dominio/airpods.js';

ejecutar('Modelos de AirPods', async () => {
    await prueba('cada generación de AirPods se reconoce por su número', () => {
        igual(modeloDesdeModalias('bluetooth:v004Cp2002d0001').nombre, 'AirPods 1');
        igual(modeloDesdeModalias('bluetooth:v004Cp200Fd0001').nombre, 'AirPods 2');
        igual(modeloDesdeModalias('bluetooth:v004Cp2013d0001').nombre, 'AirPods 3');
        igual(modeloDesdeModalias('bluetooth:v004Cp2019d0001').nombre, 'AirPods 4');
        igual(modeloDesdeModalias('bluetooth:v004Cp201Bd4C0F').nombre, 'AirPods 4 con cancelación');
        igual(modeloDesdeModalias('bluetooth:v004Cp200Ed0001').nombre, 'AirPods Pro');
        igual(modeloDesdeModalias('bluetooth:v004Cp2014dA179').nombre, 'AirPods Pro 2');
        igual(modeloDesdeModalias('bluetooth:v004Cp2024d0001').nombre, 'AirPods Pro 2');
        igual(modeloDesdeModalias('bluetooth:v004Cp2027d0001').nombre, 'AirPods Pro 3');
        igual(modeloDesdeModalias('bluetooth:v004Cp200Ad0001').nombre, 'AirPods Max');
    });

    await prueba('mayúsculas o minúsculas en el número dan igual', () => {
        igual(modeloDesdeModalias('bluetooth:v004cp200fd0001').nombre, 'AirPods 2');
    });

    await prueba('lo que no es de Apple, o no se conoce, no tiene modelo', () => {
        igual(modeloDesdeModalias('bluetooth:v05ACp024Fd0138'), null);
        igual(modeloDesdeModalias('bluetooth:v004Cp9999d0001'), null);
        igual(modeloDesdeModalias(''), null);
        igual(modeloDesdeModalias(undefined), null);
        igual(modeloDesdeProducto(0x0075, 0x2014), null);
    });

    await prueba('en Windows se lee del id de hardware', () => {
        igual(modeloDesdeIdHardware('BTHENUM\\{0000110b-0000-1000-8000-00805f9b34fb}_VID&0001004c_PID&2013').nombre, 'AirPods 3');
        igual(modeloDesdeIdHardware('BTHENUM\\{0000110b-0000-1000-8000-00805f9b34fb}_LOCALMFG&0002'), null);
        igual(modeloDesdeIdHardware('BTHENUM\\{…}_VID&0001054c_PID&0ce6'), null);
    });

    await prueba('cada modelo sabe qué modos de ruido tiene', () => {
        igual(modeloDesdeProducto(0x004C, 0x2002).modosRuido, []);
        igual(modeloDesdeProducto(0x004C, 0x2013).modosRuido, []);
        igual(modeloDesdeProducto(0x004C, 0x200E).modosRuido, [MODOS.CANCELACION, MODOS.NORMAL, MODOS.TRANSPARENCIA]);
        igual(modeloDesdeProducto(0x004C, 0x2014).modosRuido.includes(MODOS.ADAPTATIVO), true);
        igual(modeloDesdeProducto(0x004C, 0x201B).modosRuido.includes(MODOS.ADAPTATIVO), true);
    });

    await prueba('los de diadema no tienen estuche y tienen su forma', () => {
        const max = modeloDesdeProducto(0x004C, 0x201F);
        igual(max.forma, FORMAS.MAX);
        igual(max.estuche, false);
        igual(modeloDesdeProducto(0x004C, 0x2013).forma, FORMAS.AIRPODS);
        igual(modeloDesdeProducto(0x004C, 0x2027).forma, FORMAS.PRO);
    });

    await prueba('el modelo no se repite si el nombre ya lo dice', () => {
        const pro2 = modeloDesdeProducto(0x004C, 0x2014);
        igual(modeloVisible('AirPods Pro 2', pro2), null);
        igual(modeloVisible('AirPods Pro', pro2), 'AirPods Pro 2');
        igual(modeloVisible('Audífonos de Ana', pro2), 'AirPods Pro 2');
        igual(modeloVisible('Audífonos de Ana', null), null);
        igual(modeloVisible('AirPods de Sofi', modeloDesdeProducto(0x004C, 0x2002)), 'AirPods 1');
    });

    await prueba('el anuncio BLE da el modelo y la batería de cada pieza', () => {
        // AirPods Pro 2: izquierdo 80 %, derecho 70 % (izquierdo en el nibble alto), estuche 50 % cargando.
        const pro2 = leerAnuncioProximidad([0x07, 0x19, 0x01, 0x14, 0x20, 0x00, 0x87, 0x45, 0x00]);
        igual(pro2.modelo.nombre, 'AirPods Pro 2');
        igual(pro2.izquierdo, {nivel: 80, cargando: false});
        igual(pro2.derecho, {nivel: 70, cargando: false});
        igual(pro2.estuche, {nivel: 50, cargando: true});
        igual(pro2.unico, undefined);
        // Con el bit 0x20 el orden se invierte; 15 = esa pieza no está.
        const tres = leerAnuncioProximidad([0x07, 0x19, 0x01, 0x13, 0x20, 0x20, 0xF9, 0x1F]);
        igual(tres.modelo.nombre, 'AirPods 3');
        igual(tres.izquierdo, {nivel: 90, cargando: true});
        igual(tres.derecho, PIEZA_DESCONECTADA);
        igual(tres.estuche, PIEZA_DESCONECTADA);
    });

    await prueba('los AirPods Max dan una sola batería y lo que no es un anuncio se ignora', () => {
        const max = leerAnuncioProximidad([0x07, 0x19, 0x01, 0x1F, 0x20, 0x00, 0xF6, 0x1F]);
        igual(max.modelo.nombre, 'AirPods Max');
        igual(max.unico, {nivel: 60, cargando: true});
        igual(max.izquierdo, undefined);
        igual(max.estuche, undefined);
        igual(leerAnuncioProximidad([0x10, 0x05, 0x01]), null);
        igual(leerAnuncioProximidad(null), null);
    });

    await prueba('un auricular que se apaga se queda con su último nivel, sin conexión', () => {
        const juntos = combinarBaterias(null, {izquierdo: {nivel: 80, cargando: false}, derecho: {nivel: 10, cargando: false}});
        const soloIzquierdo = combinarBaterias(juntos, {izquierdo: {nivel: 70, cargando: false}, derecho: PIEZA_DESCONECTADA});
        igual(soloIzquierdo.izquierdo, {nivel: 70, cargando: false, conectada: true});
        igual(soloIzquierdo.derecho, {nivel: 10, cargando: false, conectada: false});
        igual(soloIzquierdo.estuche, null);
        // Lo que el aviso no menciona no cambia.
        igual(combinarBaterias(soloIzquierdo, {estuche: {nivel: 40, cargando: true}}).derecho, soloIzquierdo.derecho);
    });

    await prueba('uno que nunca contestó sale sin conexión y sin nivel; al volver, conectado', () => {
        const sinDerecho = combinarBaterias(null, {izquierdo: {nivel: 60, cargando: false}, derecho: PIEZA_DESCONECTADA});
        igual(sinDerecho.derecho, {nivel: null, cargando: false, conectada: false});
        igual(combinarBaterias(sinDerecho, {derecho: {nivel: 5, cargando: true}}).derecho, {nivel: 5, cargando: true, conectada: true});
    });

    await prueba('el porcentaje de la burbuja no cuenta al que está sin conexión', () => {
        const airpods = combinarBaterias(null, {izquierdo: {nivel: 70, cargando: false}, derecho: {nivel: 0, cargando: false}});
        igual(nivelMostrado({airpods}), 0);
        const sinDerecho = combinarBaterias(airpods, {derecho: PIEZA_DESCONECTADA});
        igual(nivelMostrado({airpods: sinDerecho}), 70);
        igual(nivelMostrado({airpods: combinarBaterias(sinDerecho, {izquierdo: PIEZA_DESCONECTADA}), bateria: 55}), 55);
        igual(nivelMostrado({bateria: null}), null);
    });

    await prueba('el registro dice qué pieza cambió de estado, no cada porcentaje', () => {
        const antes = combinarBaterias(null, {izquierdo: {nivel: 70, cargando: false}, derecho: {nivel: 20, cargando: false}});
        igual(cambiosDeConexion(antes, combinarBaterias(antes, {izquierdo: {nivel: 60, cargando: false}})), []);
        igual(cambiosDeConexion(antes, combinarBaterias(antes, {derecho: PIEZA_DESCONECTADA, estuche: {nivel: 50, cargando: true}})),
            ['derecho sin conexión', 'estuche cargando']);
    });
});
