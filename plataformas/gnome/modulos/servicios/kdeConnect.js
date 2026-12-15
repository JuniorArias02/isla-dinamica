// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitorTelefono — el celular vinculado con KDE Connect: si está al alcance, su batería, su
 * cobertura, lo que suena en él y sus últimas conversaciones de SMS. También le habla: lo hace
 * sonar (para encontrarlo), le envía archivos, controla su música, silencia una llamada y
 * responde un SMS.
 *
 * Habla con el programa de KDE Connect por el bus de sesión (org.kde.kdeconnect). Si no está
 * instalado o no corre, no pasa nada: el círculo del celular simplemente no sale.
 *
 *   /modules/kdeconnect                                   daemon: devices(alcance, vinculados)
 *   /modules/kdeconnect/devices/<id>                      device: name, type, isReachable
 *                                                         conversations: activeConversations(),
 *                                                           requestAllConversationThreads(),
 *                                                           replyToConversation(x, s, av)
 *   /modules/kdeconnect/devices/<id>/battery              battery: charge, isCharging
 *   /modules/kdeconnect/devices/<id>/connectivity_report  connectivity_report: cellularNetworkType,
 *                                                         cellularNetworkStrength
 *   /modules/kdeconnect/devices/<id>/findmyphone          findmyphone: ring()
 *   /modules/kdeconnect/devices/<id>/share                share: shareUrls(as)
 *   /modules/kdeconnect/devices/<id>/mprisremote          mprisremote: title, artist, isPlaying,
 *                                                           player, playerList, sendAction(s)
 *   /modules/kdeconnect/devices/<id>/telephony            telephony: sendMutePacket()
 *
 * Los nombres de los contactos salen de las tarjetas que KDE Connect copia del celular
 * (~/.local/share/kpeoplevcard/kdeconnect-<id>/), leídas una vez cada vez que llega el celular.
 *
 * Sin sondeo: se lee al aparecer KDE Connect y cada vez que avisa de un cambio (un celular que
 * llega o se va, la batería, la cobertura, la canción, un SMS). Varios avisos seguidos se juntan
 * en una sola lectura (ESPERA_LECTURA_TELEFONO_MS). Qué celular se muestra y cómo lo decide el
 * núcleo (nucleo/dominio/telefono.js).
 *
 * Privacidad (CONTRIBUIR.md): ni el nombre del celular, ni los mensajes, ni los números o
 * nombres de los contactos, ni los nombres de los archivos enviados van al registro. Todo queda
 * en memoria.
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {ESPERA_LECTURA_TELEFONO_MS} from '../constantes.js';
import {protegido, registrarDepuracion, registrarInfo} from '../registro.js';
import {contactosDeVcard} from '../../nucleo/dominio/telefono.js';

const SERVICIO = 'org.kde.kdeconnect';
const RUTA_DAEMON = '/modules/kdeconnect';
const INTERFAZ_DAEMON = 'org.kde.kdeconnect.daemon';
const INTERFAZ_DISPOSITIVO = 'org.kde.kdeconnect.device';
const INTERFAZ_BATERIA = 'org.kde.kdeconnect.device.battery';
const INTERFAZ_COBERTURA = 'org.kde.kdeconnect.device.connectivity_report';
const INTERFAZ_BUSCAR = 'org.kde.kdeconnect.device.findmyphone';
const INTERFAZ_COMPARTIR = 'org.kde.kdeconnect.device.share';
const INTERFAZ_MUSICA = 'org.kde.kdeconnect.device.mprisremote';
const INTERFAZ_LLAMADAS = 'org.kde.kdeconnect.device.telephony';
const INTERFAZ_CONVERSACIONES = 'org.kde.kdeconnect.device.conversations';
const INTERFAZ_PROPIEDADES = 'org.freedesktop.DBus.Properties';

/** Los avisos de KDE Connect que cambian lo que se muestra (los demás, como las notificaciones, no). */
const INTERFACES_QUE_IMPORTAN = new Set([
    INTERFAZ_DAEMON, INTERFAZ_DISPOSITIVO, INTERFAZ_BATERIA, INTERFAZ_COBERTURA, INTERFAZ_MUSICA, INTERFAZ_CONVERSACIONES,
]);

/** Avisos que llegan muy seguido y no cambian nada que se vea (la posición de la canción). */
const SENALES_IGNORADAS = new Set(['positionChanged', 'conversationLoaded']);

/** Botones de la música del celular → la acción que entiende KDE Connect. */
const ACCIONES_MUSICA = Object.freeze({anterior: 'Previous', reproducirPausar: 'PlayPause', siguiente: 'Next'});

/** @param {string} id @returns {string} */
const rutaDe = id => `${RUTA_DAEMON}/devices/${id}`;

/**
 * @param {unknown} error
 * @returns {boolean}
 */
const esCancelado = error => Boolean(error?.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED));

export class MonitorTelefono {
    /**
     * @param {(dispositivos: object[]) => void} alCambiar - [{id, nombre, tipo, alcanzable, bateria,
     *   cargando, senal, tipoRed, musica, mensajes, contactos}] de los dispositivos vinculados y al alcance.
     */
    constructor(alCambiar) {
        this._alCambiar = alCambiar;
        this._conexion = Gio.DBus.session;
        this._cancelable = new Gio.Cancellable();
        this._idNombre = 0;
        this._idSenales = 0;
        this._idLectura = 0;
        this._leyendo = false;
        this._releer = false;
        /** Celulares ya vistos en esta visita: id → {contactos}. Se olvidan al irse. */
        this._conocidos = new Map();
    }

    iniciar() {
        // Bus de sesión · nombre org.kde.kdeconnect (aparece al arrancar KDE Connect).
        this._idNombre = Gio.bus_watch_name(Gio.BusType.SESSION, SERVICIO, Gio.BusNameWatcherFlags.NONE,
            protegido('celular: KDE Connect apareció', () => this._alAparecer()),
            protegido('celular: KDE Connect se fue', () => this._alDesaparecer()));
    }

    /**
     * Hace sonar el celular (aunque esté en silencio), para encontrarlo.
     * @param {string} id
     */
    hacerSonar(id) {
        // KDE Connect · findmyphone · ring()
        return this._llamar(`${rutaDe(id)}/findmyphone`, INTERFAZ_BUSCAR, 'ring', null, 'hacer sonar');
    }

    /**
     * Envía archivos al celular (quedan en su carpeta de descargas).
     * @param {string} id
     * @param {string[]} enlaces - Los archivos como URI (file:///...).
     * @returns {Promise<boolean>} Si KDE Connect los aceptó.
     */
    enviarArchivos(id, enlaces) {
        // KDE Connect · share · shareUrls(as)
        return this._llamar(`${rutaDe(id)}/share`, INTERFAZ_COMPARTIR, 'shareUrls',
            new GLib.Variant('(as)', [enlaces]), 'enviar archivos');
    }

    /**
     * Un botón de la música del celular.
     * @param {string} id
     * @param {'anterior'|'reproducirPausar'|'siguiente'} accion
     */
    controlarMusica(id, accion) {
        const deKde = ACCIONES_MUSICA[accion];
        if (!deKde)
            return Promise.resolve(false);
        // KDE Connect · mprisremote · sendAction(s)
        return this._llamar(`${rutaDe(id)}/mprisremote`, INTERFAZ_MUSICA, 'sendAction',
            new GLib.Variant('(s)', [deKde]), 'música');
    }

    /**
     * Calla el timbre de la llamada que suena en el celular (no la cuelga).
     * @param {string} id
     */
    silenciarLlamada(id) {
        // KDE Connect · telephony · sendMutePacket()
        return this._llamar(`${rutaDe(id)}/telephony`, INTERFAZ_LLAMADAS, 'sendMutePacket', null, 'silenciar llamada');
    }

    /**
     * Responde una conversación de SMS desde el celular.
     * @param {string} id
     * @param {number} conversacion
     * @param {string} texto
     * @returns {Promise<boolean>}
     */
    responderMensaje(id, conversacion, texto) {
        // KDE Connect · conversations · replyToConversation(x conversación, s texto, av adjuntos)
        return this._llamar(rutaDe(id), INTERFAZ_CONVERSACIONES, 'replyToConversation',
            new GLib.Variant('(xsav)', [conversacion, texto, []]), 'responder SMS');
    }

    destruir() {
        this._cancelable.cancel();
        if (this._idNombre)
            Gio.bus_unwatch_name(this._idNombre);
        this._idNombre = 0;
        this._dejarDeEscuchar();
        this._conocidos.clear();
        this._alCambiar = null;
    }

    // ───────────────────────── Interno ─────────────────────────

    /**
     * Llama a un método de KDE Connect.
     * @returns {Promise<boolean>} Si respondió sin error.
     */
    async _llamar(ruta, interfaz, metodo, parametros, contexto) {
        try {
            await this._conexion.call(SERVICIO, ruta, interfaz, metodo, parametros, null,
                Gio.DBusCallFlags.NONE, -1, this._cancelable);
            return true;
        } catch (error) {
            if (!esCancelado(error))
                registrarDepuracion(`Celular: no se pudo ${contexto} (${error.code}).`);
            return false;
        }
    }

    _alAparecer() {
        registrarInfo('Celular: KDE Connect está en marcha.');
        this._dejarDeEscuchar();
        // KDE Connect · cualquier señal suya (se filtran las que importan).
        this._idSenales = this._conexion.signal_subscribe(SERVICIO, null, null, null, null, Gio.DBusSignalFlags.NONE,
            protegido('celular: aviso de KDE Connect', (_conexion, _emisor, _ruta, interfaz, senal, parametros) => {
                if (SENALES_IGNORADAS.has(senal))
                    return;
                // Los cambios de propiedades llegan por org.freedesktop.DBus.Properties: el primer dato es la interfaz.
                const deVerdad = interfaz === INTERFAZ_PROPIEDADES ? parametros.get_child_value(0).unpack() : interfaz;
                if (INTERFACES_QUE_IMPORTAN.has(deVerdad))
                    this._programarLectura();
            }));
        this._programarLectura();
    }

    _alDesaparecer() {
        this._dejarDeEscuchar();
        this._conocidos.clear();
        this._alCambiar?.([]);
    }

    _dejarDeEscuchar() {
        if (this._idSenales)
            this._conexion.signal_unsubscribe(this._idSenales);
        this._idSenales = 0;
        if (this._idLectura)
            GLib.source_remove(this._idLectura);
        this._idLectura = 0;
    }

    /** Junta varios avisos seguidos en una sola lectura. */
    _programarLectura() {
        if (this._idLectura)
            return;
        // Temporizador de una sola vez: leer cuando KDE Connect termina de avisar.
        this._idLectura = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ESPERA_LECTURA_TELEFONO_MS, protegido('celular: leer', () => {
            this._idLectura = 0;
            this._leer();
            return GLib.SOURCE_REMOVE;
        }, GLib.SOURCE_REMOVE));
    }

    /** Lee los dispositivos vinculados y al alcance, con todo lo suyo. Una lectura a la vez. */
    async _leer() {
        if (this._leyendo) {
            this._releer = true;
            return;
        }
        this._leyendo = true;
        try {
            // KDE Connect · daemon · devices(soloAlAlcance, soloVinculados)
            const respuesta = await this._conexion.call(SERVICIO, RUTA_DAEMON, INTERFAZ_DAEMON, 'devices',
                new GLib.Variant('(bb)', [true, true]), new GLib.VariantType('(as)'),
                Gio.DBusCallFlags.NONE, -1, this._cancelable);
            const [ids] = respuesta.deepUnpack();
            // Los que se fueron se olvidan: al volver se leen de nuevo sus contactos y sus SMS.
            for (const id of [...this._conocidos.keys()]) {
                if (!ids.includes(id))
                    this._conocidos.delete(id);
            }
            const dispositivos = [];
            for (const id of ids)
                dispositivos.push(await this._leerDispositivo(id));
            this._alCambiar?.(dispositivos.filter(Boolean));
        } catch (error) {
            if (esCancelado(error))
                return;
            registrarDepuracion(`Celular: KDE Connect no respondió (${error.code}).`);
            this._alCambiar?.([]);
        } finally {
            this._leyendo = false;
            if (this._releer && !this._cancelable.is_cancelled()) {
                this._releer = false;
                this._programarLectura();
            }
        }
    }

    /** @returns {Promise<object|null>} */
    async _leerDispositivo(id) {
        const datos = await this._propiedades(rutaDe(id), INTERFAZ_DISPOSITIVO);
        if (!datos)
            return null;
        if (!this._conocidos.has(id))
            await this._conocer(id);
        // Cada parte puede faltar (el usuario la apagó en KDE Connect, o el celular no la tiene).
        const bateria = await this._propiedades(`${rutaDe(id)}/battery`, INTERFAZ_BATERIA) ?? {};
        const cobertura = await this._propiedades(`${rutaDe(id)}/connectivity_report`, INTERFAZ_COBERTURA) ?? {};
        return {
            id,
            nombre: datos.name ?? '',
            tipo: datos.type ?? '',
            alcanzable: datos.isReachable ?? false,
            bateria: bateria.charge ?? null,
            cargando: bateria.isCharging ?? false,
            senal: cobertura.cellularNetworkStrength ?? null,
            tipoRed: cobertura.cellularNetworkType ?? null,
            musica: await this._leerMusica(id),
            mensajes: await this._leerMensajes(id),
            contactos: this._conocidos.get(id)?.contactos ?? [],
        };
    }

    /**
     * La primera vez que llega un celular: sus contactos, que pida sus conversaciones de SMS y
     * la lista de reproductores.
     */
    async _conocer(id) {
        const conocido = {contactos: []};
        this._conocidos.set(id, conocido);
        conocido.contactos = await this._leerContactos(id);
        // KDE Connect · conversations · requestAllConversationThreads() (llegan con conversationCreated)
        this._llamar(rutaDe(id), INTERFAZ_CONVERSACIONES, 'requestAllConversationThreads', null, 'pedir los SMS');
        // KDE Connect · mprisremote · requestPlayerList()
        this._llamar(`${rutaDe(id)}/mprisremote`, INTERFAZ_MUSICA, 'requestPlayerList', null, 'pedir la música');
    }

    /** @returns {Promise<{titulo: string, artista: string, sonando: boolean}|null>} */
    async _leerMusica(id) {
        const ruta = `${rutaDe(id)}/mprisremote`;
        const musica = await this._propiedades(ruta, INTERFAZ_MUSICA);
        if (!musica)
            return null;
        // Sin reproductor elegido no hay canción: se elige el primero que suene en el celular.
        const reproductores = musica.playerList ?? [];
        if (!musica.player && reproductores.length > 0) {
            // org.freedesktop.DBus.Properties · Set(mprisremote, player)
            this._llamar(ruta, INTERFAZ_PROPIEDADES, 'Set',
                new GLib.Variant('(ssv)', [INTERFAZ_MUSICA, 'player', new GLib.Variant('s', reproductores[0])]),
                'elegir el reproductor');
            return null;
        }
        return {titulo: musica.title ?? '', artista: musica.artist ?? '', sonando: musica.isPlaying ?? false};
    }

    /** El último mensaje de cada conversación, tal cual (el núcleo los entiende). */
    async _leerMensajes(id) {
        try {
            // KDE Connect · conversations · activeConversations() → av
            const respuesta = await this._conexion.call(SERVICIO, rutaDe(id), INTERFAZ_CONVERSACIONES,
                'activeConversations', null, new GLib.VariantType('(av)'), Gio.DBusCallFlags.NONE, -1, this._cancelable);
            return respuesta.recursiveUnpack()[0];
        } catch (error) {
            if (esCancelado(error))
                throw error;
            return [];
        }
    }

    /** Los contactos que KDE Connect copió del celular (tarjetas vCard), o [] si no hay. */
    async _leerContactos(id) {
        const carpeta = Gio.File.new_for_path(GLib.build_filenamev([GLib.get_user_data_dir(), 'kpeoplevcard', `kdeconnect-${id}`]));
        const contactos = [];
        try {
            const archivos = await carpeta.enumerate_children_async('standard::name', Gio.FileQueryInfoFlags.NONE,
                GLib.PRIORITY_LOW, this._cancelable);
            for (;;) {
                const lote = await archivos.next_files_async(50, GLib.PRIORITY_LOW, this._cancelable);
                if (lote.length === 0)
                    break;
                for (const info of lote) {
                    if (!info.get_name().endsWith('.vcf'))
                        continue;
                    const [contenido] = await carpeta.get_child(info.get_name()).load_contents_async(this._cancelable);
                    contactos.push(...contactosDeVcard(new TextDecoder().decode(contenido)));
                }
            }
            archivos.close_async(GLib.PRIORITY_LOW, null, null);
        } catch (error) {
            if (esCancelado(error))
                throw error;
            // Sin la parte de contactos encendida no hay carpeta: se muestran los números.
            // (El mensaje del error lleva la ruta: solo va el código.)
            registrarDepuracion(`Celular: sin contactos (${error.code}).`);
        }
        return contactos;
    }

    /**
     * Todas las propiedades de una interfaz, o null si no existe (KDE Connect quita las de las
     * partes apagadas y las de un celular que se fue).
     * @returns {Promise<object|null>}
     */
    async _propiedades(ruta, interfaz) {
        try {
            // org.freedesktop.DBus.Properties · GetAll
            const respuesta = await this._conexion.call(SERVICIO, ruta, INTERFAZ_PROPIEDADES, 'GetAll',
                new GLib.Variant('(s)', [interfaz]), new GLib.VariantType('(a{sv})'),
                Gio.DBusCallFlags.NONE, -1, this._cancelable);
            return respuesta.recursiveUnpack()[0];
        } catch (error) {
            if (esCancelado(error))
                throw error;
            return null;
        }
    }
}
