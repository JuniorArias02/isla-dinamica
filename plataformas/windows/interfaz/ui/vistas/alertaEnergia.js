// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * AlertaEnergia — cargador enchufado o desenchufado, con porcentaje y tiempo restante.
 * datos: {enchufado, porcentaje, llena, minutosRestantes}
 */

import {crear, ponerTexto} from '../dom.js';
import {ICONOS, cambiarIcono, icono} from '../iconos.js';
import {AnilloProgreso} from '../componentes/anilloProgreso.js';
import {formatearDuracionMin} from '../../nucleo/presentacion/formato.js';

/**
 * @param {object} datos
 * @returns {string} Ej. "80 % · llena en 1 h 5 min".
 */
function textoDetalle(datos) {
    const porcentaje = `${datos.porcentaje} %`;
    if (datos.enchufado) {
        if (datos.llena)
            return `${porcentaje} · Cargada`;
        const tiempo = datos.minutosRestantes ? ` · llena en ${formatearDuracionMin(datos.minutosRestantes)}` : '';
        return `${porcentaje}${tiempo}`;
    }
    const tiempo = datos.minutosRestantes ? ` · quedan ${formatearDuracionMin(datos.minutosRestantes)}` : '';
    return `${porcentaje}${tiempo}`;
}

export class AlertaEnergia {
    constructor() {
        this._icono = icono(ICONOS.RAYO, 'isla-alerta-icono');
        this._titulo = crear('span', 'isla-alerta-titulo');
        this._detalle = crear('span', 'isla-alerta-detalle');
        this._anillo = new AnilloProgreso('isla-anillo-alerta', crear('span', 'isla-anillo-texto'));
        this._textoAnillo = this._anillo.elemento.querySelector('.isla-anillo-texto');
        this.elemento = crear('div', 'isla-alerta isla-alerta-energia', [
            crear('div', 'isla-alerta-circulo', [this._icono]),
            crear('div', 'isla-alerta-textos', [this._titulo, this._detalle]),
            this._anillo.elemento,
        ]);
    }

    /** @param {object} datos */
    actualizar(datos) {
        cambiarIcono(this._icono, datos.enchufado ? ICONOS.RAYO : ICONOS.BATERIA);
        this.elemento.classList.toggle('isla-enchufado', Boolean(datos.enchufado));
        ponerTexto(this._titulo, datos.enchufado ? 'Cargando' : 'Desenchufado');
        ponerTexto(this._detalle, textoDetalle(datos));
        ponerTexto(this._textoAnillo, `${datos.porcentaje}`);
        this.elemento.classList.toggle('isla-bateria-baja', datos.porcentaje <= 20);
        this._anillo.establecer(datos.porcentaje / 100);
    }

    /** Al aparecer, el aro se llena desde cero. */
    animarEntrada() {
        const porcentaje = Number(this._textoAnillo.textContent);
        this._anillo.establecer(porcentaje / 100, {desdeCero: true});
    }
}
