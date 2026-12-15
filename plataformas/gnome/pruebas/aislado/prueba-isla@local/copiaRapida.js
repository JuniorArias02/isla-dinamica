// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * SOLO DE PRUEBA: una app que copia muchas veces seguidas (texto e imagen, cada 15 ms) y se
 * cierra de golpe a media copia. Con el historial del portapapeles encendido, la isla lee cada
 * copia: así se prueba que leer mientras la app cambia o suelta lo copiado no rompe el Shell.
 * Uso: gjs -m copiaRapida.js
 */

import Gdk from 'gi://Gdk?version=4.0';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';

Gtk.init();
const ventana = new Gtk.Window({title: 'copia-rapida', default_width: 300, default_height: 200});
const bucle = new GLib.MainLoop(null, false);
ventana.present();
const png = GLib.base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==');
let veces = 0;
GLib.timeout_add(GLib.PRIORITY_DEFAULT, 400, () => {
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 15, () => {
        const portapapeles = ventana.get_display().get_clipboard();
        if (veces % 3 === 2)
            portapapeles.set_content(Gdk.ContentProvider.new_for_bytes('image/png', new GLib.Bytes(png)));
        else
            portapapeles.set(`copia rápida ${veces}`);
        veces++;
        if (veces >= 120) {
            // Se va sin despedirse, con lecturas a medias.
            System.exit(0);
        }
        return GLib.SOURCE_CONTINUE;
    });
    return GLib.SOURCE_REMOVE;
});
import System from 'system';
bucle.run();
