// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * ServicioControles — Capa 3. Lo que muestra y cambia el centro de control de la isla
 * (la página "Controles"), con las mismas piezas que usan los Ajustes rápidos de GNOME:
 *
 *   wifi       → NetworkManager (libnm): interruptor y nombre de la red conectada.
 *   bluetooth  → GnomeBluetooth + org.gnome.SettingsDaemon.Rfkill, como GNOME.
 *   volumen    → el mezclador de sonido de GNOME (salida predeterminada). Con la lista "Sonido"
 *                abierta, también el de cada app que suena (`vigilarApps`).
 *   brillo     → una barra por pantalla: la del portátil con Main.brightnessManager (como
 *                GNOME) y cada monitor externo con DDC/CI (MonitoresDdc, con ddcutil; se le
 *                pasa desde extension.js). Los externos no avisan sus cambios y DDC/CI es lento:
 *                se leen solo al abrir la página (`refrescarMonitores`), al conectar o quitar
 *                un monitor y al encender el ajuste "Brillo de los monitores externos".
 *   teclado    → las distribuciones de teclado de GNOME ("en", "es"…).
 *   sistema    → bloquear, suspender, reiniciar, apagar (las acciones del menú del sistema de GNOME).
 *
 * "No molestar" y el modo avión los lleva MonitorModos, y la batería MonitorEnergia.
 *
 * Entrega con `alCambiar(parte)` solo la parte que cambió (ej. {volumen}). Todo por señales,
 * sin sondeo. El nombre de la red nunca se escribe en el registro.
 *
 * Listas (al tocar el nombre del Wi-Fi o del Bluetooth): `vigilarRedes` / `vigilarDispositivos`
 * entregan la lista y la siguen solo mientras está abierta (`dejarDeVigilar…`). Conectar usa
 * lo mismo que los Ajustes rápidos de GNOME:
 *   - Red guardada → se activa. Red nueva → NetworkManager la crea y, si tiene contraseña,
 *     GNOME Shell la pide con su propia ventana (su agente de secretos): la isla nunca ve
 *     ni guarda contraseñas. Redes de empresa (802.1X) → el panel Wi-Fi de Configuración.
 *   - Bluetooth: conectar o desconectar con GnomeBluetooth. Mientras la lista está abierta,
 *     el adaptador busca dispositivos nuevos (modo de configuración, como Configuración).
 * Los nombres de redes y dispositivos nunca van al registro.
 */

import 'gi://GnomeBluetooth?version=3.0';
import GnomeBluetooth from 'gi://GnomeBluetooth';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import NM from 'gi://NM';
import Polkit from 'gi://Polkit';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {getMixerControl} from 'resource:///org/gnome/shell/ui/status/volume.js';
import {getInputSourceManager} from 'resource:///org/gnome/shell/ui/status/keyboard.js';
import * as SystemActions from 'resource:///org/gnome/shell/misc/systemActions.js';

import {AJUSTES, ajuste, alCambiarAjuste, dejarDeEscucharAjustes} from '../ajustes.js';
import {intentar, protegido, registrarAviso, registrarDepuracion, registrarError, registrarInfo} from '../registro.js';

Gio._promisify(NM.Client, 'new_async');
Gio._promisify(NM.Client.prototype, 'activate_connection_async');
Gio._promisify(NM.Client.prototype, 'add_and_activate_connection_async');
Gio._promisify(NM.DeviceWifi.prototype, 'request_scan_async');
Gio._promisify(GnomeBluetooth.Client.prototype, 'connect_service');
Gio._promisify(Polkit.Permission, 'new', 'new_finish');

/** Id de la pantalla cuyo brillo maneja GNOME (la del portátil) en `brillo.pantallas`. */
const ID_PANTALLA_GNOME = 'gnome';

/** Permiso de NetworkManager para guardar una red para todos los usuarios del equipo. */
const PERMISO_RED_DE_TODOS = 'org.freedesktop.NetworkManager.settings.modify.system';

/** Estados de un dispositivo de red mientras se conecta (de "preparando" a "comprobando"). */
const ESTADOS_CONECTANDO = [
    NM.DeviceState.PREPARE, NM.DeviceState.CONFIG, NM.DeviceState.NEED_AUTH, NM.DeviceState.IP_CONFIG,
    NM.DeviceState.IP_CHECK, NM.DeviceState.SECONDARIES,
];

/** Como mucho, estas redes en la lista (las más fuertes). */
const MAXIMO_REDES = 20;

/** @returns {string|null} El nombre (SSID) de un punto de acceso, o null si está oculto. */
function nombreDeRed(puntoAcceso) {
    const ssid = puntoAcceso.get_ssid();
    return ssid ? NM.utils_ssid_to_utf8(ssid.get_data()) || null : null;
}

/** @returns {boolean} La red pide contraseña. */
function esSegura(puntoAcceso) {
    return Boolean(puntoAcceso.flags & NM['80211ApFlags'].PRIVACY) || puntoAcceso.wpa_flags !== 0 ||
        puntoAcceso.rsn_flags !== 0;
}

/** @returns {boolean} Red de empresa (usuario y certificado): se configura en Configuración. */
function esDeEmpresa(puntoAcceso) {
    const empresa = NM['80211ApSecurityFlags'].KEY_MGMT_802_1X;
    return Boolean((puntoAcceso.wpa_flags | puntoAcceso.rsn_flags) & empresa);
}

/**
 * Conecta señales y devuelve con qué soltarlas. Se sueltan con
 * GObject.signal_handler_disconnect porque NM.Device tiene su propio `disconnect()`
 * (¡desconecta el Wi-Fi!), que tapa el de GObject.
 */
function conectarSenales(objeto, senales) {
    const ids = Object.entries(senales).map(([senal, funcion]) => objeto.connect(senal, funcion));
    return () => ids.forEach(id => GObject.signal_handler_disconnect(objeto, id));
}

const XML_RFKILL = `
<node>
  <interface name="org.gnome.SettingsDaemon.Rfkill">
    <property name="BluetoothAirplaneMode" type="b" access="readwrite"/>
    <property name="BluetoothHardwareAirplaneMode" type="b" access="read"/>
    <property name="BluetoothHasAirplaneMode" type="b" access="read"/>
  </interface>
</node>`;

const ProxyRfkill = Gio.DBusProxy.makeProxyWrapper(XML_RFKILL);

/** La app Configuración de GNOME (botón "Configuración"). */
const ID_CONFIGURACION = 'org.gnome.Settings.desktop';

/**
 * Abre un panel de Configuración (ej. "wifi"), con argumentos opcionales.
 * org.gnome.Settings · acción launch-panel (la misma que usan los Ajustes rápidos).
 */
function abrirPanelConfiguracion(panel, ...argumentos) {
    const app = Shell.AppSystem.get_default().lookup_app(ID_CONFIGURACION);
    if (!app) {
        registrarAviso('Controles: no se encontró la app Configuración.');
        return;
    }
    const parametro = new GLib.Variant('av',
        [new GLib.Variant('(sav)', [panel, argumentos.map(texto => new GLib.Variant('s', texto))])]);
    app.activate_action('launch-panel', parametro, 0, -1, null).catch(error =>
        registrarAviso(`Controles: no se pudo abrir el panel ${panel} (${error.message}).`));
}

export class ServicioControles {
    /**
     * @param {Function} alCambiar - Recibe la parte de `Vista.controles` que cambió.
     * @param {object} [opciones]
     * @param {object|null} [opciones.monitoresDdc] - MonitoresDdc (brillo de los monitores externos).
     */
    constructor(alCambiar, {monitoresDdc = null} = {}) {
        this._alCambiar = alCambiar;
        this._monitoresDdc = monitoresDdc;
        /** Monitores externos con brillo por DDC/CI: [{id, nombre, nivel}]. */
        this._externas = [];
        /** Cuántos había la última vez (se registra solo si cambia). */
        this._cuentaExternas = -1;
        this._cancelable = new Gio.Cancellable();
        this._red = null;
        this._bluetooth = null;
        this._rfkill = null;
        this._idRfkill = 0;
        this._mezclador = null;
        this._salida = null;
        this._escalaBrillo = null;
        this._teclados = null;
        this._sistema = null;
        /** Lista de redes abierta: {alCambiar, soltar[]} */
        this._vigiaRedes = null;
        /** Lista de Bluetooth abierta: {alCambiar, soltar[], rutas: Set} */
        this._vigiaDispositivos = null;
        this._idAvisoRedes = 0;
        this._idAvisoDispositivos = 0;
        /** Lista de apps que suenan abierta: {alCambiar, ids[], flujos: Map<id, {flujo, ids[]}>} */
        this._vigiaApps = null;
    }

    async iniciar() {
        this._iniciarVolumen();
        this._iniciarBrillo();
        this._iniciarMonitoresExternos();
        this._iniciarTeclado();
        this._iniciarSistema();
        this._iniciarBluetooth();
        await this._iniciarRed();
        registrarInfo('Controles listos.');
    }

    destruir() {
        this.dejarDeVigilarApps();
        this.dejarDeVigilarRedes();
        this.dejarDeVigilarDispositivos();
        this._cancelable.cancel();
        intentar('controles: soltar la red', () => this._red?.disconnectObject(this));
        intentar('controles: soltar el bluetooth', () => this._bluetooth?.disconnectObject(this));
        if (this._rfkill && this._idRfkill)
            intentar('controles: soltar rfkill', () => this._rfkill.disconnect(this._idRfkill));
        intentar('controles: soltar el sonido', () => {
            this._mezclador?.disconnectObject(this);
            this._salida?.disconnectObject(this);
        });
        intentar('controles: soltar el brillo', () => {
            Main.brightnessManager?.disconnectObject(this);
            Main.layoutManager.disconnectObject(this);
            dejarDeEscucharAjustes(this);
            this._escalaBrillo?.disconnectObject(this);
        });
        intentar('controles: soltar el teclado', () => this._teclados?.disconnectObject(this));
        intentar('controles: soltar el sistema', () => this._sistema?.disconnectObject(this));
        this._red = this._bluetooth = this._rfkill = this._mezclador = this._salida = null;
        this._escalaBrillo = this._teclados = this._sistema = this._monitoresDdc = null;
        this._idRfkill = 0;
        this._alCambiar = null;
    }

    // ───────────────────────── Acciones ─────────────────────────

    /** Enciende o apaga el Wi-Fi. */
    alternarWifi() {
        if (!this._red)
            return;
        // libnm · propiedad WirelessEnabled de NetworkManager (como los Ajustes rápidos).
        this._red.wireless_enabled = !this._red.wireless_enabled;
    }

    /** Enciende o apaga el Bluetooth (igual que GNOME: el interruptor de rfkill y el adaptador). */
    alternarBluetooth() {
        if (!this._bluetooth || !this._rfkill)
            return;
        const activo = this._bluetooth.default_adapter_powered;
        // Servicio org.gnome.SettingsDaemon.Rfkill · propiedad BluetoothAirplaneMode (Set).
        this._rfkill.BluetoothAirplaneMode = activo;
        if (!activo && !this._bluetooth.default_adapter_powered)
            this._bluetooth.default_adapter_powered = true;
    }

    /**
     * @param {number} fraccion - 0–1. En 0 se silencia (como GNOME).
     */
    establecerVolumen(fraccion) {
        this._ponerVolumen(this._salida, fraccion);
    }

    /**
     * El volumen de una app (de `vigilarApps`).
     * @param {number} id
     * @param {number} fraccion - 0–1. En 0 se silencia.
     */
    establecerVolumenApp(id, fraccion) {
        this._ponerVolumen(this._mezclador?.lookup_stream_id(id) ?? null, fraccion);
    }

    /**
     * Silencia una app o le quita el silencio.
     * @param {number} id
     */
    alternarSilencioApp(id) {
        const flujo = this._mezclador?.lookup_stream_id(id) ?? null;
        flujo?.change_is_muted(!flujo.is_muted);
    }

    /** Pone el volumen de un flujo de sonido, como GNOME: en 0 lo silencia. */
    _ponerVolumen(flujo, fraccion) {
        if (!flujo || !this._mezclador)
            return;
        const anterior = flujo.is_muted;
        flujo.volume = Math.round(Math.min(1, Math.max(0, fraccion)) * this._mezclador.get_vol_max_norm());
        if (flujo.volume < 1) {
            flujo.volume = 0;
            if (!anterior)
                flujo.change_is_muted(true);
        } else if (anterior) {
            flujo.change_is_muted(false);
        }
        flujo.push_volume();
    }

    /** Silencia o quita el silencio de la salida de sonido. */
    alternarSilencio() {
        this._salida?.change_is_muted(!this._salida.is_muted);
    }

    /**
     * @param {string} id - De `brillo.pantallas` (ID_PANTALLA_GNOME o el de un monitor externo).
     * @param {number} fraccion - 0–1.
     */
    establecerBrillo(id, fraccion) {
        const nivel = Math.min(1, Math.max(0, fraccion));
        if (id === ID_PANTALLA_GNOME) {
            if (this._escalaBrillo)
                this._escalaBrillo.value = nivel;
            return;
        }
        // El monitor no avisa: la isla lo muestra ya y ddcutil lo pone detrás.
        this._externas = this._externas.map(pantalla => (pantalla.id === id ? {...pantalla, nivel} : pantalla));
        this._emitirBrillo();
        this._monitoresDdc?.establecer(id, nivel);
    }

    /** Vuelve a leer el brillo de los monitores externos (al abrir la página de controles). */
    async refrescarMonitores() {
        const ddc = this._monitoresDdc;
        if (!ddc || !ajuste(AJUSTES.BRILLO_MONITORES) || !ddc.disponible) {
            this._ponerExternas([]);
            return;
        }
        const gnome = this._monitoresDeGnome();
        const leidos = await ddc.leer();
        if (this._monitoresDdc !== ddc)
            return;
        this._ponerExternas(leidos
            // Si GNOME ya maneja el brillo de ese monitor, no se repite.
            .filter(monitor => !gnome.get(monitor.conector)?.brilloPropio)
            .map((monitor, indice) => ({
                id: monitor.id,
                nombre: gnome.get(monitor.conector)?.nombre || monitor.modelo || `Monitor ${indice + 1}`,
                nivel: monitor.nivel,
            })));
    }

    /** Pasa a la siguiente distribución de teclado. */
    siguienteTeclado() {
        const fuentes = Object.values(this._teclados?.inputSources ?? {});
        if (fuentes.length < 2)
            return;
        const actual = fuentes.indexOf(this._teclados.currentSource);
        fuentes[(actual + 1) % fuentes.length].activate(true);
    }

    bloquear() {
        this._sistema?.activateLockScreen();
    }

    suspender() {
        this._sistema?.activateSuspend();
    }

    /** Abre el diálogo de GNOME para reiniciar (con cuenta atrás y cancelar). */
    reiniciar() {
        this._sistema?.activateRestart();
    }

    /** Abre el diálogo de GNOME para apagar (con reiniciar y cancelar). */
    apagar() {
        this._sistema?.activatePowerOff();
    }

    /** Abre la app Configuración. */
    abrirConfiguracion() {
        const app = Shell.AppSystem.get_default().lookup_app(ID_CONFIGURACION);
        if (app)
            app.activate();
        else
            registrarAviso('Controles: no se encontró la app Configuración.');
    }

    /** Abre el panel Wi-Fi de Configuración. */
    abrirAjustesWifi() {
        abrirPanelConfiguracion('wifi');
    }

    /** Abre el panel Bluetooth de Configuración (para emparejar con código, olvidar…). */
    abrirAjustesBluetooth() {
        abrirPanelConfiguracion('bluetooth');
    }

    /** Abre el panel Sonido de Configuración. */
    abrirAjustesSonido() {
        abrirPanelConfiguracion('sound');
    }

    // ───────────────────────── Sonido de cada app ─────────────────────────

    /**
     * Entrega las apps que suenan y las sigue hasta `dejarDeVigilarApps()`.
     * @param {Function} alCambiar - Recibe [{id, nombre, icono, nivel, silenciado}].
     */
    vigilarApps(alCambiar) {
        this.dejarDeVigilarApps();
        if (!this._mezclador) {
            alCambiar([]);
            return;
        }
        const avisar = protegido('controles: apps que suenan', () => this._emitirApps());
        this._vigiaApps = {
            alCambiar,
            // Gvc.MixerControl · señales stream-added y stream-removed (una app empieza o deja de sonar).
            ids: [this._mezclador.connect('stream-added', avisar), this._mezclador.connect('stream-removed', avisar)],
            flujos: new Map(),
            avisar,
        };
        this._emitirApps();
    }

    dejarDeVigilarApps() {
        const vigia = this._vigiaApps;
        if (!vigia)
            return;
        this._vigiaApps = null;
        for (const id of vigia.ids)
            intentar('controles: soltar el mezclador', () => this._mezclador?.disconnect(id));
        for (const {flujo, ids} of vigia.flujos.values()) {
            for (const id of ids)
                intentar('controles: soltar una app', () => flujo.disconnect(id));
        }
    }

    _emitirApps() {
        const vigia = this._vigiaApps;
        if (!vigia || !this._mezclador)
            return;
        // Los sonidos de aviso (el "pop" del sistema) no son una app que suena.
        const flujos = this._mezclador.get_sink_inputs().filter(flujo =>
            !(typeof flujo.is_event_stream === 'function' ? flujo.is_event_stream() : flujo.is_event_stream));
        const vivos = new Set(flujos.map(flujo => flujo.get_id()));
        for (const [id, {flujo, ids}] of vigia.flujos) {
            if (vivos.has(id))
                continue;
            ids.forEach(idSenal => intentar('controles: soltar una app', () => flujo.disconnect(idSenal)));
            vigia.flujos.delete(id);
        }
        for (const flujo of flujos) {
            if (vigia.flujos.has(flujo.get_id()))
                continue;
            // Gvc.MixerStream · propiedades volume e is-muted de la app.
            vigia.flujos.set(flujo.get_id(), {
                flujo,
                ids: [flujo.connect('notify::volume', vigia.avisar), flujo.connect('notify::is-muted', vigia.avisar)],
            });
        }
        const maximo = this._mezclador.get_vol_max_norm();
        vigia.alCambiar(flujos.map(flujo => ({
            id: flujo.get_id(),
            nombre: flujo.get_name() || 'App',
            icono: flujo.get_icon_name() || null,
            nivel: flujo.is_muted ? 0 : Math.min(1, flujo.volume / maximo),
            silenciado: flujo.is_muted,
        })));
    }

    // ───────────────────────── Lista de redes ─────────────────────────

    /**
     * Entrega la lista de redes y la sigue hasta `dejarDeVigilarRedes()`. Pide una búsqueda.
     * @param {Function} alCambiar - Recibe [{nombre, senal, segura, conectada, conectando, guardada}].
     */
    vigilarRedes(alCambiar) {
        this.dejarDeVigilarRedes();
        const dispositivo = this._dispositivoWifi();
        this._vigiaRedes = {alCambiar, soltar: []};
        if (!dispositivo) {
            alCambiar([]);
            return;
        }
        const avisar = protegido('controles: lista de redes', () => this._programarAvisoRedes());
        // libnm · señales access-point-added y access-point-removed; propiedades last-scan,
        // active-access-point y state del dispositivo Wi-Fi.
        this._vigiaRedes.soltar.push(conectarSenales(dispositivo, {
            'access-point-added': avisar,
            'access-point-removed': avisar,
            'notify::last-scan': avisar,
            'notify::active-access-point': avisar,
            'notify::state': avisar,
        }));
        this._emitirRedes();
        // libnm · RequestScan del dispositivo (NetworkManager puede negarse si buscó hace poco).
        dispositivo.request_scan_async(this._cancelable).catch(error =>
            registrarDepuracion(`Controles: búsqueda de redes no hecha (${error.message}).`));
    }

    dejarDeVigilarRedes() {
        this._vigiaRedes?.soltar.forEach(soltar => intentar('controles: soltar la lista de redes', soltar));
        this._vigiaRedes = null;
        if (this._idAvisoRedes)
            GLib.source_remove(this._idAvisoRedes);
        this._idAvisoRedes = 0;
    }

    /**
     * Se conecta a una red de la lista (por su nombre).
     * @param {string} nombre
     */
    async conectarRed(nombre) {
        const dispositivo = this._dispositivoWifi();
        const puntoAcceso = dispositivo?.get_access_points()
            .filter(punto => nombreDeRed(punto) === nombre)
            .sort((a, b) => b.strength - a.strength)[0];
        if (!puntoAcceso)
            return;
        const guardada = this._redesGuardadas(dispositivo).find(conexion => puntoAcceso.connection_valid(conexion));
        try {
            if (guardada) {
                // libnm · ActivateConnection con la red guardada.
                await this._red.activate_connection_async(guardada, dispositivo, null, this._cancelable);
            } else if (esDeEmpresa(puntoAcceso)) {
                // Las redes de empresa piden usuario y certificado: mejor el panel de GNOME.
                abrirPanelConfiguracion('wifi', 'connect-8021x-wifi',
                    NM.Object.prototype.get_path.call(dispositivo), puntoAcceso.get_path());
                return;
            } else {
                // libnm · AddAndActivateConnection: si pide contraseña, la pide GNOME Shell.
                const conexion = new NM.SimpleConnection();
                if (!await this._puedeGuardarParaTodos()) {
                    const datosConexion = new NM.SettingConnection();
                    datosConexion.add_permission('user', GLib.get_user_name(), null);
                    conexion.add_setting(datosConexion);
                }
                await this._red.add_and_activate_connection_async(conexion, dispositivo, puntoAcceso.get_path(),
                    this._cancelable);
            }
            registrarInfo('Controles: conectando a una red Wi-Fi.');
        } catch (error) {
            if (!error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                registrarAviso(`Controles: no se pudo conectar a la red (${error.message}).`);
        }
    }

    async _puedeGuardarParaTodos() {
        try {
            // Polkit · ¿puede el usuario guardar redes de todo el equipo? (como GNOME)
            const permiso = await Polkit.Permission.new(PERMISO_RED_DE_TODOS, null, this._cancelable);
            return permiso.get_allowed();
        } catch (error) {
            registrarDepuracion(`Controles: sin respuesta de polkit (${error.message}).`);
            return false;
        }
    }

    /**
     * Las conexiones guardadas que sirven para este dispositivo. (No se usa
     * NMDevice.filter_connections: desde GJS, al pasarle la lista varias veces, rompe la
     * memoria y el Shell se cuelga.)
     */
    _redesGuardadas(dispositivo) {
        return this._red.get_connections().filter(conexion => dispositivo.connection_valid(conexion));
    }

    _dispositivoWifi() {
        return this._red?.get_devices().find(dispositivo => dispositivo.device_type === NM.DeviceType.WIFI) ?? null;
    }

    /** Al buscar llegan muchas redes seguidas: se avisa una vez, al quedar libre. */
    _programarAvisoRedes() {
        if (this._idAvisoRedes)
            return;
        this._idAvisoRedes = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._idAvisoRedes = 0;
            intentar('controles: avisar de las redes', () => this._emitirRedes());
            return GLib.SOURCE_REMOVE;
        });
    }

    _emitirRedes() {
        const vigia = this._vigiaRedes;
        const dispositivo = this._dispositivoWifi();
        if (!vigia || !dispositivo)
            return;
        const activa = dispositivo.active_access_point;
        const nombreActiva = activa ? nombreDeRed(activa) : null;
        const conectada = dispositivo.state === NM.DeviceState.ACTIVATED;
        const conectando = ESTADOS_CONECTANDO.includes(dispositivo.state);
        const guardadas = this._redesGuardadas(dispositivo);

        // Una fila por nombre: el punto de acceso con más señal.
        const mejores = new Map();
        for (const punto of dispositivo.get_access_points()) {
            const nombre = nombreDeRed(punto);
            if (nombre && (!mejores.has(nombre) || punto.strength > mejores.get(nombre).strength))
                mejores.set(nombre, punto);
        }
        const redes = [...mejores.entries()].map(([nombre, punto]) => ({
            nombre,
            senal: punto.strength,
            segura: esSegura(punto),
            conectada: nombre === nombreActiva && conectada,
            conectando: nombre === nombreActiva && conectando,
            guardada: guardadas.some(conexion => punto.connection_valid(conexion)),
        }));
        const peso = red => (red.conectada || red.conectando ? 2 : 0) + (red.guardada ? 1 : 0);
        redes.sort((a, b) => peso(b) - peso(a) || b.senal - a.senal);
        vigia.alCambiar(redes.slice(0, MAXIMO_REDES));
    }

    // ───────────────────────── Lista de Bluetooth ─────────────────────────

    /**
     * Entrega los dispositivos Bluetooth y los sigue hasta `dejarDeVigilarDispositivos()`.
     * Mientras, el adaptador busca dispositivos nuevos.
     * @param {Function} alCambiar - Recibe [{ruta, nombre, icono, conectado, emparejado, bateria}].
     */
    vigilarDispositivos(alCambiar) {
        this.dejarDeVigilarDispositivos();
        const cliente = this._bluetooth;
        this._vigiaDispositivos = {alCambiar, soltar: [], rutas: new Set()};
        if (!cliente) {
            alCambiar([]);
            return;
        }
        // Gio.ListModel de GnomeBluetooth · señal items-changed (aparece o se va un dispositivo).
        const lista = cliente.get_devices();
        this._vigiaDispositivos.soltar.push(conectarSenales(lista, {
            'items-changed': protegido('controles: lista de bluetooth', () => this._programarAvisoDispositivos()),
        }));
        // GnomeBluetooth · default-adapter-setup-mode: buscar dispositivos nuevos (y dejarse ver).
        intentar('controles: buscar dispositivos', () => {
            cliente.default_adapter_setup_mode = true;
        });
        this._emitirDispositivos();
    }

    dejarDeVigilarDispositivos() {
        const vigia = this._vigiaDispositivos;
        if (!vigia)
            return;
        vigia.soltar.forEach(soltar => intentar('controles: soltar la lista de bluetooth', soltar));
        this._vigiaDispositivos = null;
        if (this._idAvisoDispositivos)
            GLib.source_remove(this._idAvisoDispositivos);
        this._idAvisoDispositivos = 0;
        intentar('controles: dejar de buscar dispositivos', () => {
            if (this._bluetooth)
                this._bluetooth.default_adapter_setup_mode = false;
        });
    }

    /**
     * Conecta o desconecta un dispositivo (uno nuevo se intenta emparejar al conectar).
     * @param {string} ruta - Ruta D-Bus del dispositivo (de la lista).
     * @returns {Promise<boolean>} false si falló.
     */
    async alternarDispositivo(ruta) {
        const dispositivo = this._dispositivoBluetooth(ruta);
        if (!dispositivo)
            return false;
        const conectar = !dispositivo.connected;
        try {
            // GnomeBluetooth · connect_service (BlueZ Device1.Connect / Disconnect).
            await this._bluetooth.connect_service(ruta, conectar, this._cancelable);
            registrarInfo(`Controles: dispositivo Bluetooth ${conectar ? 'conectado' : 'desconectado'}.`);
            return true;
        } catch (error) {
            if (error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                return true;
            registrarAviso(`Controles: no se pudo ${conectar ? 'conectar' : 'desconectar'} el dispositivo (${error.message}).`);
            return false;
        }
    }

    _dispositivoBluetooth(ruta) {
        const lista = this._bluetooth?.get_devices();
        for (let i = 0; i < (lista?.get_n_items() ?? 0); i++) {
            const dispositivo = lista.get_item(i);
            if (dispositivo.get_object_path() === ruta)
                return dispositivo;
        }
        return null;
    }

    _programarAvisoDispositivos() {
        if (this._idAvisoDispositivos)
            return;
        this._idAvisoDispositivos = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._idAvisoDispositivos = 0;
            intentar('controles: avisar de los dispositivos', () => this._emitirDispositivos());
            return GLib.SOURCE_REMOVE;
        });
    }

    _emitirDispositivos() {
        const vigia = this._vigiaDispositivos;
        const lista = this._bluetooth?.get_devices();
        if (!vigia || !lista)
            return;
        const avisar = protegido('controles: cambio en un dispositivo', () => this._programarAvisoDispositivos());
        const dispositivos = [];
        for (let i = 0; i < lista.get_n_items(); i++) {
            const dispositivo = lista.get_item(i);
            const ruta = dispositivo.get_object_path();
            // GnomeBluetooth.Device · propiedades alias, paired, trusted y connected.
            if (!vigia.rutas.has(ruta)) {
                vigia.rutas.add(ruta);
                vigia.soltar.push(conectarSenales(dispositivo, {
                    'notify::alias': avisar,
                    'notify::paired': avisar,
                    'notify::trusted': avisar,
                    'notify::connected': avisar,
                }));
            }
            const nombre = dispositivo.alias || dispositivo.name;
            const emparejado = dispositivo.paired || dispositivo.trusted;
            // Los nuevos sin nombre (solo una dirección) no sirven de nada en la lista.
            if (!nombre || (!emparejado && !dispositivo.name))
                continue;
            dispositivos.push({
                ruta,
                nombre,
                icono: dispositivo.icon || null,
                conectado: dispositivo.connected,
                emparejado,
                bateria: dispositivo.battery_percentage > 0 ? Math.round(dispositivo.battery_percentage) : null,
            });
        }
        const peso = d => (d.conectado ? 2 : 0) + (d.emparejado ? 1 : 0);
        dispositivos.sort((a, b) => peso(b) - peso(a) || a.nombre.localeCompare(b.nombre));
        vigia.alCambiar(dispositivos);
    }

    // ───────────────────────── Wi-Fi ─────────────────────────

    async _iniciarRed() {
        try {
            this._red = await NM.Client.new_async(this._cancelable);
        } catch (error) {
            if (!error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                registrarAviso(`Controles: sin NetworkManager (${error.message}); no habrá Wi-Fi.`);
            this._red = null;
            return;
        }
        const avisar = protegido('controles: cambio de red', () => this._emitirWifi());
        // libnm · propiedades WirelessEnabled, PrimaryConnection y la lista de dispositivos.
        this._red.connectObject(
            'notify::wireless-enabled', avisar,
            'notify::wireless-hardware-enabled', avisar,
            'notify::primary-connection', avisar,
            'device-added', avisar,
            'device-removed', avisar, this);
        this._emitirWifi();
    }

    _emitirWifi() {
        const red = this._red;
        const hayWifi = Boolean(red?.get_devices().some(dispositivo => dispositivo.device_type === NM.DeviceType.WIFI));
        const conexion = red?.primary_connection;
        const conectadoPorWifi = conexion?.type === '802-11-wireless';
        this._emitir({
            wifi: hayWifi ? {
                activo: red.wireless_enabled && red.wireless_hardware_enabled,
                red: conectadoPorWifi ? conexion.id : null,
            } : null,
        });
    }

    // ───────────────────────── Bluetooth ─────────────────────────

    _iniciarBluetooth() {
        try {
            this._bluetooth = new GnomeBluetooth.Client();
        } catch (error) {
            registrarError('controles: abrir el bluetooth', error);
            return;
        }
        const avisar = protegido('controles: cambio de bluetooth', () => this._emitirBluetooth());
        // GnomeBluetooth · propiedades default-adapter y default-adapter-powered.
        this._bluetooth.connectObject(
            'notify::default-adapter', avisar,
            'notify::default-adapter-powered', avisar, this);

        // Servicio org.gnome.SettingsDaemon.Rfkill · interfaz org.gnome.SettingsDaemon.Rfkill
        ProxyRfkill(Gio.DBus.session, 'org.gnome.SettingsDaemon.Rfkill', '/org/gnome/SettingsDaemon/Rfkill',
            protegido('controles: rfkill listo', (proxy, error) => {
                if (error) {
                    if (!error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                        registrarAviso(`Controles: sin rfkill (${error.message}); no habrá interruptor de Bluetooth.`);
                    return;
                }
                this._rfkill = proxy;
                // Señal org.freedesktop.DBus.Properties.PropertiesChanged (g-properties-changed).
                this._idRfkill = proxy.connect('g-properties-changed', avisar);
                this._emitirBluetooth();
            }), this._cancelable);
        this._emitirBluetooth();
    }

    _emitirBluetooth() {
        const cliente = this._bluetooth;
        const disponible = Boolean(cliente?.default_adapter) && Boolean(this._rfkill?.BluetoothHasAirplaneMode) &&
            !this._rfkill?.BluetoothHardwareAirplaneMode;
        this._emitir({bluetooth: disponible ? {activo: Boolean(cliente.default_adapter_powered)} : null});
    }

    // ───────────────────────── Volumen ─────────────────────────

    _iniciarVolumen() {
        try {
            this._mezclador = getMixerControl();
        } catch (error) {
            registrarError('controles: abrir el mezclador de sonido', error);
            return;
        }
        // Gvc.MixerControl · señales default-sink-changed y state-changed.
        this._mezclador.connectObject(
            'default-sink-changed', protegido('controles: cambio de salida', () => this._tomarSalida()),
            'state-changed', protegido('controles: estado del sonido', () => this._tomarSalida()), this);
        this._tomarSalida();
    }

    _tomarSalida() {
        const salida = this._mezclador?.get_default_sink() ?? null;
        if (salida !== this._salida) {
            this._salida?.disconnectObject(this);
            this._salida = salida;
            const avisar = protegido('controles: cambio de volumen', () => this._emitirVolumen());
            // Gvc.MixerStream · propiedades volume e is-muted.
            this._salida?.connectObject('notify::volume', avisar, 'notify::is-muted', avisar, this);
        }
        this._emitirVolumen();
    }

    _emitirVolumen() {
        const salida = this._salida;
        if (!salida || !this._mezclador) {
            this._emitir({volumen: null});
            return;
        }
        const nivel = salida.is_muted ? 0 : salida.volume / this._mezclador.get_vol_max_norm();
        this._emitir({volumen: {nivel: Math.min(1, nivel), silenciado: salida.is_muted}});
    }

    // ───────────────────────── Brillo ─────────────────────────

    _iniciarBrillo() {
        const gestor = Main.brightnessManager;
        if (!gestor) {
            this._emitir({brillo: null});
            return;
        }
        // BrightnessManager · señal changed (aparece o desaparece una pantalla con brillo).
        gestor.connectObject('changed', protegido('controles: pantallas con brillo', () => this._tomarBrillo()), this);
        this._tomarBrillo();
    }

    _iniciarMonitoresExternos() {
        if (!this._monitoresDdc)
            return;
        // LayoutManager · señal monitors-changed: se conectó o se quitó un monitor.
        Main.layoutManager.connectObject('monitors-changed', protegido('controles: monitores cambiaron', () => {
            this._monitoresDdc?.olvidarDeteccion();
            this.refrescarMonitores().catch(error => registrarError('controles: brillo de los monitores', error));
        }), this);
        alCambiarAjuste(AJUSTES.BRILLO_MONITORES, protegido('controles: ajuste del brillo de los monitores', () => {
            this.refrescarMonitores().catch(error => registrarError('controles: brillo de los monitores', error));
        }), this);
    }

    /**
     * Los monitores que conoce GNOME, por conector ("HDMI-1"): nombre y si GNOME ya maneja su brillo.
     * @returns {Map<string, {nombre: string, brilloPropio: boolean, portatil: boolean}>}
     */
    _monitoresDeGnome() {
        const monitores = new Map();
        try {
            // Mutter · MonitorManager.get_logical_monitors → LogicalMonitor.get_monitors → Monitor.
            for (const logico of global.backend.get_monitor_manager().get_logical_monitors()) {
                for (const monitor of logico.get_monitors()) {
                    monitores.set(monitor.get_connector(), {
                        nombre: monitor.get_display_name(),
                        brilloPropio: Boolean(monitor.get_backlight()),
                        portatil: monitor.is_builtin(),
                    });
                }
            }
        } catch (error) {
            registrarDepuracion(`Controles: no se pudieron leer los monitores de GNOME (${error.message}).`);
        }
        return monitores;
    }

    _ponerExternas(externas) {
        this._externas = externas;
        if (externas.length !== this._cuentaExternas) {
            this._cuentaExternas = externas.length;
            registrarInfo(`Brillo: ${externas.length} monitor(es) externo(s) por DDC/CI.`);
        }
        this._emitirBrillo();
    }

    _tomarBrillo() {
        const escala = Main.brightnessManager?.globalScale ?? null;
        if (escala !== this._escalaBrillo) {
            this._escalaBrillo?.disconnectObject(this);
            this._escalaBrillo = escala;
            escala?.connectObject('notify::value', protegido('controles: cambio de brillo', () => this._emitirBrillo()), this);
        }
        this._emitirBrillo();
    }

    /** {brillo: {pantallas: [{id, nombre, nivel}]}|null}: la de GNOME primero y luego los externos. */
    _emitirBrillo() {
        const pantallas = [];
        if (this._escalaBrillo) {
            const portatil = [...this._monitoresDeGnome().values()].some(monitor => monitor.brilloPropio && monitor.portatil);
            pantallas.push({
                id: ID_PANTALLA_GNOME,
                nombre: portatil ? 'Pantalla del portátil' : 'Pantalla',
                nivel: this._escalaBrillo.value,
            });
        }
        pantallas.push(...this._externas);
        this._emitir({brillo: pantallas.length > 0 ? {pantallas} : null});
    }

    // ───────────────────────── Teclado ─────────────────────────

    _iniciarTeclado() {
        try {
            this._teclados = getInputSourceManager();
        } catch (error) {
            registrarError('controles: distribuciones de teclado', error);
            return;
        }
        const avisar = protegido('controles: cambio de teclado', () => this._emitirTeclado());
        // InputSourceManager · señales current-source-changed y sources-changed.
        this._teclados.connectObject('current-source-changed', avisar, 'sources-changed', avisar, this);
        this._emitirTeclado();
    }

    _emitirTeclado() {
        const fuentes = Object.values(this._teclados?.inputSources ?? {});
        const actual = this._teclados?.currentSource ?? null;
        this._emitir({teclado: actual ? {nombre: actual.shortName, varios: fuentes.length > 1} : null});
    }

    // ───────────────────────── Sistema ─────────────────────────

    _iniciarSistema() {
        this._sistema = SystemActions.getDefault();
        const avisar = protegido('controles: acciones del sistema', () => this._emitirSistema());
        // SystemActions · propiedades can-lock-screen, can-suspend, can-restart y can-power-off.
        this._sistema.connectObject(
            'notify::can-lock-screen', avisar,
            'notify::can-suspend', avisar,
            'notify::can-restart', avisar,
            'notify::can-power-off', avisar, this);
        this._emitirSistema();
    }

    _emitirSistema() {
        const sistema = this._sistema;
        this._emitir({
            sistema: {
                bloquear: Boolean(sistema?.can_lock_screen),
                suspender: Boolean(sistema?.can_suspend),
                reiniciar: Boolean(sistema?.can_restart),
                apagar: Boolean(sistema?.can_power_off),
            },
        });
    }

    // ───────────────────────── Común ─────────────────────────

    _emitir(parte) {
        try {
            this._alCambiar?.(parte);
        } catch (error) {
            registrarError('controles: avisar a la isla', error);
        }
    }
}
