// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitorMayusculas — Capa 3: Bloq Mayús se encendió o se apagó (aviso pequeño, como en Ubuntu).
 *
 * Evento `mayusculas` {activas} de la parte nativa (nativo/src/ventana.rs): solo su estado,
 * nunca las teclas, y solo cuando cambia.
 */

import {escuchar} from './puente.js';
import {protegido} from '../nucleo/registro.js';

export class MonitorMayusculas {
    /** @param {(activas: boolean) => void} alCambiar */
    constructor(alCambiar) {
        this._alCambiar = alCambiar;
        this._dejarDeEscuchar = null;
    }

    async iniciar() {
        const dejar = await escuchar('mayusculas', protegido('mayúsculas: evento',
            ({activas}) => this._alCambiar?.(Boolean(activas))));
        if (this._alCambiar)
            this._dejarDeEscuchar = dejar;
        else
            dejar?.();
    }

    destruir() {
        this._dejarDeEscuchar?.();
        this._dejarDeEscuchar = null;
        this._alCambiar = null;
    }
}
