// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * EnlaceWidgetMusica — Capa 3: el lado de la isla del widget de música (ventana aparte,
 * widget.html y nativo/src/widget_musica.rs).
 *
 *   actualizar(pista, activo) → con el ajuste encendido y música, muestra el widget (donde lo
 *       dejó el usuario) y le pasa la canción (`widget-musica-pista`); si no, lo esconde.
 *   Los botones del widget llegan con `widget-musica-accion` {accion, valor} → `alAccion(accion, valor)`.
 *   El widget abierto pide la letra con `widget-musica-pedir-letra` {id, pista}: la busca la
 *       isla (`obtenerLetras`, que respeta el ajuste y recuerda las ya buscadas) y contesta con
 *       `widget-musica-letra` {id, letra}.
 *
 * Los audios de un chat (notas de voz) no van al widget: solo la música.
 */

import {emitir, escuchar, invocar} from './puente.js';
import {AJUSTES, ajuste} from '../logica/ajustes.js';
import {protegido} from '../nucleo/registro.js';

export class EnlaceWidgetMusica {
    /**
     * @param {(accion: string, valor: *) => void} alAccion - 'alternar', 'anterior', 'siguiente',
     *   'irAPosicion' (ms), 'mostrarReproductor' o 'elegirFuente' (id).
     * @param {(pista: object) => Promise<object|null>} [obtenerLetras] - La letra de una canción.
     */
    constructor(alAccion, obtenerLetras = () => Promise.resolve(null)) {
        this._alAccion = alAccion;
        this._obtenerLetras = obtenerLetras;
        this._limpiezas = [];
        this._visible = false;
        this._pista = null;
    }

    async iniciar() {
        this._limpiezas.push(await escuchar('widget-musica-accion', protegido('widget → isla', datos => this._alAccion?.(datos?.accion, datos?.valor))));
        this._limpiezas.push(await escuchar('widget-musica-pedir-letra', protegido('widget pide letra', datos => this._contestarLetra(datos))));
        this._limpiezas.push(await escuchar('widget-musica-listo', protegido('widget listo', () => this._enviar())));
    }

    destruir() {
        this._limpiezas.forEach(limpiar => limpiar?.());
        this._limpiezas = [];
        this._alAccion = null;
        this._ocultar();
    }

    /**
     * @param {object|null} pista
     * @param {boolean} activo - El ajuste "Widget de música".
     */
    actualizar(pista, activo) {
        this._pista = pista;
        if (!activo || !pista) {
            this._ocultar();
            return;
        }
        if (!this._visible) {
            this._visible = true;
            const [x, y] = ajuste(AJUSTES.WIDGET_MUSICA_POSICION) ?? [];
            invocar('widget_musica_mostrar', Number.isInteger(x) && Number.isInteger(y) ? {x, y} : {});
        }
        this._enviar();
    }

    _contestarLetra({id, pista} = {}) {
        if (!this._visible || !pista)
            return;
        this._obtenerLetras(pista)
            .catch(() => null)
            .then(protegido('widget: enviar letra', letra => emitir('widget-musica-letra', {id, letra: letra ?? null})));
    }

    _enviar() {
        if (this._visible)
            emitir('widget-musica-pista', this._pista);
    }

    _ocultar() {
        if (!this._visible)
            return;
        this._visible = false;
        invocar('widget_musica_ocultar');
    }
}
