// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitorUsb — Capa 3: memorias USB, al conectarlas y al expulsarlas desde la isla (como en
 * Ubuntu).
 *
 * La parte nativa avisa con el evento `usb` {tipo: 'conectada'|'quitada', id, nombre,
 * tamanoBytes, libreBytes} (nativo/src/servicios/usb.rs). Expulsar y abrir son comandos. Los
 * nombres de las memorias no van al registro.
 */

import {escuchar, invocar} from './puente.js';
import {protegido} from '../nucleo/registro.js';

export class MonitorUsb {
    /**
     * @param {object} opciones
     * @param {(evento: import('../nucleo/dominio/usb.js').EventoUsb) => void} opciones.alAvisar
     * @param {(id: string) => void} opciones.alQuitar - Se sacó sin expulsarla desde la isla.
     */
    constructor({alAvisar, alQuitar}) {
        this._alAvisar = alAvisar;
        this._alQuitar = alQuitar;
        this._dejarDeEscuchar = null;
        /** Nombre de cada memoria conectada (para "Ya puedes sacarla"). */
        this._nombres = new Map();
    }

    async iniciar() {
        const dejar = await escuchar('usb', protegido('usb: evento', datos => this._alRecibir(datos)));
        if (this._alAvisar)
            this._dejarDeEscuchar = dejar;
        else
            dejar?.();
    }

    destruir() {
        this._dejarDeEscuchar?.();
        this._dejarDeEscuchar = null;
        this._alAvisar = null;
        this._alQuitar = null;
        this._nombres.clear();
    }

    /** @param {string} id - La unidad ("E:\"). */
    async expulsar(id) {
        const tipo = await invocar('usb_expulsar', {id});
        this._alAvisar?.({tipo: tipo ?? 'fallo', id, nombre: this._nombres.get(id) ?? ''});
    }

    /** @param {string} id */
    abrir(id) {
        return invocar('usb_abrir', {id});
    }

    _alRecibir(datos) {
        if (!datos?.id)
            return;
        if (datos.tipo === 'quitada') {
            this._nombres.delete(datos.id);
            this._alQuitar?.(datos.id);
            return;
        }
        this._nombres.set(datos.id, datos.nombre ?? '');
        this._alAvisar?.({
            tipo: 'conectada', id: datos.id, nombre: datos.nombre ?? '',
            tamanoBytes: datos.tamanoBytes ?? null, libreBytes: datos.libreBytes ?? null,
        });
    }
}
