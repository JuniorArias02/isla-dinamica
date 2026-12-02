// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MenuContextual (capa 1: presentación) — menú del clic derecho, debajo de la isla:
 * estilo, texto de los mensajes (modo privado), ajustes, ocultar la isla, registro de errores y salir. Lo que hace cada opción llega en `acciones`.
 */

import {crear, crearBoton, ponerTexto} from './dom.js';
import {animar} from './movimiento.js';
import {AJUSTES, ajuste, guardarAjuste} from '../logica/ajustes.js';
import {definicionDe} from './estilos/estilos.js';
import {DURACION_CONTENIDO_ENTRADA_MS, DURACION_CONTENIDO_SALIDA_MS} from '../logica/constantes.js';

export class MenuContextual {
    /**
     * @param {object} acciones - {cambiarEstilo(estilo), abrirAjustes, ocultar, abrirRegistro, salir}.
     * @param {Function} alCambiar - Se llama al abrir o cerrar (la zona de clic cambia).
     */
    constructor(acciones, alCambiar) {
        this._alCambiar = alCambiar;
        this._textoEstilo = crear('span');
        this._textoPrivado = crear('span');
        const opcion = (hijos, alPulsar) => crearBoton('isla-menu-opcion', hijos, () => {
            this.cerrar();
            alPulsar();
        });
        this.elemento = crear('div', 'isla-menu isla-oculto', [
            opcion([this._textoEstilo], () => {
                acciones.cambiarEstilo(definicionDe(ajuste(AJUSTES.ESTILO_ISLA)).alternativo);
            }),
            opcion([this._textoPrivado], () => {
                guardarAjuste(AJUSTES.NOTIFICACIONES_PRIVADAS, !ajuste(AJUSTES.NOTIFICACIONES_PRIVADAS));
            }),
            opcion(['Ajustes (clima y más)…'], () => acciones.abrirAjustes()),
            opcion(['Ocultar la isla'], () => acciones.ocultar()),
            opcion(['Abrir el registro de errores'], () => acciones.abrirRegistro()),
            crear('div', 'isla-menu-separador'),
            opcion(['Salir de la Isla Dinámica'], () => acciones.salir()),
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
        const otro = definicionDe(definicionDe(ajuste(AJUSTES.ESTILO_ISLA)).alternativo);
        ponerTexto(this._textoEstilo, `Cambiar a ${otro.nombre}`);
        ponerTexto(this._textoPrivado, ajuste(AJUSTES.NOTIFICACIONES_PRIVADAS)
            ? 'Mostrar el texto de los mensajes' : 'Ocultar el texto de los mensajes');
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
