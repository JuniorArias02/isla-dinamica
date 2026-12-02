// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaNotificaciones — página del carrusel con las notificaciones recientes,
 * AGRUPADAS POR CHAT (una fila por persona/conversación).
 *
 *   Notificaciones                                   Borrar
 *   [foto] Juan Pérez        WhatsApp · hace 2 min      ✕
 *          3 mensajes nuevos
 *          ¿Nos vemos a las cinco?
 *   [foto] Mamá              WhatsApp · hace 5 min      ✕
 *          Ya llegué
 *
 * Clic en una fila → abre ese chat (la última notificación del grupo).
 * ↩ → responder sin abrir la app (solo WhatsApp, con el complemento del navegador conectado).
 * ✕ → descarta todo el chat (también de GNOME). "Borrar" → descarta todas.
 */

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {protegido} from '../../registro.js';
import {agregarEfectoPulsacion} from '../animaciones.js';
import {formatearHace, textoMensajesNuevos} from '../../../nucleo/presentacion/formato.js';
import {Avatar} from '../componentes/avatar.js';
import {textoVisible} from './alertaNotificacion.js';
import {agruparPorChat} from '../../../nucleo/dominio/conversaciones.js';
import {sePuedeResponder} from '../../../nucleo/dominio/respuestas.js';
import {icono, ICONOS} from '../iconos.js';

/** Filas visibles como máximo (para que la isla no crezca demasiado). */
const FILAS_VISIBLES = 4;

/** Una notificación de la lista. */
const FilaNotificacion = GObject.registerClass(
class FilaNotificacion extends St.BoxLayout {
    /**
     * @param {object} acciones - {activar(id), descartar(id), responder(notificacion)}
     */
    _init(acciones) {
        super._init({style_class: 'isla-fila-notificacion'});
        this._grupo = null;

        const contenido = new St.BoxLayout({
            style_class: 'isla-fila-notificacion-contenido',
            // St.Button centra a su hijo: se fuerza a ocupar todo y alinear a la izquierda.
            x_expand: true,
            x_align: Clutter.ActorAlign.FILL,
        });
        this._avatar = new Avatar({tamano: 34, tamanoInsignia: 15});

        const textos = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
        });
        const cabecera = new St.BoxLayout({style_class: 'isla-fila-notificacion-cabecera'});
        this._titulo = new St.Label({style_class: 'isla-fila-notificacion-titulo', x_expand: true});
        this._meta = new St.Label({style_class: 'isla-fila-notificacion-meta', y_align: Clutter.ActorAlign.CENTER});
        cabecera.add_child(this._titulo);
        cabecera.add_child(this._meta);
        this._contador = new St.Label({style_class: 'isla-alerta-contador'});
        this._cuerpo = new St.Label({style_class: 'isla-fila-notificacion-cuerpo'});
        textos.add_child(cabecera);
        textos.add_child(this._contador);
        textos.add_child(this._cuerpo);

        contenido.add_child(this._avatar);
        contenido.add_child(textos);

        // Fila y botón de cerrar son hermanos (no anidados) para que cada clic vaya a su sitio.
        const botonAbrir = new St.Button({
            style_class: 'isla-fila-notificacion-boton',
            child: contenido,
            x_expand: true,
            can_focus: true,
        });
        // Abre el chat con la notificación más reciente del grupo; las demás del chat se retiran.
        botonAbrir.connect('clicked', protegido('notificaciones: abrir chat', () => {
            const [ultimaId, ...anteriores] = this._grupo?.ids ?? [];
            anteriores.forEach(id => acciones.descartar(id));
            if (ultimaId)
                acciones.activar(ultimaId);
        }));

        this._botonResponder = new St.Button({
            style_class: 'isla-fila-notificacion-responder',
            child: new St.Icon({gicon: icono(ICONOS.RESPONDER), style_class: 'isla-fila-notificacion-responder-icono'}),
            y_align: Clutter.ActorAlign.CENTER,
            can_focus: true,
            accessible_name: 'Responder',
            visible: false,
        });
        this._botonResponder.connect('clicked', protegido('notificaciones: responder',
            () => this._grupo && acciones.responder(this._grupo.ultima)));
        agregarEfectoPulsacion(this._botonResponder);

        const botonCerrar = new St.Button({
            style_class: 'isla-fila-notificacion-cerrar',
            child: new St.Icon({icon_name: 'window-close-symbolic', icon_size: 12}),
            y_align: Clutter.ActorAlign.CENTER,
            can_focus: true,
        });
        botonCerrar.connect('clicked', protegido('notificaciones: descartar chat',
            () => (this._grupo?.ids ?? []).forEach(id => acciones.descartar(id))));
        agregarEfectoPulsacion(botonCerrar);

        this.add_child(botonAbrir);
        this.add_child(this._botonResponder);
        this.add_child(botonCerrar);
    }

    /**
     * @param {{ultima: object, ids: string[], cantidad: number}} grupo - Un chat.
     * @param {boolean} respuestasListas - Se puede responder desde la isla.
     */
    actualizar(grupo, respuestasListas) {
        this._grupo = grupo;
        this._botonResponder.visible = sePuedeResponder(grupo.ultima, respuestasListas);
        const datos = grupo.ultima;
        this._titulo.text = datos.titulo;
        const nombreApp = datos.aplicacion?.nombre ?? '';
        const hace = formatearHace(datos.marcaTiempoMs);
        this._meta.text = nombreApp ? `${nombreApp} · ${hace}` : hace;

        this._contador.text = grupo.cantidad > 1 ? textoMensajesNuevos(grupo.cantidad) : '';
        this._contador.visible = grupo.cantidad > 1;

        this._cuerpo.text = textoVisible({...datos, cantidad: grupo.cantidad});
        this._cuerpo.visible = Boolean(this._cuerpo.text);
        this._avatar.establecer({imagen: datos.imagen ?? null, iconoApp: datos.iconoApp ?? null});
    }
});

export const PaginaNotificaciones = GObject.registerClass(
class PaginaNotificaciones extends St.BoxLayout {
    /**
     * @param {object} acciones - {activar(id), descartar(id), limpiar(), responder(notificacion)}
     */
    _init(acciones) {
        super._init({
            style_class: 'isla-pagina isla-pagina-notificaciones',
            orientation: Clutter.Orientation.VERTICAL,
        });

        const cabecera = new St.BoxLayout({style_class: 'isla-pagina-notificaciones-cabecera'});
        cabecera.add_child(new St.Label({
            text: 'Notificaciones',
            style_class: 'isla-pagina-encabezado',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        }));
        const botonBorrar = new St.Button({
            label: 'Borrar',
            style_class: 'isla-boton-borrar',
            can_focus: true,
        });
        botonBorrar.connect('clicked', protegido('notificaciones: borrar todas', () => acciones.limpiar()));
        cabecera.add_child(botonBorrar);
        this.add_child(cabecera);

        this._lista = new St.BoxLayout({
            style_class: 'isla-lista-notificaciones',
            orientation: Clutter.Orientation.VERTICAL,
        });
        this.add_child(this._lista);

        this._filas = Array.from({length: FILAS_VISIBLES}, () => {
            const fila = new FilaNotificacion(acciones);
            fila.hide();
            this._lista.add_child(fila);
            return fila;
        });

        this._mas = new St.Label({style_class: 'isla-notificaciones-mas', x_align: Clutter.ActorAlign.CENTER});
        this.add_child(this._mas);
    }

    /**
     * @param {object[]} notificaciones - La más nueva primero.
     * @param {boolean} [respuestasListas=false] - Se puede responder desde la isla.
     */
    actualizar(notificaciones, respuestasListas = false) {
        const grupos = agruparPorChat(notificaciones);
        this._filas.forEach((fila, indice) => {
            const grupo = grupos[indice];
            fila.visible = Boolean(grupo);
            if (grupo)
                fila.actualizar(grupo, respuestasListas);
        });
        const restantes = grupos.length - FILAS_VISIBLES;
        this._mas.text = restantes > 0 ? `y ${restantes} más` : '';
        this._mas.visible = restantes > 0;
    }
});
