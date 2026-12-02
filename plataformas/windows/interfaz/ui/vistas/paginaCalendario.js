// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaCalendario — la página de la hora: el mes en cuadrícula de 6 semanas (la regla del núcleo,
 * `calendarioFechas.js`) y los próximos eventos creados desde la isla.
 *
 *   NOVIEMBRE           (+)        HOY
 *   L  M  X  J  V  S  D            ▍ Cita con el médico
 *   …  23 24 25 (30) 1             ▍ 16:30
 *            ·                     MAÑANA …
 *
 * - Hoy va en un círculo rojo; los días con eventos llevan un punto debajo.
 * - Tocar un día (o el "+") abre la ventana "Nuevo evento" con ese día.
 */

import {crear, crearBoton, ponerTexto} from '../dom.js';
import {ICONOS, icono} from '../iconos.js';
import {rangoCuadricula} from '../../nucleo/dominio/calendarioFechas.js';
import {diasConEventos, elegirProximos} from '../../nucleo/dominio/eventos.js';
import {protegido} from '../../nucleo/registro.js';

/** Lunes como primer día (lo normal en español). */
const INICIO_SEMANA = 1;
const DIAS_SEMANA = 7;
const SEMANAS = 6;
const MS_POR_DIA = 24 * 60 * 60 * 1000;

/** Medianoche local de una fecha. */
function inicioDelDia(fecha) {
    return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
}

export class PaginaCalendario {
    /** @param {{nuevoEvento: Function}} acciones - nuevoEvento(dia: Date). */
    constructor(acciones) {
        const nuevoEvento = protegido('calendario: nuevo evento', dia => acciones.nuevoEvento(dia));
        this._formatoMes = new Intl.DateTimeFormat('es', {month: 'long'});
        this._formatoDiaCorto = new Intl.DateTimeFormat('es', {weekday: 'short', day: 'numeric'});
        this._formatoHora = new Intl.DateTimeFormat('es', {hour: '2-digit', minute: '2-digit', hour12: false});

        this._mes = crear('span', 'isla-calendario-mes');
        const botonNuevo = crearBoton('isla-calendario-nuevo', [icono(ICONOS.MAS)], () => nuevoEvento(new Date()), 'Nuevo evento');

        const formatoInicial = new Intl.DateTimeFormat('es', {weekday: 'narrow'});
        const cabeceras = [];
        for (let i = 0; i < DIAS_SEMANA; i++) {
            // 2024-01-01 fue lunes: sirve para sacar las iniciales en el orden de la semana.
            const dia = new Date(2024, 0, 1 + ((INICIO_SEMANA - 1 + i) % DIAS_SEMANA));
            cabeceras.push(crear('span', 'isla-calendario-cabecera', [formatoInicial.format(dia).toUpperCase()]));
        }
        /** Cada celda es un botón con su número y el punto de "hay eventos". */
        this._celdas = [];
        for (let i = 0; i < DIAS_SEMANA * SEMANAS; i++) {
            const numero = crear('span', 'isla-calendario-numero');
            const celda = {numero, dia: null};
            celda.boton = crearBoton('isla-calendario-celda', [numero, crear('span', 'isla-calendario-punto')],
                () => celda.dia && nuevoEvento(new Date(celda.dia)));
            this._celdas.push(celda);
        }

        this._eventos = crear('div', 'isla-calendario-eventos');
        this.elemento = crear('div', 'isla-pagina isla-pagina-calendario', [
            crear('div', 'isla-calendario-izquierda', [
                crear('div', 'isla-calendario-encabezado', [this._mes, botonNuevo]),
                crear('div', 'isla-calendario-cuadricula', [...cabeceras, ...this._celdas.map(({boton}) => boton)]),
            ]),
            this._eventos,
        ]);
        this._claveMes = '';
        this._claveEventos = '';
    }

    /** @param {object} vista */
    actualizar(vista) {
        const ahora = vista.reloj?.fechaCompleta ? new Date(vista.reloj.fechaCompleta) : new Date();
        const hoy = inicioDelDia(ahora);
        const eventos = vista.calendario?.eventos ?? [];

        const conEventos = diasConEventos(eventos, hoy);
        const claveMes = `${hoy.getTime()}|${[...conEventos].sort((a, b) => a - b)}`;
        if (claveMes !== this._claveMes) {
            this._claveMes = claveMes;
            this._dibujarMes(hoy, conEventos);
        }

        const proximos = elegirProximos(eventos, ahora.getTime());
        const claveEventos = `${hoy.getTime()}|${proximos.lista.map(e => `${e.id}@${e.inicioMs}-${e.finMs}:${e.titulo}`)}|${proximos.resto}`;
        if (claveEventos !== this._claveEventos) {
            this._claveEventos = claveEventos;
            this._dibujarEventos(proximos, hoy);
        }
    }

    establecerVisible() {
        // Se redibuja con cada vista.
    }

    // ───────────────────────── Métodos privados ─────────────────────────

    _dibujarMes(hoy, conEventos) {
        ponerTexto(this._mes, this._formatoMes.format(hoy).toUpperCase());
        const {inicio} = rangoCuadricula(hoy, INICIO_SEMANA);
        const dia = new Date(inicio);
        for (const celda of this._celdas) {
            const delMes = dia.getMonth() === hoy.getMonth();
            celda.dia = dia.getTime();
            ponerTexto(celda.numero, String(dia.getDate()));
            celda.boton.classList.toggle('isla-otro-mes', !delMes);
            celda.boton.classList.toggle('isla-hoy', dia.getTime() === hoy.getTime());
            celda.boton.classList.toggle('isla-con-eventos', delMes && conEventos.has(dia.getDate()));
            celda.boton.setAttribute('aria-label', `Nuevo evento el ${dia.getDate()}`);
            dia.setDate(dia.getDate() + 1);
        }
    }

    _nombreDelDia(dia, hoy) {
        const diferencia = Math.round((dia - hoy) / MS_POR_DIA);
        if (diferencia <= 0)
            return 'HOY';
        if (diferencia === 1)
            return 'MAÑANA';
        return this._formatoDiaCorto.format(dia).replace('.', '').toUpperCase();
    }

    _dibujarEventos({lista, resto}, hoy) {
        if (!lista.length) {
            this._eventos.replaceChildren(
                crear('span', 'isla-calendario-vacio', ['Sin eventos próximos']),
                crear('span', 'isla-calendario-vacio-detalle', ['Toca un día o + para crear uno.']));
            return;
        }
        const filas = [];
        let diaAnterior = null;
        for (const evento of lista) {
            const dia = inicioDelDia(new Date(Math.max(evento.inicioMs, hoy.getTime())));
            if (diaAnterior !== dia.getTime()) {
                filas.push(crear('span', 'isla-calendario-encabezado-dia', [this._nombreDelDia(dia, hoy)]));
                diaAnterior = dia.getTime();
            }
            filas.push(crear('div', 'isla-calendario-evento', [
                crear('span', 'isla-calendario-barra'),
                crear('div', 'isla-calendario-evento-textos', [
                    crear('span', 'isla-calendario-titulo', [evento.titulo]),
                    crear('span', 'isla-calendario-hora', [
                        evento.todoElDia ? 'Todo el día' : this._formatoHora.format(new Date(evento.inicioMs)),
                    ]),
                ]),
            ]));
        }
        if (resto > 0)
            filas.push(crear('span', 'isla-calendario-mas', [resto === 1 ? 'y 1 más' : `y ${resto} más`]));
        this._eventos.replaceChildren(...filas);
    }
}
