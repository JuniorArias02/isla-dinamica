// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * AlertaModo — aviso breve al activar o desactivar Bloq Mayús (en Windows no hay "No molestar"
 * ni modo avión que avisar):
 *
 *   [⇧]  Mayúsculas
 *        Activadas
 *
 * datos: {modo, activo}. El círculo se pinta cuando está activo.
 */

import {crear, ponerTexto} from '../dom.js';
import {ICONOS, icono} from '../iconos.js';

export class AlertaModo {
    constructor() {
        this._titulo = crear('span', 'isla-alerta-titulo');
        this._estado = crear('span', 'isla-alerta-detalle');
        this.elemento = crear('div', 'isla-alerta isla-alerta-modo', [
            crear('div', 'isla-alerta-circulo', [icono(ICONOS.MAYUSCULAS, 'isla-alerta-icono')]),
            crear('div', 'isla-alerta-textos', [this._titulo, this._estado]),
        ]);
    }

    /** @param {{modo: string, activo: boolean}} datos */
    actualizar({activo}) {
        ponerTexto(this._titulo, 'Mayúsculas');
        ponerTexto(this._estado, activo ? 'Activadas' : 'Desactivadas');
        this.elemento.classList.toggle('isla-activo', Boolean(activo));
    }
}
