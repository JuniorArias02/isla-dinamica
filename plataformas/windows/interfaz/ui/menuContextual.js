// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MenuContextual (capa 1: presentación) — menú del clic derecho, debajo de la isla: ajustes,
 * ocultar la isla y salir. Lo demás (estilo, modo privado) está en Ajustes y el registro de
 * errores en el icono junto al reloj. Lo que hace cada opción llega en `acciones`.
 */

import {crear, crearBoton} from './dom.js';
import {animar} from './movimiento.js';
import {DURACION_CONTENIDO_ENTRADA_MS, DURACION_CONTENIDO_SALIDA_MS} from '../logica/constantes.js';

export class MenuContextual {
    /**
     * @param {object} acciones - {abrirAjustes, ocultar, salir}.
     * @param {Function} alCambiar - Se llama al abrir o cerrar (la zona de clic cambia).
     */
    constructor(acciones, alCambiar) {
        this._alCambiar = alCambiar;
        const opcion = (hijos, alPulsar) => crearBoton('isla-menu-opcion', hijos, () => {
            this.cerrar();
            alPulsar();
        });
        this.elemento = crear('div', 'isla-menu isla-oculto', [
            opcion(['Ajustes'], () => acciones.abrirAjustes()),
            opcion(['Ocultar la isla'], () => acciones.ocultar()),
            crear('div', 'isla-menu-separador'),
            opcion(['Salir'], () => acciones.salir()),
        ]);
        this._abierto = false;
    }

    /** @returns {boolean} */
    get abierto() {
        return this._abierto;
    }

    /** @param {number} arriba - Distancia desde arriba de la ventana (justo debajo de la isla). */
    abrir(arriba) {
        this.elemento.style.top = `${Math.round(arriba)}px`;
        this._abierto = true;
        this.elemento.classList.remove('isla-oculto');
        animar(this.elemento, {'opacity': '0', 'margin-top': '-6px'}, {duracion: 0});
        animar(this.elemento, {'opacity': '1', 'margin-top': '0px'}, {duracion: DURACION_CONTENIDO_ENTRADA_MS});
        this._alCambiar();
    }

    cerrar() {
        if (!this._abierto)
            return;
        this._abierto = false;
        animar(this.elemento, {opacity: '0'}, {duracion: DURACION_CONTENIDO_SALIDA_MS}).then(terminado => {
            if (terminado && !this._abierto)
                this.elemento.classList.add('isla-oculto');
            this._alCambiar();
        });
    }
}
