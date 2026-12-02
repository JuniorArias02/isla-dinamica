// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * AlertaIndicador — volumen o brillo: icono, barra y porcentaje.
 * datos: {tipo: TIPOS_INDICADOR, nivel: 0–1, silenciado?: boolean}
 */

import {crear, ponerTexto} from '../dom.js';
import {ICONOS, cambiarIcono, icono} from '../iconos.js';
import {BarraNivel} from '../componentes/barraNivel.js';
import {TIPOS_INDICADOR} from '../../logica/constantes.js';

export class AlertaIndicador {
    constructor() {
        this._icono = icono(ICONOS.VOLUMEN, 'isla-indicador-icono');
        this._barra = new BarraNivel('isla-barra-indicador');
        this._porcentaje = crear('span', 'isla-indicador-porcentaje');
        this.elemento = crear('div', 'isla-alerta isla-alerta-compacta isla-alerta-indicador', [
            this._icono, this._barra.elemento, this._porcentaje,
        ]);
    }

    /** @param {{tipo: string, nivel: number, silenciado?: boolean}} datos */
    actualizar(datos) {
        const brillo = datos.tipo === TIPOS_INDICADOR.BRILLO;
        const silenciado = !brillo && (datos.silenciado || datos.nivel <= 0);
        cambiarIcono(this._icono, brillo ? ICONOS.BRILLO : silenciado ? ICONOS.VOLUMEN_SILENCIADO : ICONOS.VOLUMEN);
        this._barra.establecer(silenciado ? 0 : datos.nivel);
        this.elemento.classList.toggle('isla-silenciado', silenciado);
        ponerTexto(this._porcentaje, `${Math.round((silenciado ? 0 : datos.nivel) * 100)}`);
    }
}
