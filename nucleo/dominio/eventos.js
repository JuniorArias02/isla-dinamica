// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Eventos y recordatorios creados desde la isla (núcleo) — sin red, sin GNOME ni Windows.
 *
 * Un evento es: {id, titulo, inicioMs, finMs, todoElDia, recordatorio, avisoMs, avisado}
 *   - avisoMs: cuándo avisar (null = sin aviso).
 *   - avisado: la isla ya avisó (lo usa la plataforma que avisa ella misma: Windows).
 * GNOME lo convierte a iCalendar (`eventoAIcal`) y se lo da a su calendario.
 */

import {EVENTOS, RECORDATORIOS} from '../constantes.js';

const MS_POR_MINUTO = 60 * 1000;
const MINUTOS_POR_HORA = 60;
const MINUTOS_POR_DIA = 24 * MINUTOS_POR_HORA;
const MS_POR_DIA = MINUTOS_POR_DIA * MS_POR_MINUTO;

const HORA_AVISO = `${EVENTOS.HORA_AVISO_TODO_EL_DIA}:00`;

/** Opciones de aviso: `antesMin` = minutos ANTES del inicio (negativo = después). */
const OPCIONES_CON_HORA = Object.freeze([
    {id: RECORDATORIOS.NINGUNO, texto: 'Sin aviso', antesMin: null},
    {id: RECORDATORIOS.A_LA_HORA, texto: 'Al empezar', antesMin: 0},
    {id: RECORDATORIOS.MIN_5, texto: '5 min antes', antesMin: 5},
    {id: RECORDATORIOS.MIN_15, texto: '15 min antes', antesMin: 15},
    {id: RECORDATORIOS.MIN_30, texto: '30 min antes', antesMin: 30},
    {id: RECORDATORIOS.HORA_1, texto: '1 hora antes', antesMin: MINUTOS_POR_HORA},
    {id: RECORDATORIOS.DIA_1, texto: '1 día antes', antesMin: MINUTOS_POR_DIA},
]);

const OPCIONES_TODO_EL_DIA = Object.freeze([
    {id: RECORDATORIOS.NINGUNO, texto: 'Sin aviso', antesMin: null},
    {id: RECORDATORIOS.MISMO_DIA, texto: `Ese día, ${HORA_AVISO}`, antesMin: -EVENTOS.HORA_AVISO_TODO_EL_DIA * MINUTOS_POR_HORA},
    {id: RECORDATORIOS.DIA_ANTES, texto: `El día antes, ${HORA_AVISO}`,
        antesMin: MINUTOS_POR_DIA - EVENTOS.HORA_AVISO_TODO_EL_DIA * MINUTOS_POR_HORA},
]);

/**
 * Opciones de aviso que tienen sentido para el tipo de evento.
 * @param {boolean} todoElDia
 * @returns {{id: string, texto: string, antesMin: number|null}[]}
 */
export function opcionesRecordatorio(todoElDia) {
    return todoElDia ? OPCIONES_TODO_EL_DIA : OPCIONES_CON_HORA;
}

/** Aviso que se propone al empezar. */
export function recordatorioPredeterminado(todoElDia) {
    return todoElDia ? RECORDATORIOS.MISMO_DIA : RECORDATORIOS.MIN_15;
}

/**
 * Minutos antes del inicio de un aviso (null = sin aviso). Un aviso que no vale para el
 * tipo de evento (p. ej. "5 min antes" en un evento de todo el día) se cambia por el
 * predeterminado.
 */
export function minutosAntes(recordatorio, todoElDia) {
    const opciones = opcionesRecordatorio(todoElDia);
    const opcion = opciones.find(({id}) => id === recordatorio)
        ?? opciones.find(({id}) => id === recordatorioPredeterminado(todoElDia));
    return opcion.antesMin;
}

/** Duración en texto corto: "15 min", "1 h", "1 h 30 min". */
export function textoDuracion(minutos) {
    const horas = Math.floor(minutos / MINUTOS_POR_HORA);
    const resto = minutos % MINUTOS_POR_HORA;
    if (!horas)
        return `${resto} min`;
    return resto ? `${horas} h ${resto} min` : `${horas} h`;
}

/**
 * Hora que se propone para un evento nuevo: hoy, la siguiente hora en punto; otro día,
 * HORA_PREDETERMINADA.
 * @param {Date} dia - El día elegido.
 * @param {Date} ahora
 * @returns {{hora: number, minuto: number}}
 */
export function horaPropuesta(dia, ahora) {
    const esHoy = dia.getFullYear() === ahora.getFullYear() && dia.getMonth() === ahora.getMonth()
        && dia.getDate() === ahora.getDate();
    if (!esHoy)
        return {hora: EVENTOS.HORA_PREDETERMINADA, minuto: 0};
    return {hora: Math.min(23, ahora.getHours() + 1), minuto: 0};
}

/** Título limpio: sin espacios de más ni saltos de línea, con largo máximo. */
export function limpiarTitulo(titulo) {
    return String(titulo ?? '').replace(/\s+/g, ' ').trim().slice(0, EVENTOS.LARGO_MAXIMO_TITULO);
}

/**
 * Arma un evento a partir de lo que eligió el usuario. Lanza un Error con un mensaje para
 * mostrar si falta algo.
 * @param {object} datos
 * @param {string} datos.titulo
 * @param {Date} datos.dia - Cualquier hora de ese día (se usa año, mes y día locales).
 * @param {number} [datos.hora]
 * @param {number} [datos.minuto]
 * @param {boolean} [datos.todoElDia]
 * @param {number} [datos.duracionMin]
 * @param {string} [datos.recordatorio]
 * @returns {object} Evento (sin id).
 */
export function armarEvento({titulo, dia, hora = 0, minuto = 0, todoElDia = false,
    duracionMin = EVENTOS.DURACION_PREDETERMINADA_MIN, recordatorio = RECORDATORIOS.NINGUNO}) {
    const limpio = limpiarTitulo(titulo);
    if (!limpio)
        throw new Error('Escribe un título para el evento.');
    if (!(dia instanceof Date) || Number.isNaN(dia.getTime()))
        throw new Error('Elige un día.');

    const [anio, mes, numero] = [dia.getFullYear(), dia.getMonth(), dia.getDate()];
    const inicio = todoElDia ? new Date(anio, mes, numero) : new Date(anio, mes, numero, hora, minuto);
    const fin = todoElDia
        ? new Date(anio, mes, numero + 1)
        : new Date(inicio.getTime() + Math.max(1, duracionMin) * MS_POR_MINUTO);
    const antes = minutosAntes(recordatorio, todoElDia);
    const recordatorioValido = opcionesRecordatorio(todoElDia).some(({id}) => id === recordatorio)
        ? recordatorio : recordatorioPredeterminado(todoElDia);
    return {
        titulo: limpio,
        inicioMs: inicio.getTime(),
        finMs: fin.getTime(),
        todoElDia,
        recordatorio: recordatorioValido,
        avisoMs: antes === null ? null : inicio.getTime() - antes * MS_POR_MINUTO,
        avisado: false,
    };
}

/** Identificador único de evento (no contiene nada del usuario). */
export function nuevoIdEvento(ahoraMs = Date.now(), azar = Math.random) {
    const aleatorio = Array.from({length: 4}, () => Math.floor(azar() * 0x10000).toString(16).padStart(4, '0')).join('');
    return `${ahoraMs.toString(36)}-${aleatorio}@isla-dinamica`;
}

// ───────────────────────── iCalendar (Ubuntu → calendario de GNOME) ─────────────────────────

const dos = numero => String(numero).padStart(2, '0');

/** 20261130T150000Z (hora universal). */
function fechaHoraUtc(ms) {
    const f = new Date(ms);
    return `${f.getUTCFullYear()}${dos(f.getUTCMonth() + 1)}${dos(f.getUTCDate())}` +
        `T${dos(f.getUTCHours())}${dos(f.getUTCMinutes())}${dos(f.getUTCSeconds())}Z`;
}

/** 20261130 (día local). */
function fechaLocal(ms) {
    const f = new Date(ms);
    return `${f.getFullYear()}${dos(f.getMonth() + 1)}${dos(f.getDate())}`;
}

/** Texto seguro para iCalendar (RFC 5545 §3.3.11). */
export function escaparIcal(texto) {
    return String(texto).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/**
 * Duración de un aviso en iCalendar: 15 min antes → "-PT15M"; 1 día antes → "-P1D";
 * 9 h después → "PT9H"; al empezar → "PT0S".
 */
export function duracionIcal(antesMin) {
    if (!antesMin)
        return 'PT0S';
    const signo = antesMin > 0 ? '-' : '';
    const total = Math.abs(antesMin);
    if (total % MINUTOS_POR_DIA === 0)
        return `${signo}P${total / MINUTOS_POR_DIA}D`;
    const horas = Math.floor(total / MINUTOS_POR_HORA);
    const minutos = total % MINUTOS_POR_HORA;
    return `${signo}PT${horas ? `${horas}H` : ''}${minutos ? `${minutos}M` : ''}`;
}

/** Corta las líneas largas a 75 bytes, como pide iCalendar (sin partir letras). */
function plegar(linea) {
    const codificador = new TextEncoder();
    const partes = [];
    let actual = '';
    let bytes = 0;
    for (const letra of linea) {
        const largo = codificador.encode(letra).length;
        const limite = partes.length ? 74 : 75; // las siguientes empiezan con un espacio
        if (bytes + largo > limite) {
            partes.push(actual);
            actual = '';
            bytes = 0;
        }
        actual += letra;
        bytes += largo;
    }
    partes.push(actual);
    return partes.join('\r\n ');
}

/**
 * El evento como VEVENT de iCalendar, con su aviso (VALARM) si lo tiene.
 * @param {object} evento - De `armarEvento`, con `id`.
 * @param {number} [ahoraMs]
 * @returns {string}
 */
export function eventoAIcal(evento, ahoraMs = Date.now()) {
    const lineas = [
        'BEGIN:VEVENT',
        `UID:${evento.id}`,
        `DTSTAMP:${fechaHoraUtc(ahoraMs)}`,
        `CREATED:${fechaHoraUtc(ahoraMs)}`,
        `SUMMARY:${escaparIcal(evento.titulo)}`,
    ];
    if (evento.todoElDia) {
        lineas.push(`DTSTART;VALUE=DATE:${fechaLocal(evento.inicioMs)}`);
        lineas.push(`DTEND;VALUE=DATE:${fechaLocal(evento.finMs)}`);
        lineas.push('TRANSP:TRANSPARENT');
    } else {
        lineas.push(`DTSTART:${fechaHoraUtc(evento.inicioMs)}`);
        lineas.push(`DTEND:${fechaHoraUtc(evento.finMs)}`);
        lineas.push('TRANSP:OPAQUE');
    }
    const antes = evento.avisoMs === null ? null : minutosAntes(evento.recordatorio, evento.todoElDia);
    if (antes !== null) {
        lineas.push(
            'BEGIN:VALARM',
            'ACTION:DISPLAY',
            `DESCRIPTION:${escaparIcal(evento.titulo)}`,
            `TRIGGER;RELATED=START:${duracionIcal(antes)}`,
            'END:VALARM');
    }
    lineas.push('END:VEVENT');
    return `${lineas.map(plegar).join('\r\n')}\r\n`;
}

// ───────────────────────── Avisos y lista (Windows; la página usa `elegirProximos`) ─────────────────────────

/**
 * Valida lo que había guardado (puede venir de una versión vieja o estar dañado).
 * @param {*} valor
 * @returns {object[]}
 */
export function interpretarGuardados(valor) {
    if (!Array.isArray(valor))
        return [];
    return valor.filter(evento => evento && typeof evento.id === 'string' && typeof evento.titulo === 'string'
        && Number.isFinite(evento.inicioMs) && Number.isFinite(evento.finMs) && evento.finMs > evento.inicioMs)
        .map(evento => ({
            id: evento.id,
            titulo: limpiarTitulo(evento.titulo),
            inicioMs: evento.inicioMs,
            finMs: evento.finMs,
            todoElDia: Boolean(evento.todoElDia),
            recordatorio: typeof evento.recordatorio === 'string' ? evento.recordatorio : RECORDATORIOS.NINGUNO,
            avisoMs: Number.isFinite(evento.avisoMs) ? evento.avisoMs : null,
            avisado: Boolean(evento.avisado),
        }));
}

/** Ordena por inicio, quita los que terminaron hace mucho y limita la cantidad. */
export function podarEventos(eventos, ahoraMs) {
    const limite = ahoraMs - EVENTOS.DIAS_CONSERVAR_PASADOS * MS_POR_DIA;
    return eventos.filter(evento => evento.finMs > limite)
        .sort((a, b) => a.inicioMs - b.inicioMs)
        .slice(-EVENTOS.MAXIMO_GUARDADOS);
}

/** ¿Este aviso todavía se puede mostrar? (no se avisó y no pasó hace demasiado). */
function avisoVigente(evento, ahoraMs) {
    return evento.avisoMs !== null && !evento.avisado && evento.avisoMs > ahoraMs - EVENTOS.TOLERANCIA_AVISO_TARDIO_MS;
}

/** Eventos cuyo aviso ya toca (o tocó hace poco y no se mostró). */
export function avisosPendientes(eventos, ahoraMs) {
    return eventos.filter(evento => avisoVigente(evento, ahoraMs) && evento.avisoMs <= ahoraMs);
}

/** Momento del próximo aviso futuro (para el temporizador de una sola vez), o null. */
export function proximoAvisoMs(eventos, ahoraMs) {
    const futuros = eventos.filter(evento => avisoVigente(evento, ahoraMs) && evento.avisoMs > ahoraMs)
        .map(evento => evento.avisoMs);
    return futuros.length ? Math.min(...futuros) : null;
}

/**
 * Lo que dice el aviso: "Empieza ahora", "En 15 min", "En 1 h", "Mañana, todo el día".
 * @param {object} evento
 * @param {number} ahoraMs
 */
export function textoAviso(evento, ahoraMs) {
    if (evento.todoElDia) {
        const hoy = new Date(ahoraMs);
        const inicioHoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).getTime();
        const dias = Math.round((evento.inicioMs - inicioHoy) / MS_POR_DIA);
        if (dias <= 0)
            return 'Hoy, todo el día';
        return dias === 1 ? 'Mañana, todo el día' : `En ${dias} días, todo el día`;
    }
    const minutos = Math.round((evento.inicioMs - ahoraMs) / MS_POR_MINUTO);
    if (minutos <= 0)
        return evento.finMs > ahoraMs ? 'Empieza ahora' : 'Ya terminó';
    if (minutos < MINUTOS_POR_DIA)
        return `En ${textoDuracion(minutos)}`;
    const dias = Math.round(minutos / MINUTOS_POR_DIA);
    return dias === 1 ? 'Mañana' : `En ${dias} días`;
}

/**
 * Eventos que todavía no terminaron, de hoy a DIAS_PROXIMOS días, en orden (los de todo
 * el día primero dentro de cada día).
 * @returns {{lista: object[], resto: number}}
 */
export function elegirProximos(eventos, ahoraMs) {
    const hoy = new Date(ahoraMs);
    const inicioHoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).getTime();
    const limite = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + EVENTOS.DIAS_PROXIMOS).getTime();
    const vigentes = eventos
        .filter(evento => evento.finMs > ahoraMs && evento.inicioMs < limite)
        .sort((a, b) => Math.max(a.inicioMs, inicioHoy) - Math.max(b.inicioMs, inicioHoy)
            || Number(b.todoElDia) - Number(a.todoElDia));
    return {
        lista: vigentes.slice(0, EVENTOS.MAXIMO_EN_LISTA),
        resto: Math.max(0, vigentes.length - EVENTOS.MAXIMO_EN_LISTA),
    };
}

/**
 * Días (número del mes) de `mes` que tienen algún evento.
 * @param {object[]} eventos
 * @param {Date} mes - Cualquier día de ese mes.
 * @returns {Set<number>}
 */
export function diasConEventos(eventos, mes) {
    const dias = new Set();
    for (const evento of eventos) {
        const dia = new Date(evento.inicioMs);
        dia.setHours(0, 0, 0, 0);
        const ultimo = new Date(evento.finMs - 1);
        for (; dia <= ultimo; dia.setDate(dia.getDate() + 1)) {
            if (dia.getFullYear() === mes.getFullYear() && dia.getMonth() === mes.getMonth())
                dias.add(dia.getDate());
        }
    }
    return dias;
}
