// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitorRed — Capa 3 (servicio). ¿Hay internet? ¿Hay una VPN conectada?
 *
 *   NetworkManager (libnm) · NM.Client: propiedades state, primary-connection,
 *   networking-enabled, wireless-enabled y señales active-connection-added / removed; de cada
 *   VPN, su propiedad state (para saber cuándo termina de conectarse).
 *
 * Entrega un EstadoRed (nucleo/dominio/red.js) cada vez que cambia; el controlador decide qué
 * avisar. "propio" = sin internet porque el usuario lo quiso (Wi-Fi apagado, modo avión,
 * suspendido, o desconectó la red él mismo). Los nombres de las redes nunca van al registro.
 */

import Gio from 'gi://Gio';
import NM from 'gi://NM';

import {registrarInfo, registrarDepuracion, protegido} from '../registro.js';

Gio._promisify(NM.Client, 'new_async');

const TIPO_WIFI = '802-11-wireless';
const TIPO_CABLE = '802-3-ethernet';
const TIPO_WIREGUARD = 'wireguard';

/** @param {NM.ActiveConnection} conexion */
function esVpn(conexion) {
    return conexion.get_vpn() || conexion.get_connection_type() === TIPO_WIREGUARD;
}

export class MonitorRed {
    /**
     * @param {(estado: import('../../nucleo/dominio/red.js').EstadoRed) => void} alCambiar
     */
    constructor(alCambiar) {
        this._alCambiar = alCambiar;
        this._cliente = null;
        this._cancelable = new Gio.Cancellable();
        /** VPN que se están conectando (se mira su estado). */
        this._vpnsVigiladas = new Set();
        /** El dispositivo por el que llegaba internet (para saber si el usuario lo desconectó). */
        this._dispositivo = null;
        this._clave = '';
    }

    async iniciar() {
        try {
            this._cliente = await NM.Client.new_async(this._cancelable);
        } catch (error) {
            if (!error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                registrarDepuracion(`Red: NetworkManager no está (código ${error.code}).`);
            return;
        }
        const leer = protegido('red: cambio', () => this._leer());
        // NM.Client · propiedades y señales de NetworkManager.
        this._cliente.connectObject(
            'notify::state', leer,
            'notify::primary-connection', leer,
            'notify::networking-enabled', leer,
            'notify::wireless-enabled', leer,
            'active-connection-added', leer,
            'active-connection-removed', leer,
            this);
        this._leer();
        registrarInfo('Red lista.');
    }

    destruir() {
        this._cancelable.cancel();
        this._cliente?.disconnectObject(this);
        for (const conexion of this._vpnsVigiladas)
            conexion.disconnectObject(this);
        this._vpnsVigiladas.clear();
        this._cliente = null;
        this._dispositivo = null;
    }

    _leer() {
        const cliente = this._cliente;
        if (!cliente)
            return;
        const estadoNm = cliente.get_state();
        const enLinea = estadoNm === NM.State.CONNECTED_GLOBAL;
        const activas = cliente.get_active_connections() ?? [];

        // La red por la que llega internet (no la VPN, que va por encima).
        const principal = activas.find(conexion => !esVpn(conexion) && (conexion.get_default() || conexion.get_default6())) ??
            activas.find(conexion => !esVpn(conexion));
        const tipoConexion = principal?.get_connection_type();
        const tipo = tipoConexion === TIPO_WIFI ? 'wifi' : tipoConexion === TIPO_CABLE ? 'cable' : null;
        if (enLinea)
            this._dispositivo = principal?.get_devices()?.[0] ?? this._dispositivo;

        // NM.Device · get_state_reason: "lo pidió el usuario" (desconectó la red él mismo).
        const desconectoElUsuario = !enLinea &&
            this._dispositivo?.get_state_reason?.() === NM.DeviceStateReason.USER_REQUESTED;
        const propio = estadoNm === NM.State.ASLEEP || !cliente.networking_enabled ||
            (!cliente.wireless_enabled && tipo !== 'cable') || desconectoElUsuario;

        // La VPN cuenta cuando termina de conectarse; mientras tanto se vigila su estado.
        let vpn = null;
        for (const conexion of activas.filter(esVpn)) {
            if (conexion.get_state() === NM.ActiveConnectionState.ACTIVATED)
                vpn ??= conexion.get_id();
            else
                this._vigilarVpn(conexion);
        }

        const estado = {enLinea, propio, tipo, red: principal?.get_id() ?? null, vpn};
        const clave = JSON.stringify(estado);
        if (clave === this._clave)
            return;
        this._clave = clave;
        registrarDepuracion(`Red: ${enLinea ? 'con' : 'sin'} internet${propio ? ' (a propósito)' : ''}, VPN ${vpn ? 'sí' : 'no'}.`);
        this._alCambiar(estado);
    }

    /** @param {NM.ActiveConnection} conexion */
    _vigilarVpn(conexion) {
        if (this._vpnsVigiladas.has(conexion))
            return;
        this._vpnsVigiladas.add(conexion);
        // NM.ActiveConnection · propiedad state (activando → activada / desactivada).
        conexion.connectObject('notify::state', protegido('red: estado de la VPN', () => {
            const estado = conexion.get_state();
            if (estado === NM.ActiveConnectionState.ACTIVATED || estado === NM.ActiveConnectionState.DEACTIVATED) {
                conexion.disconnectObject(this);
                this._vpnsVigiladas.delete(conexion);
            }
            this._leer();
        }), this);
    }
}
