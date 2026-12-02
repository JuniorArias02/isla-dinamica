// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Complemento del navegador — parte de fondo (service worker).
 *
 * Mantiene abierta la conexión con el puente de la isla (native messaging) y le pasa cada
 * respuesta a la pestaña de WhatsApp Web (whatsapp.js), que la escribe y la envía.
 *
 *   puente → {id, tipo: 'responder', chat, texto}
 *   puente ← {id, ok: true} | {id, error: 'mensaje para el usuario'}
 *
 * Sin sondeos: se conecta al arrancar el navegador, al instalarse y cada vez que se abre
 * WhatsApp Web (si el puente se había cerrado). Una conexión abierta mantiene vivo el
 * service worker.
 *
 * Privacidad: ni el chat ni el texto se escriben en la consola.
 */

const NOMBRE_PUENTE = 'io.github.juniorarias02.isla_dinamica';
const PESTANAS_WHATSAPP = 'https://web.whatsapp.com/*';

/** @type {chrome.runtime.Port|null} */
let puerto = null;

function conectar() {
    if (puerto)
        return;
    puerto = chrome.runtime.connectNative(NOMBRE_PUENTE);
    puerto.onMessage.addListener(mensaje => {
        if (mensaje?.tipo === 'responder')
            responder(mensaje);
    });
    puerto.onDisconnect.addListener(() => {
        // Sin puente instalado, o la isla se apagó: se reintenta al abrir WhatsApp Web.
        console.warn('Isla Dinámica: puente cerrado:', chrome.runtime.lastError?.message ?? 'sin detalle');
        puerto = null;
    });
}

/** Pasa la respuesta a la pestaña de WhatsApp Web y devuelve el resultado al puente. */
async function responder({id, chat, texto}) {
    let resultado;
    try {
        resultado = await enviarAPestana({tipo: 'responder', chat, texto});
    } catch (error) {
        console.warn('Isla Dinámica: no se pudo responder:', error?.message ?? error);
        resultado = {error: 'No se pudo hablar con la pestaña de WhatsApp Web. Recárgala y prueba otra vez.'};
    }
    puerto?.postMessage({id, ...resultado});
}

async function enviarAPestana(mensaje) {
    const pestanas = await chrome.tabs.query({url: PESTANAS_WHATSAPP});
    if (pestanas.length === 0)
        return {error: 'Abre WhatsApp Web en el navegador (puede quedar en segundo plano).'};
    const despierta = pestanas.find(pestana => !pestana.discarded);
    if (!despierta)
        return {error: 'La pestaña de WhatsApp Web está dormida. Ábrela una vez.'};
    return await chrome.tabs.sendMessage(despierta.id, mensaje) ??
        {error: 'WhatsApp Web no respondió.'};
}

chrome.runtime.onStartup.addListener(conectar);
chrome.runtime.onInstalled.addListener(conectar);
chrome.runtime.onMessage.addListener(mensaje => {
    if (mensaje?.tipo === 'whatsapp-abierto')
        conectar();
});
