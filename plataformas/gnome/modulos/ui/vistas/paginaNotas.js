// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaNotas — notas rápidas: apuntar algo sin abrir ninguna app.
 *
 *   Notas
 *   ╭ Escribe una nota…                    ╮ (+)
 *   ╭ Comprar pan                         ✕ ╮
 *   ╰ Llamar a Ana a las 5                ✕ ╯
 *
 * Al tocar el campo, la isla toma el teclado (lo suelta con Esc o con un clic fuera). Enter o
 * (+) guarda la nota y deja el campo listo para otra. Tocar una nota la copia (para pegarla con
 * Ctrl+V) y la isla se cierra; ✕ la borra. Las filas usan el aspecto de las notificaciones (así
 * cada estilo ya las dibuja).
 */

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {NOTAS} from '../../constantes.js';
import {icono, ICONOS} from '../iconos.js';
import {protegido} from '../../registro.js';
import {agregarEfectoPulsacion} from '../animaciones.js';
import {CampoTexto} from '../componentes/campoTexto.js';

/** Una nota de la lista. */
const FilaNota = GObject.registerClass(
class FilaNota extends St.BoxLayout {
    /** @param {object} acciones - {copiar(texto), quitar(texto)} */
    _init(acciones) {
        super._init({style_class: 'isla-fila-notificacion isla-fila-nota'});
        this._texto = '';

        this._etiqueta = new St.Label({style_class: 'isla-nota-texto', x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        this._etiqueta.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        // La nota y su botón son hermanos (no anidados) para que cada clic vaya a su sitio.
        const botonCopiar = new St.Button({
            style_class: 'isla-fila-notificacion-boton isla-nota-boton',
            child: this._etiqueta,
            x_expand: true,
            can_focus: true,
        });
        botonCopiar.connect('clicked', protegido('notas: copiar', () => this._texto && acciones.copiar(this._texto)));
        this.add_child(botonCopiar);

        const botonQuitar = new St.Button({
            style_class: 'isla-fila-notificacion-cerrar',
            child: new St.Icon({gicon: icono(ICONOS.CERRAR), icon_size: 13}),
            y_align: Clutter.ActorAlign.CENTER,
            can_focus: true,
            accessible_name: 'Borrar la nota',
        });
        botonQuitar.connect('clicked', protegido('notas: borrar', () => this._texto && acciones.quitar(this._texto)));
        agregarEfectoPulsacion(botonQuitar);
        this.add_child(botonQuitar);
    }

    /** @param {string} texto */
    actualizar(texto) {
        this._texto = texto;
        this._etiqueta.text = texto;
    }
});

export const PaginaNotas = GObject.registerClass(
class PaginaNotas extends St.BoxLayout {
    /**
     * @param {object} acciones - {agregar(texto), copiar(texto), quitar(texto), escribir(bool)}:
     *   `escribir(true)` pide el teclado para el campo (lo da la isla).
     */
    _init(acciones) {
        super._init({
            style_class: 'isla-pagina isla-pagina-notificaciones isla-pagina-notas',
            orientation: Clutter.Orientation.VERTICAL,
        });
        this._acciones = acciones;

        const cabecera = new St.BoxLayout({style_class: 'isla-pagina-notificaciones-cabecera'});
        cabecera.add_child(new St.Label({
            text: 'Notas',
            style_class: 'isla-pagina-encabezado',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        }));
        this.add_child(cabecera);

        const filaCampo = new St.BoxLayout({style_class: 'isla-notas-escribir'});
        this._campo = new CampoTexto({
            pista: 'Escribe una nota…',
            largoMaximo: NOTAS.LARGO_MAXIMO,
            alActivar: () => this._guardar(),
        });
        this._campo.add_style_class_name('isla-captura-clic');
        // Al tocar el campo, la isla toma el teclado.
        this._campo.texto.connect('key-focus-in', protegido('notas: escribir', () => acciones.escribir(true)));
        filaCampo.add_child(this._campo);
        const botonAgregar = new St.Button({
            style_class: 'isla-notas-agregar',
            child: new St.Icon({gicon: icono(ICONOS.MAS), style_class: 'isla-notas-agregar-icono'}),
            y_align: Clutter.ActorAlign.CENTER,
            can_focus: true,
            accessible_name: 'Guardar la nota',
        });
        botonAgregar.connect('clicked', protegido('notas: guardar', () => this._guardar()));
        agregarEfectoPulsacion(botonAgregar);
        filaCampo.add_child(botonAgregar);
        this.add_child(filaCampo);

        const lista = new St.BoxLayout({
            style_class: 'isla-lista-notificaciones isla-lista-notas',
            orientation: Clutter.Orientation.VERTICAL,
        });
        this.add_child(lista);
        this._filas = Array.from({length: NOTAS.MAXIMO}, () => {
            const fila = new FilaNota(acciones);
            fila.hide();
            lista.add_child(fila);
            return fila;
        });
    }

    /** @returns {Clutter.Text} Lo que recibe el teclado al escribir una nota. */
    get foco() {
        return this._campo.texto;
    }

    /** @param {string[]} notas - La más nueva primero. */
    actualizar(notas) {
        this._filas.forEach((fila, indice) => {
            const texto = notas[indice];
            fila.visible = Boolean(texto);
            if (texto)
                fila.actualizar(texto);
        });
    }

    /** La isla soltó el teclado: el campo deja de verse activo. */
    soltarFoco() {
        if (global.stage.get_key_focus() === this._campo.texto)
            global.stage.set_key_focus(null);
    }

    _guardar() {
        const texto = this._campo.valor;
        if (!texto.trim())
            return;
        this._acciones.agregar(texto);
        this._campo.valor = '';
    }
});
