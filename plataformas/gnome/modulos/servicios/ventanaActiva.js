// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitorVentanaActiva — Capa 3: avisa qué ventana tiene el foco, y cuándo cambia su título.
 *
 * La raíz lo usa para saber cuándo el usuario abre una app de chat (DetectorChatAlFrente, en
 * el núcleo): sus mensajes ya se vieron allí y salen de la isla. En un navegador, cambiar de
 * pestaña cambia el título de la ventana sin cambiar el foco; por eso también se escucha el
 * título.
 *
 * Entrega a `alCambiar`: {titulo, idApp} (idApp: el .desktop de la app, o su clase de ventana).
 * Privacidad: el título de la ventana nunca va al registro.
 */

import Shell from 'gi://Shell';

import {protegido} from '../registro.js';

export class MonitorVentanaActiva {
    /** @param {Function} alCambiar - Recibe {titulo, idApp}. */
    constructor(alCambiar) {
        this._alCambiar = alCambiar;
        /** @type {import('gi://Meta').Window|null} */
        this._ventana = null;
    }

    iniciar() {
        // Meta.Display · notify::focus-window
        global.display.connectObject('notify::focus-window',
            protegido('ventana activa: cambió el foco', () => this._alCambiarFoco()), this);
        this._alCambiarFoco();
    }

    destruir() {
        global.display.disconnectObject(this);
        this._ventana?.disconnectObject(this);
        this._ventana = null;
        this._alCambiar = () => {};
    }

    _alCambiarFoco() {
        this._ventana?.disconnectObject(this);
        this._ventana = global.display.focus_window;
        // Meta.Window · notify::title (la pestaña activa del navegador)
        this._ventana?.connectObject('notify::title',
            protegido('ventana activa: cambió el título', () => this._emitir()), this);
        this._emitir();
    }

    _emitir() {
        const ventana = this._ventana;
        const app = ventana ? Shell.WindowTracker.get_default().get_window_app(ventana) : null;
        this._alCambiar({
            titulo: ventana?.get_title() ?? '',
            idApp: app?.get_id() ?? ventana?.get_wm_class() ?? '',
        });
    }
}
