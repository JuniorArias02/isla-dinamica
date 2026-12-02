// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * ServicioRespuestas — Capa 3: responder un chat desde la isla (experimental).
 *
 * Habla por D-Bus con el puente del navegador (modulos/puente/puenteNavegador.js), que el
 * navegador arranca cuando su complemento está instalado. Sin sondeos: se vigila el nombre
 * del puente en el bus (aparece y desaparece con el navegador).
 *
 *   alCambiar(listas)       → true cuando el puente está en el bus (se puede responder).
 *   responder(chat, texto)  → promesa; si falla, el error trae un mensaje para el usuario.
 *
 * Privacidad: ni el chat ni el texto van al registro.
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {DBUS_RESPUESTAS, RESPUESTAS} from '../constantes.js';
import {protegido, registrarError, registrarInfo} from '../registro.js';

/** Margen sobre el plazo del puente, para que el error lo dé él (con mejor mensaje). */
const MARGEN_PLAZO_MS = 5000;

export class ServicioRespuestas {
    /** @param {Function} alCambiar - Recibe true/false: si se puede responder. */
    constructor(alCambiar) {
        this._alCambiar = alCambiar;
        this._idVigilancia = 0;
        this._cancelable = new Gio.Cancellable();
    }

    iniciar() {
        this._idVigilancia = Gio.bus_watch_name(Gio.BusType.SESSION, DBUS_RESPUESTAS.NOMBRE,
            Gio.BusNameWatcherFlags.NONE,
            protegido('respuestas: puente conectado', () => this._cambiar(true)),
            protegido('respuestas: puente desconectado', () => this._cambiar(false)));
    }

    destruir() {
        if (this._idVigilancia)
            Gio.bus_unwatch_name(this._idVigilancia);
        this._idVigilancia = 0;
        this._cancelable.cancel();
        this._alCambiar = () => {};
    }

    /**
     * Pide al navegador que envíe la respuesta en ese chat.
     * @param {string} chat - Nombre del chat (título de la notificación).
     * @param {string} texto
     * @returns {Promise<void>}
     */
    responder(chat, texto) {
        return new Promise((resolver, rechazar) => {
            // io.github.juniorarias02.IslaDinamica.Respuestas · método Responder(ss)
            Gio.DBus.session.call(DBUS_RESPUESTAS.NOMBRE, DBUS_RESPUESTAS.RUTA, DBUS_RESPUESTAS.INTERFAZ,
                'Responder', new GLib.Variant('(ss)', [chat, texto]), null, Gio.DBusCallFlags.NONE,
                RESPUESTAS.TIEMPO_MAXIMO_MS + MARGEN_PLAZO_MS, this._cancelable, (conexion, resultado) => {
                    try {
                        conexion.call_finish(resultado);
                        resolver();
                    } catch (error) {
                        rechazar(new Error(this._mensajeDeError(error)));
                    }
                });
        });
    }

    _cambiar(listas) {
        registrarInfo(`Respuestas: ${listas ? 'el navegador está conectado' : 'el navegador se desconectó'}.`);
        this._alCambiar(listas);
    }

    /** El puente manda mensajes para el usuario; cualquier otro error va al registro. */
    _mensajeDeError(error) {
        if (Gio.DBusError.get_remote_error(error) === DBUS_RESPUESTAS.ERROR) {
            Gio.DBusError.strip_remote_error(error);
            return error.message;
        }
        registrarError('respuestas: Responder', error);
        return 'No se pudo enviar. Revisa que el navegador siga abierto.';
    }
}
