// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitorUsb — Capa 3 (servicio). Memorias USB: al conectarlas y al expulsarlas desde la isla.
 *
 *   Gio.VolumeMonitor · señales mount-added / mount-removed.
 *   Gio.File · query_filesystem_info_async: tamaño y espacio libre (sin abrir nada).
 *   Gio.Mount · eject_with_operation (o unmount_with_operation si no se puede expulsar).
 *
 * Solo cuentan las memorias de una unidad extraíble (no los discos internos ni las carpetas de
 * red). Las que ya estaban al activar la isla no se avisan. Los nombres nunca van al registro.
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {registrarInfo, registrarDepuracion, protegido} from '../registro.js';

const ATRIBUTOS_ESPACIO = 'filesystem::size,filesystem::free';

/**
 * ¿Es una memoria que se puede sacar (USB, tarjeta SD)?
 * @param {Gio.Mount} montaje
 * @returns {boolean}
 */
function esMemoriaExtraible(montaje) {
    if (montaje.is_shadowed())
        return false;
    const unidad = montaje.get_drive();
    if (!unidad || !(unidad.is_removable() || unidad.is_media_removable()))
        return false;
    return montaje.can_eject() || montaje.can_unmount();
}

export class MonitorUsb {
    /**
     * @param {object} opciones
     * @param {(evento: import('../../nucleo/dominio/usb.js').EventoUsb) => void} opciones.alAvisar
     * @param {(id: string) => void} opciones.alQuitar - La memoria ya no está (su aviso sobra).
     */
    constructor({alAvisar, alQuitar}) {
        this._alAvisar = alAvisar;
        this._alQuitar = alQuitar;
        this._monitor = null;
        this._cancelable = new Gio.Cancellable();
        /** @type {Map<string, Gio.Mount>} */
        this._memorias = new Map();
        this._siguienteId = 1;
    }

    iniciar() {
        this._monitor = Gio.VolumeMonitor.get();
        // Gio.VolumeMonitor · señales mount-added / mount-removed.
        this._monitor.connectObject(
            'mount-added', protegido('usb: memoria conectada', (_monitor, montaje) => this._alConectar(montaje)),
            'mount-removed', protegido('usb: memoria quitada', (_monitor, montaje) => this._alDesmontar(montaje)),
            this);
        registrarInfo('Memorias USB listas.');
    }

    destruir() {
        this._cancelable.cancel();
        this._monitor?.disconnectObject(this);
        this._monitor = null;
        this._memorias.clear();
    }

    /**
     * Expulsa la memoria; al terminar avisa "Ya puedes sacarla" (o que está en uso).
     * @param {string} id
     */
    expulsar(id) {
        const montaje = this._memorias.get(id);
        if (!montaje)
            return;
        const nombre = montaje.get_name();
        const alTerminar = protegido('usb: expulsada', (_montaje, resultado) => {
            try {
                if (montaje.can_eject())
                    montaje.eject_with_operation_finish(resultado);
                else
                    montaje.unmount_with_operation_finish(resultado);
                this._alAvisar({tipo: 'expulsada', id, nombre});
            } catch (error) {
                // Solo el código del error: su mensaje lleva el nombre de la memoria.
                registrarDepuracion(`USB: no se pudo expulsar (código ${error.code}).`);
                if (error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED) ||
                    error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.FAILED_HANDLED))
                    return;
                this._alAvisar({tipo: error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.BUSY) ? 'en-uso' : 'fallo', id, nombre});
            }
        });
        // Sin diálogo propio: si hay archivos abiertos, la operación falla con "ocupado".
        const operacion = new Gio.MountOperation();
        // Gio.Mount · eject_with_operation / unmount_with_operation.
        if (montaje.can_eject())
            montaje.eject_with_operation(Gio.MountUnmountFlags.NONE, operacion, this._cancelable, alTerminar);
        else
            montaje.unmount_with_operation(Gio.MountUnmountFlags.NONE, operacion, this._cancelable, alTerminar);
    }

    /**
     * Abre la memoria en Archivos.
     * @param {string} id
     */
    abrir(id) {
        const montaje = this._memorias.get(id);
        if (!montaje)
            return;
        // Gio.AppInfo · launch_default_for_uri (la app de carpetas del usuario).
        Gio.AppInfo.launch_default_for_uri(montaje.get_root().get_uri(), global.create_app_launch_context(0, -1));
    }

    _alConectar(montaje) {
        if (!esMemoriaExtraible(montaje))
            return;
        const id = String(this._siguienteId++);
        this._memorias.set(id, montaje);
        const nombre = montaje.get_name();
        const raiz = montaje.get_root();
        // Gio.File · query_filesystem_info_async: tamaño y libre.
        raiz.query_filesystem_info_async(ATRIBUTOS_ESPACIO, GLib.PRIORITY_DEFAULT, this._cancelable,
            protegido('usb: espacio de la memoria', (_raiz, resultado) => {
                let tamanoBytes = null;
                let libreBytes = null;
                try {
                    const info = raiz.query_filesystem_info_finish(resultado);
                    tamanoBytes = Number(info.get_attribute_uint64('filesystem::size')) || null;
                    libreBytes = info.has_attribute('filesystem::free')
                        ? Number(info.get_attribute_uint64('filesystem::free')) : null;
                } catch (error) {
                    if (error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                        return;
                    registrarDepuracion(`USB: sin el tamaño de la memoria (código ${error.code}).`);
                }
                if (this._memorias.has(id))
                    this._alAvisar({tipo: 'conectada', id, nombre, tamanoBytes, libreBytes});
            }));
    }

    _alDesmontar(montaje) {
        for (const [id, conocido] of this._memorias) {
            if (conocido !== montaje)
                continue;
            this._memorias.delete(id);
            this._alQuitar(id);
        }
    }
}
