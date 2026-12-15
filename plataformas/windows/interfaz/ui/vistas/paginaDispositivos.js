// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaDispositivos — los audífonos conectados (como en Ubuntu):
 *
 *   Dispositivos
 *   ╭ (🎧)  AirPods de Ana                    ╮
 *   │       AirPods Pro 2 · Conectados        │
 *   │     (80)     (70)      (50)             │
 *   ╰     Izq.     Der.    Estuche            ╯
 *
 * Audífonos normales: icono y nombre. AirPods y Beats: además, su modelo y la batería de
 * cada pieza (del anuncio BLE que mandan). En Windows no se puede cambiar el modo de ruido
 * (hace falta el canal de los AirPods, que Windows no abre sin un controlador).
 */

import {crear, mostrar, ponerTexto} from '../dom.js';
import {cambiarIcono, icono, iconoDeAudifonos} from '../iconos.js';
import {AnilloProgreso} from '../componentes/anilloProgreso.js';
import {BateriasAirPods, tieneBateriasDetalladas} from '../componentes/bateriasAirpods.js';
import {modeloVisible} from '../../nucleo/dominio/airpods.js';

/** La tarjeta de unos audífonos. */
class Fila {
    constructor() {
        this._icono = icono(iconoDeAudifonos(null), 'isla-dispositivo-icono');
        this._nombre = crear('span', 'isla-dispositivo-nombre');
        this._estado = crear('span', 'isla-dispositivo-estado');
        this._texto = crear('span', 'isla-anillo-texto');
        this._general = new AnilloProgreso('isla-anillo-dispositivo', this._texto);
        this._baterias = new BateriasAirPods();
        this.elemento = crear('div', 'isla-tarjeta isla-fila-dispositivo', [
            crear('div', 'isla-dispositivo-cabecera', [
                crear('div', 'isla-dispositivo-icono-caja', [this._icono]),
                crear('div', 'isla-dispositivo-textos', [this._nombre, this._estado]),
                this._general.elemento,
            ]),
            this._baterias.elemento,
        ]);
    }

    /** @param {object} dispositivo - {ruta, nombre, bateria, airpods, modelo} */
    actualizar(dispositivo) {
        const modelo = dispositivo.modelo ?? null;
        ponerTexto(this._nombre, dispositivo.nombre);
        const textoModelo = modeloVisible(dispositivo.nombre, modelo);
        ponerTexto(this._estado, textoModelo ? `${textoModelo} · Conectados` : 'Conectados');
        cambiarIcono(this._icono, iconoDeAudifonos(modelo));

        const detalle = tieneBateriasDetalladas(dispositivo.airpods);
        mostrar(this._baterias.elemento, detalle);
        this._baterias.actualizar(dispositivo.airpods ?? null);
        const general = !detalle && Number.isFinite(dispositivo.bateria);
        mostrar(this._general.elemento, general);
        if (general) {
            ponerTexto(this._texto, String(dispositivo.bateria));
            this._general.establecer(dispositivo.bateria / 100);
        }
    }

    animarEntrada() {
        this._baterias.animarEntrada();
    }
}

export class PaginaDispositivos {
    constructor() {
        this._lista = crear('div', 'isla-lista-dispositivos');
        this.elemento = crear('div', 'isla-pagina isla-pagina-dispositivos', [
            crear('span', 'isla-pagina-titulo', ['Dispositivos']),
            this._lista,
        ]);
        /** @type {Map<string, Fila>} */
        this._filas = new Map();
    }

    /** @param {object} vista */
    actualizar(vista) {
        const dispositivos = vista.dispositivos ?? [];
        const rutas = new Set(dispositivos.map(d => d.ruta));
        for (const [ruta, fila] of this._filas) {
            if (!rutas.has(ruta)) {
                fila.elemento.remove();
                this._filas.delete(ruta);
            }
        }
        for (const dispositivo of dispositivos) {
            let fila = this._filas.get(dispositivo.ruta);
            if (!fila) {
                fila = new Fila();
                this._filas.set(dispositivo.ruta, fila);
                this._lista.append(fila.elemento);
            }
            fila.actualizar(dispositivo);
        }
    }

    /** @param {boolean} visible - Al verse, los anillos se llenan. */
    establecerVisible(visible) {
        if (visible)
            this._filas.forEach(fila => fila.animarEntrada());
    }
}
