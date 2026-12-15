// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Receptor de archivos — programa aparte (GTK 4), NO se carga dentro de GNOME Shell.
 *
 * En Wayland, GNOME Shell no puede recibir lo que se suelta encima de la isla ni empezar un
 * arrastre hacia otra app: solo la ventana de una app puede. Esta es esa ventana: sin bordes y
 * sin nada dentro. La extensión la lanza (servicios/bandeja.js), la vuelve invisible y la pone:
 *   · debajo de la isla mientras se arrastran archivos encima (para recibirlos), o
 *   · debajo de una fila de la bandeja mientras el puntero pasa por ella (para sacarlos).
 * Nunca abre ni lee los archivos: solo dice dónde están.
 *
 * La extensión le habla por su entrada estándar, una línea JSON por orden:
 *   {"orden": "ofrecer", "uris": [...], "icono": "..."}  lo que sale si se arrastra desde aquí
 *   {"orden": "retirar"}                                  ya no se ofrece nada
 *
 * Y escucha su salida estándar, una línea JSON por aviso:
 *   {"evento": "encima"}                 hay archivos encima (otra cosa, como texto, no cuenta)
 *   {"evento": "fuera"}                  se fueron (también justo antes de soltar)
 *   {"evento": "soltado", "uris": [...]} se soltaron: sus direcciones (file:///...)
 *   {"evento": "salio"}                  el puntero dejó la fila (o giró la rueda)
 *   {"evento": "tocado"}                 se hizo clic en la fila sin arrastrar
 *   {"evento": "sacando"}                empezó a arrastrar lo ofrecido
 *   {"evento": "sacado", "ok": bool}     terminó (ok: otra app lo recibió)
 */

import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import GioUnix from 'gi://GioUnix';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';

/** Título por el que la extensión reconoce esta ventana. */
const TITULO = 'Isla Dinámica · bandeja';

/** Tamaño del icono que acompaña al puntero al sacar archivos. */
const TAMANO_ICONO_ARRASTRE_PX = 64;

const salida = new Gio.DataOutputStream({
    base_stream: new GioUnix.OutputStream({fd: 1, close_fd: false}),
});

/** @param {object} aviso */
function avisar(aviso) {
    try {
        salida.put_string(`${JSON.stringify(aviso)}\n`, null);
        salida.flush(null);
    } catch {
        // La extensión ya no escucha (se desactivó): este programa termina.
        bucle.quit();
    }
}

Gtk.init();
const bucle = GLib.MainLoop.new(null, false);

const ventana = new Gtk.Window({title: TITULO, decorated: false, resizable: true, default_width: 1, default_height: 1});
const zona = new Gtk.Box({hexpand: true, vexpand: true});
ventana.set_child(zona);

/** Lo que se ofrece para sacar: {uris, icono} o null. */
let ofrecido = null;
/** Mientras se saca algo de aquí, lo propio no cuenta como "archivos encima". */
let sacando = false;

// ───────────────────────── Recibir ─────────────────────────

// Solo listas de archivos: un texto o una pestaña arrastrados no despiertan la isla.
const destino = Gtk.DropTarget.new(Gdk.FileList.$gtype, Gdk.DragAction.COPY);
destino.connect('enter', () => {
    if (sacando)
        return 0;
    avisar({evento: 'encima'});
    return Gdk.DragAction.COPY;
});
destino.connect('leave', () => {
    if (!sacando)
        avisar({evento: 'fuera'});
});
destino.connect('drop', (_destino, lista) => {
    if (sacando)
        return false;
    const uris = (lista?.get_files() ?? []).map(archivo => archivo.get_uri()).filter(uri => uri.startsWith('file://'));
    avisar({evento: 'soltado', uris});
    return uris.length > 0;
});
zona.add_controller(destino);

// ───────────────────────── Sacar ─────────────────────────

const origen = new Gtk.DragSource({actions: Gdk.DragAction.COPY});
origen.connect('prepare', () => {
    if (!ofrecido)
        return null;
    const archivos = ofrecido.uris.map(uri => Gio.File.new_for_uri(uri));
    return Gdk.ContentProvider.new_for_value(Gdk.FileList.new_from_array(archivos));
});
origen.connect('drag-begin', fuente => {
    sacando = true;
    avisar({evento: 'sacando'});
    const icono = iconoDeArrastre();
    if (icono)
        fuente.set_icon(icono, TAMANO_ICONO_ARRASTRE_PX / 2, TAMANO_ICONO_ARRASTRE_PX / 2);
});
origen.connect('drag-end', () => {
    // drag-cancel llega antes cuando nadie lo recibió.
    if (sacando)
        terminarDeSacar(true);
});
origen.connect('drag-cancel', () => {
    terminarDeSacar(false);
    return false;
});
zona.add_controller(origen);

function terminarDeSacar(ok) {
    sacando = false;
    avisar({evento: 'sacado', ok});
}

/** El icono del archivo (o su miniatura) para que acompañe al puntero. */
function iconoDeArrastre() {
    try {
        if (!ofrecido?.icono)
            return null;
        const gicon = Gio.Icon.new_for_string(ofrecido.icono);
        const tema = Gtk.IconTheme.get_for_display(Gdk.Display.get_default());
        return tema.lookup_by_gicon(gicon, TAMANO_ICONO_ARRASTRE_PX, 1, Gtk.TextDirection.NONE, 0);
    } catch {
        return null;
    }
}

// Un clic sin arrastrar: la extensión copia los archivos (como tocar la fila).
const clic = new Gtk.GestureClick({button: Gdk.BUTTON_PRIMARY});
clic.connect('released', () => {
    if (ofrecido && !sacando)
        avisar({evento: 'tocado'});
});
zona.add_controller(clic);

// El puntero se fue de la fila: la extensión vuelve a dejar pasar el puntero a la isla.
const movimiento = new Gtk.EventControllerMotion();
movimiento.connect('leave', () => {
    if (ofrecido && !sacando)
        avisar({evento: 'salio'});
});
zona.add_controller(movimiento);

// La rueda es para la isla (cambiar de página): se le devuelve el puntero.
const rueda = new Gtk.EventControllerScroll({flags: Gtk.EventControllerScrollFlags.BOTH_AXES});
rueda.connect('scroll', () => {
    if (ofrecido && !sacando)
        avisar({evento: 'salio'});
    return true;
});
zona.add_controller(rueda);

// ───────────────────────── Órdenes de la extensión ─────────────────────────

const entrada = new Gio.DataInputStream({
    base_stream: new GioUnix.InputStream({fd: 0, close_fd: false}),
});

function leerOrden() {
    entrada.read_line_async(GLib.PRIORITY_DEFAULT, null, (_entrada, resultado) => {
        let linea = null;
        try {
            [linea] = entrada.read_line_finish_utf8(resultado);
        } catch {
            linea = null;
        }
        // La extensión cerró la entrada (se desactivó): este programa termina.
        if (linea === null) {
            bucle.quit();
            return;
        }
        try {
            const orden = JSON.parse(linea);
            if (orden.orden === 'ofrecer' && Array.isArray(orden.uris))
                ofrecido = {uris: orden.uris.filter(uri => uri.startsWith('file://')), icono: orden.icono ?? null};
            else if (orden.orden === 'retirar' && !sacando)
                ofrecido = null;
        } catch {
            // Una línea rota no detiene al receptor.
        }
        leerOrden();
    });
}
leerOrden();

ventana.connect('close-request', () => {
    bucle.quit();
    return false;
});
ventana.present();
bucle.run();
