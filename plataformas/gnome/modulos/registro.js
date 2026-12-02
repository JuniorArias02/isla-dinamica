// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Registro de errores en GNOME — el destino de los mensajes del núcleo (nucleo/registro.js).
 *
 *   - Todo va al journal (`journalctl -f -o cat /usr/bin/gnome-shell | grep isla-dinamica`).
 *   - Avisos y errores (y la información marcada `alArchivo`) también van a
 *     ~/.cache/isla-dinamica/registro.log, para que el usuario pueda enviarlo.
 *   - El archivo se rota al superar TAMANO_MAXIMO_BYTES y se escribe de forma asíncrona.
 *
 * El resto del código de GNOME importa de aquí (que reexporta la API del núcleo) para que
 * todos usen el mismo registro.
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {NIVELES_REGISTRO, PREFIJO_LOG} from './constantes.js';
import {fijarDestinoRegistro} from '../nucleo/registro.js';

export {
    intentar, protegido, registrarAviso, registrarDepuracion, registrarError, registrarInfo,
} from '../nucleo/registro.js';

const CARPETA = GLib.build_filenamev([GLib.get_user_cache_dir(), 'isla-dinamica']);
const RUTA_ARCHIVO = GLib.build_filenamev([CARPETA, 'registro.log']);
const RUTA_ANTERIOR = GLib.build_filenamev([CARPETA, 'registro.anterior.log']);
const TAMANO_MAXIMO_BYTES = 512 * 1024;

/** Etiqueta de cada nivel en el archivo. */
const ETIQUETAS = Object.freeze({
    [NIVELES_REGISTRO.INFO]: 'INFO',
    [NIVELES_REGISTRO.AVISO]: 'AVISO',
    [NIVELES_REGISTRO.ERROR]: 'ERROR',
});

const codificador = new TextEncoder();
let pendientes = [];
let escribiendo = false;

/**
 * Destino de GNOME (contrato DestinoRegistro).
 * @type {import('../nucleo/contratos.js').DestinoRegistro}
 */
function destinoGnome(nivel, texto, {alArchivo = false} = {}) {
    switch (nivel) {
    case NIVELES_REGISTRO.ERROR:
        console.error(`${PREFIJO_LOG} ERROR en ${texto}`);
        guardar(nivel, texto);
        break;
    case NIVELES_REGISTRO.AVISO:
        console.warn(`${PREFIJO_LOG} ${texto}`);
        guardar(nivel, texto);
        break;
    case NIVELES_REGISTRO.DEPURACION:
        // Solo visible con G_MESSAGES_DEBUG; nunca va al archivo.
        console.debug(`${PREFIJO_LOG} ${texto}`);
        break;
    default:
        console.log(`${PREFIJO_LOG} ${texto}`);
        if (alArchivo)
            guardar(nivel, texto);
    }
}

/** Prepara la carpeta, rota el archivo si creció demasiado y pone el destino. Se llama en enable(). */
export function iniciarRegistro() {
    fijarDestinoRegistro(destinoGnome);
    try {
        GLib.mkdir_with_parents(CARPETA, 0o755);
        const archivo = Gio.File.new_for_path(RUTA_ARCHIVO);
        if (archivo.query_exists(null)) {
            const info = archivo.query_info('standard::size', Gio.FileQueryInfoFlags.NONE, null);
            if (info.get_size() > TAMANO_MAXIMO_BYTES)
                archivo.move(Gio.File.new_for_path(RUTA_ANTERIOR), Gio.FileCopyFlags.OVERWRITE, null, null);
        }
    } catch (error) {
        console.warn(`${PREFIJO_LOG} No se pudo preparar el archivo de registro: ${error.message}`);
    }
}

/** Deja de escribir al archivo (lo pendiente se intenta guardar igual). Se llama en disable(). */
export function detenerRegistro() {
    fijarDestinoRegistro(null);
}

/** @returns {string} Ruta del archivo de registro (para mostrarla en mensajes). */
export function rutaRegistro() {
    return RUTA_ARCHIVO;
}

// ───────────────────────── Escritura al archivo ─────────────────────────

function guardar(nivel, mensaje) {
    const fecha = GLib.DateTime.new_now_local().format('%Y-%m-%d %H:%M:%S');
    pendientes.push(`[${fecha}] ${ETIQUETAS[nivel].padEnd(5)} ${mensaje}\n`);
    if (!escribiendo)
        vaciarPendientes();
}

/** Escribe en bloque todo lo acumulado, de forma asíncrona y sin bloquear. */
function vaciarPendientes() {
    if (pendientes.length === 0) {
        escribiendo = false;
        return;
    }
    escribiendo = true;
    const texto = pendientes.join('');
    pendientes = [];

    const archivo = Gio.File.new_for_path(RUTA_ARCHIVO);
    archivo.append_to_async(Gio.FileCreateFlags.NONE, GLib.PRIORITY_LOW, null, (_archivo, resultado) => {
        let flujo;
        try {
            flujo = archivo.append_to_finish(resultado);
        } catch (error) {
            console.warn(`${PREFIJO_LOG} No se pudo abrir ${RUTA_ARCHIVO}: ${error.message}`);
            escribiendo = false;
            return;
        }

        const bytes = new GLib.Bytes(codificador.encode(texto));
        flujo.write_bytes_async(bytes, GLib.PRIORITY_LOW, null, (_flujo, resultadoEscritura) => {
            try {
                flujo.write_bytes_finish(resultadoEscritura);
            } catch (error) {
                console.warn(`${PREFIJO_LOG} No se pudo escribir el registro: ${error.message}`);
            }
            flujo.close_async(GLib.PRIORITY_LOW, null, () => vaciarPendientes());
        });
    });
}
