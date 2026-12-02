// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Puente con el navegador — programa aparte (no corre dentro de GNOME Shell).
 *
 * Lo arranca el navegador cuando su complemento (plataformas/navegador/) lo pide (native
 * messaging) y vive mientras el navegador esté abierto. Une dos mundos:
 *
 *   isla (GNOME Shell) ──D-Bus──▶ este puente ──entrada/salida──▶ complemento del navegador
 *
 * Publica en el bus de sesión el método Responder(chat, texto): lo pasa al navegador y
 * contesta cuando WhatsApp Web envió el mensaje (o con el error para el usuario). Si el
 * puente está en el bus, la isla muestra el botón "Responder".
 *
 * Se instala desde los Ajustes de la isla (archivo NativeMessagingHosts del navegador).
 * Privacidad: ni el chat ni el texto van al registro.
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GioUnix from 'gi://GioUnix';

import {DBUS_RESPUESTAS, RESPUESTAS} from '../constantes.js';
import {LectorMensajes, empaquetarMensaje, prepararRespuesta} from '../../nucleo/dominio/respuestas.js';
import {iniciarRegistro, registrarAviso, registrarError, registrarInfo} from '../registro.js';

const BYTES_POR_LECTURA = 64 * 1024;

const INTERFAZ_XML = `
<node>
  <interface name="${DBUS_RESPUESTAS.INTERFAZ}">
    <method name="Responder">
      <arg type="s" name="chat" direction="in"/>
      <arg type="s" name="texto" direction="in"/>
    </method>
  </interface>
</node>`;

class Puente {
    constructor(bucle) {
        this._bucle = bucle;
        this._entrada = new GioUnix.InputStream({fd: 0, close_fd: false});
        this._salida = new GioUnix.OutputStream({fd: 1, close_fd: false});
        this._lector = new LectorMensajes();
        /** @type {Map<number, {invocacion: Gio.DBusMethodInvocation, plazo: number}>} */
        this._pendientes = new Map();
        this._siguienteId = 1;
        this._exportado = Gio.DBusExportedObject.wrapJSObject(INTERFAZ_XML, this);
        this._idNombre = 0;
    }

    iniciar() {
        this._idNombre = Gio.bus_own_name(Gio.BusType.SESSION, DBUS_RESPUESTAS.NOMBRE,
            Gio.BusNameOwnerFlags.ALLOW_REPLACEMENT | Gio.BusNameOwnerFlags.REPLACE,
            conexion => this._exportado.export(conexion, DBUS_RESPUESTAS.RUTA),
            () => registrarInfo('Puente del navegador: listo.'),
            () => this._terminar('otro navegador tomó el puente'));
        this._leer();
    }

    /** Método D-Bus Responder(s chat, s texto): contesta cuando el navegador termine. */
    ResponderAsync([chat, texto], invocacion) {
        let limpio;
        try {
            limpio = prepararRespuesta(texto);
        } catch (error) {
            invocacion.return_dbus_error(DBUS_RESPUESTAS.ERROR, error.message);
            return;
        }
        const id = this._siguienteId++;
        const plazo = GLib.timeout_add(GLib.PRIORITY_DEFAULT, RESPUESTAS.TIEMPO_MAXIMO_MS, () => {
            this._contestar(id, {error: 'El navegador tardó demasiado. Mira WhatsApp Web.'});
            return GLib.SOURCE_REMOVE;
        });
        this._pendientes.set(id, {invocacion, plazo});
        this._escribir({id, tipo: 'responder', chat, texto: limpio});
    }

    /** Lee lo que manda el navegador; si cierra la conexión, el puente termina. */
    _leer() {
        this._entrada.read_bytes_async(BYTES_POR_LECTURA, GLib.PRIORITY_DEFAULT, null, (_flujo, resultado) => {
            let bytes;
            try {
                bytes = this._entrada.read_bytes_finish(resultado);
            } catch (error) {
                registrarError('Puente del navegador: no se pudo leer', error);
                this._terminar('error de lectura');
                return;
            }
            if (bytes.get_size() === 0) {
                this._terminar('el navegador cerró la conexión');
                return;
            }
            try {
                this._lector.agregar(bytes.toArray()).forEach(mensaje => this._contestar(mensaje.id, mensaje));
            } catch (error) {
                registrarError('Puente del navegador: mensaje no válido', error);
                this._terminar('mensaje no válido');
                return;
            }
            this._leer();
        });
    }

    _escribir(mensaje) {
        try {
            this._salida.write_all(empaquetarMensaje(mensaje), null);
            this._salida.flush(null);
        } catch (error) {
            registrarError('Puente del navegador: no se pudo escribir', error);
            this._contestar(mensaje.id, {error: 'Se perdió la conexión con el navegador.'});
        }
    }

    _contestar(id, {ok, error}) {
        const pendiente = this._pendientes.get(id);
        if (!pendiente)
            return;
        this._pendientes.delete(id);
        GLib.source_remove(pendiente.plazo);
        if (ok)
            pendiente.invocacion.return_value(null);
        else
            pendiente.invocacion.return_dbus_error(DBUS_RESPUESTAS.ERROR, error || 'No se pudo enviar.');
    }

    _terminar(motivo) {
        registrarAviso(`Puente del navegador: se cierra (${motivo}).`);
        for (const id of [...this._pendientes.keys()])
            this._contestar(id, {error: 'Se cerró el navegador.'});
        this._exportado.unexport();
        if (this._idNombre)
            Gio.bus_unown_name(this._idNombre);
        this._bucle.quit();
    }
}

// La salida (stdout) es del navegador: el registro va al archivo y a stderr (el lanzador
// quita G_MESSAGES_DEBUG, que mandaría la depuración a stdout).
iniciarRegistro();
const bucle = new GLib.MainLoop(null, false);
new Puente(bucle).iniciar();
bucle.run();
