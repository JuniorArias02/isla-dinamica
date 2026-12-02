// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Complemento del navegador — dentro de la pestaña de WhatsApp Web.
 *
 * Recibe {tipo: 'responder', chat, texto} y hace lo mismo que haría la persona, sin traer la
 * pestaña al frente:
 *
 *   1. Abre el chat: si ya está abierto, nada; si está en la lista, lo pulsa; si no, lo busca.
 *   2. Escribe el texto en la caja de mensaje (solo si está vacía: no pisa un borrador).
 *   3. Pulsa "Enviar" y espera a que la caja quede vacía (el mensaje salió).
 *
 * Contesta {ok: true} o {error: 'mensaje para el usuario'}.
 *
 * Depende de cómo está hecha la página de WhatsApp Web: si WhatsApp la cambia, puede dejar de
 * encontrar la lista, la caja o el botón. Por eso cada paso comprueba lo que hizo y, si algo no
 * cuadra, se detiene sin enviar.
 *
 * Privacidad: ni el chat ni el texto se escriben en la consola.
 */

const ESPERA_MAXIMA_MS = 8000;

/** Lo que muestra la isla si la página no tiene lo que se esperaba. */
const NO_ENCONTRADO = 'WhatsApp Web cambió o no terminó de cargar. Ábrelo y prueba otra vez.';

class ErrorParaUsuario extends Error {}

/**
 * Espera hasta que `buscar()` devuelva algo (mira cada vez que la página cambia).
 * @returns {Promise<any>} Lo encontrado, o null si pasó el tiempo.
 */
function esperarA(buscar, maximoMs = ESPERA_MAXIMA_MS) {
    const ya = buscar();
    if (ya)
        return Promise.resolve(ya);
    return new Promise(resolver => {
        const observador = new MutationObserver(() => {
            const encontrado = buscar();
            if (encontrado)
                terminar(encontrado);
        });
        const plazo = setTimeout(() => terminar(null), maximoMs);
        function terminar(valor) {
            observador.disconnect();
            clearTimeout(plazo);
            resolver(valor);
        }
        observador.observe(document.body, {childList: true, subtree: true, characterData: true, attributes: true});
    });
}

const normalizar = texto => (texto ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().toLocaleLowerCase();

/** El elemento con ese nombre exacto (atributo title) dentro de `raiz`. */
function conNombre(raiz, chat) {
    const buscado = normalizar(chat);
    return [...(raiz?.querySelectorAll('span[title]') ?? [])]
        .find(elemento => normalizar(elemento.getAttribute('title')) === buscado) ?? null;
}

/** ¿El chat abierto es este? (su nombre en la cabecera de la conversación) */
function chatAbiertoEs(chat) {
    const cabecera = document.querySelector('#main header');
    if (!cabecera)
        return false;
    const buscado = normalizar(chat);
    return [...cabecera.querySelectorAll('span')]
        .some(elemento => normalizar(elemento.getAttribute('title') ?? elemento.textContent) === buscado);
}

/** Un clic como el de la persona (WhatsApp abre los chats al presionar, no al soltar). */
function pulsar(elemento) {
    const opciones = {bubbles: true, cancelable: true, view: window, button: 0};
    for (const tipo of ['pointerdown', 'mousedown', 'pointerup', 'mouseup'])
        elemento.dispatchEvent(new (tipo.startsWith('pointer') ? PointerEvent : MouseEvent)(tipo, opciones));
    elemento.click();
}

/** La fila de la lista de chats que contiene ese nombre. */
function filaDe(nombre) {
    return nombre.closest('[role="listitem"], [role="row"], [role="gridcell"], [tabindex]') ?? nombre;
}

/** Escribe en una caja de texto de WhatsApp (contenteditable o input) como si se tecleara. */
function escribirEn(caja, texto) {
    caja.focus();
    if (caja instanceof HTMLInputElement) {
        const asignar = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        asignar.call(caja, texto);
        caja.dispatchEvent(new Event('input', {bubbles: true}));
        return;
    }
    // Se selecciona todo para reemplazar lo que hubiera (en la búsqueda).
    document.getSelection()?.selectAllChildren(caja);
    if (!texto) {
        document.execCommand('delete');
        return;
    }
    if (!document.execCommand('insertText', false, texto) || !caja.textContent.includes(texto)) {
        // Plan B: pegar (el editor de WhatsApp acepta el pegado).
        const datos = new DataTransfer();
        datos.setData('text/plain', texto);
        caja.dispatchEvent(new ClipboardEvent('paste', {clipboardData: datos, bubbles: true, cancelable: true}));
    }
}

function cajaDeBusqueda() {
    return document.querySelector('#side input[type="text"], #side [contenteditable="true"]');
}

async function abrirChat(chat) {
    if (chatAbiertoEs(chat))
        return;

    const lista = await esperarA(() => document.querySelector('#pane-side'));
    if (!lista)
        throw new ErrorParaUsuario(NO_ENCONTRADO);

    let nombre = conNombre(lista, chat);
    let busqueda = null;
    if (!nombre) {
        // No está entre los chats a la vista: se busca por su nombre.
        busqueda = cajaDeBusqueda();
        if (!busqueda)
            throw new ErrorParaUsuario(NO_ENCONTRADO);
        escribirEn(busqueda, chat);
        nombre = await esperarA(() => conNombre(document.querySelector('#side'), chat));
    }
    if (!nombre) {
        if (busqueda)
            escribirEn(busqueda, '');
        throw new ErrorParaUsuario('No encontré ese chat en WhatsApp Web.');
    }

    pulsar(filaDe(nombre));
    const abierto = await esperarA(() => chatAbiertoEs(chat));
    if (busqueda)
        escribirEn(busqueda, '');
    if (!abierto)
        throw new ErrorParaUsuario('No se pudo abrir ese chat en WhatsApp Web.');
}

function cajaDeMensaje() {
    return document.querySelector('#main footer [contenteditable="true"]');
}

/** Nombres del botón de enviar en los idiomas más usados de WhatsApp Web. */
const ES_ENVIAR = /^(enviar|send|envoyer|senden|invia|enviar mensagem)$/i;

/** El botón de enviar del chat abierto (WhatsApp lo cambia a menudo: se prueban varias formas). */
function botonEnviar() {
    const pie = document.querySelector('#main footer');
    if (!pie)
        return null;
    const porNombre = [...pie.querySelectorAll('[aria-label]')]
        .find(elemento => ES_ENVIAR.test(elemento.getAttribute('aria-label').trim()));
    const porIcono = pie.querySelector('[data-icon="send"], [data-icon*="send"], [data-testid*="send"]');
    const elemento = porNombre ?? porIcono;
    return elemento?.closest('button, [role="button"]') ?? elemento ?? null;
}

/** Lo que hay en el pie del chat (nombres de botones e iconos), para saber qué cambió. */
function describirPie() {
    const pie = document.querySelector('#main footer');
    if (!pie)
        return 'sin pie';
    const nombres = [...pie.querySelectorAll('button, [role="button"], [data-icon]')]
        .map(elemento => elemento.getAttribute('aria-label') || elemento.getAttribute('data-icon') || elemento.tagName)
        .filter(Boolean);
    return [...new Set(nombres)].slice(0, 12).join(', ');
}

/** Enter en la caja, como el teclado (keydown, keypress y keyup). */
function pulsarEnter(caja) {
    caja.focus();
    const opciones = {key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true};
    for (const tipo of ['keydown', 'keypress', 'keyup'])
        caja.dispatchEvent(new KeyboardEvent(tipo, opciones));
}

const ESPERA_ENVIO_MS = 2500;

/** Lo último que escribió la isla (si quedó en la caja, se reconoce como suyo y no como borrador). */
const CLAVE_ULTIMO_ESCRITO = 'isla-dinamica-ultimo-escrito';

async function escribirYEnviar(texto) {
    const caja = await esperarA(cajaDeMensaje);
    if (!caja)
        throw new ErrorParaUsuario(NO_ENCONTRADO);
    if (caja.textContent.trim()) {
        const esNuestro = normalizar(caja.textContent) === normalizar(sessionStorage.getItem(CLAVE_ULTIMO_ESCRITO));
        if (!esNuestro)
            throw new ErrorParaUsuario('Ese chat tiene un mensaje a medio escribir en WhatsApp. Termínalo o bórralo allí.');
        escribirEn(caja, '');
    }

    sessionStorage.setItem(CLAVE_ULTIMO_ESCRITO, texto);
    escribirEn(caja, texto);
    if (!normalizar(caja.textContent).includes(normalizar(texto))) {
        escribirEn(caja, '');
        throw new ErrorParaUsuario('No se pudo escribir en WhatsApp Web.');
    }

    const salio = () => !cajaDeMensaje()?.textContent.trim();
    // 1) El botón de enviar (aparece cuando hay texto). 2) Si no, Enter en la caja.
    const boton = await esperarA(botonEnviar, ESPERA_ENVIO_MS);
    if (boton) {
        pulsar(boton);
        if (await esperarA(salio, ESPERA_ENVIO_MS))
            return;
    }
    pulsarEnter(cajaDeMensaje() ?? caja);
    if (await esperarA(salio, ESPERA_ENVIO_MS))
        return;
    // Lo que vio en el pie (nombres de botones, nunca el texto) para poder arreglarlo.
    const visto = `${boton ? 'el botón no respondió' : 'sin botón'}; pestaña ${document.visibilityState}; ${describirPie()}`;
    console.warn('Isla Dinámica: no se pudo enviar:', visto);
    // No deja el texto a medias en el chat.
    const restante = cajaDeMensaje();
    if (restante)
        escribirEn(restante, '');
    throw new ErrorParaUsuario(`WhatsApp Web no envió el mensaje. Detalle: ${visto}`);
}

/** Una respuesta a la vez (dos seguidas se escribirían una encima de otra). */
let cola = Promise.resolve();

function responder({chat, texto}) {
    const turno = cola.then(async () => {
        try {
            await abrirChat(chat);
            await escribirYEnviar(texto);
            return {ok: true};
        } catch (error) {
            if (error instanceof ErrorParaUsuario)
                return {error: error.message};
            console.warn('Isla Dinámica: error al responder:', error?.message ?? error);
            return {error: NO_ENCONTRADO};
        }
    });
    cola = turno;
    return turno;
}

chrome.runtime.onMessage.addListener((mensaje, _remitente, contestar) => {
    if (mensaje?.tipo !== 'responder')
        return false;
    responder(mensaje).then(contestar);
    return true; // se contesta más tarde
});

// WhatsApp Web se abrió: si el puente se había cerrado, la parte de fondo lo vuelve a abrir.
chrome.runtime.sendMessage({tipo: 'whatsapp-abierto'}).catch(error =>
    console.warn('Isla Dinámica: sin parte de fondo:', error?.message ?? error));
