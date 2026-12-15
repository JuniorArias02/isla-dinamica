// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * AlertaTelefono — aviso del celular de KDE Connect:
 *
 *   [▯]  Mi celular                    ( 82 )
 *        Conectado                              (o "Batería baja", en rojo)
 *
 * El aro es la batería: verde si carga; con poca, su color de siempre (amarillo o rojo).
 * Sin batería que mostrar (un aviso como "No se pudo enviar"), sin aro.
 */

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {icono, ICONOS} from '../iconos.js';
import {aparecerConRebote, deslizarEntrada} from '../animaciones.js';
import {IndicadorBateria} from '../componentes/anilloBateria.js';
import {COLORES_ARO} from '../componentes/anilloProgreso.js';

export const AlertaTelefono = GObject.registerClass(
class AlertaTelefono extends St.BoxLayout {
    _init() {
        super._init({style_class: 'isla-alerta isla-alerta-telefono'});

        this._cajaIcono = new St.Bin({
            style_class: 'isla-alerta-icono-caja',
            y_align: Clutter.ActorAlign.CENTER,
            child: new St.Icon({gicon: icono(ICONOS.CELULAR), style_class: 'isla-alerta-icono'}),
        });
        this._textos = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
        });
        this._titulo = new St.Label({style_class: 'isla-alerta-titulo'});
        this._detalle = new St.Label({style_class: 'isla-alerta-detalle'});
        this._textos.add_child(this._titulo);
        this._textos.add_child(this._detalle);
        this._bateria = new IndicadorBateria({diametro: 42, grosor: 4});

        this.add_child(this._cajaIcono);
        this.add_child(this._textos);
        this.add_child(this._bateria);
        this._datos = null;
    }

    /** @param {object} datos - {titulo, detalle, bateria, cargando, baja} (nucleo/dominio/telefono.js) */
    actualizar(datos) {
        this._datos = datos;
        this._titulo.text = datos.titulo;
        this._detalle.text = datos.detalle;
        if (datos.baja)
            this.add_style_class_name('baja');
        else
            this.remove_style_class_name('baja');
        this._bateria.visible = datos.bateria !== null;
        this._bateria.establecerColorFijo(datos.cargando ? COLORES_ARO.VERDE : null);
        this._bateria.establecer(datos.bateria);
    }

    /** El icono salta, el texto se desliza y el aro se llena. */
    animarEntrada() {
        aparecerConRebote(this._cajaIcono, {retraso: 60});
        deslizarEntrada(this._textos, {retraso: 120});
        if (this._bateria.visible) {
            aparecerConRebote(this._bateria, {retraso: 160, escalaInicial: 0.6});
            this._bateria.establecer(this._datos.bateria, {desdeCero: true});
        }
    }
});
