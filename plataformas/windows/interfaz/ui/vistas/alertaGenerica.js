// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * AlertaGenerica — para los tipos de aviso que aún no tienen vista propia en Windows
 * (notificaciones, modos...): icono, título y detalle.
 * datos: {titulo?, detalle?, cuerpo?, aplicacion?}
 */

import {crear, ponerTexto} from '../dom.js';
import {ICONOS, icono} from '../iconos.js';

export class AlertaGenerica {
    constructor() {
        this._titulo = crear('span', 'isla-alerta-titulo');
        this._detalle = crear('span', 'isla-alerta-detalle');
        this.elemento = crear('div', 'isla-alerta isla-alerta-generica', [
            crear('div', 'isla-alerta-circulo', [icono(ICONOS.CAMPANA, 'isla-alerta-icono')]),
            crear('div', 'isla-alerta-textos', [this._titulo, this._detalle]),
        ]);
    }

    /** @param {object} datos */
    actualizar(datos) {
        ponerTexto(this._titulo, datos.titulo ?? datos.aplicacion ?? 'Aviso');
        ponerTexto(this._detalle, datos.detalle ?? datos.cuerpo ?? '');
    }
}
