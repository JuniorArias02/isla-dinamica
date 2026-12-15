// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitorMayusculas — Capa 3 (servicio). Bloq Mayús: activado o desactivado.
 *
 *   Clutter.Keymap (del asiento por defecto) · señal state-changed · get_caps_lock_state().
 *   (El mismo que usa GNOME para avisar de las mayúsculas en la pantalla de bloqueo.)
 *
 * Solo avisa cuando cambia: el estado al activar la isla no cuenta. Nunca mira las teclas.
 */

import Clutter from 'gi://Clutter';

import {registrarInfo, protegido} from '../registro.js';

export class MonitorMayusculas {
    /**
     * @param {(activas: boolean) => void} alCambiar
     */
    constructor(alCambiar) {
        this._alCambiar = alCambiar;
        this._mapa = null;
        this._activas = false;
    }

    iniciar() {
        this._mapa = Clutter.get_default_backend().get_default_seat().get_keymap();
        this._activas = this._mapa.get_caps_lock_state();
        // Clutter.Keymap · señal state-changed (Bloq Mayús, Bloq Num…).
        this._mapa.connectObject('state-changed', protegido('mayúsculas: cambio', () => {
            const activas = this._mapa.get_caps_lock_state();
            if (activas === this._activas)
                return;
            this._activas = activas;
            this._alCambiar(activas);
        }), this);
        registrarInfo('Bloq Mayús listo.');
    }

    destruir() {
        this._mapa?.disconnectObject(this);
        this._mapa = null;
    }
}
