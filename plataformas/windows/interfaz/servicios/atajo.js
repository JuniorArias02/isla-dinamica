// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * ServicioAtajo (capa 3: servicios) — los atajos de teclado que funcionan desde cualquier app:
 * "abrir" (abre y cierra la isla) y "bandeja" (guarda lo copiado en la bandeja). La parte nativa
 * (nativo/src/servicios/atajo.rs) los registra en Windows y avisa con el evento `atajo` {cual}
 * al pulsar uno (sin sondeo).
 *
 *   establecer(texto, cual) → registra "Win+Alt+I" ("" lo quita). Devuelve si Windows lo aceptó.
 *
 * Lo usan la isla (registra el guardado al arrancar y escucha el evento) y la ventana de
 * Ajustes (al cambiarlo, para decir si otra app ya usa esa combinación).
 */

import {escuchar, invocar} from './puente.js';
import {combinacionDeAtajo} from '../logica/atajo.js';
import {protegido} from '../nucleo/registro.js';

export class ServicioAtajo {
    /** @param {((cual: string) => void)|null} [alPulsar] - Se llama al pulsar un atajo (solo la isla). */
    constructor(alPulsar = null) {
        this._alPulsar = alPulsar;
        this._dejarDeEscuchar = null;
    }

    async iniciar() {
        if (this._alPulsar)
            this._dejarDeEscuchar = await escuchar('atajo', protegido('atajo: pulsado', datos => this._alPulsar(datos?.cual ?? 'abrir')));
    }

    /**
     * @param {string} texto - Como lo guarda Ajustes ("Win+Alt+I"; "" = sin atajo).
     * @param {'abrir'|'bandeja'} [cual]
     * @returns {Promise<boolean>}
     */
    async establecer(texto, cual = 'abrir') {
        const combinacion = combinacionDeAtajo(texto);
        return Boolean(await invocar('atajo_establecer', {...combinacion ?? {}, cual}));
    }

    destruir() {
        this._dejarDeEscuchar?.();
        this._dejarDeEscuchar = null;
    }
}
