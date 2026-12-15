// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Deslizador — barra gruesa y redonda que se arrastra (volumen y brillo del centro de
 * control, como en Ubuntu). El relleno blanco lleva el icono en su punta izquierda; tocar el
 * icono puede hacer otra cosa (silenciar). Pieza visual: solo avisa `alCambiar(0–1)`.
 * Con `etiqueta`, un nombre corto a la derecha dentro de la barra (p. ej. el del monitor).
 */

import {crear, crearBoton, mostrar, ponerTexto} from '../dom.js';
import {ICONOS, cambiarIcono, icono} from '../iconos.js';
import {animar} from '../movimiento.js';
import {protegido} from '../../nucleo/registro.js';

/** Lo mínimo que se ve el relleno (el ancho del icono): así nunca queda un óvalo raro. */
const RELLENO_MINIMO_PX = 40;

export class Deslizador {
    /**
     * @param {object} opciones
     * @param {string} opciones.icono - De ICONOS.
     * @param {string} opciones.nombre - Para lectores de pantalla.
     * @param {Function} opciones.alCambiar - Recibe la fracción 0–1 mientras se arrastra.
     * @param {Function} [opciones.alPulsarIcono] - Si se da, el icono es un botón.
     * @param {string|null} [opciones.etiqueta] - Texto dentro de la barra, a la derecha.
     */
    constructor({icono: nombreIcono = ICONOS.VOLUMEN, nombre, alCambiar, alPulsarIcono = null, etiqueta = null}) {
        this._alCambiar = alCambiar;
        this._fraccion = 0;
        this._arrastrando = false;
        this._icono = icono(nombreIcono, 'isla-deslizador-icono');
        const pieza = alPulsarIcono
            ? crearBoton('isla-deslizador-boton-icono', [this._icono], () => alPulsarIcono(), `Silenciar ${nombre}`)
            : crear('span', 'isla-deslizador-boton-icono', [this._icono]);
        this._relleno = crear('div', 'isla-deslizador-relleno');
        this._etiqueta = crear('span', 'isla-deslizador-etiqueta');
        this._canal = crear('div', 'isla-deslizador-canal', [this._relleno, this._etiqueta]);
        this.elemento = crear('div', 'isla-deslizador isla-captura-clic', [this._canal, pieza]);
        this.elemento.setAttribute('role', 'slider');
        this.elemento.setAttribute('aria-label', nombre);
        this._escuchar(pieza);
        this.establecerEtiqueta(etiqueta);
    }

    /** @param {string|null} texto - Sin texto, no hay etiqueta. */
    establecerEtiqueta(texto) {
        ponerTexto(this._etiqueta, texto ?? '');
        mostrar(this._etiqueta, Boolean(texto));
    }

    /** @param {number} fraccion - 0–1 (lo que dice el sistema; no se pisa mientras se arrastra). */
    establecer(fraccion) {
        if (this._arrastrando)
            return;
        this._pintar(fraccion);
    }

    /** @param {string} nombre - De ICONOS. */
    establecerIcono(nombre) {
        cambiarIcono(this._icono, nombre);
    }

    _pintar(fraccion) {
        this._fraccion = Math.min(1, Math.max(0, Number.isFinite(fraccion) ? fraccion : 0));
        this.elemento.setAttribute('aria-valuenow', String(Math.round(this._fraccion * 100)));
        animar(this._relleno, {width: `max(${RELLENO_MINIMO_PX}px, ${this._fraccion * 100}%)`}, {duracion: 0});
    }

    _escuchar(pieza) {
        const fraccionEn = evento => {
            const caja = this._canal.getBoundingClientRect();
            return caja.width > 0 ? (evento.clientX - caja.left) / caja.width : 0;
        };
        const mover = evento => {
            this._pintar(fraccionEn(evento));
            this._alCambiar(this._fraccion);
        };
        this.elemento.addEventListener('pointerdown', protegido('deslizador: empezar', evento => {
            if (evento.button !== 0 || (pieza.tagName === 'BUTTON' && pieza.contains(evento.target)))
                return;
            this._arrastrando = true;
            this.elemento.setPointerCapture?.(evento.pointerId);
            mover(evento);
        }));
        this.elemento.addEventListener('pointermove', protegido('deslizador: mover', evento => {
            if (this._arrastrando)
                mover(evento);
        }));
        const soltar = () => {
            this._arrastrando = false;
        };
        this.elemento.addEventListener('pointerup', soltar);
        this.elemento.addEventListener('pointercancel', soltar);
        // Rueda del ratón: de 5 en 5 %.
        this.elemento.addEventListener('wheel', protegido('deslizador: rueda', evento => {
            evento.preventDefault();
            evento.stopPropagation();
            this._pintar(this._fraccion - Math.sign(evento.deltaY) * 0.05);
            this._alCambiar(this._fraccion);
        }), {passive: false});
    }
}
