// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitorImpresion — Capa 3 (servicio). Los trabajos de la impresora.
 *
 *   Bus del sistema · interfaz org.cups.cupsd.Notifier · señales JobCreated, JobState,
 *   JobProgress, JobStopped y JobCompleted (ruta /org/cups/cupsd/Notifier).
 *
 * CUPS manda esas señales a quien se haya suscrito (GNOME lo hace para sus propios avisos de
 * impresión); la isla solo las escucha. Entrega cada trabajo leído con leerTrabajoImpresion
 * (nucleo/dominio/impresion.js). Ni el nombre del documento ni el de la impresora van al registro.
 */

import Gio from 'gi://Gio';

import {registrarInfo, registrarDepuracion, protegido} from '../registro.js';
import {leerTrabajoImpresion} from '../../nucleo/dominio/impresion.js';

const INTERFAZ_CUPS = 'org.cups.cupsd.Notifier';
const RUTA_CUPS = '/org/cups/cupsd/Notifier';

export class MonitorImpresion {
    /**
     * @param {(trabajo: import('../../nucleo/dominio/impresion.js').TrabajoImpresion) => void} alCambiar
     */
    constructor(alCambiar) {
        this._alCambiar = alCambiar;
        this._bus = null;
        this._idSuscripcion = 0;
    }

    iniciar() {
        try {
            this._bus = Gio.DBus.system;
        } catch (error) {
            registrarDepuracion(`Impresora: sin bus del sistema (código ${error.code}).`);
            return;
        }
        // Bus del sistema · org.cups.cupsd.Notifier · todas sus señales (se filtran las de trabajos).
        this._idSuscripcion = this._bus.signal_subscribe(null, INTERFAZ_CUPS, null, RUTA_CUPS, null,
            Gio.DBusSignalFlags.NONE,
            protegido('impresora: aviso de CUPS', (_conexion, _remitente, _ruta, _interfaz, senal, parametros) =>
                this.recibir(senal, parametros.recursiveUnpack())));
        registrarInfo('Impresora lista.');
    }

    destruir() {
        if (this._idSuscripcion)
            this._bus?.signal_unsubscribe(this._idSuscripcion);
        this._idSuscripcion = 0;
        this._bus = null;
    }

    /**
     * Un aviso de CUPS (público para la prueba aislada, que no tiene CUPS).
     * @param {string} senal
     * @param {Array} argumentos
     */
    recibir(senal, argumentos) {
        if (!senal.startsWith('Job'))
            return;
        const trabajo = leerTrabajoImpresion(argumentos);
        if (!trabajo)
            return;
        registrarDepuracion(`Impresora: trabajo ${trabajo.id} → ${trabajo.estado}.`);
        this._alCambiar(trabajo);
    }
}
