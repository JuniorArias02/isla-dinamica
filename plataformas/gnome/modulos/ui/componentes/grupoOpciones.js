// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * GrupoOpciones — botones de opción única en una fila (Capa 1, sin lógica de negocio).
 *
 *   ( Con hora | Todo el día )        estilo "segmentos"
 *   (15 min)(30 min)(1 h)(2 h)        estilo "fichas"
 *
 * La opción elegida lleva la pseudoclase `checked`. Los colores van en el CSS.
 */

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {protegido} from '../../registro.js';

export const GrupoOpciones = GObject.registerClass(
class GrupoOpciones extends St.BoxLayout {
    /**
     * @param {object} opciones
     * @param {string} opciones.claseCaja - Clase CSS de la fila.
     * @param {string} opciones.claseBoton - Clase CSS de cada botón.
     * @param {Function} [opciones.alCambiar] - Recibe el valor que elige el usuario.
     */
    _init({claseCaja, claseBoton, alCambiar = null}) {
        super._init({style_class: claseCaja, x_expand: true});
        this._claseBoton = claseBoton;
        this._alCambiar = alCambiar;
        /** @type {{boton: St.Button, valor: *}[]} */
        this._botones = [];
        this.valor = null;
        this.connect('destroy', () => {
            this._alCambiar = null;
        });
    }

    /**
     * @param {{valor: *, texto: string}[]} opciones
     * @param {*} valor - La elegida.
     */
    establecerOpciones(opciones, valor) {
        this.destroy_all_children();
        this._botones = opciones.map(opcion => {
            const boton = new St.Button({
                style_class: this._claseBoton,
                label: opcion.texto,
                can_focus: true,
                x_expand: true,
                x_align: Clutter.ActorAlign.FILL,
            });
            boton.connect('clicked', protegido('opciones: elegir', () => {
                this.establecerValor(opcion.valor);
                this._alCambiar?.(opcion.valor);
            }));
            this.add_child(boton);
            return {boton, valor: opcion.valor};
        });
        this.establecerValor(valor);
    }

    /**
     * Marca una opción (sin avisar: lo llama el código, no el usuario).
     * @param {*} valor
     */
    establecerValor(valor) {
        this.valor = valor;
        for (const {boton, valor: suyo} of this._botones) {
            if (suyo === valor)
                boton.add_style_pseudo_class('checked');
            else
                boton.remove_style_pseudo_class('checked');
        }
    }
});
