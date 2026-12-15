// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * AlertaAviso — aviso sencillo del equipo: un círculo de color con su icono, título, detalle y,
 * si hace falta, botones (el activo, marcado). La usan la memoria USB, internet / VPN, la
 * impresora y las pantallas:
 *
 *   (usb)  KINGSTON                [Expulsar]
 *          32 GB · 12 GB libres
 *
 * Los datos salen del núcleo (datosAvisoUsb, datosAvisoRed, datosAvisoImpresion,
 * datosAvisoPantalla): {icono, tono: 'verde'|'azul'|'naranja'|'rojo', titulo, detalle,
 * botones?: [{id, texto, activo?}]}.
 */

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {icono} from '../iconos.js';
import {aparecerConRebote, deslizarEntrada} from '../animaciones.js';
import {protegido} from '../../registro.js';

const TONOS = ['verde', 'azul', 'naranja', 'rojo'];

export const AlertaAviso = GObject.registerClass(
class AlertaAviso extends St.BoxLayout {
    /**
     * @param {object} [opciones]
     * @param {(datos: object, id: string) => void} [opciones.alPulsarBoton]
     */
    _init({alPulsarBoton} = {}) {
        super._init({style_class: 'isla-alerta isla-alerta-aviso'});
        this._datos = null;
        this._alPulsarBoton = alPulsarBoton;
        this._claveBotones = '';

        this._icono = new St.Icon({style_class: 'isla-alerta-icono'});
        this._cajaIcono = new St.Bin({
            style_class: 'isla-alerta-icono-caja isla-aviso-icono-caja',
            y_align: Clutter.ActorAlign.CENTER,
            child: this._icono,
        });
        this._textos = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
        });
        this._titulo = new St.Label({style_class: 'isla-alerta-titulo'});
        this._titulo.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        this._detalle = new St.Label({style_class: 'isla-alerta-detalle'});
        this._detalle.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        this._textos.add_child(this._titulo);
        this._textos.add_child(this._detalle);

        this._botones = new St.BoxLayout({style_class: 'isla-aviso-botones', y_align: Clutter.ActorAlign.CENTER});

        this.add_child(this._cajaIcono);
        this.add_child(this._textos);
        this.add_child(this._botones);
    }

    /** @param {{icono: string, tono: string, titulo: string, detalle: string, botones?: {id: string, texto: string, activo?: boolean}[]}} datos */
    actualizar(datos) {
        this._datos = datos;
        this._icono.gicon = icono(datos.icono);
        for (const tono of TONOS) {
            if (tono === datos.tono)
                this.add_style_class_name(`isla-tono-${tono}`);
            else
                this.remove_style_class_name(`isla-tono-${tono}`);
        }
        this._titulo.text = datos.titulo ?? '';
        this._detalle.text = datos.detalle ?? '';
        this._mostrarBotones(datos.botones ?? []);
    }

    /** Los botones solo se rehacen si cambian sus textos; el activo se marca siempre. */
    _mostrarBotones(botones) {
        const clave = botones.map(boton => `${boton.id}:${boton.texto}`).join('|');
        if (clave !== this._claveBotones) {
            this._claveBotones = clave;
            this._botones.destroy_all_children();
            for (const {id, texto} of botones) {
                const boton = new St.Button({
                    style_class: 'isla-aviso-boton',
                    label: texto,
                    accessible_name: texto,
                    can_focus: true,
                });
                boton.connect('clicked', protegido('aviso: botón', () => {
                    if (this._datos)
                        this._alPulsarBoton?.(this._datos, id);
                }));
                this._botones.add_child(boton);
            }
        }
        botones.forEach(({activo}, indice) => {
            const boton = this._botones.get_child_at_index(indice);
            if (activo)
                boton.add_style_class_name('activo');
            else
                boton.remove_style_class_name('activo');
        });
        this._botones.visible = botones.length > 0;
    }

    animarEntrada() {
        aparecerConRebote(this._cajaIcono, {retraso: 60});
        deslizarEntrada(this._textos, {retraso: 120});
    }

    animarActualizacion() {
        aparecerConRebote(this._cajaIcono, {escalaInicial: 0.7});
    }
});
