// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * CanalWidgetMusica — Capa 3: el lado del widget de música (widget.html) de su conversación
 * con la isla (la otra punta es servicios/enlaceWidgetMusica.js).
 *
 *   alPista(cb)            ← `widget-musica-pista`: la canción que suena.
 *   accion(nombre, valor)  → `widget-musica-accion` {accion, valor}: alternar, anterior,
 *                            siguiente, irAPosicion, mostrarReproductor, elegirFuente.
 *   obtenerLetras(pista)   → `widget-musica-pedir-letra` {id, pista} y espera
 *                            `widget-musica-letra` {id, letra}. La letra la busca la isla (la
 *                            misma que ya pudo pedir para su página Música): el widget no sale
 *                            a internet por su cuenta.
 *   listo()                → `widget-musica-listo`: la isla responde con la canción de ahora.
 */

import {emitir, escuchar} from './puente.js';
import {protegido} from '../nucleo/registro.js';
import {WIDGET_MUSICA} from '../logica/constantes.js';

export class CanalWidgetMusica {
    constructor() {
        this._limpiezas = [];
        this._siguienteId = 1;
        /** @type {Map<number, {resolver: Function, idEspera: number}>} Letras pedidas sin respuesta. */
        this._pedidas = new Map();
    }

    /** @param {(pista: object|null) => void} alPista */
    async iniciar(alPista) {
        this._limpiezas.push(await escuchar('widget-musica-pista', protegido('widget: pista', pista => alPista(pista ?? null))));
        this._limpiezas.push(await escuchar('widget-musica-letra', protegido('widget: letra', datos => this._alLetra(datos))));
    }

    destruir() {
        this._limpiezas.forEach(limpiar => limpiar?.());
        this._limpiezas = [];
        for (const id of [...this._pedidas.keys()])
            this._resolver(id, null);
    }

    listo() {
        return emitir('widget-musica-listo', null);
    }

    /**
     * @param {string} nombre
     * @param {*} [valor] - La posición (irAPosicion) o el reproductor (elegirFuente).
     */
    accion(nombre, valor = null) {
        emitir('widget-musica-accion', {accion: nombre, valor});
    }

    /**
     * @param {object} pista
     * @returns {Promise<object|null>} La letra, o null si no hay (o la isla no contesta).
     */
    obtenerLetras(pista) {
        const id = this._siguienteId++;
        return new Promise(resolver => {
            // Si la isla no contesta (por ejemplo, se cerró), no se espera para siempre.
            const idEspera = setTimeout(protegido('widget: letra sin respuesta', () => this._resolver(id, null)),
                WIDGET_MUSICA.ESPERA_LETRA_MS);
            this._pedidas.set(id, {resolver, idEspera});
            emitir('widget-musica-pedir-letra', {id, pista});
        });
    }

    _alLetra(datos) {
        if (this._pedidas.has(datos?.id))
            this._resolver(datos.id, datos.letra ?? null);
    }

    _resolver(id, letra) {
        const pedida = this._pedidas.get(id);
        if (!pedida)
            return;
        this._pedidas.delete(id);
        clearTimeout(pedida.idEspera);
        pedida.resolver(letra);
    }
}
