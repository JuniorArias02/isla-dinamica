// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaTelefono — el celular vinculado con KDE Connect:
 *
 *   Celular                                [🔔 Hacer sonar]
 *   ╭ [▯]  Mi celular                       ( 82 ) ╮
 *   │      82 % · Cargando                          │
 *   ╰      ▂▄▆█ 4G                                  ╯
 *   ╭ Canción                        ⏮  ⏯  ⏭ ╮      (si suena algo en el celular)
 *   ╰ Artista                                 ╯
 *   Mensajes                                         (las últimas conversaciones de SMS)
 *   ● Ana          Hola, ¿vienes?
 *     +57 300…     Tú: Listo
 *   [ Responder a Ana…            ] (➤)              (al tocar una conversación)
 *
 * Usa el aspecto de la página de los auriculares y de las notificaciones (así cada estilo ya
 * la dibuja). Lo que el celular no dice (la cobertura de una tableta, la batería con esa parte
 * apagada, los SMS sin permiso) no sale. Al tocar el campo, la isla toma el teclado (como en
 * las notas).
 */

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {LARGO_MAXIMO_SMS, TELEFONO} from '../../constantes.js';
import {icono, ICONOS} from '../iconos.js';
import {protegido} from '../../registro.js';
import {agregarEfectoPulsacion} from '../animaciones.js';
import {IndicadorBateria} from '../componentes/anilloBateria.js';
import {COLORES_ARO} from '../componentes/anilloProgreso.js';
import {BotonControl} from '../componentes/botonControl.js';
import {CampoTexto} from '../componentes/campoTexto.js';
import {textoBateria} from '../../../nucleo/dominio/telefono.js';

/** Una conversación de SMS de la lista: tocarla prepara la respuesta. */
const FilaConversacion = GObject.registerClass(
class FilaConversacion extends St.Button {
    /** @param {(conversacion: object) => void} alElegir */
    _init(alElegir) {
        super._init({style_class: 'isla-fila-notificacion isla-fila-notificacion-boton isla-telefono-conversacion', can_focus: true, x_expand: true});
        this._conversacion = null;
        const contenido = new St.BoxLayout({style_class: 'isla-fila-notificacion-contenido', x_expand: true});
        this._punto = new St.Widget({style_class: 'isla-telefono-sin-leer', y_align: Clutter.ActorAlign.CENTER});
        const textos = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true});
        this._contacto = new St.Label({style_class: 'isla-fila-notificacion-titulo'});
        this._contacto.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        this._texto = new St.Label({style_class: 'isla-fila-notificacion-cuerpo'});
        this._texto.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        textos.add_child(this._contacto);
        textos.add_child(this._texto);
        contenido.add_child(this._punto);
        contenido.add_child(textos);
        this.set_child(contenido);
        this.connect('clicked', protegido('celular: elegir conversación', () => this._conversacion && alElegir(this._conversacion)));
        agregarEfectoPulsacion(this);
    }

    /** @param {import('../../../nucleo/dominio/telefono.js').Conversacion} conversacion */
    actualizar(conversacion) {
        this._conversacion = conversacion;
        this._contacto.text = conversacion.contacto;
        this._texto.text = conversacion.texto;
        this._punto.opacity = conversacion.leida ? 0 : 255;
    }
});

export const PaginaTelefono = GObject.registerClass(
class PaginaTelefono extends St.BoxLayout {
    /**
     * @param {object} acciones - {hacerSonar(id), controlarMusica(id, accion), responder(id, conversacion, texto)
     *   → Promise<boolean>, escribir(bool)}: `escribir(true)` pide el teclado para el campo (lo da la isla).
     */
    _init(acciones) {
        super._init({
            style_class: 'isla-pagina isla-pagina-telefono',
            orientation: Clutter.Orientation.VERTICAL,
        });
        this._acciones = acciones;
        this._telefono = null;
        /** La conversación que se está respondiendo, o null. */
        this._respondiendoA = null;

        const cabecera = new St.BoxLayout({style_class: 'isla-telefono-cabecera'});
        cabecera.add_child(new St.Label({text: 'Celular', style_class: 'isla-pagina-encabezado', x_expand: true}));
        this.add_child(cabecera);
        this.add_child(this._crearTarjeta());
        this.add_child(this._crearMusica());
        this.add_child(this._crearMensajes());

        const sonar = new St.BoxLayout({style_class: 'isla-telefono-sonar-contenido'});
        sonar.add_child(new St.Icon({gicon: icono(ICONOS.CAMPANA), style_class: 'isla-telefono-sonar-icono'}));
        sonar.add_child(new St.Label({text: 'Hacer sonar', y_align: Clutter.ActorAlign.CENTER}));
        this._botonSonar = new St.Button({
            style_class: 'isla-telefono-sonar',
            child: sonar,
            can_focus: true,
            y_align: Clutter.ActorAlign.START,
            accessible_name: 'Hacer sonar el celular',
        });
        this._botonSonar.connect('clicked', protegido('celular: hacer sonar', () => {
            if (this._telefono)
                acciones.hacerSonar(this._telefono.id);
        }));
        agregarEfectoPulsacion(this._botonSonar);
        cabecera.add_child(this._botonSonar);
    }

    /** Nombre, batería y cobertura. */
    _crearTarjeta() {
        const fila = new St.BoxLayout({style_class: 'isla-fila-dispositivo', orientation: Clutter.Orientation.VERTICAL});
        const cabecera = new St.BoxLayout({style_class: 'isla-dispositivo-cabecera'});
        cabecera.add_child(new St.Bin({
            style_class: 'isla-dispositivo-icono-caja',
            y_align: Clutter.ActorAlign.CENTER,
            child: new St.Icon({gicon: icono(ICONOS.CELULAR), style_class: 'isla-dispositivo-icono'}),
        }));
        const textos = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
        });
        this._nombre = new St.Label({style_class: 'isla-dispositivo-nombre'});
        this._nombre.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        this._estado = new St.Label({style_class: 'isla-dispositivo-estado'});
        textos.add_child(this._nombre);
        textos.add_child(this._estado);

        // Cobertura: barras de menor a mayor y el tipo de red.
        this._senal = new St.BoxLayout({style_class: 'isla-telefono-senal'});
        this._barras = Array.from({length: TELEFONO.BARRAS}, (_, indice) => {
            const barra = new St.Widget({
                style_class: `isla-senal-barra isla-senal-barra-${indice + 1}`,
                y_align: Clutter.ActorAlign.END,
            });
            this._senal.add_child(barra);
            return barra;
        });
        this._red = new St.Label({style_class: 'isla-telefono-red', y_align: Clutter.ActorAlign.END});
        this._senal.add_child(this._red);
        textos.add_child(this._senal);

        this._bateria = new IndicadorBateria({diametro: 54, grosor: 5});
        cabecera.add_child(textos);
        cabecera.add_child(this._bateria);
        fila.add_child(cabecera);
        return fila;
    }

    /** Lo que suena en el celular, con anterior / reproducir-pausar / siguiente. */
    _crearMusica() {
        this._musica = new St.BoxLayout({style_class: 'isla-baldosa isla-telefono-musica'});
        const textos = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        this._cancion = new St.Label({style_class: 'isla-fila-notificacion-titulo'});
        this._cancion.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        this._artista = new St.Label({style_class: 'isla-fila-notificacion-meta'});
        this._artista.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        textos.add_child(this._cancion);
        textos.add_child(this._artista);
        this._musica.add_child(textos);
        const boton = (nombreIcono, accion) => new BotonControl({
            nombreIcono,
            alPulsar: () => this._telefono && this._acciones.controlarMusica(this._telefono.id, accion),
        });
        this._botonPausa = boton(ICONOS.REPRODUCIR, 'reproducirPausar');
        this._musica.add_child(boton(ICONOS.ANTERIOR, 'anterior'));
        this._musica.add_child(this._botonPausa);
        this._musica.add_child(boton(ICONOS.SIGUIENTE, 'siguiente'));
        return this._musica;
    }

    /** Las últimas conversaciones de SMS y el campo para responder. */
    _crearMensajes() {
        this._mensajes = new St.BoxLayout({style_class: 'isla-telefono-mensajes', orientation: Clutter.Orientation.VERTICAL});
        this._mensajes.add_child(new St.Label({text: 'Mensajes', style_class: 'isla-telefono-seccion'}));
        const lista = new St.BoxLayout({style_class: 'isla-lista-notificaciones', orientation: Clutter.Orientation.VERTICAL});
        this._filas = Array.from({length: TELEFONO.CONVERSACIONES_VISIBLES}, () => {
            const fila = new FilaConversacion(conversacion => this._elegir(conversacion));
            fila.hide();
            lista.add_child(fila);
            return fila;
        });
        this._mensajes.add_child(lista);

        this._filaRespuesta = new St.BoxLayout({style_class: 'isla-notas-escribir isla-telefono-responder'});
        this._campo = new CampoTexto({pista: 'Responder…', largoMaximo: LARGO_MAXIMO_SMS, alActivar: () => this._enviar()});
        this._campo.add_style_class_name('isla-captura-clic');
        this._campo.texto.connect('key-focus-in', protegido('celular: escribir', () => this._acciones.escribir(true)));
        this._filaRespuesta.add_child(this._campo);
        const botonEnviar = new St.Button({
            style_class: 'isla-notas-agregar',
            child: new St.Icon({gicon: icono(ICONOS.ENVIAR), style_class: 'isla-notas-agregar-icono'}),
            y_align: Clutter.ActorAlign.CENTER,
            can_focus: true,
            accessible_name: 'Enviar el mensaje',
        });
        botonEnviar.connect('clicked', protegido('celular: enviar SMS', () => this._enviar()));
        agregarEfectoPulsacion(botonEnviar);
        this._filaRespuesta.add_child(botonEnviar);
        this._filaRespuesta.hide();
        this._mensajes.add_child(this._filaRespuesta);
        return this._mensajes;
    }

    /** @returns {Clutter.Text} Lo que recibe el teclado al responder un SMS. */
    get foco() {
        return this._campo.texto;
    }

    /** La isla soltó el teclado: el campo deja de verse activo. */
    soltarFoco() {
        if (global.stage.get_key_focus() === this._campo.texto)
            global.stage.set_key_focus(null);
    }

    /** @param {import('../../../nucleo/dominio/telefono.js').Telefono|null} telefono */
    actualizar(telefono) {
        const anterior = this._telefono;
        this._telefono = telefono;
        if (!telefono)
            return;
        this._nombre.text = telefono.nombre;
        this._estado.text = textoBateria(telefono);
        this._bateria.establecerColorFijo(telefono.cargando ? COLORES_ARO.VERDE : null);
        this._bateria.establecer(telefono.bateria, {desdeCero: anterior?.id !== telefono.id});

        this._senal.visible = telefono.senal !== null || telefono.red !== null;
        this._barras.forEach((barra, indice) => {
            barra.visible = telefono.senal !== null;
            if (indice < (telefono.senal ?? 0))
                barra.add_style_class_name('activa');
            else
                barra.remove_style_class_name('activa');
        });
        this._red.text = telefono.red ?? '';
        this._red.visible = telefono.red !== null;

        const musica = telefono.musica;
        this._musica.visible = Boolean(musica);
        if (musica) {
            this._cancion.text = musica.titulo;
            this._artista.text = musica.artista;
            this._artista.visible = Boolean(musica.artista);
            this._botonPausa.establecerIcono(musica.sonando ? ICONOS.PAUSA : ICONOS.REPRODUCIR);
        }

        const conversaciones = telefono.conversaciones ?? [];
        this._mensajes.visible = conversaciones.length > 0;
        this._filas.forEach((fila, indice) => {
            const conversacion = conversaciones[indice];
            fila.visible = Boolean(conversacion);
            if (conversacion)
                fila.actualizar(conversacion);
        });
        // La conversación que se respondía ya no está (otro celular, o salió de la lista): se cierra.
        if (this._respondiendoA && (anterior?.id !== telefono.id ||
            !conversaciones.some(conversacion => conversacion.id === this._respondiendoA.id)))
            this._cerrarRespuesta();
    }

    /** Tocar una conversación: el campo para responderla. Tocarla otra vez lo cierra. */
    _elegir(conversacion) {
        if (this._respondiendoA?.id === conversacion.id) {
            this._cerrarRespuesta();
            return;
        }
        this._respondiendoA = conversacion;
        this._campo.pista = `Responder a ${conversacion.contacto}…`;
        this._filaRespuesta.show();
        this._campo.enfocar();
    }

    _cerrarRespuesta() {
        this._respondiendoA = null;
        this._campo.valor = '';
        this._filaRespuesta.hide();
        this._acciones.escribir(false);
    }

    async _enviar() {
        const texto = this._campo.valor.trim();
        const conversacion = this._respondiendoA;
        if (!texto || !conversacion || !this._telefono)
            return;
        const enviado = await this._acciones.responder(this._telefono.id, conversacion.id, texto);
        // Si no salió, el texto se queda para intentarlo otra vez.
        if (enviado && this._respondiendoA?.id === conversacion.id)
            this._cerrarRespuesta();
    }
});
