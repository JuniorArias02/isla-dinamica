// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaBandeja — lo que se arrastró a la isla (bandeja de archivos), un grupo por fila. Arriba,
 * las descargas del navegador en curso (al terminar, cada una pasa a ser una fila más):
 *
 *   Bandeja                                          Borrar
 *   ╭ [↓] video.mp4                                     ╮
 *   │     45 % · 12,4 MB · 3,1 MB/s                     │
 *   ╰     ━━━━━━━━━━━━━━━──────────────────  (con %)    ╯
 *   ╭ [▣] foto.png y 2 más                       🗀  ✕ ╮
 *   ╰     3 archivos · 52 min                          ╯
 *
 * Sin porcentaje (el navegador no lo dice) no hay barra: lo bajado y la velocidad, en vivo.
 *
 * Arrastrar una fila saca sus archivos hacia otra app (una carpeta, un correo, un chat). Tocarla
 * los copia (para pegarlos con Ctrl+V) y la isla se cierra. 🗀 los muestra en su carpeta; ✕ quita la fila; "Borrar", todas. Los
 * archivos nunca se tocan: solo se olvida dónde estaban. Las filas usan el aspecto de las
 * notificaciones (así cada estilo ya las dibuja).
 */

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {BANDEJA, DESCARGAS} from '../../constantes.js';
import {icono, ICONOS} from '../iconos.js';
import {protegido} from '../../registro.js';
import {agregarEfectoPulsacion} from '../animaciones.js';
import {BarraNivel} from '../componentes/barraNivel.js';
import {textoDescarga} from '../../../nucleo/dominio/descargas.js';
import {nombreDeGrupo, textoCantidad} from '../../../nucleo/dominio/bandeja.js';
import {textoTiempoRestante} from '../../../nucleo/dominio/portapapeles.js';

/** Un botón redondo pequeño de la fila (carpeta o borrar). */
function botonFila(gicon, nombre, alPulsar) {
    const boton = new St.Button({
        style_class: 'isla-fila-notificacion-cerrar',
        child: new St.Icon({gicon, icon_size: 13}),
        y_align: Clutter.ActorAlign.CENTER,
        can_focus: true,
        accessible_name: nombre,
    });
    boton.connect('clicked', alPulsar);
    agregarEfectoPulsacion(boton);
    return boton;
}

/** Un grupo de archivos de la lista. */
const FilaBandeja = GObject.registerClass(
class FilaBandeja extends St.BoxLayout {
    /** @param {object} acciones - {copiar(id), ofrecer(id, zona), mostrarEnCarpeta(id), quitar(id), enviarAlCelular(id)} */
    _init(acciones) {
        super._init({style_class: 'isla-fila-notificacion isla-fila-bandeja'});
        this._entrada = null;

        const contenido = new St.BoxLayout({style_class: 'isla-fila-notificacion-contenido', x_expand: true});
        this._icono = new St.Icon({style_class: 'isla-bandeja-fila-icono', y_align: Clutter.ActorAlign.CENTER});
        const textos = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._nombre = new St.Label({style_class: 'isla-bandeja-fila-nombre'});
        this._nombre.clutter_text.ellipsize = Pango.EllipsizeMode.MIDDLE;
        this._meta = new St.Label({style_class: 'isla-fila-notificacion-meta'});
        textos.add_child(this._nombre);
        textos.add_child(this._meta);
        contenido.add_child(this._icono);
        contenido.add_child(textos);

        // La fila y sus botones son hermanos (no anidados) para que cada clic vaya a su sitio.
        const botonCopiar = new St.Button({
            style_class: 'isla-fila-notificacion-boton isla-bandeja-boton',
            child: contenido,
            x_expand: true,
            can_focus: true,
        });
        botonCopiar.connect('clicked', protegido('bandeja: copiar',
            () => this._entrada && acciones.copiar(this._entrada.id)));
        // Con el puntero encima, la fila se puede arrastrar hacia otra app (el arrastre lo
        // empieza el receptor de la bandeja: el Shell no puede).
        botonCopiar.connect('notify::hover', protegido('bandeja: puntero en la fila', () => {
            if (!botonCopiar.hover || !this._entrada)
                return;
            const [x, y] = botonCopiar.get_transformed_position();
            const [ancho, alto] = botonCopiar.get_transformed_size();
            acciones.ofrecer(this._entrada.id, {x, y, ancho, alto});
        }));

        this.add_child(botonCopiar);
        // Con el celular de KDE Connect cerca: enviárselo.
        this._botonCelular = botonFila(icono(ICONOS.CELULAR), 'Enviar al celular', protegido('bandeja: enviar al celular',
            () => this._entrada && acciones.enviarAlCelular(this._entrada.id)));
        this.add_child(this._botonCelular);
        this.add_child(botonFila(icono(ICONOS.CARPETA), 'Mostrar en la carpeta', protegido('bandeja: mostrar en la carpeta',
            () => this._entrada && acciones.mostrarEnCarpeta(this._entrada.id))));
        this.add_child(botonFila(icono(ICONOS.CERRAR), 'Quitar', protegido('bandeja: quitar',
            () => this._entrada && acciones.quitar(this._entrada.id))));
    }

    /**
     * @param {object} entrada - Del núcleo (nucleo/dominio/bandeja.js).
     * @param {boolean} conCelular - Hay un celular al que enviarla.
     */
    actualizar(entrada, conCelular) {
        this._botonCelular.visible = conCelular;
        const anterior = this._entrada;
        this._entrada = entrada;
        if (anterior?.id !== entrada.id)
            this._icono.gicon = entrada.archivos[0]?.icono ?? icono(ICONOS.BANDEJA);
        this._nombre.text = nombreDeGrupo(entrada.archivos);
        this._meta.text = `${textoCantidad(entrada.archivos)} · ${textoTiempoRestante(entrada.venceMs, Date.now())}`;
    }
});

/** Una descarga en curso (solo se mira: el navegador es quien la maneja). */
const FilaDescarga = GObject.registerClass(
class FilaDescarga extends St.BoxLayout {
    _init() {
        super._init({style_class: 'isla-fila-notificacion isla-fila-descarga'});
        const contenido = new St.BoxLayout({style_class: 'isla-fila-notificacion-contenido isla-descarga-contenido', x_expand: true});
        contenido.add_child(new St.Icon({
            gicon: icono(ICONOS.DESCARGA),
            style_class: 'isla-descarga-fila-icono',
            y_align: Clutter.ActorAlign.CENTER,
        }));
        const textos = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._nombre = new St.Label({style_class: 'isla-bandeja-fila-nombre'});
        this._nombre.clutter_text.ellipsize = Pango.EllipsizeMode.MIDDLE;
        this._meta = new St.Label({style_class: 'isla-fila-notificacion-meta'});
        this._barra = new BarraNivel({
            estiloBarra: 'isla-descarga-barra',
            estiloRelleno: 'isla-descarga-relleno',
            x_expand: true,
        });
        textos.add_child(this._nombre);
        textos.add_child(this._meta);
        textos.add_child(this._barra);
        contenido.add_child(textos);
        this.add_child(contenido);
        this._progreso = null;
    }

    /** @param {object} descarga - {nombre, progreso, bytes, velocidad} (nucleo/dominio/descargas.js). */
    actualizar(descarga) {
        this._nombre.text = descarga.nombre;
        this._meta.text = textoDescarga(descarga);
        const {progreso} = descarga;
        this._barra.visible = progreso !== null;
        if (progreso !== null)
            this._barra.establecerFraccion(progreso, {duracionMs: this._progreso === null ? 0 : 400});
        this._progreso = progreso;
    }
});

export const PaginaBandeja = GObject.registerClass(
class PaginaBandeja extends St.BoxLayout {
    /** @param {object} acciones - {copiar(id), ofrecer(id, zona), mostrarEnCarpeta(id), quitar(id), limpiar()} */
    _init(acciones) {
        super._init({
            style_class: 'isla-pagina isla-pagina-notificaciones isla-pagina-bandeja',
            orientation: Clutter.Orientation.VERTICAL,
        });

        const cabecera = new St.BoxLayout({style_class: 'isla-pagina-notificaciones-cabecera'});
        cabecera.add_child(new St.Label({
            text: 'Bandeja',
            style_class: 'isla-pagina-encabezado',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        }));
        this._botonBorrar = new St.Button({label: 'Borrar', style_class: 'isla-boton-borrar', can_focus: true});
        this._botonBorrar.connect('clicked', protegido('bandeja: borrar todo', () => acciones.limpiar()));
        cabecera.add_child(this._botonBorrar);
        this.add_child(cabecera);

        const listaDescargas = new St.BoxLayout({
            style_class: 'isla-lista-notificaciones isla-lista-bandeja',
            orientation: Clutter.Orientation.VERTICAL,
        });
        this.add_child(listaDescargas);
        this._filasDescarga = Array.from({length: DESCARGAS.VISIBLES}, () => {
            const fila = new FilaDescarga();
            fila.hide();
            listaDescargas.add_child(fila);
            return fila;
        });

        const lista = new St.BoxLayout({
            style_class: 'isla-lista-notificaciones isla-lista-bandeja',
            orientation: Clutter.Orientation.VERTICAL,
        });
        this.add_child(lista);
        this._filas = Array.from({length: BANDEJA.MAXIMO}, () => {
            const fila = new FilaBandeja(acciones);
            fila.hide();
            lista.add_child(fila);
            return fila;
        });
    }

    /**
     * @param {object[]} entradas - El grupo más nuevo primero.
     * @param {object[]} [descargas=[]] - Descargas en curso, la más nueva primero.
     * @param {boolean} [conCelular=false] - Hay un celular de KDE Connect al que enviarlas.
     */
    actualizar(entradas, descargas = [], conCelular = false) {
        this._botonBorrar.visible = entradas.length > 0;
        this._filasDescarga.forEach((fila, indice) => {
            const descarga = descargas[indice];
            fila.visible = Boolean(descarga);
            if (descarga)
                fila.actualizar(descarga);
        });
        this._filas.forEach((fila, indice) => {
            const entrada = entradas[indice];
            fila.visible = Boolean(entrada);
            if (entrada)
                fila.actualizar(entrada, conCelular);
        });
    }
});
