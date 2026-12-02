// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Respuestas (capa 3: servicios) — responder un chat desde la isla (experimental).
 *
 *   isla ──abrir(datos)──▶ ventana "Responder" ──responder()──▶ parte nativa ──▶ puente ──▶ complemento
 *                                                                                (navegador, WhatsApp Web)
 *
 * La parte nativa avisa con `respuestas-listas` si hay un complemento conectado (sin él, la
 * isla no muestra el botón ↩). Cuando la ventana envía, avisa a la isla con `respuesta-enviada`
 * para que quite ese chat de las notificaciones.
 *
 * Ver nativo/src/servicios/respuestas/.
 */

import {manifiestoPuente} from '../nucleo/dominio/respuestas.js';
import {protegido, registrarAviso} from '../nucleo/registro.js';
import {emitir, escuchar, hayNativo, invocar} from './puente.js';

const EVENTO_ENVIADA = 'respuesta-enviada';

export class ServicioRespuestas {
    /**
     * @param {object} [oyentes]
     * @param {Function} [oyentes.alCambiar] - (listas: boolean) hay un complemento conectado.
     * @param {Function} [oyentes.alEnviar] - ({claveConversacion, ids}) se envió una respuesta.
     */
    constructor({alCambiar = () => {}, alEnviar = () => {}} = {}) {
        this._alCambiar = alCambiar;
        this._alEnviar = alEnviar;
        this._dejarDeEscuchar = [];
    }

    async iniciar() {
        this._dejarDeEscuchar.push(await escuchar('respuestas-listas', protegido('respuestas: listas',
            listas => this._alCambiar(Boolean(listas)))));
        this._dejarDeEscuchar.push(await escuchar(EVENTO_ENVIADA, protegido('respuestas: enviada',
            datos => this._alEnviar(datos ?? {}))));
        // El complemento pudo conectarse antes de que la interfaz escuchara.
        this._alCambiar(Boolean(await invocar('respuestas_listas')));
    }

    destruir() {
        this._dejarDeEscuchar.forEach(dejar => dejar?.());
        this._dejarDeEscuchar = [];
    }

    /**
     * Ajuste "Responder WhatsApp desde la isla": registra el puente en los navegadores
     * (con la ruta actual del .exe) o lo quita.
     * @param {boolean} activo
     */
    async activar(activo) {
        if (!hayNativo)
            return;
        const programa = activo ? await invocar('respuestas_programa') : null;
        if (activo && !programa) {
            registrarAviso('respuestas: no se sabe dónde está el programa; el puente no se registra');
            return;
        }
        const hecho = await invocar('respuestas_activar', {activo, manifiesto: activo ? manifiestoPuente(programa) : null});
        if (!hecho)
            registrarAviso('respuestas: no se pudo registrar el puente en los navegadores');
    }

    /**
     * Abre la ventana "Responder" con ese chat.
     * @param {object} datos - {titulo, nombreApp, imagen, iconoApp, aplicacion, mensajes, claveConversacion, ids}
     */
    abrir(datos) {
        invocar('abrir_respuesta', {datos});
    }
}

// ─────────── Lo que usa la ventana "Responder" (respuesta.html) ───────────

/** @returns {Promise<object|null>} El chat a responder (lo guardó `abrir`). */
export function datosDeRespuesta() {
    return invocar('respuesta_datos');
}

/**
 * Envía la respuesta por el complemento del navegador.
 * @param {string} chat
 * @param {string} texto - Ya preparado (prepararRespuesta del núcleo).
 * @throws {Error} Con un mensaje para el usuario si no salió.
 */
export async function enviarRespuesta(chat, texto) {
    const resultado = await invocar('responder', {chat, texto});
    if (!resultado?.ok)
        throw new Error(resultado?.error ?? 'No se pudo hablar con la isla. Prueba otra vez.');
}

/**
 * Avisa a la isla de que ese chat ya se respondió (sale de las notificaciones).
 * @param {{claveConversacion: string, ids: string[]}} datos
 */
export function avisarEnviada(datos) {
    emitir(EVENTO_ENVIADA, datos);
}

export function cerrarVentanaRespuesta() {
    invocar('cerrar_respuesta');
}

/** Abre en el Explorador la carpeta del complemento (para cargarlo en el navegador). */
export function abrirCarpetaComplemento() {
    return invocar('respuestas_abrir_complemento');
}
