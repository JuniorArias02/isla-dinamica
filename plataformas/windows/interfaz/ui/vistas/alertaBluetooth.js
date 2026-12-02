// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * AlertaBluetooth — auriculares conectados o desconectados, con su batería.
 * datos: {titulo, detalle, conectado, bateria: number|null}
 */

import {crear, mostrar, ponerTexto} from '../dom.js';
import {ICONOS, icono} from '../iconos.js';
import {AnilloProgreso} from '../componentes/anilloProgreso.js';

export class AlertaBluetooth {
    constructor() {
        this._titulo = crear('span', 'isla-alerta-titulo');
        this._detalle = crear('span', 'isla-alerta-detalle');
        this._anillo = new AnilloProgreso('isla-anillo-alerta', crear('span', 'isla-anillo-texto'));
        this._textoAnillo = this._anillo.elemento.querySelector('.isla-anillo-texto');
        this.elemento = crear('div', 'isla-alerta isla-alerta-bluetooth', [
            crear('div', 'isla-alerta-circulo', [icono(ICONOS.AURICULARES, 'isla-alerta-icono')]),
            crear('div', 'isla-alerta-textos', [this._titulo, this._detalle]),
            this._anillo.elemento,
        ]);
        this._bateria = null;
    }

    /** @param {object} datos */
    actualizar(datos) {
        ponerTexto(this._titulo, datos.titulo);
        ponerTexto(this._detalle, datos.detalle);
        this.elemento.classList.toggle('isla-desconectado', !datos.conectado);
        const conBateria = datos.conectado && Number.isFinite(datos.bateria);
        mostrar(this._anillo.elemento, conBateria);
        this._bateria = conBateria ? datos.bateria : null;
        if (conBateria) {
            ponerTexto(this._textoAnillo, `${datos.bateria}`);
            this._anillo.establecer(datos.bateria / 100);
        }
    }

    animarEntrada() {
        if (this._bateria !== null)
            this._anillo.establecer(this._bateria / 100, {desdeCero: true});
    }
}
