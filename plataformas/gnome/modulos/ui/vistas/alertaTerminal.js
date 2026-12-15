// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * AlertaTerminal — la terminal terminó un comando (su aviso "Comando completado"):
 *
 *   [>_]  Terminó
 *         junior@pc: ~/proyecto
 *
 * Tocarla lleva a la pestaña (lo hace el propio aviso de la terminal).
 */

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {icono, ICONOS} from '../iconos.js';
import {aparecerConRebote, deslizarEntrada} from '../animaciones.js';
import {textosComandoTerminado} from '../../../nucleo/dominio/terminal.js';

export const AlertaTerminal = GObject.registerClass(
class AlertaTerminal extends St.BoxLayout {
    _init() {
        super._init({style_class: 'isla-alerta isla-alerta-terminal'});

        this._cajaIcono = new St.Bin({
            style_class: 'isla-alerta-icono-caja isla-terminal-icono-caja',
            y_align: Clutter.ActorAlign.CENTER,
            child: new St.Icon({gicon: icono(ICONOS.TERMINAL), style_class: 'isla-alerta-icono'}),
        });
        this._textos = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
        });
        this._titulo = new St.Label({style_class: 'isla-alerta-titulo'});
        this._detalle = new St.Label({style_class: 'isla-alerta-detalle'});
        this._detalle.clutter_text.ellipsize = Pango.EllipsizeMode.MIDDLE;
        this._textos.add_child(this._titulo);
        this._textos.add_child(this._detalle);

        this.add_child(this._cajaIcono);
        this.add_child(this._textos);
    }

    /** @param {object} datos - Los de la notificación de la terminal. */
    actualizar(datos) {
        const {titulo, detalle} = textosComandoTerminado(datos);
        this._titulo.text = titulo;
        this._detalle.text = detalle;
    }

    animarEntrada() {
        aparecerConRebote(this._cajaIcono, {retraso: 60});
        deslizarEntrada(this._textos, {retraso: 120});
    }

    animarActualizacion() {
        aparecerConRebote(this._cajaIcono, {escalaInicial: 0.7});
    }
});
