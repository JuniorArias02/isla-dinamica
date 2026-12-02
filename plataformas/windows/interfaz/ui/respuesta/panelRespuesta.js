// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PanelRespuesta (capa 1: presentación) — la ventana "Responder" (experimental). Equivale al
 * DialogoRespuesta de Ubuntu:
 *
 *   ╭──────────────────────────────────────╮
 *   │ [foto]  Laura                        │
 *   │         Responder en WhatsApp        │
 *   │  ╭──────────────────────────╮        │
 *   │  │ ¿Vienes hoy?             │        │   los últimos mensajes del chat
 *   │  ╰──────────────────────────╯        │   (no en modo privado)
 *   │ [ Escribe tu respuesta             ] │
 *   │ [   Cancelar   ]   [    Enviar    ]  │
 *   ╰──────────────────────────────────────╯
 *
 * No sabe enviar: entrega el texto a `acciones.enviar`, que devuelve una promesa. Si falla,
 * muestra el mensaje y el texto sigue ahí. Enter envía; Esc cierra.
 */

import {crear, mostrar, ponerTexto} from '../dom.js';
import {prepararRespuesta} from '../../nucleo/dominio/respuestas.js';
import {RESPUESTAS} from '../../logica/constantes.js';
import {protegido} from '../../nucleo/registro.js';

/** Un botón de la ventana (no es de la isla: sin `isla-captura-clic`). */
function boton(clases, texto, alPulsar) {
    const elemento = crear('button', clases, [texto]);
    elemento.type = 'button';
    elemento.addEventListener('click', alPulsar);
    return elemento;
}

export class PanelRespuesta {
    /** @param {{enviar: (texto: string) => Promise<void>, cerrar: Function}} acciones */
    constructor(acciones) {
        this._acciones = acciones;
        this._enviando = false;

        this._foto = crear('img', 'respuesta-foto');
        this._foto.alt = '';
        this._inicial = crear('span', 'respuesta-inicial');
        this._titulo = crear('span', 'respuesta-titulo');
        this._subtitulo = crear('span', 'respuesta-subtitulo');
        this._mensajes = crear('section', 'respuesta-mensajes');
        this._campo = crear('textarea', 'respuesta-campo');
        this._campo.placeholder = 'Escribe tu respuesta';
        this._campo.maxLength = RESPUESTAS.LARGO_MAXIMO;
        this._campo.rows = 3;
        this._campo.setAttribute('aria-label', 'Respuesta');
        this._error = crear('p', 'respuesta-error');
        this._botonEnviar = boton('respuesta-boton respuesta-enviar', 'Enviar', protegido('responder: enviar', () => this._enviar()));

        this.elemento = crear('div', 'respuesta', [
            crear('main', 'respuesta-cuerpo', [
                crear('header', 'respuesta-encabezado', [
                    crear('div', 'respuesta-avatar', [this._inicial, this._foto]),
                    crear('div', 'respuesta-textos', [this._titulo, this._subtitulo]),
                ]),
                this._mensajes,
            ]),
            crear('footer', 'respuesta-pie', [
                this._campo,
                this._error,
                crear('div', 'respuesta-botones', [
                    boton('respuesta-boton', 'Cancelar', protegido('responder: cancelar', () => this._acciones.cerrar())),
                    this._botonEnviar,
                ]),
            ]),
        ]);

        this._campo.addEventListener('input', protegido('responder: escribir', () => this._mostrarError('')));
        this._campo.addEventListener('keydown', protegido('responder: tecla', evento => {
            if (evento.key === 'Enter' && !evento.shiftKey && !evento.isComposing) {
                evento.preventDefault();
                this._enviar();
            }
        }));
        document.addEventListener('keydown', protegido('responder: Esc', evento => {
            if (evento.key === 'Escape')
                this._acciones.cerrar();
        }));
    }

    /**
     * @param {object} datos - {titulo, nombreApp, aplicacion, imagen, iconoApp, mensajes}
     */
    mostrar(datos) {
        ponerTexto(this._titulo, datos.titulo);
        ponerTexto(this._subtitulo, `Responder en ${datos.nombreApp || 'WhatsApp'}`);
        const foto = datos.imagen ?? datos.iconoApp ?? null;
        mostrar(this._foto, Boolean(foto));
        if (foto)
            this._foto.src = foto;
        ponerTexto(this._inicial, [...String(datos.titulo).trim()][0]?.toUpperCase() ?? '?');

        const mensajes = datos.mensajes ?? [];
        this._mensajes.replaceChildren(...mensajes.map(texto => crear('p', 'respuesta-burbuja', [texto])));
        mostrar(this._mensajes, mensajes.length > 0);

        this._campo.value = '';
        this._mostrarError('');
        this._campo.focus();
    }

    _mostrarError(texto) {
        ponerTexto(this._error, texto);
        mostrar(this._error, Boolean(texto));
    }

    async _enviar() {
        if (this._enviando)
            return;
        let texto;
        try {
            texto = prepararRespuesta(this._campo.value);
        } catch (error) {
            this._mostrarError(error.message);
            this._campo.focus();
            return;
        }
        this._enviando = true;
        this._botonEnviar.disabled = true;
        this._campo.readOnly = true;
        ponerTexto(this._botonEnviar, 'Enviando…');
        this._mostrarError('');
        try {
            await this._acciones.enviar(texto);
        } catch (error) {
            this._mostrarError(error.message);
            this._campo.focus();
        } finally {
            this._enviando = false;
            this._botonEnviar.disabled = false;
            this._campo.readOnly = false;
            ponerTexto(this._botonEnviar, 'Enviar');
        }
    }
}
