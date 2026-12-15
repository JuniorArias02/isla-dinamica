// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * SelectorRuido — botones para el modo de ruido de los AirPods. El activo se resalta.
 *
 * Cada modelo tiene los suyos (nucleo/dominio/airpods.js): los Pro 2 y los AirPods 4 con
 * cancelación también "Adaptativo"; los AirPods 1 a 4 sin cancelación, ninguno (el selector
 * no se ve). Si no se sabe el modelo (clones), Cancelación · Normal · Transparencia.
 */

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {MODOS_RUIDO} from '../../constantes.js';
import {MODOS} from '../../../nucleo/dominio/airpods.js';
import {protegido} from '../../registro.js';
import {icono, ICONOS} from '../iconos.js';
import {agregarEfectoPulsacion} from '../animaciones.js';

/** Cada modo por su nombre del núcleo: código AAP, icono y texto. */
const OPCIONES = Object.freeze({
    [MODOS.CANCELACION]: {modo: MODOS_RUIDO.CANCELACION, icono: ICONOS.RUIDO_CANCELACION, texto: 'Cancelación'},
    [MODOS.ADAPTATIVO]: {modo: MODOS_RUIDO.ADAPTATIVO, icono: ICONOS.RUIDO_ADAPTATIVO, texto: 'Adaptativo'},
    [MODOS.TRANSPARENCIA]: {modo: MODOS_RUIDO.TRANSPARENCIA, icono: ICONOS.RUIDO_TRANSPARENCIA, texto: 'Transparencia'},
    [MODOS.NORMAL]: {modo: MODOS_RUIDO.APAGADO, icono: ICONOS.RUIDO_APAGADO, texto: 'Normal'},
});

/** Sin modelo conocido (clones): los tres de siempre. */
const MODOS_SIN_MODELO = Object.freeze([MODOS.CANCELACION, MODOS.NORMAL, MODOS.TRANSPARENCIA]);

export const SelectorRuido = GObject.registerClass(
class SelectorRuido extends St.BoxLayout {
    /**
     * @param {Function} alSeleccionar - Recibe el modo elegido (uno de MODOS_RUIDO).
     */
    _init(alSeleccionar) {
        super._init({style_class: 'isla-selector-ruido', x_expand: true});
        this._alSeleccionar = alSeleccionar;
        this._botones = [];
        this._modos = null;
        this._modoActivo = null;
        this.establecerModos(MODOS_SIN_MODELO);
    }

    /**
     * Los modos que muestra (según el modelo), en orden.
     * @param {string[]} modos - Valores de MODOS (nucleo/dominio/airpods.js).
     */
    establecerModos(modos) {
        if (this._modos && modos.join() === this._modos.join())
            return;
        this._modos = [...modos];
        this.destroy_all_children();
        this._botones = modos.map(nombre => {
            const opcion = OPCIONES[nombre];
            const contenido = new St.BoxLayout({
                orientation: Clutter.Orientation.VERTICAL,
                x_align: Clutter.ActorAlign.CENTER,
            });
            contenido.add_child(new St.Icon({
                gicon: icono(opcion.icono),
                style_class: 'isla-selector-ruido-icono',
                x_align: Clutter.ActorAlign.CENTER,
            }));
            contenido.add_child(new St.Label({
                text: opcion.texto,
                style_class: 'isla-selector-ruido-texto',
                x_align: Clutter.ActorAlign.CENTER,
            }));

            const boton = new St.Button({
                style_class: 'isla-selector-ruido-boton',
                child: contenido,
                x_expand: true,
                can_focus: true,
            });
            boton.connect('clicked', protegido(`modo de ruido ${opcion.texto}`, () => {
                this.establecerModo(opcion.modo);
                this._alSeleccionar(opcion.modo);
            }));
            agregarEfectoPulsacion(boton);
            this.add_child(boton);
            return {modo: opcion.modo, boton};
        });
        this.establecerModo(this._modoActivo);
    }

    /**
     * Resalta el modo activo.
     * @param {number|null} modo - null si aún no se sabe.
     */
    establecerModo(modo) {
        this._modoActivo = modo;
        for (const {modo: modoBoton, boton} of this._botones) {
            if (modoBoton === modo)
                boton.add_style_class_name('activo');
            else
                boton.remove_style_class_name('activo');
        }
    }
});
