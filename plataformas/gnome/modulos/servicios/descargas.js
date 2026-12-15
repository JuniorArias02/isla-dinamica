// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitorDescargas — mira la carpeta Descargas para ver las descargas del navegador.
 *
 * No habla con el navegador: los navegadores bajan cada archivo con un nombre temporal
 * (.crdownload, .part...) y lo renombran al terminar. Aquí solo se pasa lo que cambia en la
 * carpeta (creado, cambiado, renombrado, borrado) al seguidor del núcleo
 * (nucleo/dominio/descargas.js), que sabe qué es una descarga.
 *
 * Lo bajado y la velocidad salen del tamaño del temporal, que se lee cada vez que crece (Gio
 * avisa como mucho una vez por segundo por archivo). El porcentaje solo llega si el navegador
 * lo manda al dock (com.canonical.Unity.LauncherEntry): Chrome, Edge y Brave solo lo hacen en
 * escritorios Unity o KDE, no en el GNOME de Ubuntu; Firefox nunca.
 *
 * Privacidad (CONTRIBUIR.md): los nombres de los archivos nunca van al registro.
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {protegido, registrarDepuracion, registrarInfo} from '../registro.js';
import {nombreFinal} from '../../nucleo/dominio/descargas.js';

/** Solo el aviso de progreso de un navegador cuenta (otras apps también usan el dock). */
const APP_NAVEGADOR = /chrom|brave|edge|vivaldi|opera|firefox|epiphany|web/i;

export class MonitorDescargas {
    /**
     * @param {object} opciones
     * @param {(tipo: string, nombre: string, nuevo?: string) => void} opciones.alCambiar -
     *   'creado' | 'cambiado' | 'renombrado' (nombre → nuevo) | 'borrado'.
     * @param {(fraccion: number|null) => void} opciones.alProgreso - Lo que dice el navegador.
     * @param {(nombre: string, bytes: number) => void} opciones.alTamano - Lo que mide un temporal.
     */
    constructor({alCambiar, alProgreso, alTamano}) {
        this._alCambiar = alCambiar;
        this._alProgreso = alProgreso;
        this._alTamano = alTamano;
        /** Se cancela al destruir: corta las lecturas de tamaño a medias. */
        this._cancelar = new Gio.Cancellable();
        /** Temporales cuyo tamaño se está leyendo (una lectura a la vez por archivo). */
        this._midiendo = new Set();
        this._carpeta = null;
        this._monitor = null;
        this._idProgreso = 0;
    }

    iniciar() {
        const ruta = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOWNLOAD);
        if (!ruta) {
            registrarInfo('Descargas: este usuario no tiene carpeta de descargas.');
            return;
        }
        this._carpeta = Gio.File.new_for_path(ruta);
        try {
            // Gio.File · monitor_directory (con WATCH_MOVES: un renombrado llega como uno solo).
            this._monitor = this._carpeta.monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null);
        } catch (error) {
            registrarDepuracion(`Descargas: no se puede mirar la carpeta (${error.code}).`);
            return;
        }
        this._monitor.connectObject('changed', protegido('descargas: cambio en la carpeta',
            (_monitor, archivo, otro, evento) => this._alCambiarCarpeta(archivo, otro, evento)), this);

        // Bus de sesión · interfaz com.canonical.Unity.LauncherEntry · señal Update (progreso para el dock).
        this._idProgreso = Gio.DBus.session.signal_subscribe(null, 'com.canonical.Unity.LauncherEntry', 'Update',
            null, null, Gio.DBusSignalFlags.NONE, protegido('descargas: progreso del navegador',
                (_conexion, _emisor, _ruta, _interfaz, _senal, parametros) => this._alRecibirProgreso(parametros)));
    }

    /**
     * Dirección de un archivo de la carpeta Descargas.
     * @param {string} nombre
     * @returns {string|null}
     */
    uriDe(nombre) {
        return this._carpeta?.get_child(nombre).get_uri() ?? null;
    }

    destruir() {
        this._cancelar.cancel();
        this._midiendo.clear();
        this._monitor?.disconnectObject(this);
        this._monitor?.cancel();
        this._monitor = null;
        if (this._idProgreso) {
            Gio.DBus.session.signal_unsubscribe(this._idProgreso);
            this._idProgreso = 0;
        }
        this._alCambiar = null;
        this._alProgreso = null;
        this._alTamano = null;
    }

    _alCambiarCarpeta(archivo, otro, evento) {
        const nombre = archivo?.get_basename();
        if (!nombre)
            return;
        switch (evento) {
        case Gio.FileMonitorEvent.CREATED:
        case Gio.FileMonitorEvent.MOVED_IN:
            this._alCambiar?.('creado', nombre);
            this._medir(archivo, nombre);
            break;
        case Gio.FileMonitorEvent.CHANGED:
            this._alCambiar?.('cambiado', nombre);
            this._medir(archivo, nombre);
            break;
        case Gio.FileMonitorEvent.RENAMED:
            if (otro)
                this._alCambiar?.('renombrado', nombre, otro.get_basename());
            break;
        case Gio.FileMonitorEvent.DELETED:
        case Gio.FileMonitorEvent.MOVED_OUT:
            this._alCambiar?.('borrado', nombre);
            break;
        default:
            break;
        }
    }

    /** Lee cuánto ocupa un temporal (asíncrono; nunca abre el archivo). */
    _medir(archivo, nombre) {
        if (nombreFinal(nombre) === null || this._midiendo.has(nombre))
            return;
        this._midiendo.add(nombre);
        // Gio.File · query_info_async (solo el tamaño).
        archivo.query_info_async(Gio.FILE_ATTRIBUTE_STANDARD_SIZE, Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_LOW,
            this._cancelar, protegido('descargas: medir', (_archivo, resultado) => {
                this._midiendo.delete(nombre);
                let info;
                try {
                    info = archivo.query_info_finish(resultado);
                } catch (error) {
                    // Ya terminó (se renombró), se canceló o se apagó el ajuste.
                    registrarDepuracion(`Descargas: no se pudo medir un temporal (${error.code}).`);
                    return;
                }
                this._alTamano?.(nombre, info.get_size());
            }));
    }

    _alRecibirProgreso(parametros) {
        const [app, propiedades] = parametros.deepUnpack();
        if (!APP_NAVEGADOR.test(app))
            return;
        const visible = propiedades['progress-visible']?.unpack();
        const progreso = propiedades.progress?.unpack();
        if (visible === false)
            this._alProgreso?.(null);
        else if (typeof progreso === 'number')
            this._alProgreso?.(progreso);
    }
}
