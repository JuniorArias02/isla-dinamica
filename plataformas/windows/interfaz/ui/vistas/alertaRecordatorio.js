// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * AlertaRecordatorio — aviso de un evento creado desde la isla: "Cita con el médico ·
 * En 15 min", con "Listo" para quitarlo.
 * datos: {titulo, detalle}
 */

import {crear, crearBoton, ponerTexto} from '../dom.js';
import {ICONOS, icono} from '../iconos.js';

export class AlertaRecordatorio {
    /** @param {{listo: Function}} acciones - Quita el aviso. */
    constructor(acciones) {
        this._titulo = crear('span', 'isla-alerta-titulo');
        this._detalle = crear('span', 'isla-alerta-detalle');
        this.elemento = crear('div', 'isla-alerta isla-alerta-recordatorio', [
            crear('div', 'isla-alerta-circulo', [icono(ICONOS.CALENDARIO, 'isla-alerta-icono')]),
            crear('div', 'isla-alerta-textos', [this._titulo, this._detalle]),
            crearBoton('isla-boton-pastilla isla-boton-claro', ['Listo'], () => acciones.listo()),
        ]);
    }

    /** @param {{titulo: string, detalle: string}} datos */
    actualizar(datos) {
        ponerTexto(this._titulo, datos.titulo);
        ponerTexto(this._detalle, datos.detalle);
    }
}
