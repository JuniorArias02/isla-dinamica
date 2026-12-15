// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * BateriasAirPods — los anillos de batería de unos AirPods: izquierdo, derecho y estuche,
 * con un rayo cuando cargan. Los de diadema (AirPods Max) tienen un solo anillo.
 *
 * Una pieza sin conexión (apagada, sin batería, lejos, o el estuche cerrado) se apaga en gris
 * con su último nivel; al volver, su anillo se llena otra vez con un rebote.
 *
 * Reexporta del núcleo `nivelMostrado()` (qué porcentaje enseñar cuando solo cabe uno) y
 * `tieneBateriasDetalladas()`.
 */

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {icono, ICONOS} from '../iconos.js';
import {aparecerConRebote} from '../animaciones.js';
import {animar} from '../movimiento.js';
import {IndicadorBateria} from './anilloBateria.js';
import {COLORES_ARO} from './anilloProgreso.js';
import {DURACION_CAMBIO_PIEZA_MS, OPACIDAD_PIEZA_DESCONECTADA} from '../../constantes.js';

export {nivelMostrado, tieneBateriasDetalladas} from '../../../nucleo/dominio/airpods.js';

/** Debajo de cada anillo va su nombre o, si no tiene (o no cabe), su icono. */
const PIEZAS = Object.freeze([
    {clave: 'izquierdo', etiqueta: 'Izq.', etiquetaCorta: 'I'},
    {clave: 'derecho', etiqueta: 'Der.', etiquetaCorta: 'D'},
    {clave: 'unico', etiqueta: null, etiquetaCorta: null, iconoPie: ICONOS.AIRPODS_MAX},
    {clave: 'estuche', etiqueta: 'Estuche', etiquetaCorta: null, iconoPie: ICONOS.ESTUCHE},
]);

/** Una pieza: anillo + nombre (+ rayo si carga). */
const PiezaAirPods = GObject.registerClass(
class PiezaAirPods extends St.BoxLayout {
    _init({clave, etiqueta, etiquetaCorta, iconoPie}, compacto) {
        super._init({
            style_class: 'isla-pieza-airpods',
            orientation: Clutter.Orientation.VERTICAL,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this.clave = clave;

        this._anillo = new IndicadorBateria({
            diametro: compacto ? 34 : 52,
            grosor: compacto ? 3.5 : 5,
        });
        this._anillo.x_align = Clutter.ActorAlign.CENTER;

        const pie = new St.BoxLayout({style_class: 'isla-pieza-pie', x_align: Clutter.ActorAlign.CENTER});
        this._rayo = new St.Icon({gicon: icono(ICONOS.RAYO), style_class: 'isla-pieza-rayo', visible: false});
        pie.add_child(this._rayo);

        const texto = compacto ? etiquetaCorta : etiqueta;
        if (texto) {
            pie.add_child(new St.Label({text: texto, style_class: 'isla-pieza-etiqueta'}));
        } else {
            pie.add_child(new St.Icon({gicon: icono(iconoPie), style_class: 'isla-pieza-icono-estuche'}));
        }

        this.add_child(this._anillo);
        this.add_child(pie);
        this._datos = null;
    }

    /** @param {{nivel: number|null, cargando: boolean, conectada?: boolean}|null} datos */
    actualizar(datos) {
        const antes = this._datos;
        this._datos = datos;
        this.visible = Boolean(datos);
        if (!datos)
            return;
        const conectada = datos.conectada !== false;
        const volvio = conectada && antes?.conectada === false;
        this._anillo.establecerColorFijo(conectada ? null : COLORES_ARO.GRIS);
        this._anillo.establecer(datos.nivel, {desdeCero: volvio});
        if (volvio)
            aparecerConRebote(this._anillo, {escalaInicial: 0.6});
        if (!antes || conectada !== (antes.conectada !== false)) {
            animar(this, {
                opacity: Math.round(255 * (conectada ? 1 : OPACIDAD_PIEZA_DESCONECTADA)),
                duration: antes ? DURACION_CAMBIO_PIEZA_MS : 0,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            });
        }
        // El rayo entra con un rebote al empezar a cargar (meterlo en el estuche).
        this._rayo.visible = datos.cargando;
        if (datos.cargando && antes && !antes.cargando)
            aparecerConRebote(this._rayo, {escalaInicial: 0.4});
    }

    animarEntrada(retraso) {
        if (!this._datos)
            return;
        aparecerConRebote(this._anillo, {retraso, escalaInicial: 0.6});
        this._anillo.establecer(this._datos.nivel, {desdeCero: true});
    }
});

export const BateriasAirPods = GObject.registerClass(
class BateriasAirPods extends St.BoxLayout {
    /**
     * @param {object} [opciones]
     * @param {boolean} [opciones.compacto=false] - Versión pequeña (para la alerta).
     */
    _init({compacto = false} = {}) {
        super._init({
            style_class: compacto ? 'isla-baterias-airpods compacto' : 'isla-baterias-airpods',
            x_align: compacto ? Clutter.ActorAlign.END : Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._piezas = PIEZAS.map(pieza => {
            const actor = new PiezaAirPods(pieza, compacto);
            this.add_child(actor);
            return actor;
        });
    }

    /** @param {object|null} airpods - EstadoAirPods del servicio. */
    actualizar(airpods) {
        for (const pieza of this._piezas)
            pieza.actualizar(airpods?.[pieza.clave] ?? null);
    }

    /** Los anillos se llenan uno tras otro. */
    animarEntrada(retrasoBase = 0) {
        this._piezas.forEach((pieza, indice) => pieza.animarEntrada(retrasoBase + indice * 70));
    }
});
