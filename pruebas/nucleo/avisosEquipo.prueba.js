// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas de los avisos del equipo: memorias USB (nucleo/dominio/usb.js), internet y VPN
 * (nucleo/dominio/red.js) e impresora (nucleo/dominio/impresion.js), y cómo los muestra el
 * controlador.
 */

import {ejecutar, prueba, igual, verdadero} from '../utilidades.js';
import {ControladorIsla} from '../../nucleo/estado/controlador.js';
import {datosAvisoUsb, esAvisoUsbDeGnome, textoTamano} from '../../nucleo/dominio/usb.js';
import {cambiosDeRed, datosAvisoRed} from '../../nucleo/dominio/red.js';
import {datosAvisoImpresion, esAvisoImpresionDeGnome, leerTrabajoDeWindows, leerTrabajoImpresion} from '../../nucleo/dominio/impresion.js';
import {datosAvisoPantalla, pantallaNueva} from '../../nucleo/dominio/pantallas.js';
import {datosAvisoLluvia, minutosHastaLluvia} from '../../nucleo/dominio/clima.js';
import {DescansoVista} from '../../nucleo/dominio/descanso.js';

/** Un programador que solo avanza cuando la prueba lo dice. */
function programadorManual() {
    const pendientes = new Map();
    let siguiente = 1;
    return {
        programar(ms, funcion) {
            const id = siguiente++;
            pendientes.set(id, funcion);
            return id;
        },
        cancelar(id) {
            pendientes.delete(id);
        },
        monotonicoMs: () => 0,
        /** Cumple todo lo pendiente. */
        avanzar() {
            const funciones = [...pendientes.values()];
            pendientes.clear();
            funciones.forEach(funcion => funcion());
        },
        get cuantos() {
            return pendientes.size;
        },
    };
}

function crear() {
    const programador = programadorManual();
    const controlador = new ControladorIsla({mostrarVista: () => {}}, {programador});
    return {controlador, programador};
}

/** Argumentos de una señal de trabajo de CUPS. */
function senalCups(id, estado, paginas = 0, motivos = 'none') {
    return ['', 'ipp://localhost/printers/Oficina', 'Oficina', 3, 'none', true, id, estado, motivos, 'documento.pdf', paginas];
}

const EN_LINEA = {enLinea: true, propio: false, tipo: 'wifi', red: 'Casa', vpn: null};
const CAIDA = {enLinea: false, propio: false, tipo: null, red: null, vpn: null};

ejecutar('Avisos del equipo', async () => {
    await prueba('tamaños como GNOME', () => {
        igual(textoTamano(32_000_000_000), '32 GB');
        igual(textoTamano(1_500_000_000), '1,5 GB');
        igual(textoTamano(512_000_000), '512 MB');
        igual(textoTamano(null), '');
    });

    await prueba('USB: conectada con su tamaño y "Expulsar"; luego "Ya puedes sacarla"', () => {
        const conectada = datosAvisoUsb({tipo: 'conectada', id: 'u1', nombre: 'KINGSTON', tamanoBytes: 32e9, libreBytes: 12e9});
        igual([conectada.titulo, conectada.detalle, conectada.botones[0]?.texto], ['KINGSTON', '32 GB · 12 GB libres', 'Expulsar']);
        igual(datosAvisoUsb({tipo: 'expulsada', id: 'u1', nombre: 'KINGSTON'}).titulo, 'Ya puedes sacarla');
        igual(datosAvisoUsb({tipo: 'en-uso', id: 'u1'}).titulo, 'Está en uso');
        igual(datosAvisoUsb({tipo: 'conectada', id: 'u1'}).titulo, 'Memoria USB');
    });

    await prueba('USB: reconoce el aviso de GNOME "«X» conectado"', () => {
        verdadero(esAvisoUsbDeGnome({titulo: '«KINGSTON» conectado', cuerpo: 'Ya se puede usar el disco'}));
        verdadero(esAvisoUsbDeGnome({titulo: '“KINGSTON” connected', cuerpo: 'Disk can now be used'}));
        verdadero(!esAvisoUsbDeGnome({titulo: 'Juan conectado', cuerpo: 'hola'}));
    });

    await prueba('red: la primera lectura no avisa; luego caída, vuelta y VPN', () => {
        igual(cambiosDeRed(null, CAIDA), {seCayo: false, volvio: false, vpn: null});
        verdadero(cambiosDeRed(EN_LINEA, CAIDA).seCayo);
        verdadero(!cambiosDeRed(EN_LINEA, {...CAIDA, propio: true}).seCayo, 'si la apagó el usuario, no');
        verdadero(cambiosDeRed(CAIDA, EN_LINEA).volvio);
        igual(cambiosDeRed(EN_LINEA, {...EN_LINEA, vpn: 'Trabajo'}).vpn, {tipo: 'vpn-conectada', nombre: 'Trabajo'});
        igual(cambiosDeRed({...EN_LINEA, vpn: 'Trabajo'}, EN_LINEA).vpn, {tipo: 'vpn-desconectada', nombre: 'Trabajo'});
        igual(datosAvisoRed({tipo: 'volvio', por: 'cable'}).detalle, 'Por cable');
    });

    await prueba('red: "Sin internet" espera; si vuelve antes, no se dice nada', () => {
        const {controlador, programador} = crear();
        controlador.actualizarRed(EN_LINEA);
        controlador.actualizarRed(CAIDA);
        igual(controlador.alertaActual, null);
        igual(programador.cuantos, 1);
        controlador.actualizarRed(EN_LINEA);
        igual(programador.cuantos, 0);
        igual(controlador.alertaActual, null, 'ni "Sin internet" ni "Conectado"');
    });

    await prueba('red: si no vuelve, "Sin internet"; al volver, "Conectado"', () => {
        const {controlador, programador} = crear();
        controlador.actualizarRed(EN_LINEA);
        controlador.actualizarRed(CAIDA);
        programador.avanzar();
        igual(controlador.alertaActual?.datos.titulo, 'Sin internet');
        igual(controlador.alertaActual?.datos.detalle, 'Casa');
        controlador.descartarAlerta('red');
        controlador.actualizarRed(EN_LINEA);
        igual(controlador.alertaActual?.datos.titulo, 'Conectado');
    });

    await prueba('red: acabar una llamada no borra el "Sin internet" que espera; al cerrar la isla, sí', () => {
        const {controlador, programador} = crear();
        controlador.actualizarRed(EN_LINEA);
        controlador.actualizarRed(CAIDA);
        controlador.registrarLlamadaEntrante({clave: 'llamada-1', datos: {titulo: 'Ana'}});
        controlador.quitarLlamadaEntrante('llamada-1');
        igual(programador.cuantos, 1);
        controlador.destruir();
        igual(programador.cuantos, 0);
    });

    await prueba('red: apagar el Wi-Fi uno mismo no avisa', () => {
        const {controlador, programador} = crear();
        controlador.actualizarRed(EN_LINEA);
        controlador.actualizarRed({...CAIDA, propio: true});
        igual(programador.cuantos, 0);
        controlador.actualizarRed(EN_LINEA);
        igual(controlador.alertaActual, null);
    });

    await prueba('impresora: lee las señales de CUPS', () => {
        igual(leerTrabajoImpresion(senalCups(7, 5, 2)), {id: 7, estado: 'imprimiendo', impresora: 'Oficina', paginas: 2, final: false});
        igual(leerTrabajoImpresion(senalCups(7, 9)).estado, 'lista');
        igual(leerTrabajoImpresion(senalCups(7, 7, 0, 'job-canceled-by-user')).estado, 'cancelada');
        igual(leerTrabajoImpresion(senalCups(7, 8)).estado, 'fallo');
        igual(leerTrabajoImpresion(['', 'ipp://x', 'Oficina', 3, 'none', true]), null, 'un aviso de la impresora, no de un trabajo');
        igual(datosAvisoImpresion({id: 7, estado: 'imprimiendo', impresora: 'Oficina', paginas: 3}).detalle, '3 páginas · Oficina');
        verdadero(esAvisoImpresionDeGnome({titulo: 'Impresión completa'}));
        verdadero(esAvisoImpresionDeGnome({titulo: 'Imprimiendo'}));
        verdadero(!esAvisoImpresionDeGnome({titulo: 'Imprimiendo el informe'}));
    });

    await prueba('impresora: lee la cola de Windows', () => {
        const trabajo = (estado, extra = {}) => leerTrabajoDeWindows({id: 4, estado, impresora: 'POS-80', paginas: 1, ...extra});
        igual(trabajo(0x8).estado, 'en-cola', 'enviándose');
        igual(trabajo(0x10), {id: 4, estado: 'imprimiendo', impresora: 'POS-80', paginas: 1, final: false});
        igual(trabajo(0x10 | 0x40).estado, 'detenida', 'sin papel');
        igual(trabajo(0x80 | 0x4).estado, 'lista', 'impreso y saliendo de la cola');
        igual(trabajo(0x4).estado, 'cancelada', 'borrado a mano');
        igual(trabajo(0x4 | 0x2).estado, 'fallo');
        igual(trabajo(0x10, {quitado: true}).estado, 'lista', 'las de tickets salen de la cola sin marcar "impreso"');
        verdadero(trabajo(0x80).final);
        igual(leerTrabajoDeWindows({id: 0, estado: 0x10}), null);
    });

    await prueba('impresora: "Imprimiendo…", las páginas sin volver a salir, y "Listo" una sola vez', () => {
        const {controlador} = crear();
        controlador.actualizarImpresion(leerTrabajoImpresion(senalCups(3, 3)));
        igual(controlador.alertaActual?.datos.titulo, 'Imprimiendo…');
        const orden = controlador.alertaActual.orden;
        controlador.actualizarImpresion(leerTrabajoImpresion(senalCups(3, 5, 1)));
        igual(controlador.alertaActual.orden, orden, 'en cola → imprimiendo: el mismo aviso');
        igual(controlador.alertaActual.datos.detalle, '1 página · Oficina');
        controlador.actualizarImpresion(leerTrabajoImpresion(senalCups(3, 9, 2)));
        igual(controlador.alertaActual?.datos.titulo, 'Listo');
        controlador.descartarAlerta('impresion-3');
        controlador.actualizarImpresion(leerTrabajoImpresion(senalCups(3, 9, 2)));
        igual(controlador.alertaActual, null, 'el segundo aviso de final no se repite');
    });

    await prueba('pantallas: solo avisa la externa nueva, y marca el modo de ahora', () => {
        const portatil = {id: 'eDP-1', nombre: 'Integrada', integrada: true};
        const dell = {id: 'HDMI-1', nombre: 'Dell 27', integrada: false};
        igual(pantallaNueva(null, [portatil, dell]), null, 'al activar la isla, nada');
        igual(pantallaNueva([portatil], [portatil, dell]), dell);
        igual(pantallaNueva([portatil, dell], [portatil, dell]), null);
        const datos = datosAvisoPantalla(dell, 'duplicar', true);
        igual(datos.botones.map(boton => [boton.texto, boton.activo]), [['Extender', false], ['Duplicar', true]]);
        igual(datosAvisoPantalla(dell, null, false).botones, []);
    });

    await prueba('pantallas en el controlador: aviso al conectar y el modo se actualiza sin volver a salir', () => {
        const {controlador} = crear();
        const portatil = {id: 'eDP-1', nombre: 'Integrada', integrada: true};
        const dell = {id: 'HDMI-1', nombre: 'Dell 27', integrada: false};
        controlador.actualizarPantallas({pantallas: [portatil], modo: null, puedeCambiar: false});
        igual(controlador.alertaActual, null);
        controlador.actualizarPantallas({pantallas: [portatil, dell], modo: 'extender', puedeCambiar: true});
        igual([controlador.alertaActual?.tipo, controlador.alertaActual?.datos.titulo], ['pantalla', 'Dell 27']);
        const orden = controlador.alertaActual.orden;
        controlador.actualizarPantallas({pantallas: [portatil, dell], modo: 'duplicar', puedeCambiar: true});
        igual(controlador.alertaActual.orden, orden);
        igual(controlador.alertaActual.datos.botones.find(boton => boton.activo)?.id, 'duplicar');
    });

    await prueba('lluvia: cuándo empieza en la próxima hora (tramos de 15 min)', () => {
        const respuesta = lluvias => ({
            current: {time: '2026-12-10T14:00'},
            minutely_15: {
                time: ['2026-12-10T14:00', '2026-12-10T14:15', '2026-12-10T14:30', '2026-12-10T14:45', '2026-12-10T15:00', '2026-12-10T15:15'],
                precipitation: lluvias,
            },
        });
        igual(minutosHastaLluvia(respuesta([0, 0, 0, 0.4, 0.6, 1]), 0), 30, 'cae entre 14:30 y 14:45');
        igual(minutosHastaLluvia(respuesta([0, 0.02, 0.03, 0.04, 0, 0]), 0), null, 'la llovizna no cuenta');
        igual(minutosHastaLluvia(respuesta([0, 0, 0, 0.4, 0, 0]), 2), null, 'si ya llueve, no se avisa');
        igual(minutosHastaLluvia(respuesta([0, 0, 0, 0, 0, 0]), 0), null);
        igual(minutosHastaLluvia({current: {time: '2026-12-10T14:00'}}, 0), null, 'sin tramos (MET Norway), nada');
        igual(datosAvisoLluvia(30).detalle, 'En unos 30 min');
        igual(datosAvisoLluvia(0).detalle, 'En unos minutos');
    });

    await prueba('lluvia en el controlador: avisa una vez, solo con el ajuste', () => {
        const {controlador} = crear();
        controlador.actualizarClima({datos: {lluviaEn: 30}, avisarLluvia: false});
        igual(controlador.alertaActual, null);
        controlador.actualizarClima({datos: {lluviaEn: 30}, avisarLluvia: true});
        igual(controlador.alertaActual?.datos.titulo, 'Va a llover');
        controlador.descartarAlerta('lluvia');
        controlador.actualizarClima({datos: {lluviaEn: 15}, avisarLluvia: true});
        igual(controlador.alertaActual, null, 'al rato no se repite');
    });

    await prueba('descanso de la vista: cada 20 min de uso; si dejas el equipo, empieza de nuevo', () => {
        const programador = programadorManual();
        let avisos = 0;
        const descanso = new DescansoVista({programador, alAvisar: () => avisos++});
        descanso.iniciar();
        igual(programador.cuantos, 1);
        programador.avanzar();
        igual([avisos, programador.cuantos], [1, 1], 'avisa y vuelve a contar');
        descanso.establecerInactivo(true);
        igual(programador.cuantos, 0, 'sin usar el equipo, no cuenta');
        descanso.establecerInactivo(false);
        igual(programador.cuantos, 1);
        descanso.destruir();
        igual(programador.cuantos, 0);
    });

    await prueba('USB en el controlador: su aviso con la clave de la memoria', () => {
        const {controlador} = crear();
        controlador.avisarUsb({tipo: 'conectada', id: 'u9', nombre: 'SANDISK', tamanoBytes: 64e9, libreBytes: null});
        igual([controlador.alertaActual?.tipo, controlador.alertaActual?.clave, controlador.alertaActual?.datos.detalle],
            ['usb', 'usb-u9', '64 GB']);
    });
});
