// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas de eventos y recordatorios (nucleo/dominio/eventos.js). Las fechas son locales,
 * así que valen en cualquier zona horaria.
 */

import {ejecutar, prueba, igual, verdadero} from '../utilidades.js';
import {
    armarEvento, avisosPendientes, diasConEventos, duracionIcal, elegirProximos, escaparIcal, eventoAIcal,
    horaPropuesta, interpretarGuardados, minutosAntes, nuevoIdEvento, opcionesRecordatorio, podarEventos,
    proximoAvisoMs, textoAviso, textoDuracion,
} from '../../nucleo/dominio/eventos.js';
import {EVENTOS, RECORDATORIOS} from '../../nucleo/constantes.js';

const MINUTO = 60 * 1000;
const DIA = 24 * 60 * MINUTO;
const LUNES = new Date(2026, 10, 30); // 30 de noviembre de 2026

function evento(datos) {
    return {id: nuevoIdEvento(), ...armarEvento({titulo: 'Reunión', dia: LUNES, hora: 15, ...datos})};
}

ejecutar('Eventos', async () => {
    await prueba('armar: con hora, duración y aviso', () => {
        const e = armarEvento({titulo: '  Cita   médica\n', dia: LUNES, hora: 15, minuto: 30, duracionMin: 30,
            recordatorio: RECORDATORIOS.MIN_15});
        igual(e.titulo, 'Cita médica');
        igual(e.inicioMs, new Date(2026, 10, 30, 15, 30).getTime());
        igual(e.finMs - e.inicioMs, 30 * MINUTO);
        igual(e.inicioMs - e.avisoMs, 15 * MINUTO);
    });

    await prueba('armar: todo el día y aviso a las 9:00', () => {
        const e = armarEvento({titulo: 'Cumpleaños', dia: LUNES, todoElDia: true, recordatorio: RECORDATORIOS.MISMO_DIA});
        igual(e.inicioMs, new Date(2026, 10, 30).getTime());
        igual(e.finMs, new Date(2026, 11, 1).getTime());
        igual(new Date(e.avisoMs).getHours(), EVENTOS.HORA_AVISO_TODO_EL_DIA);
        const antes = armarEvento({titulo: 'x', dia: LUNES, todoElDia: true, recordatorio: RECORDATORIOS.DIA_ANTES});
        igual(new Date(antes.avisoMs).getDate(), 29);
        igual(new Date(antes.avisoMs).getHours(), EVENTOS.HORA_AVISO_TODO_EL_DIA);
    });

    await prueba('armar: sin título = error; aviso que no aplica = el predeterminado', () => {
        let error = null;
        try {
            armarEvento({titulo: '   ', dia: LUNES});
        } catch (e) {
            error = e;
        }
        verdadero(error?.message.includes('título'), 'debía pedir el título');
        const e = armarEvento({titulo: 'x', dia: LUNES, todoElDia: true, recordatorio: RECORDATORIOS.MIN_5});
        igual(e.recordatorio, RECORDATORIOS.MISMO_DIA);
        igual(armarEvento({titulo: 'x', dia: LUNES}).avisoMs, null);
        igual(armarEvento({titulo: 'a'.repeat(500), dia: LUNES}).titulo.length, EVENTOS.LARGO_MAXIMO_TITULO);
    });

    await prueba('opciones y textos', () => {
        igual(opcionesRecordatorio(false).length, 7);
        igual(opcionesRecordatorio(true).length, 3);
        igual(minutosAntes(RECORDATORIOS.DIA_1, false), 1440);
        igual(textoDuracion(90), '1 h 30 min');
        igual(textoDuracion(15), '15 min');
        igual(horaPropuesta(LUNES, new Date(2026, 10, 30, 13, 20)), {hora: 14, minuto: 0});
        igual(horaPropuesta(LUNES, new Date(2026, 10, 30, 23, 20)), {hora: 23, minuto: 0});
        igual(horaPropuesta(LUNES, new Date(2026, 10, 29, 13, 20)), {hora: EVENTOS.HORA_PREDETERMINADA, minuto: 0});
        verdadero(nuevoIdEvento().endsWith('@isla-dinamica'), 'id');
    });

    await prueba('iCalendar: duraciones y texto escapado', () => {
        igual(duracionIcal(15), '-PT15M');
        igual(duracionIcal(90), '-PT1H30M');
        igual(duracionIcal(1440), '-P1D');
        igual(duracionIcal(-540), 'PT9H');
        igual(duracionIcal(0), 'PT0S');
        igual(escaparIcal('a, b; c\\d\ne'), 'a\\, b\\; c\\\\d\\ne');
    });

    await prueba('iCalendar: VEVENT con aviso, líneas de 75 bytes como máximo', () => {
        const e = {...evento({recordatorio: RECORDATORIOS.MIN_30, titulo: 'ñ'.repeat(100)}), id: 'abc@isla-dinamica'};
        const ics = eventoAIcal(e, Date.UTC(2026, 10, 30, 12));
        verdadero(ics.startsWith('BEGIN:VEVENT\r\nUID:abc@isla-dinamica\r\nDTSTAMP:20261130T120000Z'), ics);
        verdadero(ics.includes('TRIGGER;RELATED=START:-PT30M'), 'aviso');
        verdadero(ics.endsWith('END:VEVENT\r\n'), 'fin');
        const largos = ics.split('\r\n').map(linea => new TextEncoder().encode(linea).length);
        verdadero(Math.max(...largos) <= 75, `línea de ${Math.max(...largos)} bytes`);
        const desplegado = ics.replace(/\r\n /g, '');
        verdadero(desplegado.includes(`SUMMARY:${'ñ'.repeat(100)}`), 'el título se recupera al desplegar');
        const todoElDia = eventoAIcal({...evento({todoElDia: true}), id: 'x'});
        verdadero(todoElDia.includes('DTSTART;VALUE=DATE:20261130') && todoElDia.includes('DTEND;VALUE=DATE:20261201'), todoElDia);
        verdadero(!eventoAIcal({...evento({}), id: 'x'}).includes('VALARM'), 'sin aviso, sin VALARM');
    });

    await prueba('avisos: pendientes, próximo y tardíos', () => {
        const a = evento({hora: 15, recordatorio: RECORDATORIOS.MIN_15}); // aviso 14:45
        const b = evento({hora: 18, recordatorio: RECORDATORIOS.A_LA_HORA}); // aviso 18:00
        const c = {...evento({hora: 10, recordatorio: RECORDATORIOS.A_LA_HORA}), avisado: true};
        const ahora = new Date(2026, 10, 30, 14, 50).getTime();
        igual(avisosPendientes([a, b, c], ahora).map(e => e.id), [a.id]);
        igual(proximoAvisoMs([a, b, c], ahora), b.avisoMs);
        // Con el PC apagado mucho rato, el aviso viejo ya no sale.
        igual(avisosPendientes([a], new Date(2026, 10, 30, 16).getTime()), []);
        igual(proximoAvisoMs([], ahora), null);
    });

    await prueba('texto del aviso', () => {
        const e = evento({hora: 15});
        igual(textoAviso(e, e.inicioMs - 15 * MINUTO), 'En 15 min');
        igual(textoAviso(e, e.inicioMs), 'Empieza ahora');
        igual(textoAviso(e, e.inicioMs - 60 * MINUTO), 'En 1 h');
        igual(textoAviso(evento({todoElDia: true}), LUNES.getTime() - 15 * 60 * MINUTO), 'Mañana, todo el día');
        igual(textoAviso(evento({todoElDia: true}), LUNES.getTime() + 9 * 60 * MINUTO), 'Hoy, todo el día');
    });

    await prueba('guardados: valida, poda y ordena', () => {
        const bueno = evento({hora: 9});
        const lista = interpretarGuardados([bueno, {id: 1}, null, {...bueno, id: 'malo', finMs: 0}]);
        igual(lista.length, 1);
        igual(interpretarGuardados('basura'), []);
        const viejo = {...evento({}), finMs: LUNES.getTime() - 40 * DIA, inicioMs: LUNES.getTime() - 41 * DIA};
        const tarde = evento({hora: 20});
        igual(podarEventos([tarde, viejo, bueno], LUNES.getTime()).map(e => e.id), [bueno.id, tarde.id]);
    });

    await prueba('lista de próximos y días con punto', () => {
        const ahora = new Date(2026, 10, 30, 12).getTime();
        const pasado = evento({hora: 8});
        const tarde = evento({hora: 15});
        const todoElDia = evento({todoElDia: true});
        const lejos = {...evento({}), inicioMs: ahora + 20 * DIA, finMs: ahora + 20 * DIA + MINUTO};
        const {lista, resto} = elegirProximos([tarde, pasado, todoElDia, lejos], ahora);
        igual(lista.map(e => e.id), [todoElDia.id, tarde.id]);
        igual(resto, 0);
        const dosDias = {...evento({}), inicioMs: new Date(2026, 10, 29, 22).getTime(), finMs: new Date(2026, 11, 1, 1).getTime()};
        igual([...diasConEventos([dosDias], LUNES)].sort((x, y) => x - y), [29, 30]);
    });
});
