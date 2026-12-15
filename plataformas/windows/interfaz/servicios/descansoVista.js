// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * ServicioDescanso — Capa 3: "Descansa la vista" cada 20 minutos de uso (como en Ubuntu).
 *
 * La cuenta la lleva el núcleo (nucleo/dominio/descanso.js). La parte nativa avisa con el
 * evento `inactividad` {inactivo} cuando el equipo lleva DESCANSO_VISTA.INACTIVO_MS sin
 * teclado ni ratón y cuando se vuelve a usar (nativo/src/ventana.rs). Solo sabe si hay
 * actividad, nunca qué se teclea o dónde se hace clic.
 */

import {escuchar} from './puente.js';
import {protegido, registrarInfo} from '../nucleo/registro.js';
import {DescansoVista} from '../nucleo/dominio/descanso.js';

export class ServicioDescanso {
    /**
     * @param {object} opciones
     * @param {import('../nucleo/contratos.js').Programador} opciones.programador
     * @param {() => void} opciones.alAvisar - Toca descansar.
     */
    constructor({programador, alAvisar}) {
        this._descanso = new DescansoVista({programador, alAvisar});
        this._dejarDeEscuchar = null;
    }

    async iniciar() {
        this._descanso.iniciar();
        const dejar = await escuchar('inactividad', protegido('descanso: actividad',
            ({inactivo}) => this._descanso.establecerInactivo(Boolean(inactivo))));
        if (this._destruido) {
            dejar?.();
            return;
        }
        this._dejarDeEscuchar = dejar;
        registrarInfo('Descanso de la vista listo.');
    }

    destruir() {
        this._destruido = true;
        this._dejarDeEscuchar?.();
        this._dejarDeEscuchar = null;
        this._descanso.destruir();
    }
}
