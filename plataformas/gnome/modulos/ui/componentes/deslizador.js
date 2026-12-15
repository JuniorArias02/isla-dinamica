// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Deslizador — barra gruesa y redonda que se arrastra (volumen y brillo del centro de control).
 *
 *   ╭────────────────────────────────╮
 *   │ 🔊 ████████████████            │
 *   ╰────────────────────────────────╯
 *
 * El icono va encima del relleno, a la izquierda; pulsarlo llama a `alPulsarIcono` (silenciar).
 * Se mueve arrastrando (o con un clic en cualquier punto) y con la rueda del ratón.
 *
 * El arrastre usa un Clutter.PanGesture sin umbral, como el deslizador de GNOME: gana al
 * gesto del carrusel, así que arrastrar aquí no cambia de página.
 *
 * Mientras se arrastra, los valores que llegan del sistema no mueven la barra (si no,
 * saltaría hacia atrás con el retraso del servicio).
 */

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {PASO_RUEDA_DESLIZADOR} from '../../constantes.js';
import {protegido} from '../../registro.js';
import {BarraNivel} from './barraNivel.js';

export const Deslizador = GObject.registerClass(
class Deslizador extends St.Widget {
    /**
     * @param {object} opciones
     * @param {Gio.Icon} opciones.gicon - Icono de la izquierda.
     * @param {string} opciones.nombre - Nombre accesible ("Volumen").
     * @param {Function} opciones.alCambiar - Recibe la fracción (0–1) al arrastrar.
     * @param {Function} [opciones.alPulsarIcono] - Clic en el icono (ej. silenciar).
     */
    _init({gicon, nombre, alCambiar, alPulsarIcono}) {
        super._init({
            style_class: 'isla-deslizador',
            layout_manager: new Clutter.BinLayout(),
            x_expand: true,
            reactive: true,
            accessible_name: nombre,
        });
        this._alCambiar = alCambiar;
        this._arrastrando = false;

        this._barra = new BarraNivel({
            estiloBarra: 'isla-deslizador-canal',
            estiloRelleno: 'isla-deslizador-relleno',
            rellenoDesdeCirculo: true,
            x_expand: true,
            y_expand: true,
        });
        this.add_child(this._barra);

        this._icono = new St.Icon({gicon, style_class: 'isla-deslizador-icono'});
        this._botonIcono = new St.Button({
            style_class: 'isla-deslizador-boton-icono',
            child: this._icono,
            x_expand: true,
            x_align: Clutter.ActorAlign.START,
            y_align: Clutter.ActorAlign.CENTER,
            reactive: Boolean(alPulsarIcono),
            can_focus: Boolean(alPulsarIcono),
            accessible_name: nombre,
        });
        if (alPulsarIcono)
            this._botonIcono.connect('clicked', protegido(`deslizador: icono de ${nombre}`, () => alPulsarIcono()));
        this.add_child(this._botonIcono);

        this._configurarArrastre();
        this.connect('scroll-event', protegido('deslizador: rueda', (_actor, evento) => this._alHacerScroll(evento),
            Clutter.EVENT_PROPAGATE));
    }

    /**
     * Muestra un valor que viene del sistema.
     * @param {number} fraccion - 0–1.
     */
    establecer(fraccion) {
        if (!this._arrastrando)
            this._barra.fraccion = fraccion;
    }

    /** @param {Gio.Icon} gicon */
    establecerIcono(gicon) {
        if (!this._icono.gicon?.equal(gicon))
            this._icono.gicon = gicon;
    }

    _configurarArrastre() {
        const gesto = new Clutter.PanGesture();
        gesto.set_begin_threshold(0);
        gesto.connect('recognize', protegido('deslizador: empezar a arrastrar', () => {
            this._arrastrando = true;
            this._moverA(gesto);
        }));
        gesto.connect('pan-update', protegido('deslizador: arrastrando', () => this._moverA(gesto)));
        const terminar = protegido('deslizador: soltar', () => {
            this._arrastrando = false;
        });
        gesto.connect('end', terminar);
        gesto.connect('cancel', terminar);
        this._barra.reactive = true;
        this._barra.add_action(gesto);
    }

    _moverA(gesto) {
        // Graphene.Point en coordenadas de pantalla (tiene x e y, no get_x()).
        const punto = gesto.get_centroid_abs();
        const [ok, x] = this._barra.transform_stage_point(punto.x, punto.y);
        // El relleno empieza en un círculo del alto de la barra: el recorrido útil es el resto.
        const recorrido = this._barra.width - this._barra.height;
        if (!ok || recorrido <= 0)
            return;
        this._cambiar((x - this._barra.height / 2) / recorrido);
    }

    _alHacerScroll(evento) {
        let paso = 0;
        switch (evento.get_scroll_direction()) {
        case Clutter.ScrollDirection.UP:
        case Clutter.ScrollDirection.RIGHT:
            paso = PASO_RUEDA_DESLIZADOR;
            break;
        case Clutter.ScrollDirection.DOWN:
        case Clutter.ScrollDirection.LEFT:
            paso = -PASO_RUEDA_DESLIZADOR;
            break;
        case Clutter.ScrollDirection.SMOOTH: {
            const [dx, dy] = evento.get_scroll_delta();
            paso = (Math.abs(dx) > Math.abs(dy) ? dx : -dy) * PASO_RUEDA_DESLIZADOR;
            break;
        }
        default:
            return Clutter.EVENT_PROPAGATE;
        }
        this._cambiar(this._barra.fraccion + paso);
        return Clutter.EVENT_STOP;
    }

    _cambiar(fraccion) {
        const limitada = Math.min(1, Math.max(0, fraccion));
        this._barra.fraccion = limitada;
        this._alCambiar(limitada);
    }
});
