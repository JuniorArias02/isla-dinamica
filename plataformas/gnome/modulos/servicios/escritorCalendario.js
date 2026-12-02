// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * EscritorCalendario — Capa 3: guarda eventos en el calendario de GNOME (Evolution Data
 * Server) por D-Bus, sin bibliotecas extra (no hace falta gir1.2-ecal).
 *
 *   1. Sources5 · GetManagedObjects   → calendarios del usuario (Personal, Google, …)
 *   2. CalendarFactory · OpenCalendar → el objeto del calendario elegido
 *   3. Calendar · Open + CreateObjects(VEVENT) + Close
 *
 * El aviso (VALARM) lo da GNOME (evolution-alarm-notify), aunque la isla esté apagada; el
 * evento aparece solo en la isla, el reloj del panel y la app Calendario.
 * Nunca registra títulos ni nombres de calendarios.
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {eventoAIcal, nuevoIdEvento} from '../../nucleo/dominio/eventos.js';
import {registrarDepuracion} from '../registro.js';

const BUS_FUENTES = 'org.gnome.evolution.dataserver.Sources5';
const RUTA_FUENTES = '/org/gnome/evolution/dataserver/SourceManager';
const INTERFAZ_FUENTE = 'org.gnome.evolution.dataserver.Source';
const BUS_CALENDARIOS = 'org.gnome.evolution.dataserver.Calendar8';
const RUTA_FABRICA = '/org/gnome/evolution/dataserver/CalendarFactory';
const INTERFAZ_FABRICA = 'org.gnome.evolution.dataserver.CalendarFactory';
const INTERFAZ_CALENDARIO = 'org.gnome.evolution.dataserver.Calendar';

/** El calendario "Personal" que trae GNOME (siempre existe y se puede escribir). */
export const CALENDARIO_PERSONAL = 'system-calendar';

/** Tipos de calendario que no se pueden escribir (cumpleaños de contactos, clima, suscripciones). */
const SOLO_LECTURA = new Set(['contacts', 'weather', 'webcal']);

const TIEMPO_MAXIMO_MS = 20000;

/** Llamada D-Bus como promesa. */
function llamar(bus, ruta, interfaz, metodo, parametros, tipoRespuesta, cancelable = null) {
    return new Promise((resolver, rechazar) => {
        Gio.DBus.session.call(bus, ruta, interfaz, metodo, parametros,
            tipoRespuesta ? new GLib.VariantType(tipoRespuesta) : null,
            Gio.DBusCallFlags.NONE, TIEMPO_MAXIMO_MS, cancelable, (conexion, resultado) => {
                try {
                    resolver(conexion.call_finish(resultado));
                } catch (error) {
                    rechazar(error);
                }
            });
    });
}

/** Lee un valor de un archivo de configuración de calendario (formato .ini). */
function leerClave(archivo, grupo, clave) {
    if (!archivo.has_key(grupo, clave))
        return null;
    // Los nombres vienen traducidos ("Personal" en cada idioma): se toma el del sistema.
    return archivo.get_locale_string(grupo, clave, null);
}

/**
 * Calendarios donde se puede escribir, con "Personal" primero.
 * @returns {Promise<{uid: string, nombre: string, color: string|null}[]>}
 */
export async function listarCalendarios() {
    // Servicio org.gnome.evolution.dataserver.Sources5 · interfaz org.freedesktop.DBus.ObjectManager · método GetManagedObjects
    const respuesta = await llamar(BUS_FUENTES, RUTA_FUENTES, 'org.freedesktop.DBus.ObjectManager',
        'GetManagedObjects', null, '(a{oa{sa{sv}}})');
    const [objetos] = respuesta.recursiveUnpack();
    const calendarios = [];
    for (const interfaces of Object.values(objetos)) {
        const fuente = interfaces[INTERFAZ_FUENTE];
        if (!fuente?.UID || !fuente.Data)
            continue;
        const archivo = new GLib.KeyFile();
        try {
            archivo.load_from_data(fuente.Data, new TextEncoder().encode(fuente.Data).length, GLib.KeyFileFlags.NONE);
        } catch (error) {
            registrarDepuracion(`Calendario: una fuente no se pudo leer (${error.message}); se omite.`);
            continue;
        }
        if (!archivo.has_group('Calendar') || !archivo.has_group('Data Source') || leerClave(archivo, 'Data Source', 'Enabled') === 'false')
            continue;
        if (SOLO_LECTURA.has(leerClave(archivo, 'Data Source', 'BackendName') ?? leerClave(archivo, 'Calendar', 'BackendName')))
            continue;
        calendarios.push({
            uid: fuente.UID,
            nombre: leerClave(archivo, 'Data Source', 'DisplayName') || 'Calendario',
            color: leerClave(archivo, 'Calendar', 'Color'),
        });
    }
    return calendarios.sort((a, b) => Number(b.uid === CALENDARIO_PERSONAL) - Number(a.uid === CALENDARIO_PERSONAL)
        || a.nombre.localeCompare(b.nombre));
}

/**
 * Abre un calendario, hace algo con él y lo suelta (GNOME lo cierra cuando nadie más lo usa).
 * @param {string} uidCalendario
 * @param {Function} hacer - (bus, ruta) → Promise.
 */
async function conCalendario(uidCalendario, hacer) {
    // Servicio org.gnome.evolution.dataserver.Calendar8 · interfaz …CalendarFactory · método OpenCalendar
    const [ruta, bus] = (await llamar(BUS_CALENDARIOS, RUTA_FABRICA, INTERFAZ_FABRICA, 'OpenCalendar',
        new GLib.Variant('(s)', [uidCalendario]), '(ss)')).deepUnpack();
    // Interfaz org.gnome.evolution.dataserver.Calendar · método Open
    await llamar(bus, ruta, INTERFAZ_CALENDARIO, 'Open', null, '(as)');
    try {
        return await hacer(bus, ruta);
    } finally {
        // Interfaz org.gnome.evolution.dataserver.Calendar · método Close
        llamar(bus, ruta, INTERFAZ_CALENDARIO, 'Close', null, null)
            .catch(error => registrarDepuracion(`Calendario: no se pudo soltar (${error.message}).`));
    }
}

/**
 * Guarda el evento en el calendario `uidCalendario`.
 * @param {object} evento - De `armarEvento` (nucleo/dominio/eventos.js).
 * @param {string} [uidCalendario]
 * @returns {Promise<string>} El id del evento.
 */
export function guardarEvento(evento, uidCalendario = CALENDARIO_PERSONAL) {
    const id = evento.id ?? nuevoIdEvento();
    // Interfaz org.gnome.evolution.dataserver.Calendar · método CreateObjects
    return conCalendario(uidCalendario, (bus, ruta) => llamar(bus, ruta, INTERFAZ_CALENDARIO, 'CreateObjects',
        new GLib.Variant('(asu)', [[eventoAIcal({...evento, id})], 0]), '(as)').then(() => id));
}

/**
 * Borra un evento (lo usan las pruebas para no dejar rastro).
 * @param {string} id
 * @param {string} [uidCalendario]
 * @returns {Promise}
 */
export function borrarEvento(id, uidCalendario = CALENDARIO_PERSONAL) {
    // Interfaz org.gnome.evolution.dataserver.Calendar · método RemoveObjects
    return conCalendario(uidCalendario, (bus, ruta) => llamar(bus, ruta, INTERFAZ_CALENDARIO, 'RemoveObjects',
        new GLib.Variant('(a(ss)su)', [[[id, '']], 'this', 0]), null));
}
/**
 * Mensaje para el usuario a partir de un error de D-Bus (sin detalles técnicos largos).
 * @param {Error} error
 */
export function mensajeDeError(error) {
    const texto = String(error?.message ?? error);
    if (/ServiceUnknown|not provided by any \.service/i.test(texto))
        return 'No se encontró el calendario de GNOME (evolution-data-server).';
    if (/PermissionDenied|read.?only|solo lectura/i.test(texto))
        return 'Ese calendario es de solo lectura. Elige otro.';
    if (/Timeout|timed out/i.test(texto))
        return 'El calendario tardó demasiado en responder. Intenta de nuevo.';
    return 'No se pudo guardar el evento. Intenta de nuevo.';
}
