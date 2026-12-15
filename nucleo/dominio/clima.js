// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Clima (núcleo). No toca la red: arma las direcciones, convierte las respuestas en los datos
 * que dibuja la isla y decide qué fuente usar. La red la pone cada plataforma (fetch / Soup).
 *
 *   pedirPronostico()                 → prueba cada fuente de FUENTES_CLIMA en orden.
 *   urlPronostico() / urlBusqueda()   → qué pedir a Open-Meteo (la fuente principal).
 *   urlPronosticoMet()                → qué pedir a MET Norway (el respaldo).
 *   interpretarPronostico[Met]()      → {temperatura, descripcion, icono, maxima, minima, viento, humedad, horas[]}.
 *   interpretarBusqueda()             → ciudades para elegir (solo Open-Meteo).
 *   describirCodigo()                 → código del tiempo (WMO) → "Lluvia" + icono.
 */

import {CLIMA, UNIDADES_TEMPERATURA} from '../constantes.js';

const MS_POR_MINUTO = 60 * 1000;
const MS_POR_HORA = 60 * MS_POR_MINUTO;
/** Open-Meteo da el clima actual cada 15 minutos (si la respuesta no dice otra cosa). */
const SEGUNDOS_INTERVALO_ACTUAL = 900;

/** Iconos del clima (archivos `iconos/clima/<nombre>.svg`, en color). */
export const ICONOS_CLIMA = Object.freeze({
    SOL: 'sol',
    LUNA: 'luna',
    SOL_NUBES: 'sol-nubes',
    LUNA_NUBES: 'luna-nubes',
    NUBES: 'nubes',
    NIEBLA: 'niebla',
    LLOVIZNA: 'llovizna',
    LLUVIA: 'lluvia',
    NIEVE: 'nieve',
    TORMENTA: 'tormenta',
});

/**
 * Códigos del tiempo de la Organización Meteorológica Mundial (los que usa Open-Meteo).
 * [códigos, descripción de día, icono de día, descripción de noche, icono de noche]
 */
const TABLA_CODIGOS = [
    [[0], 'Soleado', ICONOS_CLIMA.SOL, 'Despejado', ICONOS_CLIMA.LUNA],
    [[1], 'Mayormente soleado', ICONOS_CLIMA.SOL_NUBES, 'Mayormente despejado', ICONOS_CLIMA.LUNA_NUBES],
    [[2], 'Parcialmente nublado', ICONOS_CLIMA.SOL_NUBES, 'Parcialmente nublado', ICONOS_CLIMA.LUNA_NUBES],
    [[3], 'Nublado', ICONOS_CLIMA.NUBES],
    [[45, 48], 'Niebla', ICONOS_CLIMA.NIEBLA],
    [[51, 53, 55], 'Llovizna', ICONOS_CLIMA.LLOVIZNA],
    [[56, 57], 'Llovizna helada', ICONOS_CLIMA.LLOVIZNA],
    [[61, 63], 'Lluvia', ICONOS_CLIMA.LLUVIA],
    [[65], 'Lluvia fuerte', ICONOS_CLIMA.LLUVIA],
    [[66, 67], 'Lluvia helada', ICONOS_CLIMA.LLUVIA],
    [[71, 73, 75, 77], 'Nieve', ICONOS_CLIMA.NIEVE],
    [[80, 81], 'Chubascos', ICONOS_CLIMA.LLUVIA],
    [[82], 'Chubascos fuertes', ICONOS_CLIMA.LLUVIA],
    [[85, 86], 'Chubascos de nieve', ICONOS_CLIMA.NIEVE],
    [[95], 'Tormenta', ICONOS_CLIMA.TORMENTA],
    [[96, 99], 'Tormenta con granizo', ICONOS_CLIMA.TORMENTA],
];

/** Códigos WMO de lluvia o llovizna leve: los que el pronóstico pone con casi nada de agua. */
const CODIGOS_LLUVIA_LEVE = [51, 53, 55, 56, 57, 61, 80];
const CODIGO_PARCIALMENTE_NUBLADO = 2;

/**
 * Corrige la "llovizna" de los pronósticos que no trae agua de verdad (ver
 * CLIMA.LLUVIA_MINIMA_MM_HORA): se queda en parcialmente nublado. Sin dato de lluvia, no toca nada.
 * @param {number} codigo - Código WMO.
 * @param {number|null|undefined} mmPorHora - Lluvia prevista o caída en una hora.
 * @returns {number} Código WMO.
 */
export function codigoSegunLluvia(codigo, mmPorHora) {
    if (!CODIGOS_LLUVIA_LEVE.includes(Number(codigo)) || !Number.isFinite(mmPorHora))
        return codigo;
    return mmPorHora < CLIMA.LLUVIA_MINIMA_MM_HORA ? CODIGO_PARCIALMENTE_NUBLADO : codigo;
}

/**
 * @param {number} codigo - Código WMO.
 * @param {boolean} [esDeDia]
 * @returns {{descripcion: string, icono: string}}
 */
export function describirCodigo(codigo, esDeDia = true) {
    const fila = TABLA_CODIGOS.find(([codigos]) => codigos.includes(Number(codigo)));
    if (!fila)
        return {descripcion: 'Nublado', icono: ICONOS_CLIMA.NUBES};
    const [, descripcionDia, iconoDia, descripcionNoche = descripcionDia, iconoNoche = iconoDia] = fila;
    return esDeDia ? {descripcion: descripcionDia, icono: iconoDia} : {descripcion: descripcionNoche, icono: iconoNoche};
}

/**
 * @param {{latitud: number, longitud: number}} lugar
 * @param {string} [unidad] - UNIDADES_TEMPERATURA.
 * @returns {string}
 */
export function urlPronostico(lugar, unidad = UNIDADES_TEMPERATURA.CELSIUS) {
    const parametros = [
        `latitude=${Number(lugar.latitud).toFixed(4)}`,
        `longitude=${Number(lugar.longitud).toFixed(4)}`,
        'current=temperature_2m,apparent_temperature,weather_code,is_day,relative_humidity_2m,wind_speed_10m,wind_direction_10m,precipitation',
        'hourly=temperature_2m,weather_code,is_day,precipitation',
        'daily=temperature_2m_max,temperature_2m_min',
        // La lluvia de la próxima hora en tramos de 15 min (para "Va a llover"): la misma petición.
        'minutely_15=precipitation',
        `forecast_minutely_15=${CLIMA.TRAMOS_PRONOSTICO}`,
        'timezone=auto',
        'forecast_days=2',
    ];
    // En °F el viento va en millas por hora; en °C, en km/h (lo que da Open-Meteo sin pedir nada).
    if (unidad === UNIDADES_TEMPERATURA.FAHRENHEIT)
        parametros.push('temperature_unit=fahrenheit', 'wind_speed_unit=mph');
    return `${CLIMA.URL_PRONOSTICO}?${parametros.join('&')}`;
}

/**
 * @param {string} texto - Lo que escribió el usuario ("Medellín").
 * @returns {string|null} null si es muy corto para buscar.
 */
export function urlBusqueda(texto) {
    const limpio = String(texto ?? '').trim();
    if (limpio.length < CLIMA.MINIMO_LETRAS_BUSQUEDA)
        return null;
    return `${CLIMA.URL_BUSQUEDA}?name=${encodeURIComponent(limpio)}&count=${CLIMA.RESULTADOS_BUSQUEDA}&language=es&format=json`;
}

/**
 * @param {object} json - Respuesta de la búsqueda de Open-Meteo.
 * @returns {{nombre: string, region: string, pais: string, latitud: number, longitud: number}[]}
 */
export function interpretarBusqueda(json) {
    return (json?.results ?? [])
        .filter(r => Number.isFinite(r?.latitude) && Number.isFinite(r?.longitude) && r?.name)
        .map(r => ({
            nombre: String(r.name),
            region: r.admin1 ? String(r.admin1) : '',
            pais: r.country ? String(r.country) : '',
            latitud: r.latitude,
            longitud: r.longitude,
        }));
}

/**
 * "Medellín, Antioquia, Colombia" (sin repetir partes iguales).
 * @param {{nombre: string, region?: string, pais?: string}} lugar
 * @returns {string}
 */
export function nombreCompletoLugar(lugar) {
    const partes = [lugar?.nombre, lugar?.region, lugar?.pais].filter(Boolean);
    return partes.filter((parte, i) => partes.indexOf(parte) === i).join(', ');
}

/**
 * @param {number} temperatura
 * @returns {string} "24°" ("--" si no hay dato).
 */
export function formatearTemperatura(temperatura) {
    if (!Number.isFinite(temperatura))
        return '--';
    // Math.round(-0.4) da -0: se muestra 0.
    return `${Math.round(temperatura) || 0}°`;
}

/** Flechas hacia donde VA el viento, empezando por el norte y girando como el reloj. */
const FLECHAS_VIENTO = Object.freeze(['↑', '↗', '→', '↘', '↓', '↙', '←', '↖']);

/** MET Norway da el viento en m/s. */
const KMH_POR_MS = 3.6;
const MPH_POR_MS = 2.23694;

/**
 * "11 km/h ↗". La dirección es de dónde viene el viento (como la dan los servicios); la
 * flecha apunta hacia donde va.
 * @param {number|null} velocidad - En km/h (°C) o mph (°F).
 * @param {number|null} direccion - Grados (0 = viene del norte).
 * @param {string} [unidad] - UNIDADES_TEMPERATURA: decide km/h o mph.
 * @returns {string}
 */
export function formatearViento(velocidad, direccion, unidad = UNIDADES_TEMPERATURA.CELSIUS) {
    if (!Number.isFinite(velocidad))
        return '--';
    const redondeada = Math.round(velocidad);
    const texto = `${redondeada} ${unidad === UNIDADES_TEMPERATURA.FAHRENHEIT ? 'mph' : 'km/h'}`;
    if (!Number.isFinite(direccion) || redondeada === 0)
        return texto;
    const haciaDonde = (((direccion + 180) % 360) + 360) % 360;
    return `${texto} ${FLECHAS_VIENTO[Math.round(haciaDonde / 45) % FLECHAS_VIENTO.length]}`;
}

/**
 * @param {number|null} humedad - Porcentaje.
 * @returns {string} "62 %" ("--" si no hay dato).
 */
export function formatearHumedad(humedad) {
    return Number.isFinite(humedad) ? `${Math.round(humedad)} %` : '--';
}

/**
 * @param {object} json - Respuesta del pronóstico de Open-Meteo (`urlPronostico`).
 * @returns {{temperatura: number, sensacion: number|null, descripcion: string, icono: string,
 *   esDeDia: boolean, maxima: number|null, minima: number|null, humedad: number|null,
 *   viento: number|null, direccionViento: number|null,
 *   horas: {etiqueta: string, temperatura: number, icono: string}[]}}
 *   El viento va en la unidad pedida en `urlPronostico` (km/h o mph).
 * @throws {Error} Si la respuesta no trae el clima actual.
 */
export function interpretarPronostico(json) {
    const actual = json?.current;
    if (!actual || !Number.isFinite(actual.temperature_2m))
        throw new Error('la respuesta del clima no trae la temperatura actual');

    const esDeDia = actual.is_day !== 0;
    // `current.precipitation` es lo caído en el intervalo (15 min): se pasa a mm por hora.
    const segundosIntervalo = Number(actual.interval) > 0 ? Number(actual.interval) : SEGUNDOS_INTERVALO_ACTUAL;
    const lluviaAhora = Number.isFinite(actual.precipitation) ? actual.precipitation * 3600 / segundosIntervalo : null;
    const {descripcion, icono} = describirCodigo(codigoSegunLluvia(actual.weather_code, lluviaAhora), esDeDia);
    const horas = [{etiqueta: 'Ahora', temperatura: actual.temperature_2m, icono}];

    // Las horas vienen en la hora local de la ciudad ("2026-11-30T14:00"), igual que `current.time`.
    const tiempos = json.hourly?.time ?? [];
    const desde = tiempos.findIndex(tiempo => tiempo > String(actual.time ?? ''));
    for (let i = Math.max(0, desde); desde >= 0 && i < tiempos.length && horas.length < CLIMA.HORAS_PRONOSTICO; i++) {
        const temperatura = json.hourly.temperature_2m?.[i];
        if (!Number.isFinite(temperatura))
            continue;
        horas.push({
            etiqueta: String(tiempos[i]).slice(11, 16),
            temperatura,
            icono: describirCodigo(codigoSegunLluvia(json.hourly.weather_code?.[i], json.hourly.precipitation?.[i]),
                json.hourly.is_day?.[i] !== 0).icono,
        });
    }

    const numero = valor => (Number.isFinite(valor) ? valor : null);
    return {
        lluviaEn: minutosHastaLluvia(json, lluviaAhora),
        temperatura: actual.temperature_2m,
        sensacion: numero(actual.apparent_temperature),
        descripcion,
        icono,
        esDeDia,
        maxima: numero(json.daily?.temperature_2m_max?.[0]),
        minima: numero(json.daily?.temperature_2m_min?.[0]),
        humedad: numero(actual.relative_humidity_2m),
        viento: numero(actual.wind_speed_10m),
        direccionViento: numero(actual.wind_direction_10m),
        horas,
    };
}

/**
 * Minutos hasta que empiece a llover en la próxima hora, o null (no llueve pronto, o ya llueve).
 * Cada tramo de Open-Meteo es lo que cae en los 15 minutos anteriores a su hora.
 * @param {object} json - Respuesta de Open-Meteo.
 * @param {number|null} lluviaAhora - mm por hora ahora mismo.
 * @returns {number|null}
 */
export function minutosHastaLluvia(json, lluviaAhora) {
    if (Number.isFinite(lluviaAhora) && lluviaAhora >= CLIMA.LLUVIA_AVISO_MM_HORA)
        return null;
    const ahoraMs = Date.parse(`${json?.current?.time}Z`);
    const tiempos = json?.minutely_15?.time ?? [];
    const lluvias = json?.minutely_15?.precipitation ?? [];
    if (!Number.isFinite(ahoraMs))
        return null;
    const tramosPorHora = MS_POR_HORA / MS_POR_MINUTO / CLIMA.MINUTOS_POR_TRAMO;
    for (let i = 0; i < tiempos.length; i++) {
        const finMin = (Date.parse(`${tiempos[i]}Z`) - ahoraMs) / MS_POR_MINUTO;
        if (!Number.isFinite(finMin) || finMin <= 0)
            continue;
        const inicioMin = Math.max(0, finMin - CLIMA.MINUTOS_POR_TRAMO);
        if (inicioMin > CLIMA.AVISO_LLUVIA_ANTES_MIN)
            break;
        if (Number(lluvias[i]) * tramosPorHora >= CLIMA.LLUVIA_AVISO_MM_HORA)
            return inicioMin;
    }
    return null;
}

/**
 * Lo que muestra "Va a llover".
 * @param {number} minutos - De minutosHastaLluvia.
 * @returns {{icono: string, tono: string, titulo: string, detalle: string}}
 */
export function datosAvisoLluvia(minutos) {
    const redondeado = Math.round(minutos / 5) * 5;
    return {
        icono: 'gota',
        tono: 'azul',
        titulo: 'Va a llover',
        detalle: redondeado < 10 ? 'En unos minutos' : `En unos ${redondeado} min`,
    };
}

// ───────────── Respaldo: MET Norway ─────────────

/**
 * Símbolos de MET Norway ("partlycloudy_day" sin el "_day") → código WMO, para reutilizar
 * describirCodigo(). Los que llevan "thunder" son tormenta (ver codigoDeSimboloMet).
 */
const CODIGOS_MET = Object.freeze({
    clearsky: 0,
    fair: 1,
    partlycloudy: 2,
    cloudy: 3,
    fog: 45,
    lightrain: 61,
    rain: 63,
    heavyrain: 65,
    lightsleet: 66,
    sleet: 66,
    heavysleet: 67,
    lightsnow: 71,
    snow: 73,
    heavysnow: 75,
    lightrainshowers: 80,
    rainshowers: 81,
    heavyrainshowers: 82,
    lightsleetshowers: 66,
    sleetshowers: 66,
    heavysleetshowers: 67,
    lightsnowshowers: 85,
    snowshowers: 85,
    heavysnowshowers: 86,
});

const CODIGO_TORMENTA = 95;
const CODIGO_NUBLADO = 3;

/**
 * @param {string} simbolo - Símbolo de MET Norway ("lightrain", "clearsky_night"...).
 * @returns {{codigo: number, esDeDia: boolean}} Sin "_night" se toma como de día.
 */
export function codigoDeSimboloMet(simbolo) {
    const [base = '', momento = ''] = String(simbolo ?? '').split('_');
    const codigo = base.includes('thunder') ? CODIGO_TORMENTA : CODIGOS_MET[base] ?? CODIGO_NUBLADO;
    return {codigo, esDeDia: momento !== 'night'};
}

/**
 * @param {{latitud: number, longitud: number}} lugar
 * @returns {string} MET Norway pide como mucho 4 decimales.
 */
export function urlPronosticoMet(lugar) {
    const latitud = Number(lugar.latitud).toFixed(4);
    const longitud = Number(lugar.longitud).toFixed(4);
    return `${CLIMA.URL_PRONOSTICO_RESPALDO}?lat=${latitud}&lon=${longitud}`;
}

/** "14:00" en la hora del equipo (MET Norway da las horas en UTC). */
function horaLocal(milisegundos) {
    const fecha = new Date(milisegundos);
    return `${String(fecha.getHours()).padStart(2, '0')}:${String(fecha.getMinutes()).padStart(2, '0')}`;
}

/**
 * Convierte la respuesta de MET Norway en los mismos datos que interpretarPronostico().
 * Diferencias: no trae sensación térmica (null), el viento llega en m/s y se pasa a km/h o mph, las horas van en la hora del equipo y la
 * máxima y la mínima son las de las próximas HORAS_MAXIMA_MINIMA_RESPALDO horas.
 *
 * @param {object} json - Respuesta de `urlPronosticoMet`.
 * @param {string} [unidad] - UNIDADES_TEMPERATURA (MET Norway siempre responde en °C).
 * @param {number} [ahoraMs] - Para las pruebas.
 * @returns {object} Ver interpretarPronostico().
 * @throws {Error} Si la respuesta no trae el clima actual.
 */
export function interpretarPronosticoMet(json, unidad = UNIDADES_TEMPERATURA.CELSIUS, ahoraMs = Date.now()) {
    const serie = (json?.properties?.timeseries ?? [])
        .map(punto => ({
            ms: Date.parse(punto?.time),
            temperatura: punto?.data?.instant?.details?.air_temperature,
            detalles: punto?.data?.instant?.details ?? {},
            simbolo: punto?.data?.next_1_hours?.summary?.symbol_code
                ?? punto?.data?.next_6_hours?.summary?.symbol_code,
            // Solo la de la próxima hora: la de 6 horas no dice cuánto llueve en cada una.
            lluvia: punto?.data?.next_1_hours?.details?.precipitation_amount,
        }))
        .filter(punto => Number.isFinite(punto.ms) && Number.isFinite(punto.temperatura));
    if (serie.length === 0)
        throw new Error('la respuesta del clima no trae la temperatura actual');

    const enFahrenheit = unidad === UNIDADES_TEMPERATURA.FAHRENHEIT;
    const aUnidad = enFahrenheit ? celsius => celsius * 9 / 5 + 32 : celsius => celsius;
    const numero = valor => (Number.isFinite(valor) ? valor : null);

    // El punto actual es el último que ya empezó (la serie empieza en la hora en curso).
    const indiceActual = Math.max(0, serie.findLastIndex(punto => punto.ms <= ahoraMs));
    const actual = serie[indiceActual];
    const {codigo, esDeDia} = codigoDeSimboloMet(actual.simbolo);
    const {descripcion, icono} = describirCodigo(codigoSegunLluvia(codigo, actual.lluvia), esDeDia);

    const horas = [{etiqueta: 'Ahora', temperatura: aUnidad(actual.temperatura), icono}];
    for (const punto of serie.slice(indiceActual + 1, indiceActual + CLIMA.HORAS_PRONOSTICO)) {
        const simbolo = codigoDeSimboloMet(punto.simbolo);
        horas.push({
            etiqueta: horaLocal(punto.ms),
            temperatura: aUnidad(punto.temperatura),
            icono: describirCodigo(codigoSegunLluvia(simbolo.codigo, punto.lluvia), simbolo.esDeDia).icono,
        });
    }

    const limiteMs = actual.ms + CLIMA.HORAS_MAXIMA_MINIMA_RESPALDO * MS_POR_HORA;
    const proximas = serie.slice(indiceActual).filter(punto => punto.ms < limiteMs).map(punto => punto.temperatura);
    const vientoMs = numero(actual.detalles.wind_speed);
    return {
        temperatura: aUnidad(actual.temperatura),
        sensacion: null,
        humedad: numero(actual.detalles.relative_humidity),
        viento: vientoMs === null ? null : vientoMs * (enFahrenheit ? MPH_POR_MS : KMH_POR_MS),
        direccionViento: numero(actual.detalles.wind_from_direction),
        descripcion,
        icono,
        esDeDia,
        maxima: aUnidad(Math.max(...proximas)),
        minima: aUnidad(Math.min(...proximas)),
        horas,
        // MET Norway no da la lluvia de 15 en 15 minutos: sin "Va a llover".
        lluviaEn: null,
    };
}

// ───────────── Elegir la fuente ─────────────

/**
 * Fuentes del clima, en orden: si una falla (caída, saturada, respuesta rara) se usa la
 * siguiente. Todas reciben solo las coordenadas de la ciudad.
 */
export const FUENTES_CLIMA = Object.freeze([
    Object.freeze({nombre: 'Open-Meteo', url: urlPronostico, interpretar: interpretarPronostico}),
    Object.freeze({nombre: 'MET Norway', url: urlPronosticoMet, interpretar: interpretarPronosticoMet}),
]);

/**
 * Pide el pronóstico probando cada fuente en orden hasta que una responda bien.
 *
 * @param {{latitud: number, longitud: number}} lugar
 * @param {string} unidad - UNIDADES_TEMPERATURA.
 * @param {(url: string) => Promise<object>} pedirJson - La red de la plataforma.
 * @param {object} [opciones]
 * @param {() => boolean} [opciones.cancelado] - Si devuelve true tras un fallo, no se prueba la siguiente.
 * @param {object[]} [opciones.fuentes] - Para las pruebas.
 * @returns {Promise<{datos: object, fuente: string, fallos: string[]}>} `fallos`: por qué no
 *   sirvieron las fuentes anteriores.
 * @throws {Error} Si fallan todas (el mensaje dice por qué falló cada una).
 */
export async function pedirPronostico(lugar, unidad, pedirJson, {cancelado = () => false, fuentes = FUENTES_CLIMA} = {}) {
    const fallos = [];
    for (const fuente of fuentes) {
        try {
            const datos = fuente.interpretar(await pedirJson(fuente.url(lugar, unidad)), unidad);
            return {datos, fuente: fuente.nombre, fallos};
        } catch (error) {
            if (cancelado())
                throw error;
            fallos.push(`${fuente.nombre}: ${error?.message ?? error}`);
        }
    }
    throw new Error(fallos.join('; '));
}
