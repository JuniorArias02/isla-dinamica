// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas de lo nuevo de Windows que se pasó de Ubuntu: memorias USB, impresora, guardar lo
 * copiado, el celular (KDE Connect), el volumen de cada app y el widget de música. Sin Tauri,
 * el puente funciona en modo demostración: `simular()` hace llegar eventos y
 * `simularComando()` responde a los comandos.
 */

import {ejecutar, prueba, igual, verdadero, esperar} from '../utilidades.js';
import {simular, simularComando} from '../../interfaz/servicios/puente.js';

// En Node no hay localStorage: uno en memoria (los ajustes lo leen al cargar).
const guardado = new Map();
globalThis.localStorage = {
    getItem: clave => guardado.get(clave) ?? null,
    setItem: (clave, valor) => guardado.set(clave, String(valor)),
    removeItem: clave => guardado.delete(clave),
};

const {MonitorUsb} = await import('../../interfaz/servicios/usb.js');
const {MonitorImpresion} = await import('../../interfaz/servicios/impresion.js');
const {GuardadorCopiado} = await import('../../interfaz/servicios/guardarCopiado.js');
const {ServicioTelefono} = await import('../../interfaz/servicios/telefono.js');
const {ServicioControles} = await import('../../interfaz/servicios/controles.js');
const {EnlaceWidgetMusica} = await import('../../interfaz/servicios/enlaceWidgetMusica.js');
const {ReceptorArchivos} = await import('../../interfaz/servicios/bandeja.js');
const {AJUSTES, guardarAjuste} = await import('../../interfaz/logica/ajustes.js');

/** Anota cada vez que se llama a un comando simulado. */
function anotar(comando, respuesta = null) {
    const llamadas = [];
    simularComando(comando, argumentos => {
        llamadas.push(argumentos);
        return typeof respuesta === 'function' ? respuesta(argumentos) : respuesta;
    });
    return llamadas;
}

ejecutar('Lo nuevo de Windows (equipo)', async () => {
    await prueba('USB: conectada llega al núcleo y "Expulsar" da su resultado con el nombre', async () => {
        const avisos = [];
        const quitadas = [];
        const usb = new MonitorUsb({alAvisar: evento => avisos.push(evento), alQuitar: id => quitadas.push(id)});
        await usb.iniciar();
        simular('usb', {tipo: 'conectada', id: 'E:\\', nombre: 'MEMORIA', tamanoBytes: 64e9, libreBytes: 1e9});
        igual(avisos[0], {tipo: 'conectada', id: 'E:\\', nombre: 'MEMORIA', tamanoBytes: 64e9, libreBytes: 1e9});
        anotar('usb_expulsar', 'en-uso');
        await usb.expulsar('E:\\');
        igual(avisos[1], {tipo: 'en-uso', id: 'E:\\', nombre: 'MEMORIA'});
        simular('usb', {tipo: 'quitada', id: 'E:\\'});
        igual(quitadas, ['E:\\']);
        usb.destruir();
        simular('usb', {tipo: 'conectada', id: 'F:\\', nombre: 'OTRA'});
        igual(avisos.length, 2, 'apagado ya no avisa');
    });

    await prueba('USB: si Windows no contesta, "no se pudo"', async () => {
        const avisos = [];
        const usb = new MonitorUsb({alAvisar: evento => avisos.push(evento), alQuitar: () => {}});
        anotar('usb_expulsar', null);
        await usb.expulsar('G:\\');
        igual(avisos[0].tipo, 'fallo');
        usb.destruir();
    });

    await prueba('impresora: la cola de Windows se traduce con el núcleo', async () => {
        const trabajos = [];
        const impresion = new MonitorImpresion(trabajo => trabajos.push(trabajo));
        await impresion.iniciar();
        simular('impresion', {id: 3, estado: 0x10, impresora: 'POS-58', paginas: 1, quitado: false});
        simular('impresion', {id: 3, estado: 0x10, impresora: 'POS-58', paginas: 1, quitado: true});
        simular('impresion', {id: 0, estado: 0x10});
        igual(trabajos.map(trabajo => trabajo.estado), ['imprimiendo', 'lista']);
        impresion.destruir();
    });

    await prueba('guardar lo copiado: archivos tal cual; si no, el texto en un archivo con nombre', async () => {
        const guardador = new GuardadorCopiado();
        anotar('portapapeles_archivos', ['C:\\a.txt']);
        igual(await guardador.guardar(), ['C:\\a.txt']);
        anotar('portapapeles_archivos', null);
        anotar('portapapeles_leer', {tipo: 'texto', texto: 'Hola mundo'});
        const escritos = anotar('bandeja_escribir_copiado', ({nombre}) => `C:\\isla\\${nombre}`);
        igual(await guardador.guardar(), ['C:\\isla\\Hola mundo.txt']);
        igual(escritos[0].texto, 'Hola mundo');
        anotar('portapapeles_leer', null);
        igual(await guardador.guardar(), [], 'nada copiado');
    });

    await prueba('celular: solo se envía si hay uno al alcance', async () => {
        const telefono = new ServicioTelefono();
        const enviados = anotar('telefono_enviar', true);
        anotar('telefono_celulares', {instalado: true, celulares: []});
        igual(await telefono.buscar(), null);
        igual(await telefono.enviar(['C:\\a.txt']), false);
        anotar('telefono_celulares', {instalado: true, celulares: [{id: 'abc', nombre: 'Mi celular'}]});
        igual((await telefono.buscar()).id, 'abc');
        verdadero(await telefono.enviar(['C:\\a.txt']));
        igual(enviados[0], {id: 'abc', rutas: ['C:\\a.txt']});
    });

    await prueba('volumen de cada app: se vigila solo mientras se ve y al arrastrar no se apila', async () => {
        const vigilancias = anotar('controles_vigilar');
        anotar('controles_estado', {});
        let soltar = null;
        const niveles = anotar('volumen_app_establecer', () => new Promise(resolver => {
            soltar = resolver;
        }));
        const controles = new ServicioControles(() => {});
        await controles.iniciar();
        const vistas = [];
        controles.vigilarApps(apps => vistas.push(apps));
        simular('volumen-apps', [{id: 42, nombre: 'Spotify', icono: null, nivel: 0.5, silenciado: false}]);
        igual(vistas[0][0].id, 42);
        controles.establecerVolumenApp(42, 0.2);
        controles.establecerVolumenApp(42, 0.3);
        controles.establecerVolumenApp(42, 0.4);
        igual(niveles.length, 1);
        soltar(null);
        await esperar(0);
        igual(niveles.map(({nivel}) => nivel), [0.2, 0.4]);
        soltar(null);
        controles.dejarDeVigilarApps();
        simular('volumen-apps', []);
        igual(vistas.length, 1, 'cerrada la lista, no llega nada');
        igual(vigilancias.map(({lista, activa}) => `${lista}:${activa}`), ['apps:true', 'apps:false']);
        controles.destruir();
    });

    await prueba('bandeja: dónde está el puntero y dónde se soltó, en px de la pantalla de la isla', async () => {
        globalThis.devicePixelRatio = 2;
        anotar('bandeja_archivos_describir', ({rutas}) => rutas.map(ruta => ({ruta, nombre: 'a.txt', carpeta: false, icono: null})));
        const movimientos = [];
        const soltados = [];
        const cambios = [];
        const receptor = new ReceptorArchivos({
            activo: () => true,
            alCambiar: encima => cambios.push(encima),
            alSoltar: archivos => soltados.push(archivos.length),
            alMover: (x, y) => movimientos.push([x, y]),
            alSoltarEn: (x, y) => movimientos.push(['soltado', x, y]),
        });
        await receptor.iniciar();
        simular('tauri://drag-over', {position: {x: 100, y: 40}});
        igual(movimientos.length, 0, 'sin archivos encima no cuenta');
        simular('tauri://drag-enter', {paths: ['C:\\a.txt'], position: {x: 0, y: 0}});
        simular('tauri://drag-over', {position: {x: 640, y: 120}});
        simular('tauri://drag-drop', {paths: ['C:\\a.txt'], position: {x: 700, y: 100}});
        await esperar(0);
        igual(movimientos, [[320, 60], ['soltado', 350, 50]]);
        igual(cambios, [true]);
        igual(soltados, [1]);
        // Lo mismo por el receptor propio de la isla (si el de Tauri no recibe).
        simular('archivos-arrastre', {tipo: 'entrar', rutas: ['C:\\b.txt'], x: 0, y: 0});
        simular('archivos-arrastre', {tipo: 'mover', x: 200, y: 80});
        simular('archivos-arrastre', {tipo: 'soltar', rutas: ['C:\\b.txt'], x: 220, y: 90});
        await esperar(0);
        igual(movimientos.slice(2), [[100, 40], ['soltado', 110, 45]]);
        igual(cambios, [true, true]);
        igual(soltados, [1, 1]);
        receptor.destruir();
        delete globalThis.devicePixelRatio;
    });

    await prueba('widget de música: aparece con música y el ajuste; si no, se esconde', async () => {
        const mostrados = anotar('widget_musica_mostrar');
        const ocultados = anotar('widget_musica_ocultar');
        const acciones = [];
        const pedidas = [];
        const enlace = new EnlaceWidgetMusica((accion, valor) => acciones.push(valor === undefined || valor === null ? accion : `${accion}:${valor}`),
            pista => {
                pedidas.push(pista.titulo);
                return Promise.resolve({lineas: [{ms: 0, texto: 'Línea'}]});
            });
        await enlace.iniciar();
        const pista = {titulo: 'Canción', artista: 'Artista', reproduciendo: true};
        enlace.actualizar(pista, false);
        igual(mostrados.length, 0, 'con el ajuste apagado no sale');
        guardarAjuste(AJUSTES.WIDGET_MUSICA_POSICION, [120, 80]);
        enlace.actualizar(pista, true);
        enlace.actualizar({...pista, reproduciendo: false}, true);
        igual(mostrados, [{x: 120, y: 80}], 'una sola vez, donde lo dejó el usuario');
        simular('widget-musica-accion', {accion: 'siguiente'});
        simular('widget-musica-accion', {accion: 'irAPosicion', valor: 30000});
        igual(acciones, ['siguiente', 'irAPosicion:30000']);
        // La letra la busca la isla (la respuesta al widget va por Tauri, que aquí no está).
        simular('widget-musica-pedir-letra', {id: 7, pista});
        igual(pedidas, ['Canción']);
        enlace.actualizar(null, true);
        igual(ocultados.length, 1);
        simular('widget-musica-pedir-letra', {id: 8, pista});
        igual(pedidas, ['Canción'], 'escondido, no se busca letra');
        enlace.destruir();
    });
});
