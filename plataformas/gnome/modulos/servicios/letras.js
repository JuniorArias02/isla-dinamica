// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * ServicioLetras — Capa 3: pide a LRCLIB la letra sincronizada de una canción.
 *
 * Solo si el usuario encendió "Letras de las canciones" y solo cuando mira la página de la
 * música. A internet va lo justo: título, artista, álbum y duración (sin datos del usuario).
 * Las letras se recuerdan solo en memoria (LETRAS.MAXIMO_EN_MEMORIA canciones) y nunca se
 * escriben en el disco ni en el registro; tampoco el nombre de la canción.
 */

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Soup from 'gi://Soup?version=3.0';

import {
    claveDeLetra, elegirDeBusqueda, interpretarObtener, sePuedeBuscar, urlBuscar, urlObtener,
} from '../../nucleo/dominio/letras.js';
import {LETRAS} from '../constantes.js';
import {registrarAviso, registrarDepuracion} from '../registro.js';

/** Sin datos del usuario: solo el nombre del programa. */
const AGENTE = 'isla-dinamica';

const CODIGO_NO_ENCONTRADO = 404;

export class ServicioLetras {
    constructor() {
        this._sesion = new Soup.Session({
            user_agent: AGENTE,
            timeout: Math.round(LETRAS.TIEMPO_MAXIMO_PETICION_MS / 1000),
        });
        /** @type {Map<string, object|null>} clave → letra (null = no hay). En orden de uso. */
        this._recordadas = new Map();
        /** @type {Map<string, Promise<object|null>>} Pedidos en curso (no se repiten). */
        this._enCurso = new Map();
        this._cancelable = new Gio.Cancellable();
    }

    /**
     * La letra sincronizada de una canción.
     * @param {object} pista - {titulo, artista, album, duracionUs}
     * @returns {Promise<{lineas: Array<{ms: number, texto: string}>}|null>} null si no hay.
     */
    obtener(pista) {
        if (!sePuedeBuscar(pista))
            return Promise.resolve(null);
        const clave = claveDeLetra(pista);
        if (this._recordadas.has(clave)) {
            const letra = this._recordadas.get(clave);
            // Recién usada: pasa al final (la primera es la que se olvida).
            this._recordadas.delete(clave);
            this._recordadas.set(clave, letra);
            return Promise.resolve(letra);
        }
        if (!this._enCurso.has(clave)) {
            const pedido = this._buscar(pista)
                .then(letra => {
                    this._recordar(clave, letra);
                    registrarDepuracion(`Letras: ${letra ? 'encontrada' : 'no hay'} letra sincronizada.`);
                    return letra;
                })
                .catch(error => {
                    if (!error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                        registrarAviso(`Letras: no se pudo consultar LRCLIB (${error.message}).`);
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
        this._cancelable.cancel();
        this._sesion.abort();
        this._recordadas.clear();
        this._enCurso.clear();
    }

    // ───────────────────────── Métodos privados ─────────────────────────

    async _buscar(pista) {
        const exacta = urlObtener(pista);
        if (exacta) {
            const letra = interpretarObtener(await this._pedirJson(exacta));
            if (letra)
                return letra;
        }
        return elegirDeBusqueda(await this._pedirJson(urlBuscar(pista)), pista);
    }

    _recordar(clave, letra) {
        this._recordadas.set(clave, letra);
        while (this._recordadas.size > LETRAS.MAXIMO_EN_MEMORIA)
            this._recordadas.delete(this._recordadas.keys().next().value);
    }

    /**
     * @param {string} url
     * @returns {Promise<object|null>} null si LRCLIB no la tiene (404).
     */
    _pedirJson(url) {
        const mensaje = Soup.Message.new('GET', url);
        return new Promise((resolver, rechazar) => {
            this._sesion.send_and_read_async(mensaje, GLib.PRIORITY_DEFAULT, this._cancelable, (_sesion, resultado) => {
                try {
                    const bytes = this._sesion.send_and_read_finish(resultado);
                    const codigo = mensaje.get_status();
                    if (codigo === CODIGO_NO_ENCONTRADO) {
                        resolver(null);
                        return;
                    }
                    if (codigo !== Soup.Status.OK)
                        throw new Error(`LRCLIB respondió ${codigo}`);
                    resolver(JSON.parse(new TextDecoder().decode(bytes.get_data())));
                } catch (error) {
                    rechazar(error);
                }
            });
        });
    }
}
