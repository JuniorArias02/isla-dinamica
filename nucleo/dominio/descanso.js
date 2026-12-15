// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Descanso de la vista — núcleo (sin plataforma). Regla 20-20-20: cada 20 minutos frente a la
 * pantalla, mirar algo lejos 20 segundos.
 *
 * Cuenta el tiempo de uso con un temporizador de una sola vez (DESCANSO_VISTA.CADA_MS) que se
 * vuelve a programar tras cada aviso. Si el usuario deja el equipo (la plataforma avisa con
 * establecerInactivo), la cuenta se para; al volver, empieza de nuevo: ya descansó.
 */

import {DESCANSO_VISTA} from '../constantes.js';

/** Lo que muestra el aviso. */
export const DATOS_AVISO_DESCANSO = Object.freeze({
    icono: 'ojo',
    tono: 'verde',
    titulo: 'Descansa la vista',
    detalle: 'Mira algo lejos 20 segundos',
});

export class DescansoVista {
    /**
     * @param {object} opciones
     * @param {import('../contratos.js').Programador} opciones.programador
     * @param {() => void} opciones.alAvisar - Toca descansar.
     */
    constructor({programador, alAvisar}) {
        this._programador = programador;
        this._alAvisar = alAvisar;
        this._id = null;
        this._inactivo = false;
    }

    iniciar() {
        this._programar();
    }

    /**
     * El usuario dejó el equipo (true) o volvió (false).
     * @param {boolean} inactivo
     */
    establecerInactivo(inactivo) {
        if (inactivo === this._inactivo)
            return;
        this._inactivo = inactivo;
        this._cancelar();
        if (!inactivo)
            this._programar();
    }

    destruir() {
        this._cancelar();
    }

    _programar() {
        this._cancelar();
        this._id = this._programador.programar(DESCANSO_VISTA.CADA_MS, () => {
            this._id = null;
            this._alAvisar();
            this._programar();
        });
    }

    _cancelar() {
        this._programador.cancelar(this._id);
        this._id = null;
    }
}
