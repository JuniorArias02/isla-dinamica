// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaPortapapeles — las últimas copias (ajuste "Historial del portapapeles").
 *
 *   Portapapeles                                   Borrar
 *   ╭ Nos vemos a las cinco en la entrada…     ✕ ╮
 *   ╭ [▣] Imagen · 25 min                      ✕ ╮
 *
 * Tocar una copia la vuelve a poner en el portapapeles (para pegarla con Ctrl+V) y la isla
 * se cierra. ✕ la borra; "Borrar" borra todas. Las filas usan el aspecto de las
 * notificaciones (así cada estilo ya las dibuja).
 */

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {PORTAPAPELES} from '../../constantes.js';
import {protegido} from '../../registro.js';
import {agregarEfectoPulsacion} from '../animaciones.js';
import {textoTiempoRestante} from '../../../nucleo/dominio/portapapeles.js';

/** Una copia de la lista. */
const FilaPortapapeles = GObject.registerClass(
class FilaPortapapeles extends St.BoxLayout {
    /**
     * @param {object} acciones - {copiar(id), quitar(id)}
     */
    _init(acciones) {
        super._init({style_class: 'isla-fila-notificacion isla-fila-portapapeles'});
        this._entrada = null;

        const contenido = new St.BoxLayout({
            style_class: 'isla-fila-notificacion-contenido',
            x_expand: true,
            x_align: Clutter.ActorAlign.FILL,
        });
        this._miniatura = new St.Icon({style_class: 'isla-portapapeles-miniatura', y_align: Clutter.ActorAlign.CENTER});
        this._texto = new St.Label({
            style_class: 'isla-portapapeles-texto',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._texto.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        contenido.add_child(this._miniatura);
        contenido.add_child(this._texto);

        // Fila y botón de borrar son hermanos (no anidados) para que cada clic vaya a su sitio.
        const botonCopiar = new St.Button({
            style_class: 'isla-fila-notificacion-boton isla-portapapeles-boton',
            child: contenido,
            x_expand: true,
            can_focus: true,
        });
        botonCopiar.connect('clicked', protegido('portapapeles: copiar otra vez',
            () => this._entrada && acciones.copiar(this._entrada.id)));

        const botonBorrar = new St.Button({
            style_class: 'isla-fila-notificacion-cerrar',
            child: new St.Icon({icon_name: 'window-close-symbolic', icon_size: 12}),
            y_align: Clutter.ActorAlign.CENTER,
            can_focus: true,
            accessible_name: 'Borrar',
        });
        botonBorrar.connect('clicked', protegido('portapapeles: borrar una',
            () => this._entrada && acciones.quitar(this._entrada.id)));
        agregarEfectoPulsacion(botonBorrar);

        this.add_child(botonCopiar);
        this.add_child(botonBorrar);
    }

    /**
     * @param {object} entrada - Del historial (nucleo/dominio/portapapeles.js).
     */
    actualizar(entrada) {
        const anterior = this._entrada;
        this._entrada = entrada;
        const esImagen = entrada.tipo === 'imagen';
        this._miniatura.visible = esImagen;
        // La miniatura solo se vuelve a cargar si es otra imagen.
        if (esImagen && anterior?.huella !== entrada.huella)
            this._miniatura.gicon = Gio.BytesIcon.new(entrada.imagen.bytes);
        this._texto.text = esImagen
            ? `Imagen · ${textoTiempoRestante(entrada.venceMs, Date.now())}`
            : entrada.vistaPrevia;
    }
});

export const PaginaPortapapeles = GObject.registerClass(
class PaginaPortapapeles extends St.BoxLayout {
    /**
     * @param {object} acciones - {copiar(id), quitar(id), limpiar()}
     */
    _init(acciones) {
        super._init({
            style_class: 'isla-pagina isla-pagina-notificaciones isla-pagina-portapapeles',
            orientation: Clutter.Orientation.VERTICAL,
        });

        const cabecera = new St.BoxLayout({style_class: 'isla-pagina-notificaciones-cabecera'});
        cabecera.add_child(new St.Label({
            text: 'Portapapeles',
            style_class: 'isla-pagina-encabezado',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        }));
        const botonBorrar = new St.Button({label: 'Borrar', style_class: 'isla-boton-borrar', can_focus: true});
        botonBorrar.connect('clicked', protegido('portapapeles: borrar todo', () => acciones.limpiar()));
        cabecera.add_child(botonBorrar);
        this.add_child(cabecera);

        const lista = new St.BoxLayout({
            style_class: 'isla-lista-notificaciones isla-lista-portapapeles',
            orientation: Clutter.Orientation.VERTICAL,
        });
        this.add_child(lista);
        this._filas = Array.from({length: PORTAPAPELES.MAXIMO}, () => {
            const fila = new FilaPortapapeles(acciones);
            fila.hide();
            lista.add_child(fila);
            return fila;
        });
    }

    /**
     * @param {object[]} entradas - La copia más nueva primero.
     */
    actualizar(entradas) {
        this._filas.forEach((fila, indice) => {
            const entrada = entradas[indice];
            fila.visible = Boolean(entrada);
            if (entrada)
                fila.actualizar(entrada);
        });
    }
});
