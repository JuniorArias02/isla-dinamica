// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * AlertaAviso — aviso sencillo del equipo: un círculo de color con su icono, título, detalle y,
 * si hace falta, botones (el activo, marcado). La usan la memoria USB, internet / VPN, la
 * impresora, las pantallas, "Va a llover" y el descanso de la vista (como en Ubuntu):
 *
 *   (usb)  KINGSTON                [Expulsar]
 *          32 GB · 12 GB libres
 *
 * Los datos salen del núcleo (datosAvisoUsb, datosAvisoRed, datosAvisoImpresion,
 * datosAvisoPantalla, datosAvisoLluvia, DATOS_AVISO_DESCANSO): {icono, tono:
 * 'verde'|'azul'|'naranja'|'rojo', titulo, detalle, botones?: [{id, texto, activo?}]}.
 */

import {crear, crearBoton, ponerTexto} from '../dom.js';
import {ICONOS, cambiarIcono, icono} from '../iconos.js';
import {animar, animarConResorte} from '../movimiento.js';
import {RESORTES} from '../../logica/constantes.js';
import {protegido} from '../../nucleo/registro.js';

const TONOS = ['verde', 'azul', 'naranja', 'rojo'];

export class AlertaAviso {
    /**
     * @param {object} [opciones]
     * @param {(datos: object, id: string) => void} [opciones.alPulsarBoton]
     * @param {{icono?: string, tono?: string}} [opciones.fijos] - Para avisos cuyos datos no traen icono ni tono.
     */
    constructor({alPulsarBoton, fijos = {}} = {}) {
        this._fijos = fijos;
        this._datos = null;
        this._alPulsarBoton = alPulsarBoton;
        this._claveBotones = null;
        this._icono = icono(ICONOS.CAMPANA, 'isla-alerta-icono');
        this._circulo = crear('div', 'isla-alerta-circulo isla-aviso-circulo', [this._icono]);
        this._titulo = crear('span', 'isla-alerta-titulo');
        this._detalle = crear('span', 'isla-alerta-detalle');
        this._botones = crear('div', 'isla-aviso-botones isla-oculto');
        this.elemento = crear('div', 'isla-alerta isla-alerta-aviso', [
            this._circulo,
            crear('div', 'isla-alerta-textos', [this._titulo, this._detalle]),
            this._botones,
        ]);
    }

    /** @param {{icono: string, tono: string, titulo: string, detalle: string, botones?: object[]}} datos */
    actualizar(datos) {
        datos = {...datos, ...this._fijos};
        this._datos = datos;
        cambiarIcono(this._icono, datos.icono ?? ICONOS.CAMPANA);
        for (const tono of TONOS)
            this.elemento.classList.toggle(`isla-tono-${tono}`, tono === datos.tono);
        ponerTexto(this._titulo, datos.titulo ?? '');
        ponerTexto(this._detalle, datos.detalle ?? '');
        this._mostrarBotones(datos.botones ?? []);
    }

    /** El icono entra con un pequeño rebote. */
    animarEntrada() {
        animar(this._circulo, {scale: '0.4'}, {duracion: 0});
        animarConResorte(this._circulo, {scale: '1'}, {resorte: RESORTES.FLORECER});
    }

    /** Los botones solo se rehacen si cambian sus textos; el activo se marca siempre. */
    _mostrarBotones(botones) {
        const clave = botones.map(boton => `${boton.id}:${boton.texto}`).join('|');
        if (clave !== this._claveBotones) {
            this._claveBotones = clave;
            this._botones.replaceChildren(...botones.map(({id, texto}) => crearBoton('isla-aviso-boton', [texto],
                protegido('aviso: botón', () => {
                    if (this._datos)
                        this._alPulsarBoton?.(this._datos, id);
                }), texto)));
        }
        botones.forEach(({activo}, indice) => this._botones.children[indice]?.classList.toggle('isla-activo', Boolean(activo)));
        this._botones.classList.toggle('isla-oculto', botones.length === 0);
    }
}
