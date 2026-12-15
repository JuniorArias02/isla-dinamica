// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Capturas del diseño en modo demostración, con Chrome sin pantalla y en TIEMPO REAL
 * (el "tiempo virtual" de Chrome se salta fotogramas y congela las animaciones).
 *
 *   node pruebas/capturas/capturar.mjs [carpeta-salida] [escena[@ms][+cristal] ...]
 *
 * Cada escena se fotografía a los ms indicados (por defecto, los de ESPERAS);
 * con `+cristal` (o `+solido`, `+agua`), en ese estilo; `+solido:nord:redondeada` elige también
 * el tema y la forma. Las escenas `ventana-*` fotografían las otras ventanas
 * (ajustes.html, evento.html, respuesta.html; con `+oscuro`, en modo oscuro). Cada escena empieza sin ajustes
 * guardados.
 * Sirve la carpeta interfaz/ con un servidor propio y habla con Chrome por el
 * protocolo de depuración (CDP), sin dependencias.
 */

import {spawn} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync, existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {extname, join, normalize, resolve} from 'node:path';

const RAIZ = resolve(import.meta.dirname, '../..');
const INTERFAZ = join(RAIZ, 'interfaz');
const ANCHO = 640;
const ALTO = 400;

/** Momento de la foto por escena (ms tras cargar). Los avisos duran poco: se fotografían antes. */
const ESPERAS = {
    'reposo': 900, 'musica': 1500, 'musica-temporizador': 2600, 'volumen': 900, 'cargador': 1300,
    'copiado': 900, 'abierta-portapapeles': 4500, 'bandeja-soltar': 1300, 'bandeja-guardado': 1500, 'bandeja-celular': 1800, 'bandeja-vuelo': 2800, 'abierta-bandeja': 5000, 'abierta-notas': 2500, 'descarga-circulo': 1500, 'descarga-lista': 2000, 'abierta-musica': 1800, 'abierta-calendario': 1500, 'abierta-temporizador': 2200, 'menu': 1200,
    'cargando': 1300, 'abierta-cargando': 2300,
    'whatsapp': 1300, 'whatsapp-varios': 1600, 'telegram': 1300, 'sistema': 1300, 'abierta-notificaciones': 16500,
    'clima-reposo': 1300, 'abierta-clima': 2200, 'abierta-clima-lluvia': 2200, 'abierta-clima-sin-ciudad': 2200,
    'abierta-calendario-eventos': 1500, 'recordatorio': 1300,
    'ventana-ajustes': 900, 'ventana-ajustes-abajo': 1200, 'ventana-ajustes-isla': 1200, 'ventana-evento': 900, 'ventana-evento-lista': 1500, 'ventana-evento-abajo': 1500, 'ventana-evento-error': 1200,
    'ventana-respuesta': 900, 'luz-musica': 1500, 'luz-abierta-musica': 1800,
    'usb': 1300, 'vpn': 1300, 'impresion': 1300, 'mayusculas': 1100, 'pantalla': 2200, 'terminal': 1300,
    'abierta-apps': 2200, 'abierta-controles-sonido': 2200, 'ventana-widget': 900, 'ventana-widget-abierto': 1200,
    'ventana-ajustes-avisos': 1200,
};

/** Mueve el puntero sobre la isla, cerca de su borde de arriba a la derecha. */
const PUNTERO_ENCIMA = `(() => {
    const forma = document.querySelector('.isla-forma').getBoundingClientRect();
    document.querySelector('.isla-zona').dispatchEvent(new PointerEvent('pointermove',
        {bubbles: true, clientX: forma.left + forma.width * 0.75, clientY: forma.top + 6}));
})()`;

/** Eventos de ejemplo (los mismos que la demostración de la isla). */
const SEMBRAR_EVENTOS = `import('./servicios/demo.js').then(m => m.sembrarEventos()).then(() => location.reload())`;

/**
 * Las otras ventanas: página, tamaño (igual que en nativo/src/comandos.rs), un guion para
 * preparar (se recarga después) y otro que hace lo que haría el usuario.
 */
const hoy = new Date();
const HOY = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
const VENTANAS = {
    'ventana-ajustes': {pagina: 'ajustes.html', ancho: 520, alto: 720},
    'ventana-ajustes-abajo': {pagina: 'ajustes.html', ancho: 520, alto: 720,
        accion: 'document.scrollingElement.scrollTo(0, 9999)'},
    // La sección Isla: atajo de teclado y cierre automático.
    'ventana-ajustes-isla': {pagina: 'ajustes.html', ancho: 520, alto: 720,
        accion: "[...document.querySelectorAll('.ajustes-seccion')].find(t => t.textContent === 'Isla').scrollIntoView()"},
    // La sección Avisos: USB, internet, impresora, Bloq Mayús...
    'ventana-ajustes-avisos': {pagina: 'ajustes.html', ancho: 520, alto: 720,
        accion: "[...document.querySelectorAll('.ajustes-seccion')].find(t => t.textContent === 'Avisos').scrollIntoView()"},
    // El widget de música (pequeño y abierto, como en nativo/src/widget_musica.rs).
    'ventana-widget': {pagina: 'widget.html', ancho: 300, alto: 76},
    'ventana-widget-abierto': {pagina: 'widget.html', ancho: 420, alto: 250, despues: 1500,
        preparar: "localStorage.setItem('isla-dinamica:letras-canciones', 'true'); location.reload()", accion: `(() => {
        const widget = document.querySelector('.isla-widget');
        widget.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, button: 0, screenX: 10, screenY: 10}));
        widget.dispatchEvent(new PointerEvent('pointerup', {bubbles: true, button: 0, screenX: 10, screenY: 10}));
    })()`},
    'ventana-evento': {pagina: `evento.html?dia=${HOY}`, ancho: 460, alto: 720},
    'ventana-respuesta': {pagina: 'respuesta.html', ancho: 440, alto: 520},
    // Estilo vidrio con el puntero encima (cerca del borde derecho de arriba): la luz que lo sigue.
    'luz-musica': {pagina: 'index.html#escena=musica&estilo=cristal', ancho: ANCHO, alto: ALTO, accion: PUNTERO_ENCIMA},
    'luz-abierta-musica': {pagina: 'index.html#escena=abierta-musica&estilo=cristal', ancho: ANCHO, alto: ALTO, accion: PUNTERO_ENCIMA},
    'ventana-evento-lista': {pagina: `evento.html?dia=${HOY}`, ancho: 460, alto: 720, preparar: SEMBRAR_EVENTOS,
        accion: `document.querySelector('.evento-titulo').value = 'Clase de inglés'`},
    'ventana-evento-abajo': {pagina: `evento.html?dia=${HOY}`, ancho: 460, alto: 720, preparar: SEMBRAR_EVENTOS,
        accion: "document.querySelector('.evento-cuerpo').scrollTo(0, 9999)"},
    'ventana-evento-error': {pagina: `evento.html?dia=${HOY}`, ancho: 460, alto: 720,
        accion: `document.querySelector('.evento-guardar').click()`},
};

const TIPOS = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png'};

const esperar = ms => new Promise(resolver => setTimeout(resolver, ms));

function servir() {
    const servidor = createServer((peticion, respuesta) => {
        const ruta = normalize(join(INTERFAZ, decodeURIComponent(new URL(peticion.url, 'http://x').pathname)));
        if (!ruta.startsWith(INTERFAZ) || !existsSync(ruta)) {
            respuesta.writeHead(404).end();
            return;
        }
        respuesta.writeHead(200, {'Content-Type': TIPOS[extname(ruta)] ?? 'application/octet-stream'});
        respuesta.end(readFileSync(ruta));
    });
    return new Promise(resolver => servidor.listen(0, '127.0.0.1', () => resolver(servidor)));
}

async function abrirChrome() {
    const perfil = mkdtempSync(join(tmpdir(), 'isla-capturas-'));
    const chrome = spawn('google-chrome', [
        '--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=0',
        `--user-data-dir=${perfil}`, `--window-size=${ANCHO},${ALTO}`, 'about:blank',
    ], {stdio: ['ignore', 'ignore', 'pipe']});
    const direccion = await new Promise((resolver, rechazar) => {
        let texto = '';
        chrome.stderr.on('data', trozo => {
            texto += trozo;
            const encontrada = texto.match(/DevTools listening on (ws:\/\/\S+)/);
            if (encontrada)
                resolver(encontrada[1]);
        });
        chrome.on('exit', () => rechazar(new Error('Chrome se cerró al arrancar')));
    });
    return {chrome, perfil, direccion};
}

/** Cliente CDP mínimo. */
function conectar(direccion) {
    const socket = new WebSocket(direccion);
    let siguienteId = 1;
    const pendientes = new Map();
    socket.addEventListener('message', ({data}) => {
        const mensaje = JSON.parse(data);
        if (mensaje.id && pendientes.has(mensaje.id)) {
            pendientes.get(mensaje.id)(mensaje);
            pendientes.delete(mensaje.id);
        }
    });
    const enviar = (method, params = {}, sessionId) => new Promise(resolver => {
        const id = siguienteId++;
        pendientes.set(id, resolver);
        socket.send(JSON.stringify({id, method, params, sessionId}));
    });
    return new Promise(resolver => socket.addEventListener('open', () => resolver({socket, enviar})));
}

async function principal() {
    const [salidaArg, ...escenasArg] = process.argv.slice(2);
    const salida = resolve(salidaArg ?? join(RAIZ, 'pruebas/capturas/salida'));
    mkdirSync(salida, {recursive: true});
    const escenas = escenasArg.length ? escenasArg : Object.keys(ESPERAS);

    const servidor = await servir();
    const puerto = servidor.address().port;
    const {chrome, perfil, direccion} = await abrirChrome();
    const {socket, enviar} = await conectar(direccion);
    try {
        for (const entrada of escenas) {
            const [base, estilo = 'clasico'] = entrada.split('+');
            const [escena, msTexto] = base.split('@');
            const ms = Number(msTexto) || ESPERAS[escena] || 1500;
            // Un contexto nuevo por escena: los ajustes guardados de una no pasan a la otra.
            const {result: {browserContextId}} = await enviar('Target.createBrowserContext');
            const {result: {targetId}} = await enviar('Target.createTarget', {url: 'about:blank', browserContextId});
            const {result: {sessionId}} = await enviar('Target.attachToTarget', {targetId, flatten: true});
            const origen = `http://127.0.0.1:${puerto}`;
            const ventana = VENTANAS[escena];
            const [ancho, alto] = ventana ? [ventana.ancho, ventana.alto] : [ANCHO, ALTO];
            await enviar('Emulation.setDeviceMetricsOverride', {width: ancho, height: alto, deviceScaleFactor: 1, mobile: false}, sessionId);
            await enviar('Emulation.setEmulatedMedia', {features: [{name: 'prefers-color-scheme', value: estilo === 'oscuro' ? 'dark' : 'light'}]}, sessionId);
            const [nombreEstilo, tema = '', forma = ''] = estilo.split(':');
            const url = ventana ? `${origen}/${ventana.pagina}`
                : `${origen}/index.html#escena=${escena}&estilo=${nombreEstilo}&tema=${tema}&forma=${forma}`;
            await enviar('Page.navigate', {url}, sessionId);
            // Las ventanas aparte (el widget) leen el estilo de los ajustes, como en la app.
            if (ventana && !['clasico', 'oscuro'].includes(nombreEstilo)) {
                await esperar(300);
                const ajustes = {'estilo-isla': nombreEstilo, 'tema-isla': tema || undefined, 'forma-isla': forma || undefined};
                await enviar('Runtime.evaluate', {expression: `(() => {
                    for (const [clave, valor] of Object.entries(${JSON.stringify(ajustes)}))
                        localStorage.setItem('isla-dinamica:' + clave, JSON.stringify(valor));
                    location.reload();
                })()`}, sessionId);
                await esperar(500);
            }
            if (ventana?.preparar) {
                await esperar(500);
                await enviar('Runtime.evaluate', {expression: ventana.preparar}, sessionId);
            }
            await esperar(ms);
            if (ventana?.accion) {
                await enviar('Runtime.evaluate', {expression: ventana.accion}, sessionId);
                await esperar(ventana.despues ?? 300);
            }
            const {result} = await enviar('Page.captureScreenshot', {format: 'png'}, sessionId);
            const nombre = `${msTexto ? `${escena}@${ms}` : escena}${estilo === 'clasico' ? '' : `+${estilo.replaceAll(':', '-')}`}`;
            writeFileSync(join(salida, `${nombre}.png`), Buffer.from(result.data, 'base64'));
            await enviar('Target.closeTarget', {targetId});
            await enviar('Target.disposeBrowserContext', {browserContextId});
            console.log(`✔ ${nombre}`);
        }
    } finally {
        socket.close();
        chrome.kill();
        servidor.close();
        await esperar(300);
        rmSync(perfil, {recursive: true, force: true});
    }
}

principal().catch(error => {
    console.error(error);
    process.exit(1);
});
