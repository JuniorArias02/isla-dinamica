// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitorMultimedia (capa 3: servicios) — la música que suena en Windows.
 *
 * Los datos los da la parte nativa (`nativo/src/servicios/musica.rs`), que usa la API de
 * Windows GlobalSystemMediaTransportControlsSessionManager: Spotify, Chrome, Edge, Brave,
 * el reproductor de Windows... Evento `musica` cada vez que cambia algo (no hay sondeo).
 *
 * Igual que en Ubuntu: un audio de un chat (nota de voz de WhatsApp Web) va aparte de la
 * música, y la pista lleva el color de su portada en cuanto se calcula.
 *
 * Cambio de canción (como `_esperarSiguientePista` de Ubuntu): al pasar de canción, Windows
 * vacía un momento los datos (o la app desaparece y vuelve). Eso NO es el fin de la música:
 * se entrega la pista anterior con `cargando: true` y la isla muestra un esqueleto, hasta
 * que llega la canción nueva o pasan TIEMPO_ESPERA_PISTA_MS. Además, al pulsar siguiente o
 * anterior el esqueleto sale al instante y se mantiene hasta que cambie la canción.
 */

import {escuchar, invocar} from './puente.js';
import {ExtractorColor} from './colorPortada.js';
import {TIEMPO_ESPERA_PISTA_MS, TIPOS_PISTA, UMBRAL_REINICIO_PISTA_MS} from '../logica/constantes.js';
import {clasificarAudio} from '../nucleo/dominio/reconocedorAudio.js';
import {protegido, registrarDepuracion, registrarError} from '../nucleo/registro.js';

export const EVENTO_MUSICA = 'musica';

export class MonitorMultimedia {
    /**
     * @param {Function} alCambiarPista - Recibe la pista de música (o null).
     * @param {Function} alCambiarAudio - Recibe el audio de un chat (o null).
     */
    constructor(alCambiarPista, alCambiarAudio) {
        this._alCambiarPista = alCambiarPista;
        this._alCambiarAudio = alCambiarAudio;
        this._colores = new ExtractorColor();
        this._ultimoColor = null;
        /** Última pista con datos que se entregó (base del estado "cargando"). */
        this._ultima = null;
        /** Lo último que llegó de Windows mientras se esperaba (por si la espera termina sin canción nueva). */
        this._recibidaEnEspera = undefined;
        /** Canción de la que se pidió pasar: {titulo, artista}. Mientras no cambie, sigue el esqueleto. */
        this._cambioPedido = null;
        /** Temporizador de una sola vez: espera a la canción siguiente. */
        this._idEspera = 0;
        this._dejarDeEscuchar = null;
    }

    async iniciar() {
        // Evento `musica` de la parte nativa: llega en cada cambio de pista, estado o posición.
        this._dejarDeEscuchar = await escuchar(EVENTO_MUSICA, protegido('multimedia: evento', datos => this._alRecibir(datos)));
        const inicial = await invocar('musica_estado');
        if (inicial !== null)
            this._alRecibir(inicial);
    }

    destruir() {
        this._cancelarEspera();
        this._dejarDeEscuchar?.();
        this._dejarDeEscuchar = null;
    }

    // Acciones (las pide la interfaz a través de principal.js).
    alternar() {
        invocar('musica_accion', {accion: 'alternar'});
    }

    anterior() {
        this._pedirCambio();
        invocar('musica_accion', {accion: 'anterior'});
    }

    siguiente() {
        this._pedirCambio();
        invocar('musica_accion', {accion: 'siguiente'});
    }

    /** @param {number} posicionMs */
    irAPosicion(posicionMs) {
        invocar('musica_posicion', {posicionMs: Math.max(0, Math.round(posicionMs))});
    }

    /** Trae al frente la ventana del reproductor. */
    mostrarReproductor() {
        invocar('musica_mostrar');
    }

    /**
     * Muestra otro reproductor en la isla (con varios abiertos).
     * @param {string} id - De la lista `fuentes` de la pista.
     */
    elegirFuente(id) {
        invocar('musica_elegir_fuente', {id});
    }

    // ───────────────────────── Privados ─────────────────────────

    /** Siguiente/anterior: el esqueleto sale ya, sin esperar a que Windows avise. */
    _pedirCambio() {
        const actual = this._ultima;
        if (!actual || actual.tipo !== TIPOS_PISTA.MUSICA)
            return;
        this._cambioPedido = {titulo: actual.titulo, artista: actual.artista};
        this._esperarSiguientePista();
    }

    /**
     * @param {object|null} datos - Lo que manda Rust: {aplicacion, titulo, artista, album,
     *   portada, duracionMs, posicionMs, reproduciendo, puedeSiguiente, puedeAnterior,
     *   puedeAlternar, puedeBuscar, fuentes}. null = no hay nada sonando ni en pausa.
     *   fuentes = [{id, nombre, reproduciendo, elegida}] si hay más de un reproductor.
     */
    _alRecibir(datos) {
        const conDatos = Boolean(datos?.titulo);
        if (this._idEspera)
            this._recibidaEnEspera = conDatos ? datos : null;

        if (!conDatos) {
            // Datos vacíos justo después de una canción: se está cargando la siguiente.
            if (this._ultima?.tipo === TIPOS_PISTA.MUSICA) {
                this._esperarSiguientePista();
                return;
            }
            this._terminar();
            return;
        }

        // Tras pulsar siguiente/anterior, la canción de antes aún puede avisar (posición,
        // pausa del cambio): el esqueleto sigue hasta que llegue otra canción, o la misma
        // desde el principio (anterior = volver a empezar).
        if (this._cambioPedido) {
            const otra = datos.titulo !== this._cambioPedido.titulo || (datos.artista ?? '') !== (this._cambioPedido.artista ?? '');
            const reiniciada = datos.reproduciendo && (datos.posicionMs ?? 0) < UMBRAL_REINICIO_PISTA_MS;
            if (!otra && !reiniciada) {
                this._esperarSiguientePista();
                return;
            }
        }
        this._entregar(datos);
    }

    /** Entrega una pista con datos (fin de cualquier espera). */
    _entregar(datos) {
        this._cancelarEspera();
        this._cambioPedido = null;
        const {tipo, app} = clasificarAudio({titulo: datos.titulo, artista: datos.artista ?? ''});
        const portada = app ? null : (datos.portada ?? null);
        const pista = {
            ...datos,
            tipo,
            appAudio: app,
            cargando: false,
            // Momento en que Windows dio la posición: la interfaz calcula el avance desde aquí.
            posicionEn: Date.now(),
            ...this._conPortada(portada),
        };
        if (pista.titulo !== this._ultima?.titulo)
            registrarDepuracion(`multimedia: ${pista.reproduciendo ? 'suena' : 'en pausa'} (${pista.aplicacion ?? 'app desconocida'})`);
        this._ultima = pista;
        this._emitir(pista);

        // Portada sin leer todavía: al terminar se sabe su color (o que era el logo).
        if (portada && !this._colores.conocida(portada)) {
            this._colores.infoDe(portada).then(() => {
                if (this._ultima !== pista)
                    return;
                this._ultima = {...pista, ...this._conPortada(portada)};
                this._emitir(this._ultima);
            }).catch(error => registrarError('multimedia: leer la portada', error));
        }
    }

    /**
     * Portada y color para la pista (como en Ubuntu):
     *   · ya leída: se muestra y su color queda como el último conocido;
     *   · es el logo del navegador o aún se lee: no se muestra y se mantiene el color anterior.
     * @param {string|null} portada
     * @returns {{portada: string|null, colorPortada: object|null}}
     */
    _conPortada(portada) {
        const conocida = this._colores.conocida(portada);
        if (conocida && !conocida.relleno) {
            this._ultimoColor = conocida.color;
            return {portada, colorPortada: conocida.color};
        }
        return {portada: null, colorPortada: this._ultimoColor};
    }

    /**
     * Emite la pista "cargando" (la app y los controles siguen; título y portada no) y
     * programa el final de la espera.
     */
    _esperarSiguientePista() {
        if (!this._ultima)
            return;
        if (!this._idEspera) {
            this._recibidaEnEspera = undefined;
            // Temporizador de una sola vez (excepción permitida): si la canción nueva no
            // llega a tiempo, se muestra lo último que dijo Windows (o se da por terminada).
            this._idEspera = setTimeout(protegido('multimedia: fin de la espera', () => {
                this._idEspera = 0;
                this._cambioPedido = null;
                const ultimaRecibida = this._recibidaEnEspera;
                this._recibidaEnEspera = undefined;
                if (ultimaRecibida)
                    this._entregar(ultimaRecibida);
                else
                    this._terminar();
            }), TIEMPO_ESPERA_PISTA_MS);
        }
        this._emitir({
            ...this._ultima,
            cargando: true,
            // Sigue "sonando": la cápsula no debe saltar a la hora durante el cambio.
            reproduciendo: true,
            portada: null,
            duracionMs: 0,
            posicionMs: 0,
            puedeBuscar: false,
        });
    }

    _terminar() {
        this._cancelarEspera();
        this._cambioPedido = null;
        this._ultima = null;
        this._ultimoColor = null;
        this._alCambiarPista(null);
        this._alCambiarAudio(null);
    }

    _cancelarEspera() {
        if (this._idEspera) {
            clearTimeout(this._idEspera);
            this._idEspera = 0;
        }
    }

    _emitir(pista) {
        if (pista.tipo === TIPOS_PISTA.AUDIO) {
            this._alCambiarPista(null);
            this._alCambiarAudio(pista);
        } else {
            this._alCambiarAudio(null);
            this._alCambiarPista(pista);
        }
    }
}
