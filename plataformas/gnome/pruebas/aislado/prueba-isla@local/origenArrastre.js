// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * SOLO DE PRUEBA: una ventana GTK con un archivo que se puede arrastrar (como Archivos).
 * La lanza la prueba aislada para soltar ese archivo sobre la isla (bandeja de archivos), y para
 * sacarlo después de la bandeja hasta aquí: lo que recibe lo escribe en su salida estándar
 * ("recibido file:///..."), una línea por archivo.
 * Uso: gjs -m origenArrastre.js file:///ruta/del/archivo
 */

import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import GioUnix from 'gi://GioUnix';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';

Gtk.init();
const [uri] = ARGV;
const ventana = new Gtk.Window({title: 'origen-arrastre', default_width: 400, default_height: 300});
const etiqueta = new Gtk.Label({label: 'ARRASTRA', hexpand: true, vexpand: true});
ventana.set_child(etiqueta);
const fuente = new Gtk.DragSource({actions: Gdk.DragAction.COPY});
fuente.connect('prepare', () =>
    Gdk.ContentProvider.new_for_bytes('text/uri-list', new GLib.Bytes(new TextEncoder().encode(`${uri}\r\n`))));
etiqueta.add_controller(fuente);

const salida = new Gio.DataOutputStream({base_stream: new GioUnix.OutputStream({fd: 1, close_fd: false})});
const destino = Gtk.DropTarget.new(Gdk.FileList.$gtype, Gdk.DragAction.COPY);
destino.connect('drop', (_destino, lista) => {
    for (const archivo of lista?.get_files() ?? [])
        salida.put_string(`recibido ${archivo.get_uri()}\n`, null);
    salida.flush(null);
    return true;
});
etiqueta.add_controller(destino);
ventana.present();
GLib.MainLoop.new(null, false).run();
