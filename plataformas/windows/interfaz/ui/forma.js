// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * FormaIsla (capa 1: presentación) — la figura negra (o de vidrio) que cambia de forma:
 * cápsula → alerta → isla abierta. Equivale a la TarjetaFlotante de Ubuntu.
 *
 * Reglas que cumple (CONTRIBUIR.md: animaciones y capas):
 *   - Al abrir: primero la forma y luego el contenido. Al cerrar: primero sale el
 *     contenido y luego la forma.
 *   - ALOJA contenido ajeno (la cápsula, las alertas, la vista expandida): lo saca del
 *     árbol cuando deja de verse, nunca lo destruye. Quien lo creó lo destruye.
 *   - Toda animación pasa por `movimiento.js`.
 */

import {crear} from './dom.js';
import {animar, animarConResorte} from './movimiento.js';
import {
    ALTO_CAPSULA_PX, DURACION_CONTENIDO_ENTRADA_MS, DURACION_CONTENIDO_SALIDA_MS,
    DURACION_CONTRAER_CAPSULA_MS, ESCALA_ENTRADA_CONTENIDO, ESCALA_SALIDA_CONTENIDO,
    RESORTES, RETRASO_CONTENIDO_MS,
} from '../logica/constantes.js';

export class FormaIsla {
    /**
     * @param {HTMLElement} medidor - Contenedor invisible donde se mide el contenido.
     */
    constructor(medidor) {
        this.elemento = crear('div', 'isla-forma');
        this._medidor = medidor;
        /** @type {{contenido: HTMLElement|null, capa: HTMLElement|null, ancho: number, alto: number, radio: number}} */
        this._actual = {contenido: null, capa: null, ancho: ALTO_CAPSULA_PX, alto: ALTO_CAPSULA_PX, radio: ALTO_CAPSULA_PX / 2};
        this._version = 0;
        this._fijarForma(this._actual);
    }

    /** @returns {{ancho: number, alto: number}} Tamaño al que va (o en el que está) la forma. */
    get tamanoDestino() {
        return {ancho: this._actual.ancho, alto: this._actual.alto};
    }

    /** @returns {HTMLElement|null} Contenido que se ve (o que está entrando). */
    get contenido() {
        return this._actual.contenido;
    }

    /**
     * Mide un contenido como se vería dentro de la isla.
     * @param {HTMLElement} contenido
     * @param {object} opciones
     * @param {number|null} [opciones.ancho] - Ancho fijo; null = el que pida el contenido.
     * @param {Function} [opciones.medirAlto] - Si el alto no es el natural (ej. carrusel).
     * @returns {{ancho: number, alto: number}}
     */
    medir(contenido, {ancho = null, medirAlto = null} = {}) {
        const padre = contenido.parentNode;
        const siguiente = contenido.nextSibling;
        this._medidor.style.width = ancho ? `${ancho}px` : '';
        this._medidor.classList.toggle('isla-medidor-libre', !ancho);
        this._medidor.append(contenido);
        const medida = {
            ancho: ancho ?? Math.ceil(contenido.offsetWidth),
            alto: Math.ceil(medirAlto ? medirAlto() : contenido.offsetHeight),
        };
        // De vuelta a su sitio en el mismo instante: no llega a pintarse fuera.
        if (padre)
            padre.insertBefore(contenido, siguiente);
        else
            contenido.remove();
        return medida;
    }

    /**
     * Muestra un contenido con la forma a su medida.
     * @param {HTMLElement} contenido
     * @param {object} opciones
     * @param {number} opciones.ancho
     * @param {number} opciones.alto
     * @param {number} opciones.radio
     * @param {{respuesta: number, amortiguacion: number}} [opciones.resorte]
     * @returns {Promise<boolean>} Se resuelve al terminar la forma (false si otra la interrumpió).
     */
    mostrar(contenido, {ancho, alto, radio, resorte = RESORTES.CAPSULA}) {
        const version = ++this._version;
        const mismo = contenido === this._actual.contenido;
        const forma = {ancho, alto, radio};

        if (mismo) {
            this._fijarCapa(this._actual.capa, forma);
            Object.assign(this._actual, forma);
            return this._animarForma(forma, resorte);
        }

        const crece = ancho * alto >= this._actual.ancho * this._actual.alto;
        this._sacarContenido();
        const capa = this._meterContenido(contenido, forma);
        Object.assign(this._actual, {contenido, capa, ...forma});

        // Si crece, el contenido entra cuando la forma ya va abriéndose; si encoge, sale
        // primero lo de antes (ya hecho arriba) y el nuevo entra mientras la forma se cierra.
        this._animarEntrada(capa, crece ? RETRASO_CONTENIDO_MS : 0);
        const promesa = this._animarForma(forma, resorte);
        promesa.then(() => {
            if (version === this._version)
                this._limpiarCapasViejas();
        });
        return promesa;
    }

    /**
     * Cambio de actividad en la cápsula: se cierra hasta un círculo y renace con lo nuevo.
     * @param {HTMLElement} contenido
     * @param {{ancho: number, alto: number, radio: number}} forma
     * @returns {Promise<boolean>}
     */
    async contraerYFlorecer(contenido, forma) {
        const version = ++this._version;
        this._sacarContenido();
        const circulo = {ancho: ALTO_CAPSULA_PX, alto: ALTO_CAPSULA_PX, radio: ALTO_CAPSULA_PX / 2};
        await animar(this.elemento, this._propiedades(circulo), {duracion: DURACION_CONTRAER_CAPSULA_MS, curva: 'ease-in'});
        if (version !== this._version)
            return false;
        const capa = this._meterContenido(contenido, forma);
        Object.assign(this._actual, {contenido, capa, ...forma});
        this._animarEntrada(capa, 0);
        const terminado = await this._animarForma(forma, RESORTES.FLORECER);
        if (version === this._version)
            this._limpiarCapasViejas();
        return terminado;
    }

    /** Saca todo el contenido alojado (no lo destruye). */
    destruir() {
        this._version++;
        for (const capa of [...this.elemento.querySelectorAll(':scope > .isla-capa')])
            this._soltarCapa(capa);
        this._actual.contenido = null;
        this._actual.capa = null;
    }

    // ───────────────────────── Privados ─────────────────────────

    _propiedades({ancho, alto, radio}) {
        return {'width': `${ancho}px`, 'height': `${alto}px`, 'border-radius': `${radio}px`};
    }

    _fijarForma(forma) {
        animar(this.elemento, this._propiedades(forma), {duracion: 0});
    }

    _animarForma(forma, resorte) {
        return animarConResorte(this.elemento, this._propiedades(forma), {resorte});
    }

    /** Las capas tienen el tamaño final desde el principio: el contenido no se recoloca al animar. */
    _fijarCapa(capa, {ancho, alto}) {
        if (!capa)
            return;
        capa.style.width = `${ancho}px`;
        capa.style.height = `${alto}px`;
    }

    _meterContenido(contenido, forma) {
        const capa = crear('div', 'isla-capa', [contenido]);
        this._fijarCapa(capa, forma);
        capa.style.opacity = '0';
        this.elemento.append(capa);
        return capa;
    }

    _animarEntrada(capa, retraso) {
        animar(capa, {scale: String(ESCALA_ENTRADA_CONTENIDO), opacity: '0'}, {duracion: 0});
        animar(capa, {scale: '1', opacity: '1'}, {duracion: DURACION_CONTENIDO_ENTRADA_MS, retraso});
    }

    /** El contenido actual se desvanece; su capa se quita al terminar. */
    _sacarContenido() {
        const capa = this._actual.capa;
        if (!capa)
            return;
        capa.classList.add('isla-capa-saliendo');
        animar(capa, {scale: String(ESCALA_SALIDA_CONTENIDO), opacity: '0'}, {duracion: DURACION_CONTENIDO_SALIDA_MS, curva: 'ease-in'})
            .then(() => {
                if (capa.classList.contains('isla-capa-saliendo'))
                    this._soltarCapa(capa);
            });
        this._actual.capa = null;
        this._actual.contenido = null;
    }

    _limpiarCapasViejas() {
        for (const capa of [...this.elemento.querySelectorAll(':scope > .isla-capa-saliendo')])
            this._soltarCapa(capa);
    }

    /** Saca el contenido ajeno de la capa (sin destruirlo) y quita la capa. */
    _soltarCapa(capa) {
        for (const hijo of [...capa.children]) {
            if (hijo !== this._actual.contenido)
                hijo.remove();
        }
        capa.remove();
    }
}
