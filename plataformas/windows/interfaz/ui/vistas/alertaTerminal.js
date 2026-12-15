// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * AlertaTerminal — la terminal terminó un comando (su aviso "Comando completado"):
 *
 *   [>_]  Terminó
 *         PowerShell
 *
 * Los textos salen del núcleo (nucleo/dominio/terminal.js), como en Ubuntu.
 */

import {crear, ponerTexto} from '../dom.js';
import {ICONOS, icono} from '../iconos.js';
import {textosComandoTerminado} from '../../nucleo/dominio/terminal.js';

export class AlertaTerminal {
    constructor() {
        this._titulo = crear('span', 'isla-alerta-titulo');
        this._detalle = crear('span', 'isla-alerta-detalle');
        this.elemento = crear('div', 'isla-alerta isla-alerta-terminal', [
            crear('div', 'isla-alerta-circulo', [icono(ICONOS.TERMINAL, 'isla-alerta-icono')]),
            crear('div', 'isla-alerta-textos', [this._titulo, this._detalle]),
        ]);
    }

    /** @param {object} datos - Los de la notificación de la terminal. */
    actualizar(datos) {
        const {titulo, detalle} = textosComandoTerminado(datos);
        ponerTexto(this._titulo, titulo);
        ponerTexto(this._detalle, detalle);
    }
}
