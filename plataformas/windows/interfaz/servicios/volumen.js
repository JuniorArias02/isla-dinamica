// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * CapturadorVolumen (capa 3: servicios) — el volumen cambió (teclas, mezclador...).
 * Evento `volumen` de la parte nativa (aviso de CoreAudio de Windows, sin sondeo).
 * El recuadro de volumen de Windows 11 no se puede quitar: la isla se muestra además.
 */

import {escuchar} from './puente.js';
import {TIPOS_INDICADOR} from '../logica/constantes.js';
import {protegido} from '../nucleo/registro.js';

export class CapturadorVolumen {
    /** @param {Function} alCambiar - Recibe {tipo: TIPOS_INDICADOR.VOLUMEN, nivel: 0–1, silenciado}. */
    constructor(alCambiar) {
        this._alCambiar = alCambiar;
        this._dejarDeEscuchar = null;
    }

    async iniciar() {
        this._dejarDeEscuchar = await escuchar('volumen', protegido('volumen: evento', datos => {
            this._alCambiar({tipo: TIPOS_INDICADOR.VOLUMEN, nivel: Number(datos.nivel) || 0, silenciado: Boolean(datos.silenciado)});
        }));
    }

    destruir() {
        this._dejarDeEscuchar?.();
        this._dejarDeEscuchar = null;
    }
}
