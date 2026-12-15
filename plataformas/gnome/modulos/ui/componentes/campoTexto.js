// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * CampoTexto — texto editable con el aspecto de la isla (Capa 1). Una línea, o varias que
 * crecen hacia abajo si el texto no cabe (`multilinea`; Enter sigue activando).
 *
 * No es un St.Entry a propósito: muchos temas de GNOME (p. ej. Graphite) le ponen a
 * StEntry su borde y color de foco con `!important`, y eso no se puede anular sin
 * `!important` (prohibido en el proyecto). Aquí el texto es un St.Label con su
 * Clutter.Text editable, dentro de una caja propia:
 *
 *   ╭──────────────────────────────╮
 *   │ Título (p. ej. Cita…)        │   ← la pista se ve mientras está vacío
 *   ╰──────────────────────────────╯
 *
 * Copiar, cortar y pegar (Ctrl+C/X/V) los añade este componente (Clutter.Text no los
 * trae). Los colores de la selección salen del CSS (`selection-background-color`,
 * `selected-color`), como en St.Entry.
 */

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {protegido} from '../../registro.js';

export const CampoTexto = GObject.registerClass(
class CampoTexto extends St.Widget {
    /**
     * @param {object} opciones
     * @param {string} opciones.pista - Texto de ayuda mientras está vacío.
     * @param {number} opciones.largoMaximo - Letras como máximo.
     * @param {Function} [opciones.alActivar] - Al pulsar Enter.
     * @param {Function} [opciones.alCambiar] - Al cambiar el texto.
     * @param {boolean} [opciones.multilinea=false] - El texto largo baja a la línea siguiente.
     */
    _init({pista, largoMaximo, alActivar = null, alCambiar = null, multilinea = false}) {
        super._init({
            style_class: 'isla-campo',
            layout_manager: new Clutter.BinLayout(),
            x_expand: true,
        });
        // La pista empieza donde está el cursor (a la izquierda).
        this._pista = new St.Label({
            text: pista,
            style_class: 'isla-campo-pista',
            x_align: Clutter.ActorAlign.START,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._etiqueta = new St.Label({
            style_class: 'isla-campo-texto',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
            reactive: true,
        });
        this.add_child(this._pista);
        this.add_child(this._etiqueta);

        /** El Clutter.Text que recibe el teclado (para darle el foco). */
        this.texto = this._etiqueta.clutter_text;
        this.texto.set({
            editable: true,
            activatable: true,
            single_line_mode: !multilinea,
            reactive: true,
            max_length: largoMaximo,
        });
        if (multilinea) {
            this.texto.set({line_wrap: true, line_wrap_mode: Pango.WrapMode.WORD_CHAR, ellipsize: Pango.EllipsizeMode.NONE});
            this._pista.y_align = Clutter.ActorAlign.START;
            this._etiqueta.y_align = Clutter.ActorAlign.START;
        }

        this.texto.connect('activate', protegido('campo: Enter', () => alActivar?.()));
        this.texto.connect('text-changed', protegido('campo: texto', () => {
            this._pista.visible = this.texto.text.length === 0;
            alCambiar?.(this.texto.text);
        }));
        this.texto.connect('key-focus-in', protegido('campo: foco', () => this.add_style_pseudo_class('focus')));
        this.texto.connect('key-focus-out', protegido('campo: sin foco', () => this.remove_style_pseudo_class('focus')));
        this.texto.connect('key-press-event', protegido('campo: atajo',
            (_actor, evento) => this._alPulsarAtajo(evento), Clutter.EVENT_PROPAGATE));
        this._etiqueta.connect('style-changed', protegido('campo: colores', () => this._aplicarColoresSeleccion()));
    }

    /** @returns {string} */
    get valor() {
        return this.texto.text;
    }

    /**
     * @param {string} texto
     */
    set valor(texto) {
        this.texto.text = texto;
    }

    /** @param {string} texto - La pista que se ve con el campo vacío. */
    set pista(texto) {
        this._pista.text = texto;
    }

    /** Lleva el teclado a este campo. */
    enfocar() {
        global.stage.set_key_focus(this.texto);
    }

    // ───────────────────────── Métodos privados ─────────────────────────

    /** Ctrl+C, Ctrl+X y Ctrl+V con el portapapeles de GNOME. */
    _alPulsarAtajo(evento) {
        if (!(evento.get_state() & Clutter.ModifierType.CONTROL_MASK))
            return Clutter.EVENT_PROPAGATE;
        const portapapeles = St.Clipboard.get_default();
        const tecla = evento.get_key_symbol();
        if (tecla === Clutter.KEY_c || tecla === Clutter.KEY_x) {
            const seleccion = this.texto.get_selection();
            if (seleccion)
                portapapeles.set_text(St.ClipboardType.CLIPBOARD, seleccion);
            if (seleccion && tecla === Clutter.KEY_x)
                this.texto.delete_selection();
            return Clutter.EVENT_STOP;
        }
        if (tecla === Clutter.KEY_v) {
            portapapeles.get_text(St.ClipboardType.CLIPBOARD, protegido('campo: pegar', (_portapapeles, pegado) => {
                if (!pegado)
                    return;
                this.texto.delete_selection();
                this.texto.insert_text(pegado.replace(/\s+/g, ' '), this.texto.get_cursor_position());
            }));
            return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    }

    /** Los colores de la selección vienen del CSS (como hace St.Entry). */
    _aplicarColoresSeleccion() {
        const nodo = this._etiqueta.get_theme_node();
        const [hayFondo, fondo] = nodo.lookup_color('selection-background-color', false);
        if (hayFondo)
            this.texto.selection_color = fondo;
        const [hayTexto, texto] = nodo.lookup_color('selected-color', false);
        if (hayTexto)
            this.texto.selected_text_color = texto;
    }
});
