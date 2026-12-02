// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitorNotificaciones (capa 3: servicios) — WhatsApp, Telegram y cualquier aviso de Windows.
 *
 * Los datos los da la parte nativa (`nativo/src/servicios/notificaciones/`): evento
 * `notificacion` al llegar una y `notificacion-quitada` cuando se cierra (sin sondeo).
 * Aquí solo se normalizan (logica/notificaciones.js) y se entregan.
 */

import {escuchar, invocar} from './puente.js';
import {normalizarNotificacion} from '../logica/notificaciones.js';
import {protegido} from '../nucleo/registro.js';

export class MonitorNotificaciones {
    /**
     * @param {Function} alLlegar - Recibe los datos normalizados de una notificación nueva.
     * @param {Function} alQuitar - Recibe el id de una notificación que se cerró.
     */
    constructor(alLlegar, alQuitar) {
        this._alLlegar = alLlegar;
        this._alQuitar = alQuitar;
        this._dejarDeEscuchar = [];
    }

    async iniciar() {
        this._dejarDeEscuchar.push(await escuchar('notificacion', protegido('notificaciones: nueva', nativa => {
            const datos = normalizarNotificacion(nativa);
            if (datos)
                this._alLlegar(datos);
        })));
        this._dejarDeEscuchar.push(await escuchar('notificacion-quitada', protegido('notificaciones: quitada', ({id}) => {
            this._alQuitar(String(id));
        })));
    }

    destruir() {
        this._dejarDeEscuchar.forEach(dejar => dejar?.());
        this._dejarDeEscuchar = [];
    }

    /**
     * "Avisos solo en la isla": Windows deja de mostrar su propio aviso de las apps que ya
     * llegan a la isla (y los devuelve al apagarlo o al salir). Ver emergentes.rs.
     * @param {boolean} activo
     */
    soloEnLaIsla(activo) {
        invocar('notificaciones_solo_isla', {activo: Boolean(activo)});
    }

    /**
     * Abre la app que mandó la notificación (o su web).
     * @param {object} datos - Datos normalizados.
     */
    abrir(datos) {
        invocar('notificacion_abrir', {idApp: datos.idApp ?? '', nombre: datos.aplicacion?.nombre ?? '', origen: datos.origen ?? null});
    }
}
