// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * GestorInteraccion (capa 1: presentación) — traduce lo que hace el usuario con el
 * puntero en intenciones: tocar, deslizar, arrastrar hacia arriba, menú, entrar y salir.
 * No decide qué pasa: eso lo hace IslaUI según el estado de la vista.
 *
 * Los botones propios (clase `isla-captura-clic`) se quedan su clic: no cuentan además
 * como toque en la isla.
 */

import {BLOQUEO_DESLIZAR_MS, UMBRAL_ARRASTRE_CERRAR_PX, UMBRAL_ARRASTRE_VISTA_PX, UMBRAL_RUEDA_PX} from '../logica/constantes.js';
import {protegido} from '../nucleo/registro.js';

/** Qué página da cada flecha. */
const PASOS_FLECHA = Object.freeze({ArrowLeft: -1, ArrowRight: 1});

export class GestorInteraccion {
    /**
     * @param {object} elementos
     * @param {HTMLElement} elementos.zona - Contenedor de la forma y el círculo.
     * @param {HTMLElement} elementos.forma
     * @param {HTMLElement} elementos.burbuja
     * @param {object} intenciones
     * @param {Function} intenciones.tocar - Clic en la isla.
     * @param {Function} intenciones.tocarBurbuja - Clic en el círculo.
     * @param {Function} intenciones.deslizar - Recibe +1 (siguiente) o -1 (anterior).
     * @param {Function} intenciones.arrastrarArriba - Arrastre hacia arriba (cerrar).
     * @param {Function} intenciones.menu - Clic derecho.
     * @param {Function} intenciones.entrar - El puntero entra en la isla.
     * @param {Function} intenciones.salir - El puntero sale de la isla.
     * @param {Function} intenciones.escape - Tecla Esc.
     * @param {Function} intenciones.flecha - Flecha ← o →: recibe -1 o +1 (no al escribir en un campo).
     */
    constructor({zona, forma, burbuja}, intenciones) {
        this._intenciones = intenciones;
        this._acumuladoRueda = 0;
        this._bloqueadoHasta = 0;
        this._arrastre = null;
        this._ignorarClic = false;

        /** @type {Array<[EventTarget, string, Function]>} Para quitarlos todos en destruir(). */
        this._oyentes = [];
        const escuchar = (objetivo, evento, contexto, manejador, opciones) => {
            const envuelto = protegido(`interacción: ${contexto}`, manejador);
            objetivo.addEventListener(evento, envuelto, opciones);
            this._oyentes.push([objetivo, evento, envuelto]);
        };

        escuchar(forma, 'click', 'clic', evento => this._alClic(evento, intenciones.tocar));
        escuchar(burbuja, 'click', 'clic en el círculo', evento => this._alClic(evento, intenciones.tocarBurbuja));
        escuchar(zona, 'wheel', 'rueda', evento => this._alRueda(evento), {passive: false});
        escuchar(zona, 'contextmenu', 'menú', evento => {
            evento.preventDefault();
            intenciones.menu(evento.clientX, evento.clientY);
        });
        escuchar(zona, 'pointerenter', 'entrar', () => intenciones.entrar());
        escuchar(zona, 'pointerleave', 'salir', () => intenciones.salir());
        escuchar(forma, 'pointerdown', 'empezar arrastre', evento => this._alPulsar(evento));
        escuchar(window, 'pointermove', 'arrastre', evento => this._alMover(evento));
        escuchar(window, 'pointerup', 'soltar', () => {
            this._arrastre = null;
        });
        escuchar(window, 'keydown', 'teclado', evento => {
            if (evento.key === 'Escape') {
                intenciones.escape();
                return;
            }
            const paso = PASOS_FLECHA[evento.key];
            // En un campo de texto (las notas), las flechas mueven el cursor.
            if (paso && !evento.target?.closest?.('input, textarea')) {
                evento.preventDefault();
                intenciones.flecha(paso);
            }
        });
    }

    destruir() {
        for (const [objetivo, evento, manejador] of this._oyentes)
            objetivo.removeEventListener(evento, manejador);
        this._oyentes = [];
    }

    _alClic(evento, intencion) {
        if (evento.button !== 0)
            return;
        // Un arrastre que ya hizo algo no cuenta además como clic.
        if (this._ignorarClic) {
            this._ignorarClic = false;
            return;
        }
        if (evento.target.closest?.('.isla-captura-clic'))
            return;
        intencion();
    }

    _alPulsar(evento) {
        if (evento.button !== 0 || evento.target.closest?.('.isla-captura-clic'))
            return;
        this._ignorarClic = false;
        this._arrastre = {x: evento.clientX, y: evento.clientY, usado: false};
    }

    _alMover(evento) {
        const arrastre = this._arrastre;
        if (!arrastre || arrastre.usado)
            return;
        const dx = evento.clientX - arrastre.x;
        const dy = evento.clientY - arrastre.y;
        if (Math.abs(dx) >= UMBRAL_ARRASTRE_VISTA_PX && Math.abs(dx) > Math.abs(dy)) {
            arrastre.usado = true;
            this._ignorarClic = true;
            // Arrastrar hacia la izquierda avanza (como deslizar en el móvil).
            this._intenciones.deslizar(dx < 0 ? 1 : -1);
        } else if (-dy >= UMBRAL_ARRASTRE_CERRAR_PX) {
            arrastre.usado = true;
            this._ignorarClic = true;
            this._intenciones.arrastrarArriba();
        }
    }

    _alRueda(evento) {
        if (evento.target.closest?.('.isla-captura-vertical'))
            return;
        evento.preventDefault();
        const ahora = performance.now();
        if (ahora < this._bloqueadoHasta)
            return;
        // Touchpad: desplazamiento horizontal. Ratón: la rueda normal también vale.
        const delta = Math.abs(evento.deltaX) > Math.abs(evento.deltaY) ? evento.deltaX : evento.deltaY;
        this._acumuladoRueda += delta;
        if (Math.abs(this._acumuladoRueda) < UMBRAL_RUEDA_PX)
            return;
        const direccion = this._acumuladoRueda > 0 ? 1 : -1;
        this._acumuladoRueda = 0;
        this._bloqueadoHasta = ahora + BLOQUEO_DESLIZAR_MS;
        this._intenciones.deslizar(direccion);
    }
}
