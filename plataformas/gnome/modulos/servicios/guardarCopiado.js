// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * GuardadorCopiado — Capa 3 (servicio). Lo que tengas copiado, a la bandeja (atajo de teclado).
 *
 *   - Archivos copiados (en Archivos, Ctrl+C): se toman tal cual, como al soltarlos en la isla.
 *   - Una imagen o un texto: la isla los guarda en un archivo suyo, en su caché
 *     (~/.cache/isla-dinamica/bandeja/), para poder arrastrarlos a otra app. El texto se llama
 *     como sus primeras palabras; la imagen, "Imagen copiada".
 *
 * Los archivos de la isla se borran cuando salen de la bandeja (a la hora, o al quitarlos), al
 * desactivar la isla y, si quedó alguno de antes, al activarla. Los archivos del usuario nunca
 * se tocan. Lo copiado solo se lee al pulsar el atajo, nunca lo de un gestor de contraseñas, y
 * nunca va al registro.
 *
 *   St.Clipboard · get_mimetypes / get_content / get_text (asíncronos).
 *   Gio.File · make_directory_with_parents, replace_contents_bytes_async, delete_async.
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

import {registrarDepuracion, registrarError} from '../registro.js';
import {nombreDeTextoCopiado} from '../../nucleo/dominio/bandeja.js';
import {PORTAPAPELES} from '../../nucleo/constantes.js';

Gio._promisify(Gio.File.prototype, 'delete_async');
Gio._promisify(Gio.File.prototype, 'enumerate_children_async');
Gio._promisify(Gio.File.prototype, 'make_directory_async');
Gio._promisify(Gio.File.prototype, 'replace_contents_bytes_async', 'replace_contents_finish');
Gio._promisify(Gio.FileEnumerator.prototype, 'next_files_async');

/** Formato con el que los gestores de contraseñas marcan lo que copian. */
const MARCA_CONTRASENA = 'x-kde-passwordManagerHint';
const ARCHIVOS_GNOME = 'x-special/gnome-copied-files';
const LISTA_URIS = 'text/uri-list';
/** Archivos que se leen de una vez al limpiar una carpeta (hay uno por carpeta). */
const POR_TANDA = 16;

/** Las URI de una lista copiada ("copy\nfile:///…" de GNOME, o text/uri-list). */
function urisDeTexto(texto) {
    return String(texto ?? '').split(/\r?\n/)
        .map(linea => linea.trim())
        .filter(linea => /^[a-z][a-z0-9+.-]*:\/\//i.test(linea));
}

/**
 * Borra una carpeta de la isla con lo que tenga dentro (asíncrono; si ya no está, nada).
 * @param {Gio.File} carpeta
 */
async function borrarCarpeta(carpeta) {
    try {
        // Gio.File · enumerate_children_async / Gio.FileEnumerator · next_files_async.
        const enumerador = await carpeta.enumerate_children_async('standard::name,standard::type',
            Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, GLib.PRIORITY_LOW, null);
        for (let tanda = await enumerador.next_files_async(POR_TANDA, GLib.PRIORITY_LOW, null); tanda.length;
            tanda = await enumerador.next_files_async(POR_TANDA, GLib.PRIORITY_LOW, null)) {
            for (const info of tanda) {
                const hijo = carpeta.get_child(info.get_name());
                if (info.get_file_type() === Gio.FileType.DIRECTORY)
                    await borrarCarpeta(hijo);
                else
                    await hijo.delete_async(GLib.PRIORITY_LOW, null);
            }
        }
        // Gio.File · delete_async.
        await carpeta.delete_async(GLib.PRIORITY_LOW, null);
    } catch (error) {
        if (!error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
            registrarDepuracion(`Bandeja: no se pudo borrar lo copiado (código ${error.code}).`);
    }
}

/** Crea una carpeta (si ya está, bien). */
async function crearCarpeta(carpeta) {
    try {
        // Gio.File · make_directory_async.
        await carpeta.make_directory_async(GLib.PRIORITY_DEFAULT, null);
    } catch (error) {
        if (!error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.EXISTS))
            throw error;
    }
}

export class GuardadorCopiado {
    constructor() {
        this._base = Gio.File.new_for_path(GLib.build_filenamev([GLib.get_user_cache_dir(), 'isla-dinamica']));
        this._carpeta = this._base.get_child('bandeja');
        /** @type {Set<string>} URIs de los archivos que creó la isla. */
        this._propios = new Set();
        this._siguiente = 1;
    }

    /** Borra lo que haya quedado de una sesión anterior. */
    iniciar() {
        // borrarCarpeta no falla nunca: lo que no pueda borrar, lo anota en el registro.
        borrarCarpeta(this._carpeta);
    }

    /** Borra todos los archivos de la isla (al desactivarla). */
    destruir() {
        this._propios.clear();
        borrarCarpeta(this._carpeta);
    }

    /**
     * Lo copiado, como URIs para la bandeja. null si no hay nada que guardar.
     * @returns {Promise<{uris: string[], propio: boolean}|null>}
     */
    async guardar() {
        const portapapeles = St.Clipboard.get_default();
        // St.Clipboard · get_mimetypes.
        const formatos = portapapeles.get_mimetypes(St.ClipboardType.CLIPBOARD) ?? [];
        if (formatos.includes(MARCA_CONTRASENA))
            return null;

        if (formatos.includes(ARCHIVOS_GNOME) || formatos.includes(LISTA_URIS)) {
            const formato = formatos.includes(ARCHIVOS_GNOME) ? ARCHIVOS_GNOME : LISTA_URIS;
            const bytes = await this._contenido(portapapeles, formato);
            const uris = bytes ? urisDeTexto(new TextDecoder().decode(bytes)) : [];
            return uris.length ? {uris, propio: false} : null;
        }

        const formatoImagen = formatos.includes('image/png') ? 'image/png' : formatos.find(f => f.startsWith('image/'));
        if (formatoImagen) {
            const bytes = await this._contenido(portapapeles, formatoImagen);
            if (!bytes?.length || bytes.length > PORTAPAPELES.PESO_MAXIMO_IMAGEN)
                return null;
            const extension = formatoImagen === 'image/jpeg' ? 'jpg' : formatoImagen.split('/')[1].replace(/[^a-z0-9]/gi, '') || 'png';
            const uri = await this._escribir(`Imagen copiada.${extension}`, bytes);
            return uri ? {uris: [uri], propio: true} : null;
        }

        const texto = await new Promise(listo =>
            // St.Clipboard · get_text.
            portapapeles.get_text(St.ClipboardType.CLIPBOARD, (_portapapeles, leido) => listo(leido)));
        if (!texto?.trim())
            return null;
        const uri = await this._escribir(nombreDeTextoCopiado(texto), new TextEncoder().encode(texto));
        return uri ? {uris: [uri], propio: true} : null;
    }

    /**
     * Los archivos de la isla que ya no están en la bandeja se borran.
     * @param {Set<string>} vigentes - URIs que siguen en la bandeja.
     */
    olvidarSalvo(vigentes) {
        for (const uri of [...this._propios]) {
            if (vigentes.has(uri))
                continue;
            this._propios.delete(uri);
            const carpeta = Gio.File.new_for_uri(uri).get_parent();
            if (carpeta)
                borrarCarpeta(carpeta);
        }
    }

    /** Copia propia de los bytes (los de St son prestados y se liberan al volver). */
    _contenido(portapapeles, formato) {
        return new Promise(listo => {
            // St.Clipboard · get_content (asíncrono).
            portapapeles.get_content(St.ClipboardType.CLIPBOARD, formato, (_portapapeles, bytes) => {
                try {
                    listo(bytes && bytes.get_size() > 0 ? bytes.toArray().slice() : null);
                } catch (error) {
                    registrarError('bandeja: leer lo copiado', error);
                    listo(null);
                }
            });
        });
    }

    /**
     * Escribe un archivo nuevo de la isla, en su propia carpeta (así conserva su nombre).
     * @returns {Promise<string|null>} Su URI.
     */
    async _escribir(nombre, datos) {
        const carpeta = this._carpeta.get_child(`${Date.now()}-${this._siguiente++}`);
        const archivo = carpeta.get_child(nombre);
        try {
            await crearCarpeta(this._base);
            await crearCarpeta(this._carpeta);
            await crearCarpeta(carpeta);
            // Gio.File · replace_contents_bytes_async (solo lo puede leer el usuario).
            await archivo.replace_contents_bytes_async(new GLib.Bytes(datos), null, false, Gio.FileCreateFlags.PRIVATE, null);
        } catch (error) {
            registrarDepuracion(`Bandeja: no se pudo guardar lo copiado (código ${error.code}).`);
            return null;
        }
        this._propios.add(archivo.get_uri());
        return archivo.get_uri();
    }
}
