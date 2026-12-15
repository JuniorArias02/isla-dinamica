// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaTemporizador — página del carrusel para el temporizador de la isla.
 *
 *   Sin temporizador:   [ Temporizador | Enfoque ]          ← dos pestañas
 *
 *     Temporizador:        00     05     00
 *                       ╭ 00 h ─ 05 min ─ 00 s ╮   (▶)    ← ruedas (estilo iPhone) + Iniciar
 *                          01     06     01
 *                       (1 min) (5 min) (15 min) (30 min) ← atajos: arrancan al instante
 *
 *     Enfoque:          ◯ 25:00   Enfoque de 25 min        (▶)
 *                                 · 5 min de descanso
 *                                 · 15 min cada 4 rondas
 *                                 · No molestar mientras trabajas
 *
 *   En marcha / en pausa:   ◯ 4:32    ENFOQUE · RONDA 1
 *                                     Termina a las 2:53 p. m.
 *                                     [+1 min]  (⏸)  (✕)
 *
 *   Terminado:              ◯ 0:00    ¡TIEMPO CUMPLIDO!   [+1 min] [Listo]
 *
 * El anillo va naranja en el temporizador, rojo mientras se trabaja y verde en el descanso;
 * al acabar el descanso, "Otra ronda". La hora de fin sigue el formato de reloj de GNOME.
 */

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {ENFOQUE, ESTADOS_TEMPORIZADOR, FASES_ENFOQUE, PRESETS_TEMPORIZADOR_MIN} from '../../constantes.js';
import {protegido} from '../../registro.js';
import {ajuste, AJUSTES} from '../../ajustes.js';
import {icono, ICONOS} from '../iconos.js';
import {agregarEfectoPulsacion, aparecerConRebote} from '../animaciones.js';
import {formatearCuentaAtras} from '../../../nucleo/presentacion/formato.js';
import {AnilloProgreso, COLORES_ARO} from '../componentes/anilloProgreso.js';
import {BotonControl} from '../componentes/botonControl.js';
import {SelectorDuracion} from '../componentes/selectorDuracion.js';

const UN_MINUTO_MS = 60 * 1000;
const UN_SEGUNDO_MS = 1000;

const PESTANAS = Object.freeze({TEMPORIZADOR: 'temporizador', ENFOQUE: 'enfoque'});

/** "5 min", "1 h" */
function textoPreset(minutos) {
    return minutos >= 60 && minutos % 60 === 0 ? `${minutos / 60} h` : `${minutos} min`;
}

/** Minutos enteros de una duración del modo enfoque. */
function minutosDe(ms) {
    return Math.round(ms / UN_MINUTO_MS);
}

/** Pone o quita una clase CSS. */
function conClase(actor, clase, activa) {
    if (activa)
        actor.add_style_class_name(clase);
    else
        actor.remove_style_class_name(clase);
}

/** Botón redondo de Iniciar (naranja; rojo con `clase` "enfoque"). */
function crearBotonIniciar(nombre, alPulsar, clase = '') {
    const boton = new St.Button({
        style_class: `isla-temporizador-iniciar ${clase}`.trim(),
        child: new St.Icon({gicon: icono(ICONOS.REPRODUCIR), style_class: 'isla-temporizador-iniciar-icono'}),
        y_align: Clutter.ActorAlign.CENTER,
        can_focus: true,
        accessible_name: nombre,
    });
    boton.connect('clicked', protegido(`temporizador: ${nombre}`, () => alPulsar()));
    agregarEfectoPulsacion(boton);
    return boton;
}

export const PaginaTemporizador = GObject.registerClass(
class PaginaTemporizador extends St.BoxLayout {
    /**
     * @param {object} acciones - {iniciar(ms), iniciarEnfoque(), sumar(ms), pausar(), reanudar(), cancelar()}
     */
    _init(acciones) {
        super._init({
            style_class: 'isla-pagina isla-pagina-temporizador',
            orientation: Clutter.Orientation.VERTICAL,
        });
        this._acciones = acciones;
        this._estado = null;
        this._pestana = PESTANAS.TEMPORIZADOR;
        // Formato del reloj de GNOME (12 o 24 horas) para la hora de fin.
        this._interfaz = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});

        this._elegir = this._construirElegir();
        this._activo = this._construirActivo();
        this.add_child(this._elegir);
        this.add_child(this._activo);

        this.actualizar(null);
    }

    /** Las dos pestañas y lo que muestra cada una. */
    _construirElegir() {
        const caja = new St.BoxLayout({
            style_class: 'isla-temporizador-elegir',
            orientation: Clutter.Orientation.VERTICAL,
        });

        const pestanas = new St.BoxLayout({style_class: 'isla-temporizador-pestanas', x_align: Clutter.ActorAlign.START});
        this._botonesPestana = new Map();
        for (const [id, texto] of [[PESTANAS.TEMPORIZADOR, 'Temporizador'], [PESTANAS.ENFOQUE, 'Enfoque']]) {
            const boton = new St.Button({label: texto, style_class: 'isla-temporizador-pestana', can_focus: true});
            boton.connect('clicked', protegido(`temporizador: pestaña ${id}`, () => this._mostrarPestana(id)));
            pestanas.add_child(boton);
            this._botonesPestana.set(id, boton);
        }
        caja.add_child(pestanas);

        this._panelTemporizador = this._construirPanelTemporizador();
        this._panelEnfoque = this._construirPanelEnfoque();
        caja.add_child(this._panelTemporizador);
        caja.add_child(this._panelEnfoque);

        this._mostrarPestana(PESTANAS.TEMPORIZADOR);
        return caja;
    }

    _mostrarPestana(id) {
        this._pestana = id;
        for (const [otra, boton] of this._botonesPestana)
            conClase(boton, 'activa', otra === id);
        this._panelTemporizador.visible = id === PESTANAS.TEMPORIZADOR;
        this._panelEnfoque.visible = id === PESTANAS.ENFOQUE;
    }

    /** Ruedas para elegir cualquier duración, botón Iniciar y atajos. */
    _construirPanelTemporizador() {
        const panel = new St.BoxLayout({
            style_class: 'isla-temporizador-panel',
            orientation: Clutter.Orientation.VERTICAL,
        });

        const fila = new St.BoxLayout({style_class: 'isla-temporizador-fila-selector', x_expand: true});
        this._selector = new SelectorDuracion({
            segundos: ajuste(AJUSTES.ULTIMA_DURACION_TEMPORIZADOR_S),
            alCambiar: segundos => this._actualizarBotonIniciar(segundos),
        });
        this._selector.x_expand = true;
        this._botonIniciar = crearBotonIniciar('iniciar con las ruedas', () => {
            const segundos = this._selector.segundos;
            if (segundos > 0)
                this._acciones.iniciar(segundos * UN_SEGUNDO_MS);
        });
        fila.add_child(this._selector);
        fila.add_child(this._botonIniciar);
        panel.add_child(fila);

        // Atajos: arrancan al instante (como los "recientes" del móvil).
        const atajos = new St.BoxLayout({style_class: 'isla-temporizador-fila-presets'});
        atajos.layout_manager.homogeneous = true;
        for (const minutos of PRESETS_TEMPORIZADOR_MIN) {
            const boton = new St.Button({
                label: textoPreset(minutos),
                style_class: 'isla-temporizador-preset',
                x_expand: true,
                can_focus: true,
            });
            boton.connect('clicked', protegido(`temporizador: iniciar ${minutos} min`,
                () => this._acciones.iniciar(minutos * UN_MINUTO_MS)));
            agregarEfectoPulsacion(boton);
            atajos.add_child(boton);
        }
        panel.add_child(atajos);

        this._actualizarBotonIniciar(this._selector.segundos);
        return panel;
    }

    /** Modo enfoque: rondas de trabajo con descansos (y "No molestar" mientras se trabaja). */
    _construirPanelEnfoque() {
        const panel = new St.BoxLayout({style_class: 'isla-baldosa isla-temporizador-panel-enfoque', x_expand: true});

        const muestra = new AnilloProgreso({diametro: 78, grosor: 5, color: COLORES_ARO.ROJO, claseTexto: 'isla-temporizador-muestra'});
        muestra.establecer(1, {texto: formatearCuentaAtras(ENFOQUE.ENFOQUE_MS)});
        muestra.y_align = Clutter.ActorAlign.CENTER;
        panel.add_child(muestra);

        const textos = new St.BoxLayout({
            style_class: 'isla-temporizador-plan',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        textos.add_child(new St.Label({
            text: `Enfoque de ${minutosDe(ENFOQUE.ENFOQUE_MS)} min`,
            style_class: 'isla-temporizador-plan-titulo',
        }));
        for (const [clase, texto] of [
            ['descanso', `${minutosDe(ENFOQUE.DESCANSO_MS)} min de descanso`],
            ['largo', `${minutosDe(ENFOQUE.DESCANSO_LARGO_MS)} min cada ${ENFOQUE.RONDAS_HASTA_DESCANSO_LARGO} rondas`],
            ['silencio', 'No molestar mientras trabajas'],
        ]) {
            const linea = new St.BoxLayout({style_class: 'isla-temporizador-plan-linea'});
            linea.add_child(new St.Widget({style_class: `isla-temporizador-plan-punto ${clase}`, y_align: Clutter.ActorAlign.CENTER}));
            linea.add_child(new St.Label({text: texto, style_class: 'isla-temporizador-plan-texto', y_align: Clutter.ActorAlign.CENTER}));
            textos.add_child(linea);
        }
        panel.add_child(textos);

        panel.add_child(crearBotonIniciar('iniciar el modo enfoque', () => this._acciones.iniciarEnfoque(), 'enfoque'));
        return panel;
    }

    /** Con todo en cero no hay nada que iniciar. */
    _actualizarBotonIniciar(segundos) {
        this._botonIniciar.reactive = segundos > 0;
        conClase(this._botonIniciar, 'deshabilitado', segundos <= 0);
    }

    _construirActivo() {
        const caja = new St.BoxLayout({style_class: 'isla-temporizador-activo'});

        this._anillo = new AnilloProgreso({diametro: 104, grosor: 6, claseTexto: 'isla-temporizador-cuenta'});
        caja.add_child(this._anillo);

        const derecha = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'isla-temporizador-derecha',
        });

        this._mensaje = new St.Label({style_class: 'isla-temporizador-mensaje'});
        this._fin = new St.Label({style_class: 'isla-temporizador-fin'});
        derecha.add_child(this._mensaje);
        derecha.add_child(this._fin);

        const controles = new St.BoxLayout({style_class: 'isla-temporizador-controles'});

        this._botonSumar = new St.Button({label: '+1 min', style_class: 'isla-temporizador-sumar', can_focus: true});
        this._botonSumar.connect('clicked', protegido('temporizador: +1 min', () => this._acciones.sumar(UN_MINUTO_MS)));
        agregarEfectoPulsacion(this._botonSumar);

        this._botonPausa = new BotonControl({
            nombreIcono: ICONOS.PAUSA,
            principal: true,
            alPulsar: () => {
                if (this._estado === ESTADOS_TEMPORIZADOR.CORRIENDO)
                    this._acciones.pausar();
                else
                    this._acciones.reanudar();
            },
        });
        this._botonPausa.add_style_class_name('isla-temporizador-pausa');

        this._botonCancelar = new St.Button({
            style_class: 'isla-temporizador-cancelar',
            child: new St.Icon({icon_name: 'window-close-symbolic', icon_size: 16}),
            can_focus: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._botonCancelar.connect('clicked', protegido('temporizador: cancelar', () => this._acciones.cancelar()));
        agregarEfectoPulsacion(this._botonCancelar);

        this._botonListo = new St.Button({label: 'Listo', style_class: 'isla-temporizador-preset isla-temporizador-boton-listo', can_focus: true});
        this._botonListo.connect('clicked', protegido('temporizador: listo', () => this._acciones.cancelar()));
        agregarEfectoPulsacion(this._botonListo);

        this._botonOtraRonda = new St.Button({
            label: 'Otra ronda',
            style_class: 'isla-temporizador-preset isla-temporizador-otra-ronda',
            can_focus: true,
        });
        this._botonOtraRonda.connect('clicked', protegido('temporizador: otra ronda de enfoque', () => this._acciones.iniciarEnfoque()));
        agregarEfectoPulsacion(this._botonOtraRonda);

        controles.add_child(this._botonOtraRonda);
        controles.add_child(this._botonSumar);
        controles.add_child(this._botonPausa);
        controles.add_child(this._botonCancelar);
        controles.add_child(this._botonListo);
        derecha.add_child(controles);
        caja.add_child(derecha);
        return caja;
    }

    /**
     * @param {{estado: string, totalMs: number, restanteMs: number}|null} temporizador
     */
    actualizar(temporizador) {
        const estado = temporizador?.estado ?? ESTADOS_TEMPORIZADOR.INACTIVO;
        const cambio = estado !== this._estado;
        this._estado = estado;

        const inactivo = estado === ESTADOS_TEMPORIZADOR.INACTIVO;
        this._elegir.visible = inactivo;
        this._activo.visible = !inactivo;
        if (inactivo) {
            // Al volver a elegir, las ruedas muestran la última duración usada.
            if (cambio)
                this._selector.establecerSegundos(ajuste(AJUSTES.ULTIMA_DURACION_TEMPORIZADOR_S), false);
            return;
        }

        const terminado = estado === ESTADOS_TEMPORIZADOR.TERMINADO;
        const corriendo = estado === ESTADOS_TEMPORIZADOR.CORRIENDO;
        const {totalMs, restanteMs} = temporizador;
        const fraccion = totalMs > 0 ? restanteMs / totalMs : 0;
        const texto = formatearCuentaAtras(restanteMs);

        if (corriendo) {
            // El arco se vacía en continuo: se anima hacia donde ESTARÁ dentro de un
            // segundo (el siguiente aviso), así va sincronizado con los números.
            if (cambio)
                this._anillo.establecer(fraccion, {texto});
            const fraccionSiguiente = totalMs > 0 ? Math.max(0, (restanteMs - 1000) / totalMs) : 0;
            this._anillo.establecer(fraccionSiguiente, {texto, duracion: 1000});
        } else {
            this._anillo.establecer(fraccion, {texto});
        }

        const fase = temporizador.fase ?? null;
        this._mensaje.text = this._textoMensaje(estado, fase, temporizador.ronda).toUpperCase();
        this._fin.text = corriendo ? `Termina a las ${this._horaDentroDe(restanteMs)}` : '';
        this._fin.visible = corriendo;
        // El mensaje y el botón de pausa van del color de la fase (como el anillo).
        for (const otra of Object.values(FASES_ENFOQUE)) {
            conClase(this._mensaje, otra, otra === fase);
            conClase(this._botonPausa, otra, otra === fase);
        }
        this._anillo.establecerColor(fase === FASES_ENFOQUE.ENFOQUE ? COLORES_ARO.ROJO
            : fase === FASES_ENFOQUE.DESCANSO ? COLORES_ARO.VERDE : COLORES_ARO.NARANJA);
        const otraRonda = terminado && fase === FASES_ENFOQUE.DESCANSO;
        this._botonOtraRonda.visible = otraRonda;
        this._botonSumar.visible = !otraRonda;

        this._botonPausa.visible = !terminado;
        this._botonPausa.establecerIcono(corriendo ? ICONOS.PAUSA : ICONOS.REPRODUCIR);
        this._botonCancelar.visible = !terminado;
        this._botonListo.visible = terminado;

        if (cambio && !inactivo)
            aparecerConRebote(this._anillo, {escalaInicial: 0.85});
    }

    _textoMensaje(estado, fase, ronda) {
        if (estado === ESTADOS_TEMPORIZADOR.PAUSADO)
            return fase === FASES_ENFOQUE.ENFOQUE ? `En pausa · ronda ${ronda}` : 'En pausa';
        if (estado === ESTADOS_TEMPORIZADOR.TERMINADO)
            return fase === FASES_ENFOQUE.DESCANSO ? 'Descanso terminado' : '¡Tiempo cumplido!';
        if (fase === FASES_ENFOQUE.ENFOQUE)
            return `Enfoque · ronda ${ronda}`;
        if (fase === FASES_ENFOQUE.DESCANSO)
            return 'Descanso';
        return 'Temporizador';
    }

    /** "2:53 p. m." o "14:53", según el formato del reloj de GNOME. */
    _horaDentroDe(ms) {
        const fin = GLib.DateTime.new_now_local().add_seconds(ms / UN_SEGUNDO_MS);
        const doceHoras = this._interfaz.get_string('clock-format') === '12h';
        return fin.format(doceHoras ? '%l:%M %p' : '%H:%M').trim();
    }
});
