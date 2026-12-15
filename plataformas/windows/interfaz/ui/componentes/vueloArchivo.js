// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * VueloArchivo — el archivo que se arrastra sobre la isla y su vuelo hasta la bandeja, como en
 * Ubuntu (allí, ui/componentes/iconoArrastre.js). Pieza visual sin lógica: la isla le dice dónde
 * está el puntero, hacia dónde atrae y adónde volar.
 *
 * Windows solo dibuja la imagen de lo arrastrado sobre las ventanas que se lo piden: sobre la
 * isla se ve solo el puntero. Aquí se dibuja una copia propia, encima de la isla:
 *
 *   mostrar(imagen)          la imagen del archivo (miniatura del Explorador, o null)
 *   seguir(x, y, centro)     el puntero sobre la isla: la copia lo sigue, atraída hacia `centro`
 *                            y un poco más pequeña (como un imán)
 *   retirar()                el puntero salió sin soltar: se desvanece
 *   soltar(x, y)             se soltó: se queda quieta esperando su destino
 *   aterrizar(destino, imagen, listo)
 *                            "En la bandeja" está a la vista: vuela (dos resortes, distintos en
 *                            horizontal y vertical, hacen el arco) y encoge hasta `destino`
 *
 * Si el destino no sale en ARRASTRE_ARCHIVO.ESPERA_DESTINO_MS, se desvanece (un temporizador de
 * una vez).
 */

import {crear} from '../dom.js';
import {ICONOS, icono} from '../iconos.js';
import {animar, animarConResorte} from '../movimiento.js';
import {ARRASTRE_ARCHIVO, RESORTES} from '../../logica/constantes.js';
import {protegido} from '../../nucleo/registro.js';

/** @returns {Promise<void>} Al siguiente fotograma (el destino ya tiene su sitio). */
function siguienteFotograma() {
    return new Promise(resolver => requestAnimationFrame(() => resolver()));
}

/**
 * Dónde quedará el centro de un elemento cuando termine de crecer la capa que lo contiene
 * (la isla hace entrar el contenido desde un poco más pequeño, escalado desde su centro).
 * @param {HTMLElement} elemento
 * @returns {{x: number, y: number}|null}
 */
function centroFinal(elemento) {
    const caja = elemento.getBoundingClientRect();
    if (!(caja.width > 0))
        return null;
    const centro = {x: caja.left + caja.width / 2, y: caja.top + caja.height / 2};
    const capa = elemento.closest('.isla-capa');
    const cajaCapa = capa?.getBoundingClientRect();
    const escala = cajaCapa && capa.offsetWidth > 0 ? cajaCapa.width / capa.offsetWidth : 1;
    if (!cajaCapa || !(escala > 0) || Math.abs(escala - 1) < 0.01)
        return centro;
    const medio = {x: cajaCapa.left + cajaCapa.width / 2, y: cajaCapa.top + cajaCapa.height / 2};
    return {x: medio.x + (centro.x - medio.x) / escala, y: medio.y + (centro.y - medio.y) / escala};
}

/** @returns {HTMLElement} La imagen del archivo, o el icono de la bandeja. */
function dibujo(imagen) {
    return imagen
        ? Object.assign(crear('img', 'isla-bandeja-imagen'), {src: imagen, alt: ''})
        : icono(ICONOS.BANDEJA, 'isla-bandeja-icono-respaldo');
}

export class VueloArchivo {
    /** @param {HTMLElement} contenedor - Donde se pone la copia (la raíz de la isla). */
    constructor(contenedor) {
        this._contenedor = contenedor;
        /** La copia del archivo (encima de la isla), o null. */
        this._avion = null;
        this._imagen = null;
        /** Ya se sabe qué imagen poner (hasta entonces, la copia no aparece). */
        this._imagenLista = false;
        /** Último puntero y centro de atracción (para colocarla al aparecer). */
        this._puntero = null;
        this._centro = null;
        /** Momento en que se soltó (espera su destino), o 0. */
        this._soltadoEn = 0;
        this._idEspera = 0;
    }

    /** @returns {boolean} Se soltó sobre la isla y espera adónde volar. */
    get esperando() {
        return this._soltadoEn > 0 && Date.now() - this._soltadoEn < ARRASTRE_ARCHIVO.ESPERA_DESTINO_MS;
    }

    /**
     * La imagen de lo que se arrastra (llega un poco después de entrar: se pide al Explorador).
     * @param {string|null} imagen - Data URL, o null para el icono de la bandeja.
     */
    mostrar(imagen) {
        this._imagen = imagen;
        this._imagenLista = true;
        if (this._avion) {
            this._avion.replaceChildren(dibujo(imagen));
            return;
        }
        if (this._puntero && !this._soltadoEn)
            this._crear();
    }

    /**
     * @param {number} x - Puntero (px de la ventana).
     * @param {number} y
     * @param {{x: number, y: number}|null} centro - Hacia dónde atrae la isla.
     */
    seguir(x, y, centro) {
        if (!Number.isFinite(x) || !Number.isFinite(y) || this._soltadoEn)
            return;
        this._puntero = {x, y};
        this._centro = centro;
        if (this._avion)
            this._colocar(ARRASTRE_ARCHIVO.DURACION_SEGUIR_MS);
        else if (this._imagenLista)
            this._crear();
    }

    /** El puntero salió de la isla sin soltar. */
    retirar() {
        this._puntero = null;
        this._imagen = null;
        this._imagenLista = false;
        if (!this._soltadoEn)
            this._desvanecer();
    }

    /**
     * Se soltó sobre la isla: la copia se queda donde está, esperando su destino.
     * @param {number} x - Px de la ventana.
     * @param {number} y
     */
    soltar(x, y) {
        if (Number.isFinite(x) && Number.isFinite(y))
            this._puntero = {x, y};
        if (!this._puntero)
            return;
        this._soltadoEn = Date.now();
        if (!this._avion)
            this._crear();
        clearTimeout(this._idEspera);
        // Si "En la bandeja" no llega a verse (otra alerta más importante), no se queda flotando.
        this._idEspera = setTimeout(protegido('bandeja: el archivo no tuvo destino', () => {
            this._idEspera = 0;
            this._soltadoEn = 0;
            this._desvanecer();
        }), ARRASTRE_ARCHIVO.ESPERA_DESTINO_MS);
    }

    /**
     * @param {HTMLElement} destino - La miniatura.
     * @param {string|null} imagen - La del archivo (data URL), o null para el icono de la bandeja.
     * @param {() => void} listo - Llegó (o no pudo volar): la miniatura se muestra.
     */
    async aterrizar(destino, imagen, listo) {
        const avion = this.esperando ? this._avion : null;
        clearTimeout(this._idEspera);
        this._idEspera = 0;
        this._soltadoEn = 0;
        this._puntero = null;
        this._imagenLista = false;
        if (!avion) {
            this._desvanecer();
            listo();
            return;
        }
        if (imagen && imagen !== this._imagen)
            avion.replaceChildren(dibujo(imagen));
        try {
            await siguienteFotograma();
            const fin = centroFinal(destino);
            if (!fin || this._avion !== avion)
                return;
            const lado = ARRASTRE_ARCHIVO.LADO_INICIAL_PX;
            const escala = String(Math.max(destino.offsetWidth, 1) / lado);
            await Promise.all([
                animarConResorte(avion, {left: `${fin.x - lado / 2}px`, scale: escala}, {resorte: RESORTES.VUELO}),
                // Más blando en vertical: el camino se curva, como un arco.
                animarConResorte(avion, {top: `${fin.y - lado / 2}px`}, {resorte: RESORTES.CAPSULA}),
            ]);
        } finally {
            if (this._avion === avion)
                this._quitar();
            listo();
        }
    }

    destruir() {
        clearTimeout(this._idEspera);
        this._idEspera = 0;
        this._soltadoEn = 0;
        this._quitar();
    }

    // ───────────────────────── Interno ─────────────────────────

    /** La copia aparece junto al puntero, creciendo con un rebote. */
    _crear() {
        const lado = ARRASTRE_ARCHIVO.LADO_INICIAL_PX;
        const avion = crear('div', 'isla-vuelo-archivo', [dibujo(this._imagen)]);
        avion.style.width = `${lado}px`;
        avion.style.height = `${lado}px`;
        this._avion = avion;
        this._contenedor.append(avion);
        this._colocar(0);
        animar(avion, {opacity: '0', scale: '0.4'}, {duracion: 0});
        animar(avion, {opacity: '1'}, {duracion: ARRASTRE_ARCHIVO.FUNDIDO_APARECER_MS});
        animarConResorte(avion, {scale: String(ARRASTRE_ARCHIVO.ESCALA_ENCIMA)}, {resorte: RESORTES.REBOTE});
    }

    /** Junto al puntero, atraída hacia el centro (imán). Cada movimiento sigue con un fundido corto. */
    _colocar(duracion) {
        if (!this._avion || !this._puntero)
            return;
        const {x, y} = this._puntero;
        const atraccion = ARRASTRE_ARCHIVO.ATRACCION;
        const destino = this._centro
            ? {x: x + (this._centro.x - x) * atraccion, y: y + (this._centro.y - y) * atraccion}
            : {x, y};
        const lado = ARRASTRE_ARCHIVO.LADO_INICIAL_PX;
        animar(this._avion, {left: `${destino.x - lado / 2}px`, top: `${destino.y - lado / 2}px`},
            {duracion, curva: 'cubic-bezier(0.2, 0.8, 0.3, 1)'});
    }

    _desvanecer() {
        const avion = this._avion;
        if (!avion)
            return;
        this._avion = null;
        animar(avion, {opacity: '0', scale: '0.6'}, {duracion: ARRASTRE_ARCHIVO.DURACION_DESVANECER_MS, curva: 'ease-in'})
            .then(() => avion.remove());
    }

    _quitar() {
        this._avion?.remove();
        this._avion = null;
    }
}
