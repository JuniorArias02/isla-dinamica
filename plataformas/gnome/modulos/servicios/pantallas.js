// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitorPantallas — Capa 3 (servicio). Las pantallas conectadas y cómo se usan.
 *
 *   Meta.MonitorManager · señal monitors-changed; get_monitors (cada pantalla: conector,
 *   nombre, si es la del portátil); get_switch_config / can_switch_config / switch_config
 *   (los modos de Super + P: duplicar, extender, solo externa, solo integrada).
 *
 * Entrega {pantallas, modo, puedeCambiar}; el controlador decide qué avisar
 * (nucleo/dominio/pantallas.js). Los nombres de las pantallas nunca van al registro.
 */

import Meta from 'gi://Meta';

import {registrarInfo, registrarDepuracion, protegido} from '../registro.js';
import {MODOS_PANTALLA} from '../../nucleo/dominio/pantallas.js';

const MODO_DE_GNOME = new Map([
    [Meta.MonitorSwitchConfigType.ALL_LINEAR, MODOS_PANTALLA.EXTENDER],
    [Meta.MonitorSwitchConfigType.ALL_MIRROR, MODOS_PANTALLA.DUPLICAR],
    [Meta.MonitorSwitchConfigType.EXTERNAL, MODOS_PANTALLA.SOLO_EXTERNA],
    [Meta.MonitorSwitchConfigType.BUILTIN, MODOS_PANTALLA.SOLO_INTEGRADA],
]);

export class MonitorPantallas {
    /**
     * @param {(estado: {pantallas: object[], modo: string|null, puedeCambiar: boolean}) => void} alCambiar
     */
    constructor(alCambiar) {
        this._alCambiar = alCambiar;
        this._gestor = null;
    }

    iniciar() {
        this._gestor = global.backend.get_monitor_manager();
        // Meta.MonitorManager · señal monitors-changed (se conectó o quitó una, o cambió el modo).
        this._gestor.connectObject('monitors-changed', protegido('pantallas: cambio', () => this._leer()), this);
        this._leer();
        registrarInfo('Pantallas listas.');
    }

    destruir() {
        this._gestor?.disconnectObject(this);
        this._gestor = null;
    }

    /**
     * Extender o duplicar (como Super + P).
     * @param {string} modo - MODOS_PANTALLA.EXTENDER o DUPLICAR.
     */
    cambiarModo(modo) {
        const tipo = [...MODO_DE_GNOME].find(([, nuestro]) => nuestro === modo)?.[0];
        if (tipo === undefined || !this._gestor?.can_switch_config())
            return;
        registrarDepuracion(`Pantallas: modo ${modo}.`);
        // Meta.MonitorManager · switch_config.
        this._gestor.switch_config(tipo);
    }

    _leer() {
        const gestor = this._gestor;
        if (!gestor)
            return;
        // Meta.MonitorManager · get_monitors: las conectadas (también las apagadas).
        const monitores = gestor.get_monitors?.() ??
            gestor.get_logical_monitors().flatMap(logico => logico.get_monitors());
        const pantallas = monitores.map(monitor => ({
            id: monitor.get_connector(),
            nombre: monitor.get_display_name() ?? '',
            integrada: monitor.is_builtin(),
        }));
        this._alCambiar({
            pantallas,
            modo: MODO_DE_GNOME.get(gestor.get_switch_config()) ?? null,
            puedeCambiar: gestor.can_switch_config(),
        });
    }
}
