// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Historial del portapapeles (núcleo). Las últimas PORTAPAPELES.MAXIMO copias, la más nueva
 * primero. Solo vive en memoria: nunca se escribe en disco ni en el registro.
 *
 *   agregar(copia)   → {tipo: 'texto', texto} o {tipo: 'imagen', imagen, huella, ancho?, alto?}.
 *                      Si ya estaba (mismo texto o misma huella), sube al principio. Con una de
 *                      más, se va la más vieja. Las imágenes se borran solas a los 30 minutos.
 *   usar(id)         → la copia que se vuelve a pegar sube al principio.
 *   quitar(id) / limpiar().
 *   entradas         → [{id, tipo, texto?, vistaPrevia?, imagen?, ancho?, alto?, copiadaMs, venceMs?}].
 *
 * Qué es la imagen (GLib.Bytes, texto en base64…) lo decide cada plataforma: el núcleo solo la
 * guarda. La `huella` sirve para reconocer la misma imagen copiada dos veces.
 */

import {PORTAPAPELES} from '../constantes.js';

/**
 * Lo que se ve de un texto en la lista: sin saltos ni espacios de más, y cortado.
 * @param {string} texto
 * @returns {string}
 */
export function vistaPreviaTexto(texto) {
    const limpio = String(texto ?? '').replace(/\s+/g, ' ').trim();
    return limpio.length > PORTAPAPELES.LARGO_VISTA_PREVIA
        ? `${limpio.slice(0, PORTAPAPELES.LARGO_VISTA_PREVIA - 1)}…`
        : limpio;
}

/**
 * Minutos que le quedan a una imagen ("30 min", "1 min").
 * @param {number} venceMs
 * @param {number} ahoraMs
 * @returns {string}
 */
export function textoTiempoRestante(venceMs, ahoraMs) {
    const minutos = Math.max(1, Math.ceil((venceMs - ahoraMs) / 60000));
    return `${minutos} min`;
}

export class HistorialPortapapeles {
    /**
     * @param {object} opciones
     * @param {import('../contratos.js').Programador} opciones.programador - Para borrar las imágenes vencidas.
     * @param {Function} opciones.alCambiar - Recibe las entradas cada vez que cambian.
     * @param {() => number} [opciones.ahora] - Hora actual en ms (Date.now; las pruebas la cambian).
     */
    constructor({programador, alCambiar, ahora = () => Date.now()}) {
        this._programador = programador;
        this._alCambiar = alCambiar;
        this._ahora = ahora;
        this._entradas = [];
        this._siguienteId = 1;
        this._idVencimiento = null;
    }

    /** @returns {object[]} La más nueva primero. */
    get entradas() {
        return [...this._entradas];
    }

    /**
     * @param {{tipo: 'texto', texto: string}|{tipo: 'imagen', imagen: *, huella: string, ancho?: number,
     *   alto?: number}} copia
     * @returns {boolean} false si no se guardó (vacía o demasiado grande).
     */
    agregar(copia) {
        const ahora = this._ahora();
        let entrada;
        if (copia?.tipo === 'texto') {
            const texto = String(copia.texto ?? '');
            if (!texto.trim() || texto.length > PORTAPAPELES.LARGO_MAXIMO_TEXTO)
                return false;
            this._entradas = this._entradas.filter(otra => !(otra.tipo === 'texto' && otra.texto === texto));
            entrada = {tipo: 'texto', texto, vistaPrevia: vistaPreviaTexto(texto)};
        } else if (copia?.tipo === 'imagen' && copia.imagen && copia.huella) {
            this._entradas = this._entradas.filter(otra => !(otra.tipo === 'imagen' && otra.huella === copia.huella));
            entrada = {
                tipo: 'imagen',
                imagen: copia.imagen,
                huella: copia.huella,
                ancho: copia.ancho ?? null,
                alto: copia.alto ?? null,
                venceMs: ahora + PORTAPAPELES.DURACION_IMAGEN_MS,
            };
        } else {
            return false;
        }
        entrada.id = this._siguienteId++;
        entrada.copiadaMs = ahora;
        this._entradas = [entrada, ...this._entradas].slice(0, PORTAPAPELES.MAXIMO);
        this._cambio();
        return true;
    }

    /**
     * La copia que se vuelve a pegar sube al principio (sin renovar lo que le queda a una imagen).
     * @param {number} id
     * @returns {object|null} La entrada, o null si ya no está.
     */
    usar(id) {
        const entrada = this._entradas.find(otra => otra.id === id) ?? null;
        if (entrada && this._entradas[0] !== entrada) {
            this._entradas = [entrada, ...this._entradas.filter(otra => otra !== entrada)];
            this._cambio();
        }
        return entrada;
    }

    /** @param {number} id */
    quitar(id) {
        const antes = this._entradas.length;
        this._entradas = this._entradas.filter(entrada => entrada.id !== id);
        if (this._entradas.length !== antes)
            this._cambio();
    }

    limpiar() {
        if (this._entradas.length === 0)
            return;
        this._entradas = [];
        this._cambio();
    }

    destruir() {
        this._programador.cancelar(this._idVencimiento);
        this._idVencimiento = null;
        this._entradas = [];
        this._alCambiar = null;
    }

    // ───────────────────────── Privados ─────────────────────────

    /** Quita las imágenes vencidas y programa (una sola vez) el próximo vencimiento. */
    _cambio() {
        const ahora = this._ahora();
        this._entradas = this._entradas.filter(entrada => !(entrada.venceMs <= ahora));
        this._programador.cancelar(this._idVencimiento);
        this._idVencimiento = null;
        const vencimientos = this._entradas.map(entrada => entrada.venceMs).filter(Number.isFinite);
        if (vencimientos.length > 0) {
            const espera = Math.max(0, Math.min(...vencimientos) - ahora);
            this._idVencimiento = this._programador.programar(espera, () => {
                this._idVencimiento = null;
                this._cambio();
            });
        }
        this._alCambiar?.(this.entradas);
    }
}
