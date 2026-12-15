// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitorPortapapeles — Capa 3 (servicio). Avisa cuando se copia algo y, si el usuario
 * encendió "Historial del portapapeles", entrega lo copiado para guardarlo en la isla.
 *
 * Mutter emite `owner-changed` en su Meta.Selection cada vez que una app toma el
 * portapapeles (Ctrl+C). La isla muestra un "Copiado ✓" breve.
 *
 * Privacidad:
 *   - Sin el historial, NUNCA se lee el contenido: solo el TIPO (por sus formatos) y la app.
 *   - Con el historial, se lee el texto o la imagen y se entrega a quien lo guarda (en
 *     memoria). Nunca se escribe en el registro ni en disco.
 *   - Lo que copia un gestor de contraseñas (KeePassXC y otros marcan su copia con
 *     `x-kde-passwordManagerHint`) no se lee nunca.
 *
 * Se ignoran:
 *   - la selección primaria (texto seleccionado con el ratón) y arrastrar/soltar;
 *   - para el aviso, las fuentes en memoria del propio Shell (MetaSelectionSourceMemory),
 *     como cuando GNOME conserva el portapapeles de una app que se cierra. Para el historial
 *     sí cuentan (la captura de pantalla de GNOME copia así), salvo las que pone la isla;
 *   - avisos repetidos casi a la vez (algunas apps toman el portapapeles dos veces).
 *
 * El historial no lee al instante: espera ESPERA_LECTURA_PORTAPAPELES_MS desde la última copia,
 * lee la que haya entonces y nunca dos a la vez (las apps que copian varias veces seguidas no
 * provocan una lectura por copia).
 *
 * Una imagen leída se guarda como copia propia: los bytes que entrega St.Clipboard son prestados
 * y se liberan al volver de la llamada (usarlos después hacía caer el Shell).
 */

import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {
    ESPERA_LECTURA_PORTAPAPELES_MS, MARGEN_REPETICION_PORTAPAPELES_MS, PORTAPAPELES, TIPOS_COPIA,
} from '../constantes.js';
import {registrarDepuracion, registrarError, protegido} from '../registro.js';

/** Formato con el que los gestores de contraseñas marcan lo que copian. */
const MARCA_CONTRASENA = 'x-kde-passwordManagerHint';

/**
 * Deduce el tipo por los formatos ofrecidos (sin leer el contenido).
 * @param {string[]} formatos - Tipos MIME.
 * @returns {string} Uno de TIPOS_COPIA.
 */
export function tipoDeCopia(formatos) {
    if (formatos.some(f => f === 'x-special/gnome-copied-files' || f === 'text/uri-list'))
        return TIPOS_COPIA.ARCHIVOS;
    if (formatos.some(f => f.startsWith('image/')))
        return TIPOS_COPIA.IMAGEN;
    if (formatos.some(f => f.startsWith('text/') || f === 'UTF8_STRING' || f === 'STRING'))
        return TIPOS_COPIA.TEXTO;
    return TIPOS_COPIA.OTRO;
}

export class MonitorPortapapeles {
    /**
     * @param {Function} alCopiar - Recibe {tipo, aplicacion} (nombre de la app o null).
     * @param {object} [historial]
     * @param {() => boolean} historial.activo - Si el usuario quiere guardar lo copiado.
     * @param {Function} historial.alLeer - Recibe {tipo: 'texto', texto} o
     *   {tipo: 'imagen', imagen: {bytes, formato}, huella}.
     */
    constructor(alCopiar, {activo = () => false, alLeer = null} = {}) {
        this._alCopiar = alCopiar;
        this._historialActivo = activo;
        this._alLeer = alLeer;
        this._ultimaCopiaMs = 0;
        /** Temporizador de una sola vez hasta leer la última copia. */
        this._lectura = 0;
        this._leyendo = false;
        /** Hubo otra copia mientras se leía: se lee otra vez al terminar. */
        this._releer = false;
        /** Cuándo la isla puso algo en el portapapeles (ese cambio no se guarda). */
        this._propiaMs = 0;
    }

    iniciar() {
        // Señal owner-changed de Meta.Selection (selection_type, selection_source).
        global.display.get_selection().connectObject('owner-changed',
            protegido('portapapeles: cambio de dueño', (_seleccion, tipo, fuente) => this._alCambiarDueno(tipo, fuente)),
            this);
    }

    destruir() {
        global.display.get_selection().disconnectObject(this);
        if (this._lectura)
            GLib.source_remove(this._lectura);
        this._lectura = 0;
        this._alCopiar = null;
        this._alLeer = null;
    }

    /**
     * Vuelve a poner una copia del historial en el portapapeles (para pegarla con Ctrl+V).
     * @param {{tipo: string, texto?: string, imagen?: {bytes: GLib.Bytes, formato: string}}} entrada
     */
    escribir(entrada) {
        this._propiaMs = Date.now();
        const portapapeles = St.Clipboard.get_default();
        // St.Clipboard · set_text / set_content (crea una fuente en memoria del Shell).
        if (entrada.tipo === 'texto')
            portapapeles.set_text(St.ClipboardType.CLIPBOARD, entrada.texto);
        else if (entrada.tipo === 'imagen')
            portapapeles.set_content(St.ClipboardType.CLIPBOARD, entrada.imagen.formato, entrada.imagen.bytes);
    }

    /**
     * Pone unos archivos en el portapapeles (bandeja de archivos), para pegarlos con Ctrl+V en
     * una carpeta, un correo o una web. Como lista de direcciones (text/uri-list): St.Clipboard
     * solo admite un formato, y este lo entienden Archivos, GTK y los navegadores.
     * @param {string[]} uris - file:///...
     */
    escribirArchivos(uris) {
        this._propiaMs = Date.now();
        const lista = new TextEncoder().encode(`${uris.join('\r\n')}\r\n`);
        // St.Clipboard · set_content (crea una fuente en memoria del Shell).
        St.Clipboard.get_default().set_content(St.ClipboardType.CLIPBOARD, 'text/uri-list', new GLib.Bytes(lista));
    }

    _alCambiarDueno(tipo, fuente) {
        if (tipo !== Meta.SelectionType.SELECTION_CLIPBOARD || !fuente)
            return;
        const ahora = Date.now();
        const formatos = fuente.get_mimetypes() ?? [];
        const enMemoria = fuente instanceof Meta.SelectionSourceMemory;

        if (this._historialActivo() && !(enMemoria && ahora - this._propiaMs < MARGEN_REPETICION_PORTAPAPELES_MS))
            this._programarLectura();

        // Fuentes en memoria = el propio Shell (no es una copia hecha por el usuario en una app).
        if (enMemoria)
            return;
        if (ahora - this._ultimaCopiaMs < MARGEN_REPETICION_PORTAPAPELES_MS)
            return;
        this._ultimaCopiaMs = ahora;

        const datos = {
            tipo: tipoDeCopia(formatos),
            aplicacion: Shell.WindowTracker.get_default().focus_app?.get_name() ?? null,
        };
        try {
            this._alCopiar?.(datos);
        } catch (error) {
            registrarError('portapapeles: avisar a la isla', error);
        }
    }

    /** Lee la última copia cuando lleve ESPERA_LECTURA_PORTAPAPELES_MS sin cambiar. */
    _programarLectura() {
        if (this._lectura)
            GLib.source_remove(this._lectura);
        this._lectura = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ESPERA_LECTURA_PORTAPAPELES_MS, protegido('portapapeles: leer la última copia', () => {
            this._lectura = 0;
            this._leerUltima();
            return GLib.SOURCE_REMOVE;
        }));
    }

    _leerUltima() {
        if (this._leyendo) {
            this._releer = true;
            return;
        }
        if (!this._alLeer || !this._historialActivo())
            return;
        // Meta.Selection · get_mimetypes: los formatos del dueño de ahora (no el de la señal).
        const formatos = global.display.get_selection().get_mimetypes(Meta.SelectionType.SELECTION_CLIPBOARD) ?? [];
        this._leyendo = true;
        this._leer(formatos, () => {
            this._leyendo = false;
            if (this._releer) {
                this._releer = false;
                this._programarLectura();
            }
        });
    }

    /**
     * Lee el texto o la imagen copiados (nunca lo de un gestor de contraseñas).
     * @param {string[]} formatos
     * @param {() => void} alTerminar - Se llama siempre, haya leído algo o no.
     */
    _leer(formatos, alTerminar) {
        if (formatos.includes(MARCA_CONTRASENA)) {
            alTerminar();
            return;
        }
        const portapapeles = St.Clipboard.get_default();
        const tipo = tipoDeCopia(formatos);
        if (tipo === TIPOS_COPIA.IMAGEN) {
            const formato = formatos.includes('image/png') ? 'image/png' : formatos.find(f => f.startsWith('image/'));
            // St.Clipboard · get_content (asíncrono).
            portapapeles.get_content(St.ClipboardType.CLIPBOARD, formato, protegido('portapapeles: leer imagen',
                (_portapapeles, bytes) => {
                    try {
                        const peso = bytes?.get_size() ?? 0;
                        if (peso === 0 || peso > PORTAPAPELES.PESO_MAXIMO_IMAGEN) {
                            registrarDepuracion(`Portapapeles: imagen de ${peso} bytes, no se guarda.`);
                            return;
                        }
                        // Los bytes son prestados: St los libera al volver de esta función (GJS no se
                        // queda con ellos). Se guarda una copia propia; con los prestados, la
                        // miniatura del historial usaba memoria liberada y el Shell se caía
                        // (pasaba al hacer capturas de pantalla, que GNOME copia al portapapeles).
                        const propios = new GLib.Bytes(bytes.toArray());
                        const huella = GLib.compute_checksum_for_bytes(GLib.ChecksumType.SHA1, propios);
                        this._alLeer?.({tipo: 'imagen', imagen: {bytes: propios, formato}, huella});
                    } finally {
                        alTerminar();
                    }
                }));
        } else if (tipo === TIPOS_COPIA.TEXTO) {
            // St.Clipboard · get_text (asíncrono).
            portapapeles.get_text(St.ClipboardType.CLIPBOARD, protegido('portapapeles: leer texto',
                (_portapapeles, texto) => {
                    try {
                        if (texto)
                            this._alLeer?.({tipo: 'texto', texto});
                    } finally {
                        alTerminar();
                    }
                }));
        } else {
            alTerminar();
        }
    }
}
