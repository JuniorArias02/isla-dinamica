// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * AlertaBluetooth — audífonos conectados o desconectados, con su batería.
 * datos: {titulo, detalle, conectado, bateria: number|null, modelo, airpods}
 *
 * Como en Ubuntu: si se sabe el modelo, su icono y su nombre ("AirPods 3 · Conectados");
 * con la batería de cada pieza (anuncio BLE de los AirPods), anillos de izquierdo, derecho
 * y estuche en vez del anillo general.
 */

import {crear, mostrar, ponerTexto} from '../dom.js';
import {cambiarIcono, icono, iconoDeAudifonos} from '../iconos.js';
import {AnilloProgreso} from '../componentes/anilloProgreso.js';
import {BateriasAirPods, tieneBateriasDetalladas} from '../componentes/bateriasAirpods.js';
import {modeloVisible} from '../../nucleo/dominio/airpods.js';

export class AlertaBluetooth {
    constructor() {
        this._titulo = crear('span', 'isla-alerta-titulo');
        this._detalle = crear('span', 'isla-alerta-detalle');
        this._icono = icono(iconoDeAudifonos(null), 'isla-alerta-icono');
        this._anillo = new AnilloProgreso('isla-anillo-alerta', crear('span', 'isla-anillo-texto'));
        this._textoAnillo = this._anillo.elemento.querySelector('.isla-anillo-texto');
        this._baterias = new BateriasAirPods({compacto: true});
        this.elemento = crear('div', 'isla-alerta isla-alerta-bluetooth', [
            crear('div', 'isla-alerta-circulo', [this._icono]),
            crear('div', 'isla-alerta-textos', [this._titulo, this._detalle]),
            this._anillo.elemento,
            this._baterias.elemento,
        ]);
        this._bateria = null;
        this._conDetalle = false;
    }

    /** @param {object} datos */
    actualizar(datos) {
        ponerTexto(this._titulo, datos.titulo);
        const modelo = modeloVisible(datos.titulo, datos.modelo ?? null);
        ponerTexto(this._detalle, modelo ? `${modelo} · ${datos.detalle}` : datos.detalle);
        cambiarIcono(this._icono, iconoDeAudifonos(datos.modelo ?? null));
        this.elemento.classList.toggle('isla-desconectado', !datos.conectado);

        const detalle = datos.conectado && tieneBateriasDetalladas(datos.airpods);
        mostrar(this._baterias.elemento, detalle);
        this._baterias.actualizar(datos.airpods ?? null);
        // Los datos de las piezas llegan un instante después de conectar: entran animados.
        if (detalle && !this._conDetalle)
            this._baterias.animarEntrada();
        this._conDetalle = detalle;

        const conBateria = !detalle && datos.conectado && Number.isFinite(datos.bateria);
        mostrar(this._anillo.elemento, conBateria);
        this._bateria = conBateria ? datos.bateria : null;
        if (conBateria) {
            ponerTexto(this._textoAnillo, `${datos.bateria}`);
            this._anillo.establecer(datos.bateria / 100);
        }
    }

    animarEntrada() {
        if (this._conDetalle)
            this._baterias.animarEntrada();
        else if (this._bateria !== null)
            this._anillo.establecer(this._bateria / 100, {desdeCero: true});
    }
}
