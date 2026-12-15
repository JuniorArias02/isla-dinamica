// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * ServicioLetras (capa 3: servicios) — pide a LRCLIB la letra sincronizada de una canción
 * (lo mismo que en Ubuntu; qué pedir y cómo leerlo es del núcleo, `nucleo/dominio/letras.js`).
 *
 * Solo si el usuario encendió "Letras de las canciones" y solo cuando mira la página de la
 * música. A internet va lo justo: título, artista, álbum y duración (sin datos del usuario).
 * Las letras se recuerdan solo en memoria (LETRAS.MAXIMO_EN_MEMORIA canciones) y nunca se
 * escriben en el disco ni en el registro; tampoco el nombre de la canción.
 */

import {
    claveDeLetra, desdeMilisegundos, elegirDeBusqueda, interpretarObtener, sePuedeBuscar, urlBuscar, urlObtener,
} from '../nucleo/dominio/letras.js';
import {LETRAS} from '../logica/constantes.js';
import {registrarAviso, registrarDepuracion} from '../nucleo/registro.js';

const CODIGO_NO_ENCONTRADO = 404;

export class ServicioLetras {
    constructor() {
        /** @type {Map<string, object|null>} clave → letra (null = no hay). En orden de uso. */
        this._recordadas = new Map();
        /** @type {Map<string, Promise<object|null>>} Pedidos en curso (no se repiten). */
        this._enCurso = new Map();
        this._cancelador = new AbortController();
    }

    /**
     * La letra sincronizada de una canción.
     * @param {object} pista - Pista de Windows ({titulo, artista, album, duracionMs}).
     * @returns {Promise<{lineas: Array<{ms: number, texto: string}>}|null>} null si no hay.
     */
    obtener(pista) {
        const datos = desdeMilisegundos(pista);
        if (!sePuedeBuscar(datos))
            return Promise.resolve(null);
        const clave = claveDeLetra(datos);
        if (this._recordadas.has(clave)) {
            const letra = this._recordadas.get(clave);
            // Recién usada: pasa al final (la primera es la que se olvida).
            this._recordadas.delete(clave);
            this._recordadas.set(clave, letra);
            return Promise.resolve(letra);
        }
        if (!this._enCurso.has(clave)) {
            const pedido = this._buscar(datos)
                .then(letra => {
                    this._recordar(clave, letra);
                    registrarDepuracion(`Letras: ${letra ? 'encontrada' : 'no hay'} letra sincronizada.`);
                    return letra;
                })
                .catch(error => {
                    if (error?.name !== 'AbortError' || !this._cancelador.signal.aborted)
                        registrarAviso(`Letras: no se pudo consultar LRCLIB (${error?.message ?? error}).`);
                    return null;
                })
                .finally(() => this._enCurso.delete(clave));
            this._enCurso.set(clave, pedido);
        }
        return this._enCurso.get(clave);
    }

    /** Olvida todas las letras (al apagar el ajuste). */
    olvidar() {
        this._recordadas.clear();
    }

    destruir() {
        this._cancelador.abort();
        this._recordadas.clear();
        this._enCurso.clear();
    }

    // ───────────────────────── Métodos privados ─────────────────────────

    async _buscar(datos) {
        const exacta = urlObtener(datos);
        if (exacta) {
            const letra = interpretarObtener(await this._pedirJson(exacta));
            if (letra)
                return letra;
        }
        return elegirDeBusqueda(await this._pedirJson(urlBuscar(datos)), datos);
    }

    _recordar(clave, letra) {
        this._recordadas.set(clave, letra);
        while (this._recordadas.size > LETRAS.MAXIMO_EN_MEMORIA)
            this._recordadas.delete(this._recordadas.keys().next().value);
    }

    /**
     * Pide un JSON con tiempo máximo. El navegador no deja cambiar el User-Agent: va el de
     * WebView2, sin datos del usuario.
     * @param {string} url
     * @returns {Promise<object|null>} null si LRCLIB no la tiene (404).
     */
    async _pedirJson(url) {
        const limite = AbortSignal.timeout(LETRAS.TIEMPO_MAXIMO_PETICION_MS);
        // Red · fetch GET a lrclib.net (/api/get o /api/search), sin cabeceras propias.
        const respuesta = await fetch(url, {signal: AbortSignal.any([this._cancelador.signal, limite])});
        if (respuesta.status === CODIGO_NO_ENCONTRADO)
            return null;
        if (!respuesta.ok)
            throw new Error(`LRCLIB respondió ${respuesta.status}`);
        return respuesta.json();
    }
}
