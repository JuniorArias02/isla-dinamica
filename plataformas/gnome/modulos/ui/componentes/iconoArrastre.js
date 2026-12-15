// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * IconoArrastre — el icono de lo que se arrastra, por encima de la isla, y su vuelo hasta la
 * bandeja. Pieza visual sin lógica: la isla le dice dónde está el puntero y adónde volar.
 *
 * GNOME dibuja el icono del arrastre (MetaDnDActor) en una capa por debajo de la isla: al
 * pasar sobre ella, se veía por detrás. Al entrar en su zona, un actor propio encima de todo
 * muestra la misma imagen (comparte el contenido de su superficie, un Meta.ShapedTexture, que
 * sigue vivo aunque GNOME quite su icono al soltar) y el original se vuelve transparente.
 *
 *   seguir(x, y, centro)  el puntero está sobre la isla: la copia lo sigue, atraída hacia
 *                         `centro` y un poco más pequeña (como un imán)
 *   retirar()             el puntero salió de la isla sin soltar: vuelve el icono de GNOME
 *   soltar()              se soltó sobre la isla: la copia se queda quieta esperando. Si GNOME
 *                         no aceptó (sigue su icono), se desvanece
 *   aterrizar(destino)    "En la bandeja" está a la vista: vuela (resorte, con un arco) hasta
 *                         `destino` (la miniatura), que se sigue fotograma a fotograma porque
 *                         la isla cambia de forma mientras tanto
 */

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {ARRASTRE_ICONO, RESORTES} from '../../constantes.js';
import {iconoDeArrastre} from '../../compat/internosGnome.js';
import {animar, animarValor, animarValorConResorte} from '../movimiento.js';
import {protegido, registrarDepuracion} from '../../registro.js';

/** Opacidad del icono de GNOME mientras se ve la copia. */
const TRANSPARENTE = 0;
const OPACO = 255;

/**
 * Todos son números de verdad. Un actor sin sitio todavía (el icono de GNOME recién creado, la
 * isla a medio dibujar) da NaN, y un NaN en la posición de un actor rompe el dibujado: Clutter
 * deja de calcular tamaños y las animaciones de la isla se congelan a medias (queda cortada).
 * @param {...number} numeros
 * @returns {boolean}
 */
function finitos(...numeros) {
    return numeros.every(Number.isFinite);
}

export class IconoArrastre {
    constructor() {
        /** La copia (actor propio, encima de la isla). */
        this._copia = null;
        /** El icono de GNOME (MetaDnDActor), ajeno: solo se le cambia la opacidad. */
        this._original = null;
        this._opacidadOriginal = OPACO;
        /** Dónde está el icono respecto al puntero (como lo puso GNOME). */
        this._desfase = [0, 0];
        this._puntero = [0, 0];
        this._centro = null;
        /** 0 → 1: cuánto se nota el imán. */
        this._atraccion = 0;
        /** Hacia dónde va la atracción ahora (1 encima de la isla, 0 al salir). */
        this._atraccionDestino = 0;
        this._lineaAtraccion = null;
        this._lineaVuelo = null;
        this._esperando = false;
        this._idEspera = 0;
        this._idAceptado = 0;
    }

    /** @returns {boolean} Se soltó sobre la isla y espera adónde volar. */
    get esperando() {
        return this._esperando;
    }

    /**
     * @param {number} x - Puntero (pantalla).
     * @param {number} y
     * @param {number[]|null} centro - [x, y] hacia donde atrae la isla.
     */
    seguir(x, y, centro) {
        if (!finitos(x, y))
            return;
        this._puntero = [x, y];
        this._centro = centro && finitos(...centro) ? centro : null;
        if (this._esperando)
            return;
        if (!this._copia && !this._copiar())
            return;
        if (this._atraccionDestino !== 1)
            this._animarAtraccion(1);
        this._colocar();
    }

    /** El puntero salió de la isla sin soltar. */
    retirar() {
        if (!this._copia || this._esperando)
            return;
        this._animarAtraccion(0, () => this._quitar());
    }

    /** Se soltó sobre la isla. */
    soltar() {
        if (!this._copia)
            return;
        this._esperando = true;
        this._lineaAtraccion?.stop();
        this._lineaAtraccion = null;
        // Si GNOME aceptó, su icono ya no existe; si sigue, el arrastre se canceló (vuelve a su sitio).
        this._idAceptado = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ARRASTRE_ICONO.ESPERA_ACEPTADO_MS,
            protegido('icono del arrastre: ¿aceptado?', () => {
                this._idAceptado = 0;
                if (this._original)
                    this._desvanecer();
                return GLib.SOURCE_REMOVE;
            }, GLib.SOURCE_REMOVE));
        // Si "En la bandeja" no llega a verse (otra alerta más importante), no se queda flotando.
        this._idEspera = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ARRASTRE_ICONO.ESPERA_DESTINO_MS,
            protegido('icono del arrastre: sin destino', () => {
                this._idEspera = 0;
                this._desvanecer();
                return GLib.SOURCE_REMOVE;
            }, GLib.SOURCE_REMOVE));
    }

    /**
     * Vuela hasta `destino` y se funde con él.
     * @param {Clutter.Actor} destino - La miniatura de "En la bandeja".
     * @param {Function} alLlegar - Al tocarlo (para que la miniatura aparezca con un rebote).
     */
    aterrizar(destino, alLlegar) {
        if (!this._copia || !this._esperando) {
            alLlegar();
            return;
        }
        this._quitarEsperas();
        this._esperando = false;
        const copia = this._copia;
        // Desde donde está (x/y y su tamaño propio: la posición transformada puede ir un fotograma atrás).
        const ancho = copia.width, alto = copia.height;
        const desde = [copia.x + ancho / 2, copia.y + alto / 2];
        let llego = false;
        const llegar = () => {
            if (llego)
                return;
            llego = true;
            alLlegar();
            this._desvanecer();
        };
        this._lineaVuelo = animarValorConResorte(copia, {
            resorte: RESORTES.VUELO,
            alCambiar: avance => {
                if (destino.get_stage() === null) {
                    llegar();
                    return;
                }
                const [hastaX, hastaY] = destino.get_transformed_position();
                const [anchoDestino, altoDestino] = destino.get_transformed_size();
                // Recién creada, la miniatura aún no tiene sitio (NaN): se espera al siguiente fotograma.
                if (!(anchoDestino > 0 && altoDestino > 0 && Number.isFinite(hastaX + hastaY)))
                    return;
                const hasta = [hastaX + anchoDestino / 2, hastaY + altoDestino / 2];
                const arco = Math.sin(Math.PI * Math.min(avance, 1)) * ARRASTRE_ICONO.ARCO_VUELO_PX;
                const escalaFinal = Math.min(anchoDestino / ancho, altoDestino / alto);
                const escala = ARRASTRE_ICONO.ESCALA_ENCIMA + (escalaFinal - ARRASTRE_ICONO.ESCALA_ENCIMA) * avance;
                const x = desde[0] + (hasta[0] - desde[0]) * avance - ancho / 2;
                const y = desde[1] + (hasta[1] - desde[1]) * avance - alto / 2 - arco;
                if (!finitos(x, y, escala))
                    return;
                copia.set_position(x, y);
                copia.set_scale(escala, escala);
                // Ya encima: la miniatura aparece mientras el resorte se asienta.
                if (avance >= 1)
                    llegar();
            },
            alTerminar: llegar,
        });
    }

    destruir() {
        this._quitar();
    }

    // ───────────────────────── Interno ─────────────────────────

    /** Un actor propio, encima de la isla, con la imagen del icono de GNOME. */
    _copiar() {
        const original = iconoDeArrastre();
        // La superficie con la imagen (Clutter.Actor · content: su Meta.ShapedTexture).
        const superficie = original?.get_children().find(hijo => hijo.content) ?? null;
        if (!superficie) {
            registrarDepuracion('Icono del arrastre: sin imagen que copiar.');
            return false;
        }
        const contenido = superficie.content;
        const [x, y] = superficie.get_transformed_position();
        const [ancho, alto] = superficie.get_transformed_size();
        // Recién creado, el icono de GNOME aún no tiene sitio: se copia en el siguiente movimiento.
        if (!finitos(x, y, ancho, alto) || ancho <= 0 || alto <= 0)
            return false;
        this._desfase = [x - this._puntero[0], y - this._puntero[1]];
        this._copia = new Clutter.Actor({content: contenido, width: ancho, height: alto, x, y, reactive: false});
        this._copia.set_pivot_point(0.5, 0.5);
        const capa = Main.layoutManager.uiGroup;
        capa.add_child(this._copia);
        capa.set_child_above_sibling(this._copia, null);

        this._original = original;
        this._opacidadOriginal = original.opacity;
        original.opacity = TRANSPARENTE;
        original.connectObject('destroy', protegido('icono del arrastre: GNOME lo quitó', () => {
            this._original = null;
        }), this);
        return true;
    }

    /** Sigue al puntero, desplazada hacia el centro según la atracción. */
    _colocar() {
        const copia = this._copia;
        if (!copia)
            return;
        const libreX = this._puntero[0] + this._desfase[0];
        const libreY = this._puntero[1] + this._desfase[1];
        let x = libreX, y = libreY;
        if (this._centro) {
            const tiron = ARRASTRE_ICONO.ATRACCION * this._atraccion;
            x += (this._centro[0] - (libreX + copia.width / 2)) * tiron;
            y += (this._centro[1] - (libreY + copia.height / 2)) * tiron;
        }
        const escala = 1 + (ARRASTRE_ICONO.ESCALA_ENCIMA - 1) * this._atraccion;
        if (!finitos(x, y, escala))
            return;
        copia.set_position(x, y);
        copia.set_scale(escala, escala);
    }

    _animarAtraccion(hasta, alTerminar) {
        this._lineaAtraccion?.stop();
        this._atraccionDestino = hasta;
        const desde = this._atraccion;
        this._lineaAtraccion = animarValor(this._copia, {
            duracion: ARRASTRE_ICONO.DURACION_ATRACCION_MS,
            modo: Clutter.AnimationMode.EASE_OUT_CUBIC,
            alCambiar: avance => {
                this._atraccion = desde + (hasta - desde) * avance;
                this._colocar();
            },
            alTerminar: () => {
                this._lineaAtraccion = null;
                alTerminar?.();
            },
        });
    }

    /** La copia se desvanece (y, si GNOME sigue con su icono, este vuelve a verse). */
    _desvanecer() {
        this._quitarEsperas();
        this._esperando = false;
        this._devolverOriginal();
        const copia = this._copia;
        if (!copia)
            return;
        this._copia = null;
        // El vuelo sigue asentándose mientras se desvanece.
        const vuelo = this._lineaVuelo;
        this._lineaVuelo = null;
        animar(copia, {
            opacity: 0,
            duration: ARRASTRE_ICONO.DURACION_DESVANECER_MS,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onStopped: () => {
                vuelo?.stop();
                copia.destroy();
            },
        });
    }

    _devolverOriginal() {
        if (!this._original)
            return;
        this._original.disconnectObject(this);
        this._original.opacity = this._opacidadOriginal;
        this._original = null;
    }

    _quitarEsperas() {
        if (this._idAceptado)
            GLib.source_remove(this._idAceptado);
        if (this._idEspera)
            GLib.source_remove(this._idEspera);
        this._idAceptado = 0;
        this._idEspera = 0;
    }

    /** Todo vuelve a como estaba, sin animación. */
    _quitar() {
        this._quitarEsperas();
        this._lineaAtraccion?.stop();
        this._lineaVuelo?.stop();
        this._lineaAtraccion = null;
        this._lineaVuelo = null;
        this._esperando = false;
        this._atraccion = 0;
        this._atraccionDestino = 0;
        this._devolverOriginal();
        this._copia?.destroy();
        this._copia = null;
    }
}
