// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas del ServicioRecordatorios de Windows: guardar, borrar, avisar una sola vez y
 * enterarse de lo que guarda la ventana "Nuevo evento" (almacenamiento simulado).
 */

import {ejecutar, prueba, igual, verdadero} from '../utilidades.js';

const memoria = new Map();
globalThis.localStorage = {
    getItem: clave => (memoria.has(clave) ? memoria.get(clave) : null),
    setItem: (clave, valor) => memoria.set(clave, String(valor)),
};

const {AJUSTES, ajuste, guardarAjuste} = await import('../../interfaz/logica/ajustes.js');
const {armarEvento, nuevoIdEvento} = await import('../../interfaz/nucleo/dominio/eventos.js');
const {RECORDATORIOS} = await import('../../interfaz/logica/constantes.js');
const {ServicioRecordatorios, agregarEvento, borrarEvento} = await import('../../interfaz/servicios/recordatorios.js');

const MINUTO = 60 * 1000;

function eventoEn(minutos, recordatorio = RECORDATORIOS.MIN_15, titulo = 'Cita') {
    const inicio = new Date(Date.now() + minutos * MINUTO);
    return {id: nuevoIdEvento(), ...armarEvento({titulo, dia: inicio, hora: inicio.getHours(), minuto: inicio.getMinutes(), recordatorio})};
}

ejecutar('Recordatorios (Windows)', async () => {
    await prueba('agregar y borrar', () => {
        guardarAjuste(AJUSTES.EVENTOS, []);
        const a = eventoEn(120);
        agregarEvento(a);
        igual(ajuste(AJUSTES.EVENTOS).map(e => e.id), [a.id]);
        borrarEvento(a.id);
        igual(ajuste(AJUSTES.EVENTOS), []);
    });

    await prueba('un evento cuyo aviso ya pasó al crearlo no avisa tarde', () => {
        guardarAjuste(AJUSTES.EVENTOS, []);
        agregarEvento(eventoEn(5, RECORDATORIOS.MIN_15));
        igual(ajuste(AJUSTES.EVENTOS)[0].avisado, true);
    });

    await prueba('avisa una sola vez y la página recibe los eventos', () => {
        guardarAjuste(AJUSTES.EVENTOS, []);
        const avisos = [];
        const listas = [];
        const servicio = new ServicioRecordatorios({alAvisar: e => avisos.push(e.id), alCambiarEventos: l => listas.push(l)});
        servicio.iniciar();
        const a = eventoEn(60, RECORDATORIOS.MIN_15);
        agregarEvento(a); // la ventana "Nuevo evento" guarda → la isla se entera
        verdadero(listas.at(-1).some(e => e.id === a.id), 'la página recibió el evento nuevo');
        servicio.revisar(a.avisoMs - MINUTO);
        igual(avisos, []);
        servicio.revisar(a.avisoMs);
        igual(avisos, [a.id]);
        servicio.revisar(a.avisoMs + MINUTO);
        igual(avisos, [a.id], 'no repite');
        igual(ajuste(AJUSTES.EVENTOS)[0].avisado, true);
        servicio.destruir();
    });

    await prueba('tras suspender el PC: aviso reciente sí, aviso viejo no', () => {
        const reciente = eventoEn(60, RECORDATORIOS.A_LA_HORA, 'reciente');
        const viejo = eventoEn(60, RECORDATORIOS.HORA_1, 'viejo');
        guardarAjuste(AJUSTES.EVENTOS, [reciente, viejo]);
        const avisos = [];
        const servicio = new ServicioRecordatorios({alAvisar: e => avisos.push(e.titulo), alCambiarEventos: () => {}});
        servicio.revisar(reciente.avisoMs + 5 * MINUTO); // el viejo pasó hace 65 min
        igual(avisos, ['reciente']);
        servicio.destruir();
    });

    await prueba('borra solos los eventos de hace más de un mes', () => {
        const viejo = {...eventoEn(0, RECORDATORIOS.NINGUNO), inicioMs: Date.now() - 40 * 24 * 60 * MINUTO,
            finMs: Date.now() - 40 * 24 * 60 * MINUTO + MINUTO};
        guardarAjuste(AJUSTES.EVENTOS, [viejo, eventoEn(30, RECORDATORIOS.NINGUNO)]);
        new ServicioRecordatorios({alAvisar: () => {}, alCambiarEventos: () => {}}).revisar();
        igual(ajuste(AJUSTES.EVENTOS).length, 1);
    });
});
