// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * WidgetMusica — la música en un widget que se pone en cualquier parte de la pantalla.
 *
 *   Pequeño:   ╭──────────────────────────────╮
 *              │ [▣] Canción               (⏸) │   portada, título, artista y pausar/reanudar
 *              │     Artista                   │
 *              ╰──────────────────────────────╯
 *   Abierto:   la página Música de la isla, igual (portada, barra, anterior/siguiente…).
 *
 * - Se arrastra a donde se quiera y recuerda el sitio (ajuste `widget-musica-posicion`).
 * - Tocarlo lo abre; con el puntero fuera unos segundos, vuelve a ser pequeño.
 * - Solo se ve con música. Con una película o un juego en pantalla completa, se esconde.
 * - Tiene el fondo de la isla abierta (misma clase): cada estilo lo pinta igual.
 */

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Mtk from 'gi://Mtk';
import Pango from 'gi://Pango';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {
    ALCANCE_LUZ_TARJETA_PX,
    ANCHO_EXPANDIDO_PX,
    BRILLO_VIDRIO_TARJETA,
    RADIO_TARJETA_PX,
    RESORTES,
    RETRASO_CONTENIDO_MS,
    TIPOS_PISTA,
    WIDGET_MUSICA,
} from '../constantes.js';
import {AJUSTES, ajuste, guardarAjuste} from '../ajustes.js';
import {protegido} from '../registro.js';
import {ICONOS} from './iconos.js';
import {animar, animarConResorte, entrarConDesenfoque, restablecerContenido, salirConDesenfoque} from './movimiento.js';
import {BotonControl} from './componentes/botonControl.js';
import {Caratula} from './componentes/caratula.js';
import {CapaTinte} from './componentes/capaTinte.js';
import {LuzVidrio} from './componentes/luzVidrio.js';
import {Vidrio} from './componentes/vidrio.js';
import {PaginaMusica} from './vistas/paginaMusica.js';

export const WidgetMusica = GObject.registerClass(
class WidgetMusica extends St.Widget {
    /**
     * @param {object} multimedia - Las mismas acciones que la página Música de la isla.
     */
    _init(multimedia) {
        super._init({
            style_class: 'isla-tarjeta-flotante isla-widget-musica',
            layout_manager: new Clutter.BinLayout(),
            reactive: true,
            track_hover: true,
            visible: false,
            opacity: 0,
        });

        this._pista = null;
        this._activado = false;
        this._abierto = false;
        this._idEncoger = 0;
        this._arrastrando = false;
        this._contenido = null;
        this._seVe = false;
        this._tapado = false;

        // Las mismas capas que la isla abierta: vidrio, color de la canción, brillo y luz.
        this._vidrio = new Vidrio({radio: RADIO_TARJETA_PX, conVentanas: true, brillo: BRILLO_VIDRIO_TARJETA});
        this._vidrio.visible = false;
        // Al arrastrarlo, el vidrio muestra lo que hay detrás del sitio nuevo.
        this._vidrio.seguirPosicionDe(this);
        this.add_child(this._vidrio);
        this._tinte = new CapaTinte({claseExtra: 'tarjeta'});
        this.add_child(this._tinte);
        this.add_child(new St.Widget({style_class: 'isla-cristal-brillo', x_expand: true, y_expand: true}));
        this._lienzo = new St.Widget({
            layout_manager: new Clutter.BinLayout(),
            clip_to_allocation: true,
            x_expand: true,
            y_expand: true,
        });
        this.add_child(this._lienzo);
        this._luz = new LuzVidrio({radio: RADIO_TARJETA_PX, alcance: ALCANCE_LUZ_TARJETA_PX});
        this.add_child(this._luz);

        this._compacto = this._crearCompacto(multimedia);
        this._paginaAbierta = new St.BoxLayout({
            style_class: 'isla-widget-musica-abierto',
            orientation: Clutter.Orientation.VERTICAL,
        });
        this._pagina = new PaginaMusica(multimedia);
        this._paginaAbierta.add_child(this._pagina);

        this._cambiarContenido(this._compacto, false);
        this._configurarArrastre();

        this.connect('motion-event', (_actor, evento) => {
            const [x, y] = evento.get_coords();
            this._luz.seguir(x, y);
            return Clutter.EVENT_PROPAGATE;
        });
        this.connect('notify::hover', protegido('widget de música: puntero', () => {
            if (!this.hover)
                this._luz.apagar();
            this._programarEncoger();
        }));

        this.connect('destroy', () => {
            this._cancelarEncoger();
            for (const contenido of [this._compacto, this._paginaAbierta]) {
                if (contenido.get_parent())
                    contenido.get_parent().remove_child(contenido);
                contenido.destroy();
            }
        });
    }

    /**
     * Lo que el estilo elegido pide (lo llama GestorEstilos), como la isla abierta.
     * @param {import('./estilos/estilos.js').DefinicionEstilo} definicion
     */
    establecerEstilo({vidrio, luzQueSigue, tinte}) {
        this._vidrio.visible = Boolean(vidrio);
        if (vidrio)
            this._vidrio.establecerTipo(vidrio);
        this._luz.visible = luzQueSigue;
        if (!luzQueSigue)
            this._luz.apagar();
        this._tinte.establecerOpacidades(tinte);
    }

    /**
     * Encendido o apagado (ajuste "Widget de música").
     * @param {boolean} activado
     */
    establecerActivado(activado) {
        this._activado = activado;
        this._sincronizarVisible();
    }

    /**
     * La canción que suena (la misma que ve la isla). Sin música, el widget se esconde.
     * @param {object|null} pista
     * @param {boolean} [tapado=false] - Hay una película o un juego en pantalla completa en su pantalla.
     */
    actualizar(pista, tapado = false) {
        this._tapado = tapado;
        // Un audio de un chat no es música: el widget sigue con la canción o se esconde.
        this._pista = pista && pista.tipo !== TIPOS_PISTA.AUDIO ? pista : null;
        if (this._pista) {
            this._pagina.actualizar(this._pista);
            this._pintarCompacto(this._pista);
            this._tinte.establecerColor(this._pista.colorPortada ?? null);
        }
        this._sincronizarVisible();
        if (this._seVe)
            this._ajustarTamano(true);
    }

    /** Abre el widget (como al tocarlo). */
    abrir() {
        if (this._abierto || !this._seVe)
            return;
        this._abierto = true;
        this._cambiarContenido(this._paginaAbierta, true);
        this._pagina.establecerActiva(true);
        this._ajustarTamano(true);
        this._programarEncoger();
    }

    /** Vuelve a ser pequeño. */
    encoger() {
        this._cancelarEncoger();
        if (!this._abierto)
            return;
        this._abierto = false;
        this._pagina.establecerActiva(false);
        this._cambiarContenido(this._compacto, true);
        this._ajustarTamano(true);
    }

    get abierto() {
        return this._abierto;
    }

    /** @returns {number} La pantalla en la que está (la de su centro). */
    get indiceMonitor() {
        return this._monitorEn(this.x, this.y, this.width, this.height);
    }

    // ───────────────────────── Construcción ─────────────────────────

    _crearCompacto(multimedia) {
        const caja = new St.BoxLayout({style_class: 'isla-widget-musica-compacto'});

        this._caratula = new Caratula({claseTamano: 'isla-caratula-widget'});
        const textos = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._titulo = new St.Label({style_class: 'isla-widget-musica-titulo'});
        this._artista = new St.Label({style_class: 'isla-widget-musica-artista'});
        for (const etiqueta of [this._titulo, this._artista]) {
            etiqueta.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            textos.add_child(etiqueta);
        }
        const contenidoInfo = new St.BoxLayout({style_class: 'isla-widget-musica-info-caja', x_expand: true});
        contenidoInfo.add_child(this._caratula);
        contenidoInfo.add_child(textos);
        // Tocar la portada o el título abre el widget.
        const info = new St.Button({
            style_class: 'isla-widget-musica-info',
            child: contenidoInfo,
            x_expand: true,
            accessible_name: 'Abrir el widget de música',
        });
        info.connect('clicked', protegido('widget de música: abrir', () => this.abrir()));

        this._botonAlternar = new BotonControl({
            nombreIcono: ICONOS.REPRODUCIR,
            alPulsar: () => multimedia.alternar(),
        });

        caja.add_child(info);
        caja.add_child(this._botonAlternar);
        return caja;
    }

    _pintarCompacto(pista) {
        const cargando = Boolean(pista.cargando);
        this._caratula.establecerCargando(cargando);
        if (!cargando)
            this._caratula.establecer(pista.urlCaratula);
        this._titulo.text = pista.titulo || pista.aplicacion || '';
        this._artista.text = pista.artista || pista.album || pista.aplicacion || '';
        this._artista.visible = Boolean(this._artista.text);
        this._botonAlternar.establecerIcono(pista.reproduciendo ? ICONOS.PAUSA : ICONOS.REPRODUCIR);
        this._botonAlternar.establecerHabilitado(pista.puedeAlternar);
    }

    /**
     * Arrastrar el widget lo mueve; al soltarlo, recuerda el sitio. (Un arrastre que
     * empieza sobre un botón también lo mueve: el gesto le gana al clic.)
     */
    _configurarArrastre() {
        const gesto = new Clutter.PanGesture();
        let origen = [0, 0];
        gesto.connect('recognize', protegido('widget de música: empezar a mover', () => {
            this._arrastrando = true;
            this._cancelarEncoger();
            this.remove_transition('x');
            this.remove_transition('y');
            origen = [this.x, this.y];
        }));
        gesto.connect('pan-update', protegido('widget de música: mover', () => {
            const delta = gesto.get_accumulated_delta();
            const [x, y] = this._limitar(origen[0] + delta.get_x(), origen[1] + delta.get_y(), this.width, this.height);
            this.set_position(x, y);
        }));
        const soltar = protegido('widget de música: soltar', () => {
            this._arrastrando = false;
            // El sitio guardado es la esquina de arriba a la izquierda.
            guardarAjuste(AJUSTES.WIDGET_MUSICA_POSICION, [Math.round(this.x), Math.round(this.y)]);
            this._programarEncoger();
        });
        gesto.connect('end', soltar);
        gesto.connect('cancel', soltar);
        this.add_action(gesto);
        this._gestoArrastre = gesto;
    }

    // ───────────────────────── Métodos privados ─────────────────────────

    _sincronizarVisible() {
        const debeVerse = this._activado && Boolean(this._pista) && !this._tapado;
        if (debeVerse === this._seVe)
            return;
        this._seVe = debeVerse;
        this.remove_transition('opacity');
        if (debeVerse) {
            if (!this.visible) {
                this.show();
                this._ajustarTamano(false);
            }
            animar(this, {opacity: 255, duration: WIDGET_MUSICA.FUNDIDO_MS});
            return;
        }
        this.encoger();
        animar(this, {
            opacity: 0,
            duration: WIDGET_MUSICA.FUNDIDO_MS,
            onComplete: () => {
                if (!this._seVe)
                    this.hide();
            },
        });
    }

    _cambiarContenido(nuevo, conAnimacion) {
        const anterior = this._contenido;
        this._contenido = nuevo;
        if (anterior) {
            const quitar = () => {
                if (anterior !== this._contenido && anterior.get_parent() === this._lienzo) {
                    this._lienzo.remove_child(anterior);
                    restablecerContenido(anterior);
                }
            };
            if (conAnimacion)
                salirConDesenfoque(anterior, quitar);
            else
                quitar();
        }
        if (nuevo.get_parent() !== this._lienzo)
            this._lienzo.add_child(nuevo);
        this._lienzo.set_child_above_sibling(nuevo, null);
        nuevo.set({x_align: Clutter.ActorAlign.START, y_align: Clutter.ActorAlign.START});
        if (conAnimacion)
            entrarConDesenfoque(nuevo, {retraso: RETRASO_CONTENIDO_MS});
    }

    /** Tamaño del contenido que se ve, y sitio (pegado a lo guardado, sin salirse de la pantalla). */
    _ajustarTamano(conAnimacion) {
        if (this._arrastrando)
            return;
        const ancho = this._abierto ? ANCHO_EXPANDIDO_PX : WIDGET_MUSICA.ANCHO_PX;
        this._contenido.width = ancho;
        const [, alto] = this._contenido.get_preferred_height(ancho);
        const [xGuardado, yGuardado] = this._sitioGuardado(ancho, alto);
        const [x, y] = this._limitar(xGuardado, yGuardado, ancho, alto);
        const destino = {x, y, width: ancho, height: Math.ceil(alto)};
        if (!conAnimacion) {
            this.set(destino);
            return;
        }
        if (Math.abs(this.width - destino.width) < 1 && Math.abs(this.height - destino.height) < 1 &&
            Math.abs(this.x - x) < 1 && Math.abs(this.y - y) < 1)
            return;
        animarConResorte(this, {x, width: destino.width}, {resorte: RESORTES.APERTURA_ANCHO});
        animarConResorte(this, {y, height: destino.height}, {resorte: RESORTES.APERTURA_ALTO});
    }

    /** El sitio guardado, o abajo a la derecha de la pantalla principal la primera vez. */
    _sitioGuardado(ancho, alto) {
        const guardado = ajuste(AJUSTES.WIDGET_MUSICA_POSICION);
        if (Array.isArray(guardado) && guardado.length === 2)
            return guardado;
        const area = Main.layoutManager.getWorkAreaForMonitor(Main.layoutManager.primaryIndex);
        return [area.x + area.width - ancho - WIDGET_MUSICA.MARGEN_PX, area.y + area.height - alto - WIDGET_MUSICA.MARGEN_PX];
    }

    /**
     * Que no se salga de la pantalla en la que está (la del centro del widget; si no hay
     * ninguna, la principal). Abierto cerca de un borde, crece hacia dentro.
     */
    _limitar(x, y, ancho, alto) {
        const area = Main.layoutManager.getWorkAreaForMonitor(this._monitorEn(x, y, ancho, alto));
        const margen = WIDGET_MUSICA.MARGEN_PX;
        const limitarEje = (valor, inicio, largo, tamano) =>
            Math.round(Math.max(inicio + margen, Math.min(valor, inicio + largo - tamano - margen)));
        return [limitarEje(x, area.x, area.width, ancho), limitarEje(y, area.y, area.height, alto)];
    }

    _monitorEn(x, y, ancho, alto) {
        const rect = new Mtk.Rectangle({x: Math.round(x + ancho / 2), y: Math.round(y + alto / 2), width: 1, height: 1});
        const indice = global.display.get_monitor_index_for_rect(rect);
        return indice < 0 ? Main.layoutManager.primaryIndex : indice;
    }

    /** Abierto y con el puntero fuera: vuelve a ser pequeño en unos segundos. */
    _programarEncoger() {
        this._cancelarEncoger();
        if (!this._abierto || this.hover || this._arrastrando)
            return;
        // Temporizador de una sola vez (como el cierre automático de la isla).
        this._idEncoger = GLib.timeout_add(GLib.PRIORITY_DEFAULT, WIDGET_MUSICA.ENCOGER_MS,
            protegido('widget de música: encoger', () => {
                this._idEncoger = 0;
                this.encoger();
                return GLib.SOURCE_REMOVE;
            }, GLib.SOURCE_REMOVE));
    }

    _cancelarEncoger() {
        if (this._idEncoger) {
            GLib.source_remove(this._idEncoger);
            this._idEncoger = 0;
        }
    }
});
