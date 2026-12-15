// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * VistaRespuesta — responder un chat dentro de la isla (ajuste "Responder en" → "La isla").
 *
 *   [foto]  Luis
 *           WhatsApp
 *   ╭ ¿Vienes hoy? ╮                        el último mensaje (no en modo privado)
 *   ╭──────────────────────────╮  (✕) (➤)   el campo crece hacia abajo con el texto
 *   │ Escribe tu respuesta     │
 *   ╰──────────────────────────╯
 *
 * Es otra forma del diálogo de responder (ui/dialogoRespuesta.js), más discreta: no tapa la
 * pantalla. No sabe enviar: entrega el texto a `alEnviar` (una promesa). Si falla, muestra el
 * motivo y el texto sigue ahí. Enter o el botón verde envían; Esc o el rojo cancelan. Cuando
 * el texto ocupa otra línea, avisa con `alCambiarAltura` para que la isla crezca.
 *
 * Los botones llevan `isla-captura-clic` (como los de la llamada): no cuentan como toque.
 */

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {RESPUESTAS} from '../../constantes.js';
import {prepararRespuesta} from '../../../nucleo/dominio/respuestas.js';
import {protegido} from '../../registro.js';
import {aparecerConRebote, agregarEfectoPulsacion, deslizarEntrada} from '../animaciones.js';
import {Avatar} from '../componentes/avatar.js';
import {CampoTexto} from '../componentes/campoTexto.js';
import {icono, ICONOS} from '../iconos.js';

const TAMANO_FOTO_PX = 36;
const TAMANO_INSIGNIA_PX = 15;
/** Mensajes del chat que se ven encima del campo (en la ventana van más). */
const MENSAJES_VISIBLES = 2;

export const VistaRespuesta = GObject.registerClass(
class VistaRespuesta extends St.BoxLayout {
    /**
     * @param {object} opciones
     * @param {Function} opciones.alCambiarAltura - El contenido cambió de alto.
     */
    _init({alCambiarAltura}) {
        super._init({style_class: 'isla-respuesta-isla', orientation: Clutter.Orientation.VERTICAL});
        this._alCambiarAltura = alCambiarAltura;
        /** {alEnviar, alTerminar} de la respuesta en curso. */
        this._respuesta = null;
        this._enviando = false;
        this._altoAnterior = 0;

        const encabezado = new St.BoxLayout({style_class: 'isla-respuesta-encabezado'});
        this._avatar = new Avatar({tamano: TAMANO_FOTO_PX, tamanoInsignia: TAMANO_INSIGNIA_PX});
        const textos = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
        });
        this._titulo = new St.Label({style_class: 'isla-alerta-titulo'});
        this._titulo.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        this._subtitulo = new St.Label({style_class: 'isla-respuesta-subtitulo'});
        textos.add_child(this._titulo);
        textos.add_child(this._subtitulo);
        encabezado.add_child(this._avatar);
        encabezado.add_child(textos);
        this.add_child(encabezado);

        this._mensajes = new St.BoxLayout({style_class: 'isla-respuesta-mensajes', orientation: Clutter.Orientation.VERTICAL});
        this.add_child(this._mensajes);

        const fila = new St.BoxLayout({style_class: 'isla-respuesta-isla-fila'});
        this._campo = new CampoTexto({
            pista: 'Escribe tu respuesta',
            largoMaximo: RESPUESTAS.LARGO_MAXIMO,
            multilinea: true,
            alActivar: () => this._enviar(),
            alCambiar: () => {
                this._mostrarMensaje('');
                this._avisarSiCambioAltura();
            },
        });
        this._campo.add_style_class_name('isla-captura-clic');
        fila.add_child(this._campo);
        const botones = new St.BoxLayout({style_class: 'isla-llamada-alerta-botones', y_align: Clutter.ActorAlign.END});
        this._botonCancelar = this._crearBoton(ICONOS.CERRAR, 'isla-llamada-rechazar', 'Cancelar', () => this.cancelar());
        this._botonEnviar = this._crearBoton(ICONOS.ENVIAR, 'isla-llamada-contestar', 'Enviar', () => this._enviar());
        botones.add_child(this._botonCancelar);
        botones.add_child(this._botonEnviar);
        fila.add_child(botones);
        this.add_child(fila);

        this._mensaje = new St.Label({style_class: 'isla-evento-mensaje', visible: false});
        this._mensaje.clutter_text.line_wrap = true;
        this.add_child(this._mensaje);

        this.connect('destroy', () => {
            this._respuesta = null;
            this._alCambiarAltura = null;
        });
    }

    /** El Clutter.Text que recibe el teclado. */
    get foco() {
        return this._campo.texto;
    }

    /**
     * Prepara una respuesta nueva (vacía).
     * @param {object} opciones
     * @param {string} opciones.titulo - Nombre del chat.
     * @param {string} opciones.nombreApp - "WhatsApp".
     * @param {object|null} opciones.imagen - Foto del chat.
     * @param {object|null} opciones.iconoApp - Insignia de la app.
     * @param {string[]} opciones.mensajes - Últimos mensajes, del más viejo al más nuevo.
     * @param {Function} opciones.alEnviar - (texto) → Promise.
     * @param {Function} opciones.alTerminar - Se envió o se canceló: la isla se cierra.
     */
    preparar({titulo, nombreApp, imagen, iconoApp, mensajes, alEnviar, alTerminar}) {
        this._respuesta = {alEnviar, alTerminar};
        this._enviando = false;
        this._titulo.text = titulo;
        this._subtitulo.text = nombreApp;
        this._avatar.establecer({imagen, iconoApp});
        this._mensajes.destroy_all_children();
        for (const texto of mensajes.slice(-MENSAJES_VISIBLES)) {
            const burbuja = new St.Label({text: texto, style_class: 'isla-respuesta-burbuja', x_align: Clutter.ActorAlign.START});
            burbuja.clutter_text.line_wrap = true;
            burbuja.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
            this._mensajes.add_child(burbuja);
        }
        this._mensajes.visible = mensajes.length > 0;
        this._campo.valor = '';
        this._campo.texto.editable = true;
        this._botonEnviar.reactive = true;
        this._mostrarMensaje('');
        this._altoAnterior = 0;
    }

    /** Se cierra sin enviar (botón rojo, Esc o clic fuera). */
    cancelar() {
        const respuesta = this._respuesta;
        this._respuesta = null;
        respuesta?.alTerminar();
    }

    animarEntrada() {
        aparecerConRebote(this._avatar, {retraso: 60, escalaInicial: 0.4});
        deslizarEntrada(this._campo, {retraso: 100});
        aparecerConRebote(this._botonCancelar, {retraso: 140, escalaInicial: 0.3});
        aparecerConRebote(this._botonEnviar, {retraso: 180, escalaInicial: 0.3});
    }

    // ───────────────────────── Métodos privados ─────────────────────────

    _crearBoton(nombreIcono, clase, nombreAccesible, alPulsar) {
        const boton = new St.Button({
            style_class: `isla-llamada-alerta-boton isla-respuesta-isla-boton isla-captura-clic ${clase}`,
            child: new St.Icon({gicon: icono(nombreIcono), style_class: 'isla-llamada-alerta-boton-icono'}),
            can_focus: true,
            accessible_name: nombreAccesible,
        });
        boton.connect('clicked', protegido(`responder en la isla: ${nombreAccesible.toLowerCase()}`, () => alPulsar()));
        agregarEfectoPulsacion(boton);
        return boton;
    }

    /** El texto pasó a otra línea (o volvió): la isla se reajusta. */
    _avisarSiCambioAltura() {
        if (this.width <= 0)
            return;
        const [, alto] = this.get_preferred_height(this.width);
        if (alto === this._altoAnterior)
            return;
        this._altoAnterior = alto;
        this._alCambiarAltura?.();
    }

    _mostrarMensaje(texto) {
        if (this._mensaje.text === texto && this._mensaje.visible === Boolean(texto))
            return;
        this._mensaje.text = texto;
        this._mensaje.visible = Boolean(texto);
        this._avisarSiCambioAltura();
    }

    async _enviar() {
        if (this._enviando || !this._respuesta)
            return;
        let texto;
        try {
            texto = prepararRespuesta(this._campo.valor);
        } catch (error) {
            this._mostrarMensaje(error.message);
            this._campo.enfocar();
            return;
        }

        const respuesta = this._respuesta;
        this._enviando = true;
        this._botonEnviar.reactive = false;
        this._campo.texto.editable = false;
        this._mostrarMensaje('');
        try {
            await respuesta.alEnviar(texto);
            // Si mientras tanto se canceló, ya se cerró.
            if (this._respuesta === respuesta) {
                this._respuesta = null;
                respuesta.alTerminar();
            }
        } catch (error) {
            if (this._respuesta !== respuesta)
                return;
            this._mostrarMensaje(error.message);
            this._botonEnviar.reactive = true;
            this._campo.texto.editable = true;
            this._campo.enfocar();
        } finally {
            this._enviando = false;
        }
    }
});
