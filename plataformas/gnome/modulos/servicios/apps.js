// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * ServicioApps — Capa 3 (servicio). Las apps más usadas, para abrirlas desde la isla.
 *
 *   Shell.AppUsage · get_most_used (lo que GNOME ya cuenta para su vista de actividades).
 *   Las favoritas del dock (AppFavorites de GNOME) rellenan si hay pocas usadas.
 *   Shell.App · activate (abre la app, o trae su ventana si ya está abierta).
 *
 * Se lee al ver la página (sin vigilar nada).
 */

import Shell from 'gi://Shell';

import {getAppFavorites} from 'resource:///org/gnome/shell/ui/appFavorites.js';

import {registrarDepuracion} from '../registro.js';
import {APPS_FAVORITAS} from '../constantes.js';

export class ServicioApps {
    /**
     * @returns {{id: string, nombre: string, icono: Gio.Icon|null}[]} Como mucho APPS_FAVORITAS.MAXIMO.
     */
    leer() {
        const vistas = new Set();
        const apps = [];
        const sumar = app => {
            const id = app?.get_id();
            if (!id || vistas.has(id) || apps.length >= APPS_FAVORITAS.MAXIMO)
                return;
            vistas.add(id);
            apps.push({id, nombre: app.get_name() ?? '', icono: app.get_icon()});
        };
        // Shell.AppUsage · get_most_used.
        Shell.AppUsage.get_default().get_most_used().forEach(sumar);
        getAppFavorites().getFavorites().forEach(sumar);
        return apps;
    }

    /**
     * @param {string} id - De leer().
     */
    abrir(id) {
        const app = Shell.AppSystem.get_default().lookup_app(id);
        if (!app) {
            registrarDepuracion('Apps: la app ya no está instalada.');
            return;
        }
        // Shell.App · activate.
        app.activate();
    }
}
