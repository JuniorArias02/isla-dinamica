// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitorPantallas — Capa 3: "Pantalla conectada", con Extender / Duplicar (como en Ubuntu).
 *
 * La parte nativa avisa con el evento `pantallas` cuando se enchufa o quita una, o cambia el
 * modo de Win + P (nativo/src/ventana.rs). Aquí se leen (`pantallas_leer`) y se entregan
 * {pantallas, modo, puedeCambiar}; el controlador decide qué avisar. La primera lectura solo
 * sirve de referencia (las que ya estaban no se avisan). Los nombres no van al registro.
 */

import {escuchar, invocar} from './puente.js';
import {protegido, registrarDepuracion} from '../nucleo/registro.js';

export class MonitorPantallas {
    /** @param {(estado: {pantallas: object[], modo: string|null, puedeCambiar: boolean}) => void} alCambiar */
    constructor(alCambiar) {
        this._alCambiar = alCambiar;
        this._dejarDeEscuchar = null;
    }

    async iniciar() {
        const dejar = await escuchar('pantallas', protegido('pantallas: evento', () => this._leer()));
        if (!this._alCambiar) {
            dejar?.();
            return;
        }
        this._dejarDeEscuchar = dejar;
        await this._leer();
    }

    destruir() {
        this._dejarDeEscuchar?.();
        this._dejarDeEscuchar = null;
        this._alCambiar = null;
    }

    /** @param {string} modo - MODOS_PANTALLA.EXTENDER o DUPLICAR. */
    cambiarModo(modo) {
        registrarDepuracion(`Pantallas: modo ${modo}.`);
        return invocar('pantallas_cambiar_modo', {modo});
    }

    async _leer() {
        const estado = await invocar('pantallas_leer');
        if (estado && Array.isArray(estado.pantallas))
            this._alCambiar?.({pantallas: estado.pantallas, modo: estado.modo ?? null, puedeCambiar: Boolean(estado.puedeCambiar)});
    }
}
