// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitorReloj (capa 3: servicios) — hora y fecha en español.
 * Excepción permitida: un temporizador de UNA sola vez, programado justo al siguiente
 * cambio de minuto (no pregunta cada segundo).
 */

import {protegido} from '../nucleo/registro.js';

const MS_POR_MINUTO = 60 * 1000;

export class MonitorReloj {
    /** @param {Function} alCambiar - Recibe {hora: '10:42', fecha: 'domingo, 29 nov', fechaCompleta: ms}. */
    constructor(alCambiar) {
        this._alCambiar = alCambiar;
        this._idTic = 0;
        this._formatoHora = new Intl.DateTimeFormat('es', {hour: '2-digit', minute: '2-digit', hour12: false});
        this._formatoFecha = new Intl.DateTimeFormat('es', {weekday: 'long', day: 'numeric', month: 'short'});
    }

    iniciar() {
        this._tic();
    }

    destruir() {
        if (this._idTic)
            clearTimeout(this._idTic);
        this._idTic = 0;
    }

    _tic() {
        const ahora = new Date();
        this._alCambiar({
            hora: this._formatoHora.format(ahora),
            fecha: this._formatoFecha.format(ahora),
            fechaCompleta: ahora.getTime(),
        });
        const hastaSiguienteMinuto = MS_POR_MINUTO - (ahora.getSeconds() * 1000 + ahora.getMilliseconds());
        this._idTic = setTimeout(protegido('reloj: tic', () => this._tic()), hastaSiguienteMinuto + 20);
    }
}
