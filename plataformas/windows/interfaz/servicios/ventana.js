// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Ventana (capa 3: servicios) — lo que la isla necesita de su propia ventana de Windows:
 * qué zona recibe clics, el aviso de "clic fuera", qué ventana pasó al frente, abrir los
 * ajustes, "Nuevo evento" o el registro y salir.
 */

import {escuchar, invocar, invocarSinRegistro} from './puente.js';
import {protegido} from '../nucleo/registro.js';

export class ServicioVentana {
    /**
     * @param {Function} alClicFuera - Se llama cuando el usuario hace clic fuera de la isla.
     * @param {Function} [alVentanaAlFrente] - Recibe {titulo, idApp} cuando cambia la ventana
     *   en primer plano (o su título).
     */
    constructor(alClicFuera, alVentanaAlFrente = () => {}) {
        this._alClicFuera = alClicFuera;
        this._alVentanaAlFrente = alVentanaAlFrente;
        this._dejarDeEscuchar = [];
    }

    async iniciar() {
        // Evento `clic-fuera`: lo detecta la parte nativa (la ventana no recibe esos clics).
        this._dejarDeEscuchar.push(await escuchar('clic-fuera', protegido('ventana: clic fuera', () => this._alClicFuera())));
        // Evento `ventana-al-frente` {titulo, programa}: lo vigila la parte nativa (ventana.rs).
        this._dejarDeEscuchar.push(await escuchar('ventana-al-frente', protegido('ventana: al frente',
            ({titulo, programa}) => this._alVentanaAlFrente({titulo, idApp: programa}))));
        invocar('interfaz_lista');
    }

    destruir() {
        this._dejarDeEscuchar.forEach(dejar => dejar?.());
        this._dejarDeEscuchar = [];
    }

    /** @param {{x: number, y: number, ancho: number, alto: number}} zona - En px de la ventana. */
    fijarZona(zona) {
        invocar('fijar_zona', {zona});
    }

    /** La isla toma el teclado (para escribir una nota). */
    tomarTeclado() {
        invocar('isla_tomar_teclado');
    }

    /** Oculta la isla (se vuelve a mostrar desde su icono junto al reloj de Windows). */
    ocultar() {
        invocar('ocultar_isla');
    }

    /** Abre (o trae al frente) la ventana de Ajustes. */
    abrirAjustes() {
        invocar('abrir_ajustes');
    }

    /**
     * Abre la ventana "Nuevo evento" con ese día (o la trae al frente y le cambia el día).
     * @param {Date} dia
     */
    abrirEvento(dia) {
        const dos = numero => String(numero).padStart(2, '0');
        invocar('abrir_evento', {dia: `${dia.getFullYear()}-${dos(dia.getMonth() + 1)}-${dos(dia.getDate())}`});
    }

    /** Cierra la ventana "Nuevo evento" (la llama esa misma ventana). */
    cerrarEvento() {
        invocar('cerrar_evento');
    }

    salir() {
        invocar('salir');
    }

    /**
     * Envía una línea al archivo de registro (lo escribe la parte nativa).
     * @param {string} nivel
     * @param {string} texto
     */
    registrar(nivel, texto) {
        invocarSinRegistro('registrar', {nivel, texto});
    }
}
