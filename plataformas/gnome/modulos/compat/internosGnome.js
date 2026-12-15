// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Partes INTERNAS de GNOME Shell que usa la isla — todas en un solo sitio.
 *
 * GNOME no ofrece API pública para estas cosas; sus nombres (con `_`) pueden cambiar en
 * cualquier versión. Si una versión nueva de GNOME rompe algo, se arregla AQUÍ (y solo aquí:
 * ESLint impide usar estos nombres fuera de este archivo). Comprobado en GNOME 50.
 *
 *   dateMenu._eventSource            eventos del calendario del panel (servicios/calendario.js)
 *   dateMenu._clockDisplay           el texto de la hora del panel, que la isla oculta (ui/isla.js)
 *   layoutManager._backgroundGroup   el fondo de pantalla, que el vidrio copia (ui/componentes/vidrio.js)
 *   quickSettings._volumeInput       el indicador de micrófono en uso (servicios/privacidad.js)
 *   messageTray._showNotification    muestra el banner de una notificación: la isla lo reemplaza
 *   messageTray._notificationQueue   y lee la cola (servicios/notificaciones/capturador.js)
 *   messageTray._updateState         vuelve a revisar la cola de notificaciones
 *   MetaDnDActor (tipo interno)      el icono que Mutter dibuja al arrastrar: queda debajo de
 *                                    la isla, así que la isla lo copia encima (ui/componentes/iconoArrastre.js)
 *
 * Si hiciera falta distinguir versiones de GNOME, se hace aquí (comprobando qué existe, no el
 * número de versión), nunca en el resto del código.
 */

import GObject from 'gi://GObject';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

/**
 * El icono que Mutter dibuja bajo el puntero mientras se arrastra algo (MetaDnDActor, en su
 * grupo de "feedback", que GNOME pone dentro de uiGroup, por debajo de la isla).
 * @returns {Clutter.Actor|null}
 */
export function iconoDeArrastre() {
    for (const grupo of Main.layoutManager.uiGroup.get_children()) {
        if (GObject.type_name(grupo.constructor.$gtype) !== 'MetaWindowGroup')
            continue;
        const icono = grupo.get_children().find(hijo => GObject.type_name(hijo.constructor.$gtype) === 'MetaDnDActor');
        if (icono)
            return icono;
    }
    return null;
}

/** @returns {object|null} La fuente de eventos del calendario del panel (Calendar.DBusEventSource). */
export function fuenteDeEventosDelPanel() {
    return Main.panel.statusArea.dateMenu?._eventSource ?? null;
}

/** @returns {Clutter.Actor|null} El texto de la hora del panel (el botón se conserva). */
export function relojDelPanel() {
    return Main.panel.statusArea.dateMenu?._clockDisplay ?? null;
}

/** @returns {Clutter.Actor} El grupo con el fondo de pantalla (GNOME no deja copiar las ventanas juntas). */
export function grupoDelFondo() {
    return Main.layoutManager._backgroundGroup;
}

/** @returns {St.Widget|null} El indicador de "micrófono en uso" de los ajustes rápidos (aún puede no existir). */
export function indicadorDeMicrofono() {
    return Main.panel.statusArea.quickSettings?._volumeInput?._indicator ?? null;
}

/** La bandeja de notificaciones de GNOME (Main.messageTray) por dentro. */
export const bandejaDeNotificaciones = Object.freeze({
    /** Nombre del método que muestra el banner. Se reemplaza solo en la instancia (ver capturador.js). */
    METODO_MOSTRAR: '_showNotification',

    /**
     * @param {object} bandeja - Main.messageTray (o `this` dentro del método reemplazado).
     * @returns {object[]} La cola de notificaciones por mostrar (se puede modificar).
     */
    cola(bandeja) {
        return bandeja._notificationQueue;
    },

    /** GNOME vuelve a revisar la cola (muestra la siguiente notificación). */
    revisar() {
        Main.messageTray._updateState();
    },
});
