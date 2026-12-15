// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * ServicioDescanso — Capa 3 (servicio). "Descansa la vista" cada 20 minutos de uso.
 *
 * La cuenta la lleva el núcleo (nucleo/dominio/descanso.js). Este servicio le dice cuándo el
 * usuario deja el equipo y cuándo vuelve:
 *
 *   Meta.IdleMonitor (del núcleo de Mutter) · add_idle_watch (sin tocar teclado ni ratón
 *   DESCANSO_VISTA.INACTIVO_MS) y add_user_active_watch (volvió).
 *
 * Solo sabe si hay actividad, nunca qué se teclea o dónde se hace clic.
 */

import {registrarInfo, protegido} from '../registro.js';
import {DescansoVista} from '../../nucleo/dominio/descanso.js';
import {DESCANSO_VISTA} from '../../nucleo/constantes.js';

export class ServicioDescanso {
    /**
     * @param {object} opciones
     * @param {import('../../nucleo/contratos.js').Programador} opciones.programador
     * @param {() => void} opciones.alAvisar - Toca descansar.
     */
    constructor({programador, alAvisar}) {
        this._descanso = new DescansoVista({programador, alAvisar});
        this._monitor = null;
        this._idInactivo = 0;
        this._idActivo = 0;
    }

    iniciar() {
        this._monitor = global.backend.get_core_idle_monitor();
        // Meta.IdleMonitor · add_idle_watch: se llama cada vez que se cumple ese rato sin actividad.
        this._idInactivo = this._monitor.add_idle_watch(DESCANSO_VISTA.INACTIVO_MS, protegido('descanso: sin actividad', () => {
            this._descanso.establecerInactivo(true);
            if (this._idActivo)
                return;
            // Meta.IdleMonitor · add_user_active_watch: una sola vez, al volver.
            this._idActivo = this._monitor.add_user_active_watch(protegido('descanso: volvió', () => {
                this._idActivo = 0;
                this._descanso.establecerInactivo(false);
            }));
        }));
        this._descanso.iniciar();
        registrarInfo('Descanso de la vista listo.');
    }

    destruir() {
        this._descanso.destruir();
        if (this._idInactivo)
            this._monitor?.remove_watch(this._idInactivo);
        if (this._idActivo)
            this._monitor?.remove_watch(this._idActivo);
        this._idInactivo = 0;
        this._idActivo = 0;
        this._monitor = null;
    }
}
