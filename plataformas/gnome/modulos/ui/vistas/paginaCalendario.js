// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaCalendario — hoy en grande con los próximos eventos, y el mes.
 *
 *   ┌ DICIEMBRE   (+) ┐   L  M  X  J  V  S  D
 *   │ 2026            │   ────────────────────
 *   │ 4               │      1  2  3 (4) 5  6
 *   │ Viernes         │   7  8  9 10 11 12 13
 *   │ ─────────────── │   14 15 ·16 …
 *   │ HOY             │
 *   │ ▍Reunión        │
 *   │ ▍5:00 p. m.     │
 *   │ Faltan 12 días ×│   cuenta regresiva (si se marcó al crear un evento)
 *   └ Navidad         ┘
 *
 * - Hoy va en un círculo rojo; los días con eventos llevan un punto debajo.
 * - Solo se listan eventos que aún no terminaron, de hoy a una semana.
 * - Tocar un día (o el "+" junto al mes) abre "Nuevo evento" con ese día.
 * - Tocar la tarjeta de hoy (el día y los eventos) abre la app Calendario.
 * - Abajo, la cuenta regresiva más cercana ("Faltan 12 días" · título); la × la quita.
 *
 * Es la página de la hora: se abre cuando la cápsula muestra la hora.
 */

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {protegido} from '../../registro.js';
import {AJUSTES, ajuste, alCambiarAjuste, dejarDeEscucharAjustes} from '../../ajustes.js';
import {diasConEventos, elegirProximos} from '../../../nucleo/dominio/eventos.js';
import {proximaCuentaRegresiva} from '../../../nucleo/dominio/cuentaRegresiva.js';
import {ICONOS, icono} from '../iconos.js';

/** Letras de los días (domingo primero) con el mismo contexto de traducción que GNOME. */
const LETRAS_DIAS = Object.freeze([
    ['grid sunday', 'S'], ['grid monday', 'M'], ['grid tuesday', 'T'], ['grid wednesday', 'W'],
    ['grid thursday', 'T'], ['grid friday', 'F'], ['grid saturday', 'S'],
]);

/** Inicial del día de la semana (0 = domingo), traducida como en el calendario de GNOME. */
function letraDia(dia) {
    const [contexto, letra] = LETRAS_DIAS[dia];
    const traducida = Shell.util_translate_time_string(`${contexto}\u0004${letra}`);
    if (traducida && !traducida.includes('\u0004') && traducida !== letra)
        return traducida;
    // Sin traducción: primera letra del nombre corto del día en el idioma del sistema.
    const domingo = GLib.DateTime.new_local(2023, 1, 1, 0, 0, 0); // 1 de enero de 2023 fue domingo
    return domingo.add_days(dia).format('%a').charAt(0).toLocaleUpperCase();
}

/** Inicio del día de una fecha (medianoche local). */
function inicioDelDia(fecha) {
    return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
}

/** "HOY", "MAÑANA" o "LUN 24". */
function nombreDelDia(dia, hoy) {
    const diferencia = Math.round((dia - hoy) / (24 * 60 * 60 * 1000));
    if (diferencia <= 0)
        return 'HOY';
    if (diferencia === 1)
        return 'MAÑANA';
    const fecha = GLib.DateTime.new_from_unix_local(Math.floor(dia.getTime() / 1000));
    return fecha.format('%a %e').replace(/\s+/g, ' ').replace('.', '').toLocaleUpperCase();
}

export const PaginaCalendario = GObject.registerClass(
class PaginaCalendario extends St.BoxLayout {
    /**
     * @param {object} opciones
     * @param {Function} opciones.alAbrir - Abre la app Calendario.
     * @param {Function} opciones.alNuevoEvento - Abre "Nuevo evento" (recibe el día, un Date).
     * @param {Function} opciones.alQuitarCuentaRegresiva - Quita una cuenta regresiva (su línea guardada).
     */
    _init({alAbrir, alNuevoEvento, alQuitarCuentaRegresiva}) {
        super._init({style_class: 'isla-pagina isla-pagina-calendario'});

        const abrir = protegido('calendario: abrir la app', () => alAbrir());
        this._nuevoEvento = protegido('calendario: nuevo evento', dia => alNuevoEvento(dia));

        // Hoy (izquierda): mes y "+", y debajo el año, el día en grande y los próximos eventos.
        const tarjetaHoy = new St.BoxLayout({
            style_class: 'isla-baldosa isla-calendario-hoy',
            orientation: Clutter.Orientation.VERTICAL,
        });
        this._nombreMes = new St.Label({
            style_class: 'isla-calendario-nombre-mes',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        const botonNuevo = new St.Button({
            style_class: 'isla-calendario-nuevo',
            child: new St.Icon({gicon: icono(ICONOS.MAS), style_class: 'isla-calendario-nuevo-icono'}),
            accessible_name: 'Nuevo evento',
            can_focus: true,
        });
        botonNuevo.connect('clicked', () => this._nuevoEvento(new Date()));
        const cabecera = new St.BoxLayout({style_class: 'isla-calendario-cabecera-mes'});
        cabecera.add_child(this._nombreMes);
        cabecera.add_child(botonNuevo);

        const contenidoHoy = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true});
        this._anio = new St.Label({style_class: 'isla-calendario-anio'});
        this._diaGrande = new St.Label({style_class: 'isla-calendario-dia-grande'});
        this._nombreDia = new St.Label({style_class: 'isla-calendario-nombre-dia'});
        this._eventos = new St.BoxLayout({
            style_class: 'isla-calendario-eventos',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });
        for (const actor of [this._anio, this._diaGrande, this._nombreDia, this._eventos])
            contenidoHoy.add_child(actor);
        const botonHoy = new St.Button({
            style_class: 'isla-calendario-boton',
            child: contenidoHoy,
            x_expand: true,
            y_expand: true,
            y_align: Clutter.ActorAlign.START,
            accessible_name: 'Abrir Calendario',
        });
        botonHoy.connect('clicked', abrir);
        tarjetaHoy.add_child(cabecera);
        tarjetaHoy.add_child(botonHoy);
        tarjetaHoy.add_child(this._crearCuentaRegresiva(alQuitarCuentaRegresiva));

        // Mes (derecha): letras de los días y la cuadrícula.
        this._cuadricula = new St.Widget({
            style_class: 'isla-calendario-cuadricula',
            layout_manager: new Clutter.GridLayout({column_homogeneous: true, row_spacing: 1}),
            x_expand: true,
            y_align: Clutter.ActorAlign.START,
        });

        this.add_child(tarjetaHoy);
        this.add_child(this._cuadricula);

        this._claveMes = null;
        this._claveEventos = null;
        this._claveCuenta = null;
        alCambiarAjuste(AJUSTES.CUENTAS_REGRESIVAS, () => this._dibujarCuentaRegresiva(new Date()), this);
        this.connect('destroy', () => dejarDeEscucharAjustes(this));
    }

    /**
     * @param {object|null} calendario - {hayCalendarios, inicioSemana, eventos}
     */
    actualizar(calendario) {
        const ahora = new Date();
        const hoy = inicioDelDia(ahora);
        const {hayCalendarios = false, inicioSemana = 1, eventos = []} = calendario ?? {};

        // Días del mes con algún evento (para el punto).
        const conEventos = diasConEventos(eventos, hoy);
        const claveMes = `${hoy.getTime()}|${inicioSemana}|${[...conEventos].sort((a, b) => a - b)}`;
        if (claveMes !== this._claveMes) {
            this._claveMes = claveMes;
            this._dibujarMes(hoy, inicioSemana, conEventos);
        }

        const proximos = elegirProximos(eventos, ahora.getTime());
        const claveEventos = `${hayCalendarios}|${hoy.getTime()}|` +
            proximos.lista.map(e => `${e.id}@${e.inicioMs}-${e.finMs}:${e.titulo}:${e.hora}`).join(',') + `|${proximos.resto}`;
        if (claveEventos !== this._claveEventos) {
            this._claveEventos = claveEventos;
            this._dibujarEventos(proximos, hayCalendarios, hoy);
        }
        this._dibujarCuentaRegresiva(ahora);
    }

    // ───────────────────────── Métodos privados ─────────────────────────

    _crearCuentaRegresiva(alQuitar) {
        this._cuenta = new St.BoxLayout({style_class: 'isla-calendario-cuenta', visible: false});
        const textos = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true});
        this._cuentaDias = new St.Label({style_class: 'isla-calendario-cuenta-dias'});
        this._cuentaTitulo = new St.Label({style_class: 'isla-calendario-cuenta-titulo'});
        this._cuentaTitulo.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        textos.add_child(this._cuentaDias);
        textos.add_child(this._cuentaTitulo);
        const quitar = new St.Button({
            style_class: 'isla-calendario-cuenta-quitar',
            child: new St.Icon({gicon: icono(ICONOS.CERRAR), style_class: 'isla-calendario-cuenta-quitar-icono'}),
            accessible_name: 'Quitar la cuenta regresiva',
            can_focus: true,
            y_align: Clutter.ActorAlign.START,
        });
        quitar.connect('clicked', protegido('calendario: quitar la cuenta regresiva', () => {
            if (this._lineaCuenta)
                alQuitar(this._lineaCuenta);
        }));
        this._cuenta.add_child(textos);
        this._cuenta.add_child(quitar);
        return this._cuenta;
    }

    /** La cuenta regresiva más cercana (cambia sola al pasar el día). */
    _dibujarCuentaRegresiva(ahora) {
        const cuenta = proximaCuentaRegresiva(ajuste(AJUSTES.CUENTAS_REGRESIVAS), ahora);
        const clave = cuenta ? `${cuenta.linea}|${cuenta.dias}` : '';
        if (clave === this._claveCuenta)
            return;
        this._claveCuenta = clave;
        this._lineaCuenta = cuenta?.linea ?? null;
        this._cuenta.visible = Boolean(cuenta);
        if (!cuenta)
            return;
        this._cuentaDias.text = cuenta.texto;
        this._cuentaTitulo.text = cuenta.titulo;
    }

    _dibujarMes(hoy, inicioSemana, conEventos) {
        const fecha = GLib.DateTime.new_from_unix_local(Math.floor(hoy.getTime() / 1000));
        this._nombreMes.text = (fecha.format('%OB') || fecha.format('%B')).toLocaleUpperCase();
        this._anio.text = `${hoy.getFullYear()}`;
        this._diaGrande.text = `${hoy.getDate()}`;
        const nombreDia = fecha.format('%A') ?? '';
        this._nombreDia.text = nombreDia.charAt(0).toLocaleUpperCase() + nombreDia.slice(1);

        this._cuadricula.destroy_all_children();
        const rejilla = this._cuadricula.layout_manager;

        for (let columna = 0; columna < 7; columna++) {
            rejilla.attach(new St.Label({
                text: letraDia((inicioSemana + columna) % 7),
                style_class: 'isla-calendario-dia-semana',
                x_expand: true,
            }), columna, 0, 1, 1);
        }

        const primero = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
        const diasEnMes = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).getDate();
        const desplazamiento = (7 + primero.getDay() - inicioSemana) % 7;

        for (let dia = 1; dia <= diasEnMes; dia++) {
            const posicion = desplazamiento + dia - 1;
            const diaSemana = (inicioSemana + (posicion % 7)) % 7;
            const celda = new St.BoxLayout({
                style_class: 'isla-calendario-dia',
                orientation: Clutter.Orientation.VERTICAL,
                x_align: Clutter.ActorAlign.CENTER,
            });
            const numero = new St.Bin({
                style_class: 'isla-calendario-numero',
                x_align: Clutter.ActorAlign.CENTER,
                child: new St.Label({
                    text: `${dia}`,
                    style_class: 'isla-calendario-numero-texto',
                    x_align: Clutter.ActorAlign.CENTER,
                    y_align: Clutter.ActorAlign.CENTER,
                }),
            });
            if (dia === hoy.getDate())
                numero.add_style_class_name('hoy');
            else if (diaSemana === 0 || diaSemana === 6)
                numero.add_style_class_name('fin-de-semana');
            celda.add_child(numero);
            celda.add_child(new St.Widget({
                style_class: 'isla-calendario-punto',
                x_align: Clutter.ActorAlign.CENTER,
                opacity: conEventos.has(dia) && dia !== hoy.getDate() ? 255 : 0,
            }));
            const botonDia = new St.Button({
                style_class: 'isla-calendario-dia-boton',
                child: celda,
                accessible_name: `Nuevo evento el ${dia}`,
            });
            const diaElegido = new Date(hoy.getFullYear(), hoy.getMonth(), dia);
            botonDia.connect('clicked', () => this._nuevoEvento(diaElegido));
            rejilla.attach(botonDia, posicion % 7, 1 + Math.floor(posicion / 7), 1, 1);
        }
    }

    _dibujarEventos({lista, resto}, hayCalendarios, hoy) {
        this._eventos.destroy_all_children();

        if (lista.length === 0) {
            const vacio = new St.Label({
                text: hayCalendarios ? 'Sin eventos próximos' : 'Sin calendarios',
                style_class: 'isla-calendario-vacio',
            });
            vacio.clutter_text.line_wrap = true;
            vacio.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
            this._eventos.add_child(vacio);
            const detalle = new St.Label({
                text: hayCalendarios
                    ? 'Toca un día o + para crear uno.'
                    : 'Añade una cuenta en Configuración → Cuentas en línea.',
                style_class: 'isla-calendario-vacio-detalle',
            });
            detalle.clutter_text.line_wrap = true;
            detalle.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
            this._eventos.add_child(detalle);
            return;
        }

        let diaAnterior = null;
        for (const evento of lista) {
            const dia = inicioDelDia(new Date(Math.max(evento.inicioMs, hoy.getTime())));
            if (diaAnterior?.getTime() !== dia.getTime()) {
                this._eventos.add_child(new St.Label({
                    text: nombreDelDia(dia, hoy),
                    style_class: 'isla-calendario-encabezado-dia',
                }));
                diaAnterior = dia;
            }
            this._eventos.add_child(this._crearFilaEvento(evento));
        }

        if (resto > 0) {
            this._eventos.add_child(new St.Label({
                text: resto === 1 ? 'y 1 más' : `y ${resto} más`,
                style_class: 'isla-calendario-mas',
            }));
        }
    }

    _crearFilaEvento(evento) {
        const fila = new St.BoxLayout({style_class: 'isla-calendario-evento'});
        fila.add_child(new St.Widget({style_class: 'isla-calendario-barra', y_expand: true}));

        const textos = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true});
        const titulo = new St.Label({
            text: evento.titulo || 'Sin título',
            style_class: 'isla-calendario-titulo',
        });
        titulo.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        textos.add_child(titulo);
        textos.add_child(new St.Label({
            text: evento.todoElDia ? 'Todo el día' : evento.hora ?? '',
            style_class: 'isla-calendario-hora',
        }));
        fila.add_child(textos);
        return fila;
    }
});
