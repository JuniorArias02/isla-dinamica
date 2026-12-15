// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Carrusel — páginas que se deslizan horizontalmente, como en el móvil.
 *
 * Formas de cambiar de página:
 *   - Arrastrar con el ratón o el dedo (Clutter.PanGesture), con resistencia en los bordes.
 *   - Deslizar con dos dedos A LOS LADOS en el touchpad (scroll suave horizontal).
 *   - La rueda del ratón: arriba/abajo (página anterior/siguiente) y a los lados.
 *   - Pulsar los puntos indicadores.
 *
 * Los dos dedos ARRIBA/ABAJO en el touchpad no se consumen: llegan a la tarjeta, que los usa
 * para cerrarse.
 *
 * Los puntos van debajo de las páginas, o en columna a la derecha si el estilo lo pide
 * (establecerPuntosVerticales): ahí ocupan el margen de la isla, sin quitar sitio a la página.
 *
 *   ┌──────────────────┐        ┌──────────────────┐ ·
 *   │     página       │        │     página       │ ▮
 *   └──────────────────┘        └──────────────────┘ ·
 *          · ▬ ·
 */

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {
    BLOQUEO_DESLIZAR_MS,
    DURACION_PAGINA_MS,
    RESORTES,
    UMBRAL_ARRASTRE_PAGINA,
    UMBRAL_DESLIZAR_TOUCHPAD,
    UMBRAL_RUEDA_PAGINA,
    VELOCIDAD_LANZAR,
} from '../../constantes.js';
import {protegido} from '../../registro.js';
import {animar, animarConResorte} from '../movimiento.js';

/** Resistencia al arrastrar más allá de la primera o la última página. */
const RESISTENCIA_BORDE = 0.3;


/** Tamaño de un punto (ancho, o alto en columna) y del punto de la página visible. */
const ANCHO_PUNTO_PX = 6;
const ANCHO_PUNTO_ACTIVO_PX = 18;
/** Cuánto se estrechan las páginas cuando los puntos van en columna, para no pegarse a ellos. */
const COLUMNA_PUNTOS_PX = 14;

export const Carrusel = GObject.registerClass(
class Carrusel extends St.BoxLayout {
    /**
     * @param {object} opciones
     * @param {number} opciones.anchoPagina - Ancho de cada página en píxeles.
     * @param {number} [opciones.margenLateral=0] - Margen a la derecha de las páginas, donde
     *   van los puntos en columna.
     * @param {Function} [opciones.alCambiarPagina] - Recibe el id de la página visible.
     */
    _init({anchoPagina, margenLateral = 0, alCambiarPagina}) {
        super._init({
            style_class: 'isla-carrusel',
            orientation: Clutter.Orientation.VERTICAL,
        });

        this._anchoBase = anchoPagina;
        this._anchoPagina = anchoPagina;
        this._alCambiarPagina = alCambiarPagina;
        this._margenLateral = margenLateral;
        this._paginas = [];
        this._indice = 0;
        this._acumuladoScroll = 0;
        this._acumuladoRueda = 0;
        this._idBloqueo = 0;
        this._puntosVerticales = false;

        // Ventana visible (recorta) y tira con todas las páginas en fila.
        this._ventana = new St.Widget({
            style_class: 'isla-carrusel-ventana',
            layout_manager: new Clutter.BinLayout(),
            width: anchoPagina,
            // Pegada a la izquierda (en un BinLayout la alineación solo cuenta con x_expand).
            x_align: Clutter.ActorAlign.START,
            x_expand: true,
            clip_to_allocation: true,
            reactive: true,
        });
        this._tira = new St.BoxLayout({
            x_align: Clutter.ActorAlign.START,
            y_align: Clutter.ActorAlign.START,
        });
        this._ventana.add_child(this._tira);
        // La zona de las páginas: también lleva los puntos cuando van en columna, encima.
        // Siempre del ancho completo: si las páginas se estrechan, la isla no cambia de tamaño.
        this._zona = new St.Widget({layout_manager: new Clutter.BinLayout(), width: anchoPagina});
        this._zona.add_child(this._ventana);
        this.add_child(this._zona);

        this._puntos = new St.BoxLayout({
            style_class: 'isla-puntos',
            x_align: Clutter.ActorAlign.CENTER,
        });
        this.add_child(this._puntos);

        this._configurarArrastre();
        this._ventana.connect('scroll-event', protegido('carrusel: deslizar',
            (_actor, evento) => this.alHacerScroll(evento), Clutter.EVENT_PROPAGATE));

        this.connect('destroy', () => {
            if (this._idBloqueo)
                GLib.source_remove(this._idBloqueo);
            this._idBloqueo = 0;
            this.soltarPaginas();
        });
    }

    /**
     * Saca las páginas sin destruirlas: pertenecen a quien las creó.
     */
    soltarPaginas() {
        for (const pagina of this._paginas)
            this._tira.remove_child(pagina.actor);
        this._paginas = [];
    }

    /**
     * Los puntos debajo de las páginas (false) o en columna a la derecha (true).
     * @param {boolean} verticales
     */
    establecerPuntosVerticales(verticales) {
        if (verticales === this._puntosVerticales)
            return;
        this._puntosVerticales = verticales;
        this._puntos.get_parent()?.remove_child(this._puntos);
        this._puntos.orientation = verticales ? Clutter.Orientation.VERTICAL : Clutter.Orientation.HORIZONTAL;
        if (verticales) {
            this._puntos.add_style_class_name('isla-puntos-verticales');
            // En un BinLayout la alineación a lo ancho solo cuenta con x_expand. (Sin y_expand:
            // haría crecer la isla hacia abajo; centrar a lo alto funciona sin él.)
            this._puntos.set({
                x_expand: true, y_expand: false,
                x_align: Clutter.ActorAlign.END, y_align: Clutter.ActorAlign.CENTER,
            });
            // Al centro del hueco entre la página (más estrecha) y el borde de la isla.
            this._puntos.translation_x = (this._margenLateral - COLUMNA_PUNTOS_PX) / 2 + ANCHO_PUNTO_PX / 2;
            this._zona.add_child(this._puntos);
        } else {
            this._puntos.remove_style_class_name('isla-puntos-verticales');
            this._puntos.set({
                x_expand: false,
                x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.FILL,
            });
            this._puntos.translation_x = 0;
            this.add_child(this._puntos);
        }
        this._fijarAnchoPagina(this._anchoBase - (verticales ? COLUMNA_PUNTOS_PX : 0));
        this._reconstruirPuntos();
        this._actualizarPuntos(false);
    }

    _fijarAnchoPagina(ancho) {
        this._anchoPagina = ancho;
        this._ventana.width = ancho;
        for (const pagina of this._paginas)
            pagina.actor.width = ancho;
        this._tira.remove_transition('translation-x');
        this._tira.translation_x = -this._indice * ancho;
        this.ajustarAltura();
    }

    /** @returns {string|null} Id de la página visible. */
    get paginaActual() {
        return this._paginas[this._indice]?.id ?? null;
    }

    /**
     * Define qué páginas existen. Si la página visible sigue existiendo, se mantiene.
     * @param {{id: string, actor: Clutter.Actor}[]} paginas
     */
    establecerPaginas(paginas) {
        const idsNuevos = paginas.map(p => p.id).join('|');
        const idsActuales = this._paginas.map(p => p.id).join('|');
        if (idsNuevos === idsActuales)
            return;

        const idVisible = this.paginaActual;

        for (const pagina of this._paginas)
            this._tira.remove_child(pagina.actor);
        this._paginas = paginas;
        for (const pagina of paginas) {
            pagina.actor.width = this._anchoPagina;
            this._tira.add_child(pagina.actor);
        }

        this._reconstruirPuntos();
        const nuevoIndice = Math.max(0, paginas.findIndex(p => p.id === idVisible));
        this._irAIndice(nuevoIndice, false);
    }

    /**
     * La ventana del carrusel toma el alto natural de la página visible
     * (las demás quedan recortadas). Así la isla se adapta a cada página.
     */
    ajustarAltura() {
        const pagina = this._paginas[this._indice];
        if (!pagina || !this.get_stage())
            return;
        const [, alto] = pagina.actor.get_preferred_height(this._anchoPagina);
        if (Math.abs(this._ventana.height - alto) >= 1)
            this._ventana.height = alto;
    }

    /**
     * Muestra una página concreta.
     * @param {string} id
     * @param {boolean} [conAnimacion=true]
     */
    irA(id, conAnimacion = true) {
        const indice = this._paginas.findIndex(p => p.id === id);
        if (indice >= 0)
            this._irAIndice(indice, conAnimacion);
    }

    /**
     * Página anterior (-1) o siguiente (1). En la primera o la última, se queda.
     * @param {number} paso
     */
    pasar(paso) {
        this._irAIndice(this._indice + paso, true);
    }

    // ───────────────────────── Navegación ─────────────────────────

    _irAIndice(indice, conAnimacion) {
        const limitado = Math.max(0, Math.min(indice, this._paginas.length - 1));
        const cambio = limitado !== this._indice;
        this._indice = limitado;

        const destino = -limitado * this._anchoPagina;
        this._tira.remove_transition('translation-x');
        if (conAnimacion) {
            // Las páginas se deslizan con resorte, como en el móvil.
            animarConResorte(this._tira, {translation_x: destino}, {resorte: RESORTES.CAPSULA});
        } else {
            this._tira.translation_x = destino;
        }

        this._actualizarPuntos(conAnimacion);
        this.ajustarAltura();
        if (cambio)
            this._alCambiarPagina?.(this.paginaActual);
    }

    _configurarArrastre() {
        const gesto = new Clutter.PanGesture({pan_axis: Clutter.PanAxis.X});

        gesto.connect('recognize', protegido('carrusel: inicio de arrastre', () => {
            this._tira.remove_transition('translation-x');
        }));

        gesto.connect('pan-update', protegido('carrusel: arrastrando', () => {
            const desplazamiento = gesto.get_accumulated_delta().get_x();
            const base = -this._indice * this._anchoPagina;
            const enBorde = (this._indice === 0 && desplazamiento > 0) ||
                (this._indice === this._paginas.length - 1 && desplazamiento < 0);
            this._tira.translation_x = base + desplazamiento * (enBorde ? RESISTENCIA_BORDE : 1);
        }));

        gesto.connect('end', protegido('carrusel: fin de arrastre', () => {
            const desplazamiento = gesto.get_accumulated_delta().get_x();
            const velocidad = gesto.get_velocity().get_x();
            const superaUmbral = Math.abs(desplazamiento) > this._anchoPagina * UMBRAL_ARRASTRE_PAGINA ||
                Math.abs(velocidad) > VELOCIDAD_LANZAR;

            let indice = this._indice;
            if (superaUmbral)
                indice += desplazamiento < 0 ? 1 : -1;
            this._irAIndice(indice, true);
        }));

        gesto.connect('cancel', protegido('carrusel: arrastre cancelado', () => this._irAIndice(this._indice, true)));

        this._ventana.add_action(gesto);
    }

    /**
     * Procesa un desplazamiento (touchpad o rueda). Público para que la vista que
     * contiene el carrusel lo use en toda su superficie, no solo sobre las páginas.
     * @returns {boolean} Clutter.EVENT_STOP si se usó; EVENT_PROPAGATE si son los dos dedos
     *   arriba/abajo del touchpad (cierran la isla).
     */
    alHacerScroll(evento) {
        const direccion = evento.get_scroll_direction();
        const dispositivo = evento.get_source_device();
        let paso = 0;

        if (direccion === Clutter.ScrollDirection.SMOOTH) {
            const [dx, dy] = evento.get_scroll_delta();
            if (Math.abs(dx) <= Math.abs(dy)) {
                // Lo vertical del touchpad es para cerrar la isla: se deja pasar a la tarjeta.
                // (Sin saber de dónde viene, se trata como touchpad.)
                if (!dispositivo || dispositivo.get_device_type() === Clutter.InputDeviceType.TOUCHPAD_DEVICE)
                    return Clutter.EVENT_PROPAGATE;
                // Rueda del ratón: abajo = página siguiente.
                this._acumuladoRueda += dy;
                if (Math.abs(this._acumuladoRueda) >= UMBRAL_RUEDA_PAGINA)
                    paso = this._acumuladoRueda > 0 ? 1 : -1;
            } else {
                this._acumuladoScroll += dx;
                if (Math.abs(this._acumuladoScroll) >= UMBRAL_DESLIZAR_TOUCHPAD)
                    paso = this._acumuladoScroll > 0 ? 1 : -1;
            }
        } else if (direccion === Clutter.ScrollDirection.RIGHT || direccion === Clutter.ScrollDirection.DOWN) {
            paso = 1;
        } else if (direccion === Clutter.ScrollDirection.LEFT || direccion === Clutter.ScrollDirection.UP) {
            paso = -1;
        }

        if (this._paginas.length < 2)
            return Clutter.EVENT_STOP;

        if (paso !== 0 && !this._idBloqueo) {
            this._acumuladoScroll = 0;
            this._acumuladoRueda = 0;
            this._irAIndice(this._indice + paso, true);
            // Evita pasar varias páginas con un solo gesto largo.
            this._idBloqueo = GLib.timeout_add(GLib.PRIORITY_DEFAULT, BLOQUEO_DESLIZAR_MS, () => {
                this._idBloqueo = 0;
                this._acumuladoScroll = 0;
                this._acumuladoRueda = 0;
                return GLib.SOURCE_REMOVE;
            });
        }
        return Clutter.EVENT_STOP;
    }

    // ───────────────────────── Puntos indicadores ─────────────────────────

    _reconstruirPuntos() {
        this._puntos.destroy_all_children();
        this._paginas.forEach((pagina, indice) => {
            const punto = new St.Button({style_class: 'isla-punto', can_focus: false});
            punto.set_size(ANCHO_PUNTO_PX, ANCHO_PUNTO_PX);
            punto.connect('clicked', () => this._irAIndice(indice, true));
            this._puntos.add_child(punto);
        });
        this._puntos.visible = this._paginas.length > 1;
    }

    _actualizarPuntos(conAnimacion) {
        this._puntos.get_children().forEach((punto, indice) => {
            const activo = indice === this._indice;
            if (activo)
                punto.add_style_class_name('isla-punto-activo');
            else
                punto.remove_style_class_name('isla-punto-activo');

            // El punto de la página visible se alarga: a lo ancho, o a lo alto en columna.
            const largo = activo ? ANCHO_PUNTO_ACTIVO_PX : ANCHO_PUNTO_PX;
            const medida = this._puntosVerticales ? 'height' : 'width';
            punto.remove_transition(medida);
            if (conAnimacion)
                animar(punto, {[medida]: largo, duration: DURACION_PAGINA_MS, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
            else
                punto[medida] = largo;
        });
    }
});
