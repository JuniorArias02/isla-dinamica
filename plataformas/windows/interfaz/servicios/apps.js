// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * ServicioApps — Capa 3: las apps más usadas, para la página Apps (como en Ubuntu).
 *
 * No vigila nada: la página las pide al verse. Windows las da con el comando `apps_leer`
 * (nativo/src/servicios/apps.rs: lo que cuenta el menú Inicio y, si hay pocas, las fijadas en la
 * barra de tareas) y abre una con `apps_abrir`.
 */

import {invocar} from './puente.js';
import {APPS_FAVORITAS} from '../logica/constantes.js';

export class ServicioApps {
    /** @returns {Promise<{id: string, nombre: string, icono: string|null}[]>} Como mucho APPS_FAVORITAS.MAXIMO. */
    async leer() {
        const apps = await invocar('apps_leer');
        return Array.isArray(apps) ? apps.slice(0, APPS_FAVORITAS.MAXIMO) : [];
    }

    /** @param {string} id - De leer(). */
    abrir(id) {
        return invocar('apps_abrir', {id});
    }
}
