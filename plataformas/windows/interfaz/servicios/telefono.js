// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * ServicioTelefono — Capa 3: el celular con KDE Connect para Windows, reducido a enviarle los
 * archivos de la bandeja (nativo/src/servicios/telefono.rs). En Windows, KDE Connect no se deja
 * leer como en Ubuntu ni da la batería: solo se sabe qué celular está al alcance, al abrir la
 * bandeja. Ni el nombre del celular ni los archivos van al registro.
 */

import {invocar} from './puente.js';

export class ServicioTelefono {
    constructor() {
        /** @type {{id: string, nombre: string}|null} El de la última lectura. */
        this._celular = null;
    }

    /** @returns {{id: string, nombre: string}|null} El de la última lectura (sin volver a buscar). */
    get celular() {
        return this._celular;
    }

    /**
     * Busca el celular al alcance (el primero, si hay varios).
     * @returns {Promise<{id: string, nombre: string}|null>}
     */
    async buscar() {
        const datos = await invocar('telefono_celulares');
        this._celular = datos?.celulares?.[0] ?? null;
        return this._celular;
    }

    /**
     * @param {string[]} rutas
     * @returns {Promise<boolean>} Si KDE Connect los aceptó.
     */
    async enviar(rutas) {
        if (!this._celular)
            return false;
        return Boolean(await invocar('telefono_enviar', {id: this._celular.id, rutas}));
    }
}
