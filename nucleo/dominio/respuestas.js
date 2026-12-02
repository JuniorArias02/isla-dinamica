// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Respuestas (núcleo) — responder un chat desde la isla, sin abrir la app.
 *
 * Cómo funciona (igual en todas las plataformas):
 *
 *   isla ──(texto)──▶ puente ──(native messaging)──▶ complemento del navegador
 *                                                     └─ escribe y envía en la pestaña
 *                                                        de WhatsApp Web
 *
 * El puente es un programa pequeño que el navegador arranca solo (native messaging). Habla
 * con el navegador por su entrada y salida: cada mensaje es un JSON precedido por su largo
 * (4 bytes, little-endian). Aquí están ese formato y las reglas de qué se puede responder.
 *
 * Privacidad: ni el texto ni el nombre del chat van al registro.
 */

import {RESPUESTAS} from '../constantes.js';

/**
 * ¿Se puede responder esta notificación desde la isla?
 * @param {object} notificacion - Normalizada ({aplicacion, titulo...}).
 * @param {boolean} puenteListo - El complemento del navegador está conectado.
 * @returns {boolean}
 */
export function sePuedeResponder(notificacion, puenteListo) {
    return Boolean(puenteListo && notificacion?.titulo &&
        RESPUESTAS.APPS.includes(notificacion.aplicacion?.id));
}

/**
 * El texto tal como se enviará: sin espacios de sobra y sin saltos de línea.
 * @param {string} texto
 * @returns {string}
 * @throws {Error} Si queda vacío (el mensaje sirve para mostrarlo).
 */
export function prepararRespuesta(texto) {
    const limpio = String(texto ?? '').replace(/\s+/g, ' ').trim().slice(0, RESPUESTAS.LARGO_MAXIMO);
    if (!limpio)
        throw new Error('Escribe algo para enviar.');
    return limpio;
}

/**
 * Archivo que le dice al navegador dónde está el puente (NativeMessagingHosts/<nombre>.json).
 * @param {string} rutaPrograma - Ruta absoluta del programa del puente.
 * @returns {object}
 */
export function manifiestoPuente(rutaPrograma) {
    return {
        name: RESPUESTAS.NOMBRE_PUENTE,
        description: 'Isla Dinámica: responder chats desde la isla',
        path: rutaPrograma,
        type: 'stdio',
        allowed_origins: [`chrome-extension://${RESPUESTAS.ID_COMPLEMENTO}/`],
    };
}

/**
 * Un mensaje para el navegador: largo (4 bytes, little-endian) + JSON en UTF-8.
 * @param {object} mensaje
 * @returns {Uint8Array}
 */
export function empaquetarMensaje(mensaje) {
    const cuerpo = new TextEncoder().encode(JSON.stringify(mensaje));
    const bytes = new Uint8Array(4 + cuerpo.length);
    new DataView(bytes.buffer).setUint32(0, cuerpo.length, true);
    bytes.set(cuerpo, 4);
    return bytes;
}

/**
 * Lee los mensajes del navegador a medida que llegan los bytes (pueden llegar partidos).
 */
export class LectorMensajes {
    constructor() {
        this._pendiente = new Uint8Array(0);
    }

    /**
     * @param {Uint8Array} bytes - Lo que acaba de llegar.
     * @returns {object[]} Los mensajes completos que ya se pueden leer.
     * @throws {Error} Si un mensaje es demasiado grande o no es JSON.
     */
    agregar(bytes) {
        const junto = new Uint8Array(this._pendiente.length + bytes.length);
        junto.set(this._pendiente);
        junto.set(bytes, this._pendiente.length);

        const mensajes = [];
        let inicio = 0;
        while (junto.length - inicio >= 4) {
            const largo = new DataView(junto.buffer, inicio, 4).getUint32(0, true);
            if (largo > RESPUESTAS.BYTES_MAXIMOS_MENSAJE)
                throw new Error(`mensaje del navegador demasiado grande (${largo} bytes)`);
            if (junto.length - inicio - 4 < largo)
                break;
            const cuerpo = junto.subarray(inicio + 4, inicio + 4 + largo);
            mensajes.push(JSON.parse(new TextDecoder().decode(cuerpo)));
            inicio += 4 + largo;
        }
        this._pendiente = junto.slice(inicio);
        return mensajes;
    }
}
