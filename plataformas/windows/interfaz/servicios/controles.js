// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * ServicioControles — Capa 3: el centro de control (nativo/src/servicios/controles.rs).
 *
 * Entrega a `alCambiar` las partes de `Vista.controles` que cambian: {wifi, bluetooth,
 * sistema} (evento `controles`), {volumen} (evento `volumen`), {bateria} (de Energía, lo pasa
 * principal.js) y {brillo: {pantallas: [{id, nombre, nivel}]}}. Sin sondeo: Windows avisa.
 * El brillo no tiene aviso (y por DDC/CI es lento): se lee solo al abrir la página de
 * controles (`refrescar`). Hay una barra por pantalla: la del portátil y cada monitor con DDC/CI.
 *
 * Las listas de redes, de Bluetooth y del sonido de cada app solo se vigilan mientras se ven. Windows no deja
 * conectar unos audífonos desde otra app: tocar un dispositivo abre los ajustes de Bluetooth.
 *
 * Privacidad: no se registran nombres de redes ni de dispositivos.
 */

import {escuchar, invocar} from './puente.js';
import {protegido} from '../nucleo/registro.js';

export class ServicioControles {
    /** @param {Function} alCambiar - Recibe una parte de Vista.controles. */
    constructor(alCambiar) {
        this._alCambiar = alCambiar;
        this._limpiezas = [];
        this._alCambiarRedes = null;
        this._alCambiarDispositivos = null;
        this._alCambiarApps = null;
        /** Volumen o brillo a poner cuando termine el anterior (al arrastrar no se apilan). */
        this._pendientes = new Map();
        this._enCurso = new Set();
        /** Las pantallas con brillo de la última lectura (para mover una sin esperar a Windows). */
        this._pantallas = [];
    }

    async iniciar() {
        this._limpiezas.push(await escuchar('controles', protegido('controles: evento', datos => this._recibir(datos))));
        this._limpiezas.push(await escuchar('volumen', protegido('controles: volumen', datos => this._alCambiar({
            volumen: {nivel: Number(datos?.nivel) || 0, silenciado: Boolean(datos?.silenciado)},
        }))));
        this._limpiezas.push(await escuchar('controles-redes', protegido('controles: redes', datos => this._alCambiarRedes?.(datos))));
        this._limpiezas.push(await escuchar('controles-dispositivos',
            protegido('controles: dispositivos', lista => this._alCambiarDispositivos?.(lista ?? []))));
        this._limpiezas.push(await escuchar('volumen-apps', protegido('controles: apps que suenan', lista => this._alCambiarApps?.(lista ?? []))));
        await this.refrescar();
    }

    destruir() {
        this.dejarDeVigilarRedes();
        this.dejarDeVigilarDispositivos();
        this.dejarDeVigilarApps();
        this._limpiezas.forEach(limpiar => limpiar?.());
        this._limpiezas = [];
    }

    /** Vuelve a leer todo (al abrir la página: el brillo no avisa sus cambios). */
    async refrescar() {
        this._recibir(await invocar('controles_estado'));
    }

    _recibir(datos) {
        if (!datos)
            return;
        const parte = {};
        for (const clave of ['wifi', 'bluetooth', 'brillo', 'sistema', 'volumen']) {
            if (clave in datos)
                parte[clave] = datos[clave];
        }
        if ('brillo' in datos)
            this._pantallas = datos.brillo?.pantallas ?? [];
        this._alCambiar(parte);
    }

    alternarWifi() {
        invocar('controles_accion', {accion: 'alternar-wifi'});
    }

    alternarBluetooth() {
        invocar('controles_accion', {accion: 'alternar-bluetooth'});
    }

    /** @param {number} nivel - 0–1. */
    establecerVolumen(nivel) {
        this._poner('volumen', {accion: 'volumen', valor: nivel});
    }

    alternarSilencio() {
        invocar('controles_accion', {accion: 'silenciar'});
    }

    /**
     * Windows no avisa: la isla lo pone ya.
     * @param {string} id - De `pantallas` ("interna" o el de un monitor).
     * @param {number} nivel - 0–1.
     */
    establecerBrillo(id, nivel) {
        this._pantallas = this._pantallas.map(pantalla => (pantalla.id === id ? {...pantalla, nivel} : pantalla));
        this._alCambiar({brillo: {pantallas: this._pantallas}});
        this._poner(`brillo:${id}`, {accion: 'brillo', valor: nivel, destino: id});
    }

    bloquear() {
        invocar('controles_accion', {accion: 'bloquear'});
    }

    suspender() {
        invocar('controles_accion', {accion: 'suspender'});
    }

    /** El cuadro "Apagar Windows" (ahí se elige apagar o reiniciar). */
    apagar() {
        invocar('controles_accion', {accion: 'apagar'});
    }

    abrirConfiguracion() {
        invocar('controles_accion', {accion: 'abrir', destino: 'configuracion'});
    }

    abrirAjustesWifi() {
        invocar('controles_accion', {accion: 'abrir', destino: 'wifi'});
    }

    abrirAjustesBluetooth() {
        invocar('controles_accion', {accion: 'abrir', destino: 'bluetooth'});
    }

    /** @param {Function} alCambiar - Recibe {redes: [...], bloqueado}. */
    vigilarRedes(alCambiar) {
        this._alCambiarRedes = alCambiar;
        invocar('controles_vigilar', {lista: 'redes', activa: true});
    }

    dejarDeVigilarRedes() {
        if (!this._alCambiarRedes)
            return;
        this._alCambiarRedes = null;
        invocar('controles_vigilar', {lista: 'redes', activa: false});
    }

    /** @param {string} nombre - Guardada: se conecta; nueva: Windows pide la contraseña. */
    conectarRed(nombre) {
        invocar('controles_conectar_red', {nombre});
    }

    /** @param {Function} alCambiar - Recibe [{ruta, nombre, conectado, emparejado}]. */
    vigilarDispositivos(alCambiar) {
        this._alCambiarDispositivos = alCambiar;
        invocar('controles_vigilar', {lista: 'dispositivos', activa: true});
    }

    dejarDeVigilarDispositivos() {
        if (!this._alCambiarDispositivos)
            return;
        this._alCambiarDispositivos = null;
        invocar('controles_vigilar', {lista: 'dispositivos', activa: false});
    }

    /** @param {Function} alCambiar - Recibe [{id, nombre, icono, nivel, silenciado}] (las apps que suenan). */
    vigilarApps(alCambiar) {
        this._alCambiarApps = alCambiar;
        invocar('controles_vigilar', {lista: 'apps', activa: true});
    }

    dejarDeVigilarApps() {
        if (!this._alCambiarApps)
            return;
        this._alCambiarApps = null;
        invocar('controles_vigilar', {lista: 'apps', activa: false});
    }

    /**
     * @param {number} id - El proceso de la app.
     * @param {number} nivel - 0–1. En 0 se silencia.
     */
    establecerVolumenApp(id, nivel) {
        this._poner(`app:${id}`, {id, nivel}, 'volumen_app_establecer');
    }

    /** @param {number} id */
    alternarSilencioApp(id) {
        invocar('volumen_app_silenciar', {id});
    }

    abrirAjustesSonido() {
        invocar('controles_accion', {accion: 'abrir', destino: 'sonido'});
    }

    /** Windows no deja conectar audífonos desde otra app: se abren sus ajustes. */
    alternarDispositivo() {
        this.abrirAjustesBluetooth();
    }

    /**
     * Manda un nivel; si ya hay uno en camino para lo mismo (`clave`: el volumen o el brillo
     * de una pantalla), solo el último que llegue después.
     * @param {string} clave
     * @param {object} argumentos - Los del comando (los de `controles_accion`: {accion, valor, destino}).
     * @param {string} [comando]
     */
    async _poner(clave, argumentos, comando = 'controles_accion') {
        if (this._enCurso.has(clave)) {
            this._pendientes.set(clave, {argumentos, comando});
            return;
        }
        this._enCurso.add(clave);
        try {
            await invocar(comando, argumentos);
        } finally {
            this._enCurso.delete(clave);
            if (this._pendientes.has(clave)) {
                const siguiente = this._pendientes.get(clave);
                this._pendientes.delete(clave);
                this._poner(clave, siguiente.argumentos, siguiente.comando);
            }
        }
    }
}
