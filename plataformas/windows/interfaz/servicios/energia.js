// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitorEnergia (capa 3: servicios) — cargador enchufado o desenchufado.
 * Evento `energia` de la parte nativa (PowerManager de Windows, sin sondeo).
 * Solo avisa cuando CAMBIA el cargador; el primer dato solo sirve de referencia.
 */

import {escuchar, invocar} from './puente.js';
import {protegido, registrarInfo} from '../nucleo/registro.js';

export const EVENTOS_ENERGIA = Object.freeze({ENCHUFADO: 'enchufado', DESENCHUFADO: 'desenchufado'});

export class MonitorEnergia {
    /**
     * @param {Function} alCambiar - Recibe (evento: EVENTOS_ENERGIA, datos: {porcentaje, llena, minutosRestantes}).
     * @param {Function} [alCambiarBateria] - Recibe {porcentaje, cargando, llena, minutosRestantes}
     *   con cada aviso (para el centro de control).
     */
    constructor(alCambiar, alCambiarBateria = null) {
        this._alCambiar = alCambiar;
        this._alCambiarBateria = alCambiarBateria;
        this._enchufado = null;
        this._dejarDeEscuchar = null;
    }

    async iniciar() {
        this._dejarDeEscuchar = await escuchar('energia', protegido('energía: evento', datos => this._alRecibir(datos)));
        const inicial = await invocar('energia_estado');
        if (inicial)
            this._alRecibir(inicial);
    }

    destruir() {
        this._dejarDeEscuchar?.();
        this._dejarDeEscuchar = null;
    }

    /** @param {{hayBateria: boolean, enchufado: boolean, porcentaje: number, llena: boolean, minutosRestantes: number|null}} datos */
    _alRecibir(datos) {
        if (!datos?.hayBateria)
            return;
        this._alCambiarBateria?.({
            porcentaje: Math.round(datos.porcentaje),
            cargando: Boolean(datos.enchufado && !datos.llena),
            llena: Boolean(datos.llena),
            minutosRestantes: datos.minutosRestantes ?? null,
        });
        const anterior = this._enchufado;
        this._enchufado = datos.enchufado;
        if (anterior === null || anterior === datos.enchufado)
            return;
        registrarInfo(`Energía: cargador ${datos.enchufado ? 'enchufado' : 'desenchufado'}.`);
        this._alCambiar(datos.enchufado ? EVENTOS_ENERGIA.ENCHUFADO : EVENTOS_ENERGIA.DESENCHUFADO, {
            porcentaje: Math.round(datos.porcentaje),
            llena: datos.llena,
            minutosRestantes: datos.minutosRestantes,
        });
    }
}
