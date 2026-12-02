// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas del ServicioClima de Windows con un `fetch` simulado (sin internet). La lógica pura
 * del clima se prueba en pruebas/nucleo/clima.prueba.js.
 */

import {ejecutar, prueba, igual, esperar} from '../utilidades.js';
import {ESTADOS_CLIMA, UNIDADES_TEMPERATURA} from '../../interfaz/logica/constantes.js';
import {ServicioClima} from '../../interfaz/servicios/clima.js';

const MEDELLIN = {nombre: 'Medellín', region: 'Antioquia', pais: 'Colombia', latitud: 6.2518, longitud: -75.5636};
const BOGOTA = {nombre: 'Bogotá', region: 'Bogotá D.C.', pais: 'Colombia', latitud: 4.6097, longitud: -74.0817};

function respuesta(temperatura = 24) {
    const horas = Array.from({length: 24}, (_, h) => `2026-11-30T${String(h).padStart(2, '0')}:00`);
    return {
        current: {time: '2026-11-30T10:45', temperature_2m: temperatura, apparent_temperature: 25, weather_code: 0, is_day: 1},
        hourly: {
            time: horas,
            temperature_2m: horas.map((_, h) => 10 + h),
            weather_code: horas.map((_, h) => (h === 12 ? 61 : 2)),
            is_day: horas.map((_, h) => (h >= 6 && h < 18 ? 1 : 0)),
        },
        daily: {temperature_2m_max: [27.4], temperature_2m_min: [15.6]},
    };
}

/** Respuesta mínima de MET Norway: la hora en curso a `temperatura` °C. */
function respuestaMet(temperatura) {
    const hora = new Date();
    hora.setMinutes(0, 0, 0);
    return {properties: {timeseries: [{
        time: hora.toISOString(),
        data: {instant: {details: {air_temperature: temperatura}}, next_1_hours: {summary: {symbol_code: 'cloudy'}}},
    }]}};
}

/** `fetch` falso: responde lo que diga `responder(url)` tras `demoraMs` (un número = código de error HTTP). */
function fetchFalso(responder, demoraMs = 0) {
    const pedidas = [];
    globalThis.fetch = async url => {
        pedidas.push(url);
        await esperar(demoraMs);
        const cuerpo = responder(url);
        if (cuerpo instanceof Error)
            throw cuerpo;
        if (typeof cuerpo === 'number')
            return {ok: false, status: cuerpo, json: async () => ({})};
        return {ok: true, status: 200, json: async () => cuerpo};
    };
    return pedidas;
}

ejecutar('Clima (servicio de Windows)', async () => {
    await prueba('servicio: sin ciudad avisa "sin lugar" y no pide nada', async () => {
        const pedidas = fetchFalso(() => respuesta());
        const estados = [];
        const servicio = new ServicioClima(estado => estados.push(estado));
        servicio.configurar({activo: true, lugar: null, unidad: UNIDADES_TEMPERATURA.CELSIUS});
        igual(estados.at(-1).estado, ESTADOS_CLIMA.SIN_LUGAR);
        igual(pedidas.length, 0);
        servicio.destruir();
    });

    await prueba('servicio: cargando → listo', async () => {
        fetchFalso(() => respuesta(19));
        const estados = [];
        const servicio = new ServicioClima(estado => estados.push(estado));
        servicio.configurar({activo: true, lugar: MEDELLIN, unidad: UNIDADES_TEMPERATURA.CELSIUS});
        igual(estados[0].estado, ESTADOS_CLIMA.CARGANDO);
        await esperar(10);
        igual(estados.at(-1).estado, ESTADOS_CLIMA.LISTO);
        igual(estados.at(-1).datos.temperatura, 19);
        servicio.destruir();
    });

    await prueba('servicio: sin internet conserva los últimos datos', async () => {
        let falla = false;
        fetchFalso(() => (falla ? new Error('sin red') : respuesta(22)));
        const estados = [];
        const servicio = new ServicioClima(estado => estados.push(estado));
        servicio.configurar({activo: true, lugar: MEDELLIN, unidad: UNIDADES_TEMPERATURA.CELSIUS});
        await esperar(10);
        falla = true;
        await servicio.actualizar();
        igual(estados.at(-1).estado, ESTADOS_CLIMA.ERROR);
        igual(estados.at(-1).datos.temperatura, 22);
        servicio.destruir();
    });

    await prueba('servicio: si Open-Meteo está saturado (503), el clima llega de MET Norway', async () => {
        const pedidas = fetchFalso(url => (url.includes('open-meteo') ? 503 : respuestaMet(17)));
        const estados = [];
        const servicio = new ServicioClima(estado => estados.push(estado));
        servicio.configurar({activo: true, lugar: MEDELLIN, unidad: UNIDADES_TEMPERATURA.CELSIUS});
        await esperar(10);
        igual(estados.at(-1).estado, ESTADOS_CLIMA.LISTO);
        igual(estados.at(-1).datos.temperatura, 17);
        igual(pedidas.length, 2);
        servicio.destruir();
    });

    await prueba('servicio: si se cambia de ciudad a mitad, la respuesta vieja se ignora', async () => {
        fetchFalso(url => respuesta(url.includes('latitude=6.2518') ? 24 : 14), 20);
        const estados = [];
        const servicio = new ServicioClima(estado => estados.push(estado));
        servicio.configurar({activo: true, lugar: MEDELLIN, unidad: UNIDADES_TEMPERATURA.CELSIUS});
        servicio.configurar({activo: true, lugar: BOGOTA, unidad: UNIDADES_TEMPERATURA.CELSIUS});
        await esperar(60);
        const listos = estados.filter(estado => estado.estado === ESTADOS_CLIMA.LISTO);
        igual(listos.map(estado => estado.datos.temperatura), [14]);
        igual(estados.at(-1).lugar.nombre, 'Bogotá');
        servicio.destruir();
    });

    await prueba('servicio: apagado no pide nada', async () => {
        const pedidas = fetchFalso(() => respuesta());
        const servicio = new ServicioClima(() => {});
        servicio.configurar({activo: false, lugar: MEDELLIN, unidad: UNIDADES_TEMPERATURA.CELSIUS});
        await esperar(10);
        igual(pedidas.length, 0);
        servicio.destruir();
    });
});
