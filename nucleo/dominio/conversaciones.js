// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Conversaciones (núcleo) — agrupar los mensajes de un mismo chat.
 *
 *   ContadorConversaciones → "3 mensajes nuevos": cuenta los mensajes del mismo chat que
 *                            llegan seguidos, para una sola alerta.
 *   agruparPorChat()       → la lista de la página de notificaciones, un grupo por chat.
 *   DetectorChatAlFrente   → avisa cuando el usuario abre una app de chat (sus mensajes ya
 *                            se vieron allí y pueden salir de la isla).
 *
 * Las notificaciones llegan ya normalizadas por cada plataforma (mismos campos en GNOME y en
 * Windows: aplicacion.esChat, claveConversacion, id...).
 */

import {MENSAJES_EN_ALERTA, VENTANA_AGRUPAR_MS} from '../constantes.js';
import {reconocerApp} from './reconocedorApps.js';

/**
 * Cuenta los mensajes de cada chat llegados dentro de VENTANA_AGRUPAR_MS y guarda los
 * últimos MENSAJES_EN_ALERTA textos para mostrarlos juntos en la alerta.
 */
export class ContadorConversaciones {
    constructor() {
        /** @type {Map<string, {cantidad: number, ultimoMs: number, mensajes: string[]}>} */
        this._conversaciones = new Map();
    }

    /**
     * @param {string} clave - claveConversacion.
     * @param {string} texto - Texto del mensaje nuevo.
     * @param {number} [ahoraMs]
     * @returns {{cantidad: number, mensajes: string[]}}
     */
    contar(clave, texto, ahoraMs = Date.now()) {
        for (const [otra, info] of this._conversaciones) {
            if (ahoraMs - info.ultimoMs > VENTANA_AGRUPAR_MS)
                this._conversaciones.delete(otra);
        }
        const previo = this._conversaciones.get(clave);
        const cantidad = (previo?.cantidad ?? 0) + 1;
        const mensajes = [...(previo?.mensajes ?? []), texto].filter(Boolean).slice(-MENSAJES_EN_ALERTA);
        this._conversaciones.set(clave, {cantidad, ultimoMs: ahoraMs, mensajes});
        return {cantidad, mensajes};
    }

    /** @param {string} clave - El chat se leyó (o se borró): se empieza de cero. */
    olvidar(clave) {
        this._conversaciones.delete(clave);
    }

    olvidarTodo() {
        this._conversaciones.clear();
    }
}

/**
 * Agrupa las notificaciones por chat, conservando el orden (el chat más reciente primero).
 * Las que no son de chat (sistema, correo...) van cada una en su propio grupo.
 * @param {object[]} notificaciones - La más nueva primero.
 * @returns {{clave: string, ultima: object, ids: string[], cantidad: number}[]}
 */
export function agruparPorChat(notificaciones) {
    const grupos = new Map();
    for (const notificacion of notificaciones) {
        const clave = notificacion.aplicacion?.esChat ? notificacion.claveConversacion : notificacion.id;
        let grupo = grupos.get(clave);
        if (!grupo) {
            grupo = {clave, ultima: notificacion, ids: [], cantidad: 0};
            grupos.set(clave, grupo);
        }
        grupo.ids.push(notificacion.id);
        grupo.cantidad++;
    }
    return [...grupos.values()];
}

/**
 * Decide cuándo una app de chat pasa al frente, a partir de la ventana activa que informa
 * cada plataforma (GNOME: la ventana con el foco; Windows: la ventana en primer plano).
 *
 * Solo cuenta el CAMBIO a esa app: si WhatsApp ya estaba al frente y su título cambia porque
 * llegó un mensaje ("(2) WhatsApp"), no se avisa (ese mensaje todavía no se vio).
 */
export class DetectorChatAlFrente {
    constructor() {
        /** Id de la app de chat que está al frente (null si es otra cosa). */
        this._actual = null;
    }

    /**
     * Cambió la ventana activa (o su título).
     * @param {{titulo?: string, idApp?: string}} ventana - Título e id de la app (.desktop o .exe).
     * @returns {string|null} El id de la app de chat que ACABA de pasar al frente, o null.
     */
    alCambiarVentana({titulo = '', idApp = ''} = {}) {
        const app = reconocerApp({nombreApp: titulo, idApp});
        const id = app?.esChat ? app.id : null;
        const llego = id !== null && id !== this._actual;
        this._actual = id;
        return llego ? id : null;
    }
}
