// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * ReceptorArchivos (capa 3: servicios) — la bandeja de archivos: lo que se arrastra y suelta
 * sobre la isla. La ventana de la isla deja pasar el puntero salvo encima de la isla
 * (nativo/src/ventana.rs), así que Tauri solo avisa de un arrastre cuando pasa por la isla:
 *   tauri://drag-enter  (con rutas: hay archivos encima)
 *   tauri://drag-over   (el puntero se mueve encima: para marcar el destino bajo él)
 *   tauri://drag-leave  (se fueron)
 *   tauri://drag-drop   (se soltaron: sus rutas y dónde)
 * Las posiciones de Windows llegan en píxeles físicos de la ventana: se pasan a px CSS.
 *
 * Lo mismo llega también por `archivos-arrastre` {tipo: entrar|mover|salir|soltar, rutas, x, y}:
 * el receptor propio de la isla (nativo/src/servicios/receptor_archivos.rs), por si el de
 * Tauri no recibe. Windows entrega cada arrastre a un solo receptor, así que no se repite.
 * Al soltar se pide el nombre y la miniatura de cada uno (comando `bandeja_archivos_describir`).
 * Los nombres y rutas nunca van al registro.
 */

import {escuchar, invocar} from './puente.js';
import {BANDEJA} from '../logica/constantes.js';
import {protegido, registrarInfo} from '../nucleo/registro.js';

export class ReceptorArchivos {
    /**
     * @param {object} opciones
     * @param {() => boolean} opciones.activo - Si el usuario quiere la bandeja.
     * @param {(encima: boolean) => void} opciones.alCambiar - Hay (o ya no hay) archivos encima.
     * @param {(archivos: object[]) => void} opciones.alSoltar - [{ruta, nombre, carpeta, icono}].
     * @param {(rutas: string[]) => void} [opciones.alEntrar] - Llegaron archivos encima (sus rutas).
     * @param {(x: number, y: number) => void} [opciones.alMover] - El puntero sobre la isla (px CSS).
     * @param {(x: number, y: number) => void} [opciones.alSoltarEn] - Dónde se soltó, al momento
     *   (antes de describir los archivos).
     */
    constructor({activo, alCambiar, alSoltar, alEntrar = () => {}, alMover = () => {}, alSoltarEn = () => {}}) {
        this._alEntrar = alEntrar;
        this._activo = activo;
        this._alCambiar = alCambiar;
        this._alSoltar = alSoltar;
        this._alMover = alMover;
        this._alSoltarEn = alSoltarEn;
        this._encima = false;
        this._sacando = false;
        this._dejarDeEscuchar = [];
    }

    async iniciar() {
        this._dejarDeEscuchar = await Promise.all([
            escuchar('tauri://drag-enter', protegido('bandeja: archivos encima', datos => {
                registrarInfo('Bandeja: Tauri avisa de archivos encima.');
                this._entrar(datos?.paths);
            })),
            escuchar('tauri://drag-over', protegido('bandeja: archivos se mueven', datos => this._mover(datos?.position))),
            escuchar('tauri://drag-leave', protegido('bandeja: archivos fuera', () => this._cambiar(false))),
            escuchar('tauri://drag-drop', protegido('bandeja: archivos soltados', datos => this._soltar(datos?.paths, datos?.position))),
            escuchar('archivos-arrastre', protegido('bandeja: arrastre (receptor propio)', datos => {
                const posicion = {x: datos?.x, y: datos?.y};
                if (datos?.tipo === 'entrar')
                    this._entrar(datos.rutas);
                else if (datos?.tipo === 'mover')
                    this._mover(posicion);
                else if (datos?.tipo === 'salir')
                    this._cambiar(false);
                else if (datos?.tipo === 'soltar')
                    this._soltar(datos.rutas, posicion);
            })),
        ]);
    }

    /**
     * Nombre, si es carpeta y miniatura de unos archivos (sin abrirlos).
     * @param {string[]} rutas
     * @returns {Promise<object[]>} [{ruta, nombre, carpeta, icono}]
     */
    async describir(rutas) {
        const archivos = await invocar('bandeja_archivos_describir', {rutas});
        return Array.isArray(archivos) ? archivos : [];
    }

    /**
     * Abre la carpeta del archivo, con él seleccionado.
     * @param {string} ruta
     */
    mostrarEnCarpeta(ruta) {
        invocar('bandeja_archivos_mostrar', {ruta});
    }

    /**
     * Saca archivos arrastrándolos hasta otra app (con el botón aún apretado).
     * @param {string[]} rutas
     * @returns {Promise<boolean>} true si otra app los recibió.
     */
    async sacar(rutas) {
        if (this._sacando)
            return false;
        this._sacando = true;
        try {
            return Boolean(await invocar('bandeja_archivos_sacar', {rutas}));
        } finally {
            this._sacando = false;
            this._cambiar(false);
        }
    }

    destruir() {
        this._dejarDeEscuchar.forEach(dejar => dejar?.());
        this._dejarDeEscuchar = [];
        this._alCambiar = null;
        this._alSoltar = null;
        this._alEntrar = null;
        this._alMover = null;
        this._alSoltarEn = null;
    }

    _entrar(rutas) {
        // Lo que se saca de la bandeja pasa por encima de la isla: no cuenta.
        if (!this._activo()) {
            registrarInfo('Bandeja: archivos encima, pero la bandeja está apagada en Ajustes.');
            return;
        }
        if (this._sacando || !(rutas?.length > 0))
            return;
        if (!this._encima)
            this._alEntrar?.(rutas);
        this._cambiar(true);
    }

    _mover(posicion) {
        const punto = this._enCss(posicion);
        if (this._encima && punto)
            this._alMover?.(punto.x, punto.y);
    }

    _soltar(rutas, posicion) {
        if (this._sacando)
            return;
        const punto = this._enCss(posicion);
        if (this._encima && punto)
            this._alSoltarEn?.(punto.x, punto.y);
        this._alSoltarRutas(rutas ?? []);
    }

    /** @returns {{x: number, y: number}|null} Una posición de Windows (px físicos) en px CSS. */
    _enCss(posicion) {
        const escala = globalThis.devicePixelRatio || 1;
        const x = Number(posicion?.x) / escala;
        const y = Number(posicion?.y) / escala;
        return Number.isFinite(x) && Number.isFinite(y) ? {x, y} : null;
    }

    _cambiar(encima) {
        if (encima === this._encima)
            return;
        this._encima = encima;
        this._alCambiar?.(encima);
    }

    async _alSoltarRutas(rutas) {
        this._encima = false;
        if (!this._activo() || rutas.length === 0) {
            this._alCambiar?.(false);
            return;
        }
        const archivos = await this.describir(rutas.slice(0, BANDEJA.MAXIMO_ARCHIVOS));
        if (archivos.length > 0)
            this._alSoltar?.(archivos);
        else
            this._alCambiar?.(false);
    }
}
