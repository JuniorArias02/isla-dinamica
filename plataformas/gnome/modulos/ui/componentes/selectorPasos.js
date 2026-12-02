// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * SelectorPasos — elegir una opción de una lista con dos flechas (Capa 1, sin lógica de negocio).
 *
 *   ‹   15 min antes   ›
 *
 * Ocupa una sola línea aunque haya muchas opciones (en lugar de una pila de botones). En los
 * extremos, la flecha de ese lado se apaga. También exporta `crearBotonFlecha`, el botón
 * redondo con flecha que usa la ventanita "Nuevo evento" para cambiar de día.
 */

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {protegido} from '../../registro.js';
import {ICONOS, icono} from '../iconos.js';

/**
 * Botón redondo con una flecha (‹ o ›).
 * @param {boolean} haciaAtras - true = ‹.
 * @param {string} nombre - Nombre accesible ("Día anterior").
 * @param {Function} alPulsar
 * @returns {St.Button}
 */
export function crearBotonFlecha(haciaAtras, nombre, alPulsar) {
    const boton = new St.Button({
        style_class: 'isla-flecha',
        child: new St.Icon({gicon: icono(haciaAtras ? ICONOS.ATRAS : ICONOS.ADELANTE), style_class: 'isla-flecha-icono'}),
        can_focus: true,
        accessible_name: nombre,
        y_align: Clutter.ActorAlign.CENTER,
    });
    boton.connect('clicked', protegido(`flecha: ${nombre}`, () => alPulsar()));
    return boton;
}

export const SelectorPasos = GObject.registerClass(
class SelectorPasos extends St.BoxLayout {
    /**
     * @param {object} opciones
     * @param {string} opciones.nombre - Para los nombres accesibles ("Aviso").
     */
    _init({nombre}) {
        super._init({style_class: 'isla-selector-pasos', x_expand: true});
        /** @type {{valor: *, texto: string}[]} */
        this._opciones = [];
        this._indice = 0;
        this._anterior = crearBotonFlecha(true, `${nombre}: anterior`, () => this._mover(-1));
        this._siguiente = crearBotonFlecha(false, `${nombre}: siguiente`, () => this._mover(1));
        this._texto = new St.Label({
            style_class: 'isla-selector-pasos-texto',
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this.add_child(this._anterior);
        this.add_child(this._texto);
        this.add_child(this._siguiente);
    }

    /** @returns {*} El valor elegido. */
    get valor() {
        return this._opciones[this._indice]?.valor ?? null;
    }

    /**
     * @param {{valor: *, texto: string}[]} opciones
     * @param {*} valor - El elegido (si no está, el primero).
     */
    establecerOpciones(opciones, valor) {
        this._opciones = opciones;
        this._indice = Math.max(0, opciones.findIndex(opcion => opcion.valor === valor));
        this._dibujar();
    }

    // ───────────────────────── Métodos privados ─────────────────────────

    _mover(pasos) {
        this._indice = Math.min(this._opciones.length - 1, Math.max(0, this._indice + pasos));
        this._dibujar();
    }

    _dibujar() {
        this._texto.text = this._opciones[this._indice]?.texto ?? '';
        this._anterior.reactive = this._indice > 0;
        this._siguiente.reactive = this._indice < this._opciones.length - 1;
    }
});
