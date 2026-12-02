// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * ServicioRecordatorios (capa 3: servicios) — los eventos creados desde la isla y sus avisos.
 *
 * En Windows la isla no puede leer ni escribir el calendario del sistema (pide una app de la
 * Tienda), así que guarda sus propios eventos (ajuste EVENTOS, en el almacenamiento de la app)
 * y avisa ella misma. Toda la lógica es del núcleo (`nucleo/dominio/eventos.js`).
 *
 * SIN temporizador propio: `revisar()` lo llama el reloj en cada cambio de minuto (ya
 * existe), y los avisos siempre caen en un minuto exacto. Tras suspender el PC, el primer
 * minuto que marca el reloj muestra los avisos que pasaron hace poco (TOLERANCIA_AVISO_TARDIO_MS).
 *
 * Nunca registra títulos.
 */

import {AJUSTES, ajuste, alCambiarAjuste, guardarAjuste} from '../logica/ajustes.js';
import {avisosPendientes, interpretarGuardados, podarEventos} from '../nucleo/dominio/eventos.js';
import {protegido, registrarInfo} from '../nucleo/registro.js';

export class ServicioRecordatorios {
    /**
     * @param {object} oyentes
     * @param {Function} oyentes.alCambiarEventos - Recibe la lista de eventos (para el calendario).
     * @param {Function} oyentes.alAvisar - Recibe el evento cuyo aviso toca ahora.
     */
    constructor({alCambiarEventos, alAvisar}) {
        this._alCambiarEventos = alCambiarEventos;
        this._alAvisar = alAvisar;
        this._dejarDeEscuchar = null;
        /** Mientras se guarda desde aquí, el aviso de "cambió el ajuste" no vuelve a revisar. */
        this._guardando = false;
    }

    async iniciar() {
        // La ventana "Nuevo evento" guarda en el mismo ajuste: se revisa al momento.
        this._dejarDeEscuchar = alCambiarAjuste(AJUSTES.EVENTOS, protegido('recordatorios: eventos cambiados', () => {
            if (!this._guardando)
                this.revisar();
        }));
        this.revisar();
    }

    destruir() {
        this._dejarDeEscuchar?.();
        this._dejarDeEscuchar = null;
        this._alCambiarEventos = () => {};
        this._alAvisar = () => {};
    }

    /**
     * Muestra los avisos que tocan, marca esos eventos como avisados y borra los muy viejos.
     * @param {number} [ahoraMs]
     */
    revisar(ahoraMs = Date.now()) {
        const guardados = interpretarGuardados(ajuste(AJUSTES.EVENTOS));
        const pendientes = avisosPendientes(guardados, ahoraMs);
        const avisados = new Set(pendientes.map(evento => evento.id));
        const eventos = podarEventos(
            guardados.map(evento => (avisados.has(evento.id) ? {...evento, avisado: true} : evento)), ahoraMs);
        if (pendientes.length || eventos.length !== guardados.length)
            this._guardar(eventos);
        this._alCambiarEventos(eventos);
        for (const evento of pendientes) {
            registrarInfo('Recordatorio: aviso de un evento.');
            this._alAvisar(evento);
        }
    }

    _guardar(eventos) {
        this._guardando = true;
        try {
            guardarAjuste(AJUSTES.EVENTOS, eventos);
        } finally {
            this._guardando = false;
        }
    }
}

/**
 * Guarda un evento nuevo (lo usa la ventana "Nuevo evento"). Si su aviso ya pasó (p. ej. un
 * evento dentro de 5 minutos con aviso 15 minutos antes), no se avisa tarde.
 * @param {object} evento - De `armarEvento`, con `id`.
 * @param {number} [ahoraMs]
 */
export function agregarEvento(evento, ahoraMs = Date.now()) {
    const eventos = interpretarGuardados(ajuste(AJUSTES.EVENTOS));
    const avisado = evento.avisoMs !== null && evento.avisoMs <= ahoraMs;
    guardarAjuste(AJUSTES.EVENTOS, podarEventos([...eventos, {...evento, avisado}], ahoraMs));
}

/** @param {string} id */
export function borrarEvento(id) {
    const eventos = interpretarGuardados(ajuste(AJUSTES.EVENTOS));
    guardarAjuste(AJUSTES.EVENTOS, eventos.filter(evento => evento.id !== id));
}
