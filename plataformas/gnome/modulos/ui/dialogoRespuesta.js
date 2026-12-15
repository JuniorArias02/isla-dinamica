// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * DialogoRespuesta — Capa 1: responder un chat sin abrir la app (experimental).
 *
 *   ╭──────────────────────────────────────╮
 *   │ [foto]  Luis                         │
 *   │         Responder en WhatsApp        │
 *   │  ╭──────────────────────────╮        │
 *   │  │ ¿Vienes hoy?             │        │   los últimos mensajes del chat
 *   │  ╰──────────────────────────╯        │   (no en modo privado)
 *   │ [ Escribe tu respuesta             ] │
 *   │ [   Cancelar   ]   [    Enviar    ]  │
 *   ╰──────────────────────────────────────╯
 *
 * Como "Nuevo evento", es un diálogo del propio GNOME Shell (el teclado funciona sin abrir
 * otra app) con el aspecto de la isla: comparte el panel y los botones de .isla-evento-*.
 * Sin oscurecer la pantalla (`shellReactive`): solo es una ventanita encima.
 *
 * No sabe enviar: entrega el texto a `alEnviar`, que devuelve una promesa. Si falla, muestra
 * el mensaje y el texto sigue ahí. Enter envía; Esc cierra.
 */

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';

import {BRILLO_VIDRIO_DIALOGO, RADIO_DIALOGO_EVENTO_PX, RESPUESTAS} from '../constantes.js';
import {prepararRespuesta} from '../../nucleo/dominio/respuestas.js';
import {protegido} from '../registro.js';
import {Avatar} from './componentes/avatar.js';
import {CampoTexto} from './componentes/campoTexto.js';
import {Vidrio} from './componentes/vidrio.js';

const TAMANO_FOTO_PX = 44;
const TAMANO_INSIGNIA_PX = 18;

export const DialogoRespuesta = GObject.registerClass(
class DialogoRespuesta extends ModalDialog.ModalDialog {
    /**
     * @param {object} opciones
     * @param {string} opciones.titulo - Nombre del chat.
     * @param {string} opciones.nombreApp - "WhatsApp".
     * @param {object|null} opciones.imagen - Foto del chat (como en las notificaciones).
     * @param {object|null} opciones.iconoApp - Insignia de la app.
     * @param {string[]} opciones.mensajes - Últimos mensajes recibidos (vacío en modo privado).
     * @param {Function} opciones.alEnviar - (texto) → Promise.
     */
    _init({titulo, nombreApp, imagen, iconoApp, mensajes, alEnviar}) {
        super._init({styleClass: 'isla-dialogo-evento isla-dialogo-respuesta', destroyOnClose: true, shellReactive: true});
        this._alEnviar = alEnviar;
        this._enviando = false;
        this.buttonLayout.visible = false;

        this._vidrio = new Vidrio({radio: RADIO_DIALOGO_EVENTO_PX, conVentanas: true, brillo: BRILLO_VIDRIO_DIALOGO});
        this._vidrio.visible = false;
        const panel = new St.Widget({style_class: 'isla-evento-panel', layout_manager: new Clutter.BinLayout()});
        panel.add_child(this._vidrio);
        panel.add_child(new St.Widget({style_class: 'isla-evento-brillo', x_expand: true, y_expand: true}));
        const contenido = new St.BoxLayout({style_class: 'isla-evento-contenido', orientation: Clutter.Orientation.VERTICAL});
        panel.add_child(contenido);
        this.contentLayout.add_child(panel);

        contenido.add_child(this._crearEncabezado(titulo, nombreApp, imagen, iconoApp));
        if (mensajes.length > 0)
            contenido.add_child(this._crearMensajes(mensajes));
        this._campo = new CampoTexto({
            pista: 'Escribe tu respuesta',
            largoMaximo: RESPUESTAS.LARGO_MAXIMO,
            alActivar: () => this._enviar(),
            alCambiar: () => this._mostrarMensaje(''),
        });
        contenido.add_child(this._campo);
        this._mensaje = new St.Label({style_class: 'isla-evento-mensaje', visible: false});
        this._mensaje.clutter_text.line_wrap = true;
        contenido.add_child(this._mensaje);
        contenido.add_child(this._crearBotones());

        this.setInitialKeyFocus(this._campo.texto);
        this.connect('key-press-event', protegido('responder: tecla',
            (_actor, evento) => this._alPulsarTecla(evento), Clutter.EVENT_PROPAGATE));
        this.connect('destroy', () => {
            this._alEnviar = null;
            this._botonEnviar = null;
        });
    }

    /**
     * Lo que el estilo elegido pide (lo llama GestorEstilos): aquí solo el vidrio de verdad.
     * @param {import('./estilos/estilos.js').DefinicionEstilo} definicion
     */
    establecerEstilo({vidrio}) {
        this._vidrio.visible = Boolean(vidrio);
        if (vidrio)
            this._vidrio.establecerTipo(vidrio);
    }

    // ───────────────────────── Métodos privados ─────────────────────────

    _crearEncabezado(titulo, nombreApp, imagen, iconoApp) {
        const caja = new St.BoxLayout({style_class: 'isla-respuesta-encabezado'});
        const avatar = new Avatar({tamano: TAMANO_FOTO_PX, tamanoInsignia: TAMANO_INSIGNIA_PX});
        avatar.establecer({imagen, iconoApp});
        const textos = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
        });
        const nombre = new St.Label({text: titulo, style_class: 'isla-respuesta-titulo'});
        nombre.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        textos.add_child(nombre);
        textos.add_child(new St.Label({text: `Responder en ${nombreApp}`, style_class: 'isla-respuesta-subtitulo'}));
        caja.add_child(avatar);
        caja.add_child(textos);
        return caja;
    }

    /** Los mensajes recibidos, como burbujas de chat. */
    _crearMensajes(mensajes) {
        const caja = new St.BoxLayout({style_class: 'isla-respuesta-mensajes', orientation: Clutter.Orientation.VERTICAL});
        for (const texto of mensajes) {
            const burbuja = new St.Label({text: texto, style_class: 'isla-respuesta-burbuja', x_align: Clutter.ActorAlign.START});
            burbuja.clutter_text.line_wrap = true;
            burbuja.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
            caja.add_child(burbuja);
        }
        return caja;
    }

    _crearBotones() {
        const caja = new St.BoxLayout({style_class: 'isla-evento-botones'});
        const cancelar = new St.Button({style_class: 'isla-evento-boton', label: 'Cancelar', can_focus: true, x_expand: true});
        cancelar.connect('clicked', protegido('responder: cancelar', () => this.close()));
        this._botonEnviar = new St.Button({
            style_class: 'isla-evento-boton isla-respuesta-enviar',
            label: 'Enviar',
            can_focus: true,
            x_expand: true,
        });
        this._botonEnviar.connect('clicked', protegido('responder: enviar', () => this._enviar()));
        caja.add_child(cancelar);
        caja.add_child(this._botonEnviar);
        return caja;
    }

    _alPulsarTecla(evento) {
        if (evento.get_key_symbol() !== Clutter.KEY_Escape)
            return Clutter.EVENT_PROPAGATE;
        this.close();
        return Clutter.EVENT_STOP;
    }

    _mostrarMensaje(texto) {
        this._mensaje.text = texto;
        this._mensaje.visible = Boolean(texto);
    }

    async _enviar() {
        if (this._enviando)
            return;
        let texto;
        try {
            texto = prepararRespuesta(this._campo.valor);
        } catch (error) {
            this._mostrarMensaje(error.message);
            this._campo.enfocar();
            return;
        }

        this._enviando = true;
        this._botonEnviar.reactive = false;
        this._botonEnviar.label = 'Enviando…';
        this._campo.texto.editable = false;
        this._mostrarMensaje('');
        try {
            await this._alEnviar(texto);
            this.close();
        } catch (error) {
            // El diálogo pudo cerrarse mientras se enviaba.
            if (!this._botonEnviar)
                return;
            this._mostrarMensaje(error.message);
            this._botonEnviar.reactive = true;
            this._botonEnviar.label = 'Enviar';
            this._campo.texto.editable = true;
            this._campo.enfocar();
        } finally {
            this._enviando = false;
        }
    }
});
