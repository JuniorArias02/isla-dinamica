// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * DialogoEvento — Capa 1: la ventanita "Nuevo evento". Es un diálogo del propio GNOME Shell
 * (como el de Alt+F2): el teclado funciona sin abrir otra app.
 *
 *   ╭──────────────────────────────────────╮
 *   │ Nuevo evento                     [▦] │   ▦ = abrir la app Calendario
 *   │ [ Título                           ] │
 *   │ ╭──────────────────────────────────╮ │
 *   │ │  ‹    Jueves, 19 de noviembre  › │ │
 *   │ │ ( Con hora     |  Todo el día  ) │ │
 *   │ ╰──────────────────────────────────╯ │
 *   │ ╭──────────────────────────────────╮ │
 *   │ │            09 : 00               │ │   ruedas (como el temporizador)
 *   │ │ (15 min)(30 min)(1 h)(2 h)       │ │
 *   │ ╰──────────────────────────────────╯ │
 *   │ ╭──────────────────────────────────╮ │
 *   │ │ Aviso       ‹ 15 min antes ›     │ │
 *   │ │ Calendario  ‹ Personal ›         │ │   solo si hay más de uno
 *   │ │ Contar días ‹ No ›               │ │   "Faltan 12 días" en la página Calendario
 *   │ ╰──────────────────────────────────╯ │
 *   │ [   Cancelar   ]   [   Guardar    ]  │
 *   ╰──────────────────────────────────────╯
 *
 * Su aspecto es el de la isla: es una raíz más de GestorEstilos (como la cápsula y la
 * tarjeta), así que con Liquid Glass lleva el vidrio de verdad y con negro clásico, negro.
 * El tema de GNOME no le pone su caja ni sus botones (ver .isla-dialogo-evento en el CSS).
 *
 * No sabe guardar: entrega el evento armado (nucleo/dominio/eventos.js) a `alGuardar`, que devuelve
 * una promesa. Si falla, muestra el mensaje y deja corregir. Enter guarda; Esc cierra.
 */

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';

import {ALTO_FILA_RUEDA_PX, BRILLO_VIDRIO_DIALOGO, EVENTOS, RADIO_DIALOGO_EVENTO_PX} from '../constantes.js';
import {armarEvento, horaPropuesta, opcionesRecordatorio, recordatorioPredeterminado, textoDuracion} from '../../nucleo/dominio/eventos.js';
import {protegido, registrarAviso} from '../registro.js';
import {CampoTexto} from './componentes/campoTexto.js';
import {GrupoOpciones} from './componentes/grupoOpciones.js';
import {RuedaSelector} from './componentes/ruedaSelector.js';
import {SelectorPasos, crearBotonFlecha} from './componentes/selectorPasos.js';
import {Vidrio} from './componentes/vidrio.js';
import {ICONOS, icono} from './iconos.js';

const HORAS_DIA = 24;
const MINUTOS_HORA = 60;

/** "Jueves, 19 de noviembre" (con el año si no es este). */
function nombreDelDia(dia) {
    const opciones = {weekday: 'long', day: 'numeric', month: 'long'};
    if (dia.getFullYear() !== new Date().getFullYear())
        opciones.year = 'numeric';
    const texto = dia.toLocaleDateString(undefined, opciones);
    return texto.charAt(0).toLocaleUpperCase() + texto.slice(1);
}

/** Una tarjeta (bloque con fondo propio) con sus filas. */
function tarjeta(...hijos) {
    const caja = new St.BoxLayout({style_class: 'isla-evento-tarjeta', orientation: Clutter.Orientation.VERTICAL});
    hijos.forEach(hijo => caja.add_child(hijo));
    return caja;
}

/** Fila "Nombre ........ control". */
function fila(nombre, control) {
    const caja = new St.BoxLayout({style_class: 'isla-evento-fila'});
    caja.add_child(new St.Label({text: nombre, style_class: 'isla-evento-fila-nombre', y_align: Clutter.ActorAlign.CENTER}));
    caja.add_child(control);
    return caja;
}

export const DialogoEvento = GObject.registerClass(
class DialogoEvento extends ModalDialog.ModalDialog {
    /**
     * @param {object} opciones
     * @param {Date} opciones.dia - Día propuesto.
     * @param {Function} opciones.obtenerCalendarios - () → Promise<{uid, nombre}[]>: dónde se puede guardar.
     * @param {Function} opciones.alGuardar - (evento, uidCalendario, {cuentaRegresiva}) → Promise.
     * @param {Function} opciones.alAbrirCalendario - Abre la app Calendario.
     */
    _init({dia, obtenerCalendarios, alGuardar, alAbrirCalendario}) {
        super._init({styleClass: 'isla-dialogo-evento', destroyOnClose: true});
        this._alGuardar = alGuardar;
        this._alAbrirCalendario = alAbrirCalendario;
        this._dia = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate());
        this._guardando = false;
        // Sin los botones del tema: los suyos van dentro del panel.
        this.buttonLayout.visible = false;

        // El panel: vidrio (Liquid Glass) + su brillo + el contenido, como la isla abierta.
        this._vidrio = new Vidrio({radio: RADIO_DIALOGO_EVENTO_PX, conVentanas: true, brillo: BRILLO_VIDRIO_DIALOGO});
        this._vidrio.visible = false;
        const panel = new St.Widget({style_class: 'isla-evento-panel', layout_manager: new Clutter.BinLayout()});
        panel.add_child(this._vidrio);
        panel.add_child(new St.Widget({style_class: 'isla-evento-brillo', x_expand: true, y_expand: true}));
        const contenido = new St.BoxLayout({style_class: 'isla-evento-contenido', orientation: Clutter.Orientation.VERTICAL});
        panel.add_child(contenido);
        this.contentLayout.add_child(panel);

        contenido.add_child(this._crearEncabezado());
        contenido.add_child(this._crearTitulo());
        contenido.add_child(this._crearTarjetaDia());
        contenido.add_child(this._crearTarjetaHora());
        contenido.add_child(this._crearTarjetaAviso());
        this._mensaje = new St.Label({style_class: 'isla-evento-mensaje', visible: false});
        this._mensaje.clutter_text.line_wrap = true;
        contenido.add_child(this._mensaje);
        contenido.add_child(this._crearBotones());

        this.setInitialKeyFocus(this._titulo.texto);
        this.connect('key-press-event', protegido('nuevo evento: tecla',
            (_actor, evento) => this._alPulsarTecla(evento), Clutter.EVENT_PROPAGATE));
        this.connect('destroy', () => {
            this._alGuardar = null;
            this._alAbrirCalendario = null;
            this._botonGuardar = null;
            this._calendario = null;
            this._cuentaRegresiva = null;
        });

        this._alCambiarTipo();
        this._dibujarDia();
        this._cargarCalendarios(obtenerCalendarios);
    }

    /**
     * Lo que el estilo elegido pide (lo llama GestorEstilos): aquí solo el vidrio de verdad.
     * @param {import('./estilos/estilos.js').DefinicionEstilo} definicion
     */
    establecerEstilo({vidrio}) {
        this._vidrio.visible = Boolean(vidrio);
        if (vidrio)
            this._vidrio.establecerTipo(vidrio);
    }

    // ───────────────────────── Construcción ─────────────────────────

    _crearEncabezado() {
        const caja = new St.BoxLayout({style_class: 'isla-evento-encabezado'});
        caja.add_child(new St.Label({
            text: 'Nuevo evento',
            style_class: 'isla-evento-encabezado-texto',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        }));
        const abrirApp = new St.Button({
            style_class: 'isla-evento-boton-icono',
            child: new St.Icon({gicon: icono(ICONOS.CALENDARIO), style_class: 'isla-evento-boton-icono-imagen'}),
            can_focus: true,
            accessible_name: 'Abrir la app Calendario',
        });
        abrirApp.connect('clicked', protegido('nuevo evento: abrir Calendario', () => {
            this.close();
            this._alAbrirCalendario?.();
        }));
        caja.add_child(abrirApp);
        return caja;
    }

    _crearTitulo() {
        this._titulo = new CampoTexto({
            pista: 'Título (p. ej. Cita con el médico)',
            largoMaximo: EVENTOS.LARGO_MAXIMO_TITULO,
            alActivar: () => this._guardar(),
            alCambiar: () => this._mostrarMensaje(''),
        });
        return this._titulo;
    }

    _crearTarjetaDia() {
        const filaDia = new St.BoxLayout({style_class: 'isla-evento-dia'});
        this._nombreDia = new St.Label({
            style_class: 'isla-evento-nombre-dia',
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });
        filaDia.add_child(crearBotonFlecha(true, 'Día anterior', () => this._moverDia(-1)));
        filaDia.add_child(this._nombreDia);
        filaDia.add_child(crearBotonFlecha(false, 'Día siguiente', () => this._moverDia(1)));

        this._tipo = new GrupoOpciones({
            claseCaja: 'isla-evento-segmentos',
            claseBoton: 'isla-evento-segmento',
            alCambiar: protegido('nuevo evento: tipo', () => this._alCambiarTipo()),
        });
        this._tipo.establecerOpciones([{valor: false, texto: 'Con hora'}, {valor: true, texto: 'Todo el día'}], false);
        return tarjeta(filaDia, this._tipo);
    }

    _crearTarjetaHora() {
        const {hora, minuto} = horaPropuesta(this._dia, new Date());
        this._horas = new RuedaSelector({cantidad: HORAS_DIA, valor: hora});
        this._minutos = new RuedaSelector({cantidad: MINUTOS_HORA, valor: minuto});
        const ruedas = new St.BoxLayout({style_class: 'isla-selector-ruedas', x_align: Clutter.ActorAlign.CENTER});
        ruedas.add_child(this._horas);
        ruedas.add_child(new St.Label({text: ':', style_class: 'isla-rueda-numero', y_align: Clutter.ActorAlign.CENTER}));
        ruedas.add_child(this._minutos);
        const selector = new St.Widget({layout_manager: new Clutter.BinLayout(), x_align: Clutter.ActorAlign.CENTER});
        selector.add_child(new St.Widget({
            style_class: 'isla-selector-banda',
            height: ALTO_FILA_RUEDA_PX,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        }));
        selector.add_child(ruedas);

        this._duracion = new GrupoOpciones({claseCaja: 'isla-evento-fichas', claseBoton: 'isla-evento-ficha'});
        this._duracion.establecerOpciones(
            EVENTOS.DURACIONES_MIN.map(minutos => ({valor: minutos, texto: textoDuracion(minutos)})),
            EVENTOS.DURACION_PREDETERMINADA_MIN);
        this._tarjetaHora = tarjeta(selector, this._duracion);
        return this._tarjetaHora;
    }

    _crearTarjetaAviso() {
        this._aviso = new SelectorPasos({nombre: 'Aviso'});
        this._calendario = new SelectorPasos({nombre: 'Calendario'});
        this._filaCalendario = fila('Calendario', this._calendario);
        this._filaCalendario.visible = false;
        this._cuentaRegresiva = new SelectorPasos({nombre: 'Contar días'});
        this._cuentaRegresiva.establecerOpciones([{valor: false, texto: 'No'}, {valor: true, texto: 'En la isla'}], false);
        return tarjeta(fila('Aviso', this._aviso), this._filaCalendario, fila('Contar días', this._cuentaRegresiva));
    }

    _crearBotones() {
        const caja = new St.BoxLayout({style_class: 'isla-evento-botones'});
        const cancelar = new St.Button({style_class: 'isla-evento-boton', label: 'Cancelar', can_focus: true, x_expand: true});
        cancelar.connect('clicked', protegido('nuevo evento: cancelar', () => this.close()));
        this._botonGuardar = new St.Button({
            style_class: 'isla-evento-boton isla-evento-guardar',
            label: 'Guardar',
            can_focus: true,
            x_expand: true,
        });
        this._botonGuardar.connect('clicked', protegido('nuevo evento: guardar', () => this._guardar()));
        caja.add_child(cancelar);
        caja.add_child(this._botonGuardar);
        return caja;
    }

    // ───────────────────────── Métodos privados ─────────────────────────

    _alPulsarTecla(evento) {
        if (evento.get_key_symbol() !== Clutter.KEY_Escape)
            return Clutter.EVENT_PROPAGATE;
        this.close();
        return Clutter.EVENT_STOP;
    }

    async _cargarCalendarios(obtenerCalendarios) {
        let calendarios = [];
        try {
            calendarios = await obtenerCalendarios();
        } catch (error) {
            registrarAviso(`Nuevo evento: no se pudieron listar los calendarios (${error?.message ?? error}); se usa Personal.`);
        }
        if (!this._calendario || calendarios.length === 0)
            return;
        this._calendario.establecerOpciones(calendarios.map(({uid, nombre}) => ({valor: uid, texto: nombre})), calendarios[0].uid);
        this._filaCalendario.visible = calendarios.length > 1;
    }

    _moverDia(pasos) {
        this._dia = new Date(this._dia.getFullYear(), this._dia.getMonth(), this._dia.getDate() + pasos);
        this._dibujarDia();
    }

    _dibujarDia() {
        this._nombreDia.text = nombreDelDia(this._dia);
    }

    _alCambiarTipo() {
        const todoElDia = this._tipo.valor === true;
        this._tarjetaHora.visible = !todoElDia;
        const opciones = opcionesRecordatorio(todoElDia).map(({id, texto}) => ({valor: id, texto}));
        this._aviso.establecerOpciones(opciones, recordatorioPredeterminado(todoElDia));
    }

    _mostrarMensaje(texto) {
        this._mensaje.text = texto;
        this._mensaje.visible = Boolean(texto);
    }

    async _guardar() {
        if (this._guardando)
            return;
        let evento;
        try {
            evento = armarEvento({
                titulo: this._titulo.valor,
                dia: this._dia,
                hora: this._horas.valor,
                minuto: this._minutos.valor,
                todoElDia: this._tipo.valor === true,
                duracionMin: this._duracion.valor,
                recordatorio: this._aviso.valor,
            });
        } catch (error) {
            this._mostrarMensaje(error.message);
            this._titulo.enfocar();
            return;
        }

        this._guardando = true;
        this._botonGuardar.reactive = false;
        this._botonGuardar.label = 'Guardando…';
        this._mostrarMensaje('');
        try {
            await this._alGuardar(evento, this._calendario.valor, {cuentaRegresiva: this._cuentaRegresiva.valor === true});
            this.close();
        } catch (error) {
            // Si el diálogo ya se cerró (p. ej. se bloqueó la pantalla), no hay nada que mostrar.
            if (!this._botonGuardar)
                return;
            this._mostrarMensaje(error.message);
            this._botonGuardar.reactive = true;
            this._botonGuardar.label = 'Guardar';
            this._guardando = false;
        }
    }
});
