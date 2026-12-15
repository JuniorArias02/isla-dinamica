// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas del clima (nucleo/dominio/clima.js): códigos del tiempo, direcciones y respuestas
 * de Open-Meteo y de MET Norway, y el cambio a la fuente de respaldo. Sin internet.
 */

import {ejecutar, prueba, igual, verdadero} from '../utilidades.js';
import {
    codigoSegunLluvia,
    FUENTES_CLIMA, ICONOS_CLIMA, codigoDeSimboloMet, describirCodigo, formatearHumedad, formatearTemperatura, formatearViento,
    interpretarBusqueda, interpretarPronostico, interpretarPronosticoMet, nombreCompletoLugar,
    pedirPronostico, urlBusqueda, urlPronostico, urlPronosticoMet,
} from '../../nucleo/dominio/clima.js';
import {UNIDADES_TEMPERATURA} from '../../nucleo/constantes.js';

const MEDELLIN = {nombre: 'Medellín', region: 'Antioquia', pais: 'Colombia', latitud: 6.2518, longitud: -75.5636};

function respuesta(temperatura = 24) {
    const horas = Array.from({length: 24}, (_, h) => `2026-11-30T${String(h).padStart(2, '0')}:00`);
    return {
        current: {
            time: '2026-11-30T10:45', temperature_2m: temperatura, apparent_temperature: 25, weather_code: 0, is_day: 1,
            relative_humidity_2m: 62, wind_speed_10m: 11.4, wind_direction_10m: 225,
        },
        hourly: {
            time: horas,
            temperature_2m: horas.map((_, h) => 10 + h),
            weather_code: horas.map((_, h) => (h === 12 ? 61 : 2)),
            is_day: horas.map((_, h) => (h >= 6 && h < 18 ? 1 : 0)),
        },
        daily: {temperature_2m_max: [27.4], temperature_2m_min: [15.6]},
    };
}

const HORA_MS = 60 * 60 * 1000;
const INICIO_MET_MS = Date.parse('2026-12-01T13:00:00Z');

/** Respuesta de MET Norway: 30 horas desde las 13:00 UTC, 20 °C subiendo un grado por hora. */
function respuestaMet() {
    const simbolos = ['partlycloudy_day', 'lightrain', 'rainshowersandthunder_day', 'clearsky_night', 'snow'];
    return {properties: {timeseries: Array.from({length: 30}, (_, h) => ({
        time: new Date(INICIO_MET_MS + h * HORA_MS).toISOString().replace('.000', ''),
        data: {
            instant: {details: {air_temperature: 20 + h, relative_humidity: 80, wind_speed: 5, wind_from_direction: 0}},
            next_1_hours: {summary: {symbol_code: simbolos[h % simbolos.length]}},
        },
    }))}};
}

ejecutar('Clima', async () => {
    await prueba('códigos del tiempo: día, noche y desconocido', () => {
        igual(describirCodigo(0, true), {descripcion: 'Soleado', icono: ICONOS_CLIMA.SOL});
        igual(describirCodigo(0, false), {descripcion: 'Despejado', icono: ICONOS_CLIMA.LUNA});
        igual(describirCodigo(63).icono, ICONOS_CLIMA.LLUVIA);
        igual(describirCodigo(95).icono, ICONOS_CLIMA.TORMENTA);
        igual(describirCodigo(3, false).icono, ICONOS_CLIMA.NUBES);
        igual(describirCodigo(1234).icono, ICONOS_CLIMA.NUBES);
    });

    await prueba('llovizna sin agua de verdad = parcialmente nublado', () => {
        igual(codigoSegunLluvia(51, 0.12), 2);
        igual(codigoSegunLluvia(61, 0.1), 2);
        igual(codigoSegunLluvia(61, 1.5), 61);
        igual(codigoSegunLluvia(51, null), 51);
        igual(codigoSegunLluvia(65, 0), 65);
        igual(codigoSegunLluvia(0, 0), 0);
        // Open-Meteo: 0,03 mm en 15 min (0,12 mm/h) con código 51 → sol con nubes.
        const datos = interpretarPronostico({
            current: {time: '2026-12-04T14:45', interval: 900, temperature_2m: 33, weather_code: 51, is_day: 1, precipitation: 0.03},
            hourly: {time: ['2026-12-04T15:00', '2026-12-04T16:00'], temperature_2m: [33, 32], weather_code: [51, 63],
                is_day: [1, 1], precipitation: [0.1, 2.4]},
        });
        igual(datos.descripcion, 'Parcialmente nublado');
        igual(datos.horas[1].icono, 'sol-nubes');
        igual(datos.horas[2].icono, 'lluvia');
    });

    await prueba('temperatura: redondea y nunca "-0°"', () => {
        igual(formatearTemperatura(23.6), '24°');
        igual(formatearTemperatura(-0.4), '0°');
        igual(formatearTemperatura(null), '--');
    });

    await prueba('direcciones de Open-Meteo', () => {
        const url = urlPronostico(MEDELLIN, UNIDADES_TEMPERATURA.FAHRENHEIT);
        verdadero(url.includes('latitude=6.2518') && url.includes('longitude=-75.5636'), url);
        verdadero(url.includes('temperature_unit=fahrenheit') && url.includes('timezone=auto'), url);
        verdadero(url.includes('wind_speed_unit=mph') && url.includes('relative_humidity_2m'), url);
        verdadero(!urlPronostico(MEDELLIN).includes('temperature_unit'), 'en °C no se pide unidad');
        igual(urlBusqueda('M'), null);
        verdadero(urlBusqueda(' Medellín ').includes('name=Medell%C3%ADn'), 'nombre codificado');
    });

    await prueba('búsqueda: descarta resultados incompletos', () => {
        const lugares = interpretarBusqueda({results: [
            {name: 'Medellín', admin1: 'Antioquia', country: 'Colombia', latitude: 6.25, longitude: -75.56},
            {name: 'Sin coordenadas'},
        ]});
        igual(lugares.length, 1);
        igual(nombreCompletoLugar(lugares[0]), 'Medellín, Antioquia, Colombia');
        igual(interpretarBusqueda({}), []);
        igual(nombreCompletoLugar({nombre: 'Bogotá', region: 'Bogotá', pais: 'Colombia'}), 'Bogotá, Colombia');
    });

    await prueba('pronóstico: ahora + las horas siguientes en hora local', () => {
        const datos = interpretarPronostico(respuesta());
        igual(datos.temperatura, 24);
        igual(datos.descripcion, 'Soleado');
        igual(datos.maxima, 27.4);
        igual(datos.horas.map(h => h.etiqueta), ['Ahora', '11:00', '12:00', '13:00', '14:00']);
        igual(datos.horas[2].icono, ICONOS_CLIMA.LLUVIA);
        igual(datos.horas[1].temperatura, 21);
        igual([datos.humedad, datos.viento, datos.direccionViento], [62, 11.4, 225]);
    });

    await prueba('viento y humedad: texto con unidad y flecha hacia donde va', () => {
        igual(formatearViento(11.4, 225), '11 km/h ↗');
        igual(formatearViento(7, 0, UNIDADES_TEMPERATURA.FAHRENHEIT), '7 mph ↓');
        igual(formatearViento(0.2, 90), '0 km/h');
        igual(formatearViento(null, 90), '--');
        igual(formatearHumedad(61.6), '62 %');
        igual(formatearHumedad(undefined), '--');
    });

    await prueba('pronóstico: respuesta sin clima actual = error', () => {
        let error = null;
        try {
            interpretarPronostico({hourly: {}});
        } catch (e) {
            error = e;
        }
        verdadero(error instanceof Error, 'debía fallar');
    });

    await prueba('MET Norway: símbolos → código del tiempo, de día o de noche', () => {
        igual(codigoDeSimboloMet('clearsky_night'), {codigo: 0, esDeDia: false});
        igual(codigoDeSimboloMet('partlycloudy_day'), {codigo: 2, esDeDia: true});
        igual(codigoDeSimboloMet('heavyrain').codigo, 65);
        igual(codigoDeSimboloMet('lightssnowshowersandthunder_day').codigo, 95);
        igual(codigoDeSimboloMet('algo-nuevo').codigo, 3);
        igual(codigoDeSimboloMet(undefined).codigo, 3);
    });

    await prueba('MET Norway: dirección con 4 decimales', () => {
        igual(urlPronosticoMet({latitud: 6.251812, longitud: -75.563611}),
            'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=6.2518&lon=-75.5636');
    });

    await prueba('MET Norway: ahora, las horas siguientes y máxima/mínima de 24 h', () => {
        // 14:30 UTC: el punto actual es el de las 14:00 (21 °C, "lightrain").
        const datos = interpretarPronosticoMet(respuestaMet(), UNIDADES_TEMPERATURA.CELSIUS, INICIO_MET_MS + 1.5 * HORA_MS);
        igual(datos.temperatura, 21);
        igual(datos.descripcion, 'Lluvia');
        igual(datos.sensacion, null);
        igual([datos.humedad, datos.viento, datos.direccionViento], [80, 18, 0]);
        igual(datos.horas.length, 5);
        igual(datos.horas.map(h => h.temperatura), [21, 22, 23, 24, 25]);
        igual(datos.horas[2].icono, ICONOS_CLIMA.LUNA);
        verdadero(/^\d\d:00$/.test(datos.horas[1].etiqueta), datos.horas[1].etiqueta);
        igual(datos.minima, 21);
        igual(datos.maxima, 44);
    });

    await prueba('MET Norway: en °F convierte y sin datos falla', () => {
        const datos = interpretarPronosticoMet(respuestaMet(), UNIDADES_TEMPERATURA.FAHRENHEIT, INICIO_MET_MS);
        igual(datos.temperatura, 68);
        let error = null;
        try {
            interpretarPronosticoMet({properties: {timeseries: []}});
        } catch (e) {
            error = e;
        }
        verdadero(error instanceof Error, 'debía fallar');
    });

    await prueba('fuentes: si Open-Meteo falla se usa MET Norway', async () => {
        igual(FUENTES_CLIMA.map(f => f.nombre), ['Open-Meteo', 'MET Norway']);
        const pedidas = [];
        const {datos, fuente, fallos} = await pedirPronostico(MEDELLIN, UNIDADES_TEMPERATURA.CELSIUS, url => {
            pedidas.push(url);
            if (url.includes('open-meteo'))
                return Promise.reject(new Error('el servidor del clima respondió 503'));
            return Promise.resolve(respuestaMet());
        });
        igual(fuente, 'MET Norway');
        igual(pedidas.length, 2);
        igual(fallos, ['Open-Meteo: el servidor del clima respondió 503']);
        verdadero(Number.isFinite(datos.temperatura), 'trae temperatura');
    });

    await prueba('fuentes: si Open-Meteo responde, no se pide a MET Norway', async () => {
        const pedidas = [];
        const {fuente, fallos} = await pedirPronostico(MEDELLIN, UNIDADES_TEMPERATURA.CELSIUS, url => {
            pedidas.push(url);
            return Promise.resolve(respuesta());
        });
        igual([fuente, pedidas.length, fallos.length], ['Open-Meteo', 1, 0]);
    });

    await prueba('fuentes: si fallan todas, el error dice por qué falló cada una', async () => {
        let error = null;
        try {
            await pedirPronostico(MEDELLIN, UNIDADES_TEMPERATURA.CELSIUS, () => Promise.reject(new Error('sin red')));
        } catch (e) {
            error = e;
        }
        igual(error?.message, 'Open-Meteo: sin red; MET Norway: sin red');
    });

    await prueba('fuentes: cancelado no prueba la siguiente', async () => {
        const pedidas = [];
        let error = null;
        try {
            await pedirPronostico(MEDELLIN, UNIDADES_TEMPERATURA.CELSIUS, url => {
                pedidas.push(url);
                return Promise.reject(new Error('cancelado'));
            }, {cancelado: () => true});
        } catch (e) {
            error = e;
        }
        igual([pedidas.length, error?.message], [1, 'cancelado']);
    });
});
