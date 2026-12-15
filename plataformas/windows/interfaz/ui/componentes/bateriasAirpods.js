// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * BateriasAirPods — los anillos de batería de unos AirPods: izquierdo, derecho y estuche,
 * con un rayo cuando cargan (como en Ubuntu). Los de diadema (AirPods Max) tienen uno solo.
 *
 * Una pieza sin conexión (apagada, sin batería, lejos, o el estuche cerrado) se apaga en gris
 * con su último nivel; al volver, su anillo se llena otra vez con un rebote.
 *
 * Reexporta del núcleo `nivelMostrado()` (qué porcentaje enseñar cuando solo cabe uno) y
 * `tieneBateriasDetalladas()`.
 */

import {crear, mostrar, ponerTexto} from '../dom.js';
import {ICONOS, icono} from '../iconos.js';
import {animar, animarConResorte} from '../movimiento.js';
import {AnilloProgreso} from './anilloProgreso.js';
import {DURACION_CAMBIO_PIEZA_MS, OPACIDAD_PIEZA_DESCONECTADA, RESORTES} from '../../logica/constantes.js';

export {nivelMostrado, tieneBateriasDetalladas} from '../../nucleo/dominio/airpods.js';

/** Con este nivel o menos, el anillo va en rojo. */
const NIVEL_BAJO = 20;

/** Debajo de cada anillo va su nombre o, si no tiene, su icono. */
const PIEZAS = Object.freeze([
    {clave: 'izquierdo', etiqueta: 'Izq.', etiquetaCorta: 'I'},
    {clave: 'derecho', etiqueta: 'Der.', etiquetaCorta: 'D'},
    {clave: 'unico', etiqueta: null, etiquetaCorta: null, iconoPie: ICONOS.AIRPODS_MAX},
    {clave: 'estuche', etiqueta: 'Estuche', etiquetaCorta: null, iconoPie: ICONOS.ESTUCHE},
]);

/** Desde qué tamaño rebotan el anillo que vuelve y el rayo que aparece. */
const ESCALA_REBOTE_ANILLO = 0.6;
const ESCALA_REBOTE_RAYO = 0.4;

/** Aparece desde `escala` con un rebote (como aparecerConRebote en Ubuntu). */
function rebotar(elemento, escala) {
    animar(elemento, {transform: `scale(${escala})`}, {duracion: 0});
    animarConResorte(elemento, {transform: 'scale(1)'}, {resorte: RESORTES.REBOTE});
}

/** Una pieza: anillo con el porcentaje + nombre (+ rayo si carga). */
class Pieza {
    constructor({clave, etiqueta, etiquetaCorta, iconoPie}, compacto) {
        this.clave = clave;
        this._texto = crear('span', 'isla-anillo-texto');
        this._anillo = new AnilloProgreso('isla-anillo-pieza', this._texto);
        this._rayo = icono(ICONOS.RAYO, 'isla-pieza-rayo');
        const nombre = compacto ? etiquetaCorta : etiqueta;
        this.elemento = crear('div', 'isla-pieza-airpods', [
            this._anillo.elemento,
            crear('div', 'isla-pieza-pie', [
                this._rayo,
                nombre ? crear('span', 'isla-pieza-etiqueta', [nombre]) : icono(iconoPie, 'isla-pieza-icono'),
            ]),
        ]);
        this._datos = null;
    }

    /** @param {{nivel: number|null, cargando: boolean, conectada?: boolean}|null} datos */
    actualizar(datos) {
        const antes = this._datos;
        this._datos = datos;
        mostrar(this.elemento, Boolean(datos));
        if (!datos)
            return;
        const conectada = datos.conectada !== false;
        const volvio = conectada && antes?.conectada === false;
        const nivel = datos.nivel ?? 0;
        ponerTexto(this._texto, datos.nivel === null ? '' : String(datos.nivel));
        this._anillo.establecer(nivel / 100, {desdeCero: volvio});
        if (volvio)
            rebotar(this._anillo.elemento, ESCALA_REBOTE_ANILLO);
        this._anillo.elemento.classList.toggle('isla-bateria-baja', conectada && nivel <= NIVEL_BAJO && !datos.cargando);
        this.elemento.classList.toggle('isla-pieza-desconectada', !conectada);
        if (!antes || conectada !== (antes.conectada !== false)) {
            animar(this.elemento, {opacity: conectada ? 1 : OPACIDAD_PIEZA_DESCONECTADA},
                {duracion: antes ? DURACION_CAMBIO_PIEZA_MS : 0});
        }
        // El rayo entra con un rebote al empezar a cargar (meterlo en el estuche).
        mostrar(this._rayo, datos.cargando);
        if (datos.cargando && antes && !antes.cargando)
            rebotar(this._rayo, ESCALA_REBOTE_RAYO);
    }

    animarEntrada() {
        if (this._datos)
            this._anillo.establecer(this._datos.nivel / 100, {desdeCero: true});
    }
}

export class BateriasAirPods {
    /** @param {{compacto?: boolean}} [opciones] - Versión pequeña (para la alerta). */
    constructor({compacto = false} = {}) {
        this._piezas = PIEZAS.map(pieza => new Pieza(pieza, compacto));
        this.elemento = crear('div', `isla-baterias-airpods${compacto ? ' isla-compacto' : ''}`, this._piezas.map(p => p.elemento));
    }

    /** @param {object|null} airpods - {izquierdo, derecho, estuche, unico}. */
    actualizar(airpods) {
        for (const pieza of this._piezas)
            pieza.actualizar(airpods?.[pieza.clave] ?? null);
    }

    animarEntrada() {
        this._piezas.forEach(pieza => pieza.animarEntrada());
    }
}
