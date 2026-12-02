// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * AlertaNotificacion — la isla al llegar una notificación (como en Ubuntu):
 *
 *   [foto + insignia]  Juan Pérez               WhatsApp · ahora
 *                      3 mensajes nuevos
 *                      Hola!                                  (anteriores, más tenues)
 *                      ¿Nos vemos a las cinco?                (el último)
 *
 * Con un solo mensaje se muestra en hasta 2 líneas. Si llegan más mensajes del mismo chat,
 * la alerta se actualiza (no aparece otra). En modo privado no se muestra el texto.
 *
 * Si el chat se puede responder desde la isla (WhatsApp con el complemento del navegador), a la
 * derecha va el botón ↩ (abre la ventana "Responder"; el resto de la alerta abre el chat).
 */

import {crear, crearBoton, mostrar, ponerTexto} from '../dom.js';
import {Avatar} from '../componentes/avatar.js';
import {ICONOS, icono} from '../iconos.js';
import {sePuedeResponder} from '../../nucleo/dominio/respuestas.js';
import {AJUSTES, ajuste} from '../../logica/ajustes.js';
import {MENSAJES_EN_ALERTA} from '../../logica/constantes.js';
import {formatearHace, textoMensajesNuevos} from '../../nucleo/presentacion/formato.js';

/**
 * Texto a mostrar respetando el modo privado.
 * @param {object} datos - Datos de la notificación (con `cantidad`).
 * @returns {string}
 */
export function textoVisible(datos) {
    if (!ajuste(AJUSTES.NOTIFICACIONES_PRIVADAS))
        return datos.detalle || '';
    if (datos.aplicacion?.esChat)
        return datos.cantidad > 1 ? textoMensajesNuevos(datos.cantidad) : 'Nuevo mensaje';
    return 'Nueva notificación';
}

export class AlertaNotificacion {
    /** @param {{alResponder?: Function}} [acciones] - alResponder(datos): botón ↩. */
    constructor({alResponder = () => {}} = {}) {
        this._datos = null;
        this._avatar = new Avatar('isla-avatar-grande');
        this._titulo = crear('span', 'isla-alerta-titulo isla-notificacion-titulo');
        this._meta = crear('span', 'isla-notificacion-meta');
        this._contador = crear('span', 'isla-notificacion-contador');
        this._cuerpo = crear('span', 'isla-notificacion-cuerpo');
        this._lineas = [];
        for (let i = 0; i < MENSAJES_EN_ALERTA; i++)
            this._lineas.push(crear('span', 'isla-notificacion-linea'));
        this._contenedorLineas = crear('div', 'isla-notificacion-lineas', this._lineas);

        this.elemento = crear('div', 'isla-alerta isla-alerta-notificacion', [
            this._avatar.elemento,
            crear('div', 'isla-alerta-textos', [
                crear('div', 'isla-notificacion-cabecera', [this._titulo, this._meta]),
                this._contador,
                this._cuerpo,
                this._contenedorLineas,
            ]),
            this._botonResponder = crearBoton('isla-alerta-responder', [icono(ICONOS.RESPONDER)], () => {
                if (this._datos)
                    alResponder(this._datos);
            }, 'Responder'),
        ]);
    }

    /**
     * @param {object} datos - {titulo, detalle, aplicacion, imagen, iconoApp, marcaTiempoMs, cantidad, mensajes}
     * @param {{respuestasListas?: boolean}} [vista] - Para saber si se puede responder.
     */
    actualizar(datos, {respuestasListas = false} = {}) {
        this._datos = datos;
        mostrar(this._botonResponder, sePuedeResponder(datos, respuestasListas));
        this._avatar.actualizar(datos);
        ponerTexto(this._titulo, datos.titulo);
        const nombreApp = datos.aplicacion?.nombre;
        const hace = formatearHace(datos.marcaTiempoMs ?? Date.now());
        ponerTexto(this._meta, nombreApp ? `${nombreApp} · ${hace}` : hace);

        const privado = ajuste(AJUSTES.NOTIFICACIONES_PRIVADAS);
        const varios = datos.aplicacion?.esChat && datos.cantidad > 1 && !privado;
        ponerTexto(this._contador, varios ? textoMensajesNuevos(datos.cantidad) : '');
        mostrar(this._contador, varios);

        // Varios mensajes (y no es modo privado): uno por línea; el último resaltado.
        const mensajes = privado ? [] : (datos.mensajes ?? []);
        const variasLineas = mensajes.length > 1;
        mostrar(this._contenedorLineas, variasLineas);
        this._lineas.forEach((linea, indice) => {
            const texto = mensajes[indice];
            mostrar(linea, variasLineas && Boolean(texto));
            ponerTexto(linea, texto ?? '');
            linea.classList.toggle('isla-ultima', indice === mensajes.length - 1);
        });
        const cuerpo = textoVisible(datos);
        mostrar(this._cuerpo, !variasLineas && Boolean(cuerpo));
        ponerTexto(this._cuerpo, cuerpo);
    }
}
