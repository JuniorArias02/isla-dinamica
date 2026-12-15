// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Monitor del sistema (núcleo). No lee archivos: convierte el texto de /proc (Linux) en los
 * datos que dibuja la isla. Cada plataforma lee lo suyo y llama a estas funciones.
 *
 *   leerCpu(texto de /proc/stat)       → {ocupado, total} (contadores acumulados).
 *   usoCpu(anterior, actual)           → porcentaje entre dos lecturas.
 *   leerMemoria(texto de /proc/meminfo) → {usadaBytes, totalBytes}.
 *   leerRed(texto de /proc/net/dev)    → {recibidos, enviados} (bytes acumulados, sin "lo").
 *   velocidadRed(anterior, actual, ms) → {bajadaBps, subidaBps}.
 *   sensoresDeTemperatura({chips, zonas}) → qué archivos de Linux leer (/sys/class/hwmon y
 *                                        /sys/class/thermal), del más fiable al menos.
 *   gradosDelProcesador(sensores)      → °C del procesador entre los sensores de
 *                                        LibreHardwareMonitor (Windows, si está abierto).
 *   elegirTemperatura(lecturas)        → {grados, fuente} con la mejor lectura creíble:
 *                                        procesador, si no la placa, si no la gráfica.
 *   nivelDeTemperatura(grados)         → 'normal' | 'alto' | 'critico'.
 *   formatearBytes(n) / formatearVelocidad(Bps) → "7,9 GB" / "8,6 Mbps" (en bits, como los
 *                                        proveedores de internet).
 *   nivelDe(porcentaje)                → 'normal' | 'alto' | 'critico' (color de la barra).
 */

import {MONITOR_SISTEMA} from '../constantes.js';

const KIB = 1024;
const UNIDADES = ['B', 'KB', 'MB', 'GB', 'TB'];

/**
 * @param {string} texto - Contenido de /proc/stat.
 * @returns {{ocupado: number, total: number}|null}
 */
export function leerCpu(texto) {
    const linea = String(texto).split('\n').find(l => l.startsWith('cpu '));
    if (!linea)
        return null;
    // user nice system idle iowait irq softirq steal (guest ya va dentro de user).
    const [usuario, nice, sistema, inactivo, espera = 0, irq = 0, softirq = 0, robado = 0] =
        linea.trim().split(/\s+/).slice(1).map(Number);
    const libre = inactivo + espera;
    const total = usuario + nice + sistema + libre + irq + softirq + robado;
    return {ocupado: total - libre, total};
}

/**
 * @param {{ocupado: number, total: number}|null} anterior
 * @param {{ocupado: number, total: number}|null} actual
 * @returns {number|null} 0–100, o null sin dos lecturas.
 */
export function usoCpu(anterior, actual) {
    if (!anterior || !actual)
        return null;
    const total = actual.total - anterior.total;
    if (total <= 0)
        return null;
    return Math.min(100, Math.max(0, Math.round((actual.ocupado - anterior.ocupado) / total * 100)));
}

/**
 * @param {string} texto - Contenido de /proc/meminfo.
 * @returns {{usadaBytes: number, totalBytes: number}|null}
 */
export function leerMemoria(texto) {
    const valor = nombre => {
        const coincidencia = String(texto).match(new RegExp(`^${nombre}:\\s+(\\d+)\\s*kB`, 'm'));
        return coincidencia ? Number(coincidencia[1]) * KIB : null;
    };
    const total = valor('MemTotal');
    const disponible = valor('MemAvailable');
    if (!total || disponible === null)
        return null;
    return {usadaBytes: total - disponible, totalBytes: total};
}

/**
 * @param {string} texto - Contenido de /proc/net/dev.
 * @returns {{recibidos: number, enviados: number}}
 */
export function leerRed(texto) {
    let recibidos = 0;
    let enviados = 0;
    for (const linea of String(texto).split('\n').slice(2)) {
        const [nombre, datos] = linea.split(':');
        if (!datos || nombre.trim() === 'lo')
            continue;
        const columnas = datos.trim().split(/\s+/).map(Number);
        recibidos += columnas[0] || 0;
        enviados += columnas[8] || 0;
    }
    return {recibidos, enviados};
}

/**
 * @param {{recibidos: number, enviados: number}|null} anterior
 * @param {{recibidos: number, enviados: number}|null} actual
 * @param {number} ms - Tiempo entre las dos lecturas.
 * @returns {{bajadaBps: number, subidaBps: number}|null}
 */
export function velocidadRed(anterior, actual, ms) {
    if (!anterior || !actual || !(ms > 0))
        return null;
    const porSegundo = bytes => Math.max(0, Math.round(bytes / ms * 1000));
    return {
        bajadaBps: porSegundo(actual.recibidos - anterior.recibidos),
        subidaBps: porSegundo(actual.enviados - anterior.enviados),
    };
}

/**
 * "512 B", "1,5 KB", "7,9 GB" (coma decimal; sin decimales a partir de 100).
 * @param {number} bytes
 * @returns {string}
 */
export function formatearBytes(bytes) {
    let valor = Math.max(0, bytes);
    let unidad = 0;
    while (valor >= KIB && unidad < UNIDADES.length - 1) {
        valor /= KIB;
        unidad++;
    }
    const texto = unidad === 0 || valor >= 100 ? String(Math.round(valor)) : valor.toFixed(1).replace('.', ',');
    return `${texto} ${UNIDADES[unidad]}`;
}

const UNIDADES_BITS = ['Kbps', 'Mbps', 'Gbps'];

/**
 * Velocidad de la red en bits por segundo, como la miden los proveedores: "850 Kbps", "8,6 Mbps".
 * @param {number} bytesPorSegundo
 * @returns {string}
 */
export function formatearVelocidad(bytesPorSegundo) {
    let valor = Math.max(0, bytesPorSegundo) * 8 / 1000;
    let unidad = 0;
    while (valor >= 1000 && unidad < UNIDADES_BITS.length - 1) {
        valor /= 1000;
        unidad++;
    }
    const texto = valor >= 100 || unidad === 0 ? String(Math.round(valor)) : valor.toFixed(1).replace('.', ',');
    return `${texto} ${UNIDADES_BITS[unidad]}`;
}

/** De dónde sale la temperatura, de la que más se cree a la que menos. */
export const FUENTES_TEMPERATURA = Object.freeze(['procesador', 'placa', 'grafica']);

/**
 * Chips de /sys/class/hwmon que miden el procesador o la gráfica, con la etiqueta que se
 * prefiere (si no tiene ninguna de esas, valen todas las del chip). Así se lee también en una
 * torre: en las de AMD no hay zona térmica del procesador, solo k10temp.
 */
const CHIPS_TEMPERATURA = [
    {chip: 'coretemp', fuente: 'procesador', etiquetas: ['Package id']},
    {chip: 'k10temp', fuente: 'procesador', etiquetas: ['Tdie', 'Tctl']},
    {chip: 'zenpower', fuente: 'procesador', etiquetas: ['Tdie', 'Tctl']},
    {chip: 'cpu_thermal', fuente: 'procesador', etiquetas: []},
    {chip: 'amdgpu', fuente: 'grafica', etiquetas: ['edge']},
    {chip: 'radeon', fuente: 'grafica', etiquetas: []},
    {chip: 'nouveau', fuente: 'grafica', etiquetas: []},
];

/** Los chips de hwmon que interesan (los demás ni se abren). */
export const CHIPS_CON_TEMPERATURA = Object.freeze(CHIPS_TEMPERATURA.map(({chip}) => chip));

/** Zonas de /sys/class/thermal del procesador (portátiles) y de la placa. */
const ZONAS_PROCESADOR = ['x86_pkg_temp', 'cpu-thermal', 'cpu_thermal', 'k10temp', 'soc_thermal'];
const ZONAS_PLACA = ['acpitz'];

/**
 * Qué leer en Linux. Solo se miran nombres: así no se despierta una gráfica dormida.
 * @param {{chips: Array<{chip: string, etiqueta: string, ruta: string}>,
 *   zonas: Array<{tipo: string, ruta: string}>}} sensores - `ruta`: el archivo en miligrados.
 * @returns {Array<{fuente: string, ruta: string}>}
 */
export function sensoresDeTemperatura({chips = [], zonas = []}) {
    const elegidos = [];
    for (const {chip, fuente, etiquetas} of CHIPS_TEMPERATURA) {
        const delChip = chips.filter(sensor => sensor.chip === chip);
        const etiqueta = etiquetas.find(buscada => delChip.some(sensor => sensor.etiqueta?.startsWith(buscada)));
        for (const sensor of delChip) {
            if (!etiqueta || sensor.etiqueta?.startsWith(etiqueta))
                elegidos.push({fuente, ruta: sensor.ruta});
        }
    }
    // Las zonas del procesador repiten lo de coretemp o k10temp: solo si no hubo chip.
    const conChip = elegidos.some(({fuente}) => fuente === 'procesador');
    for (const {tipo, ruta} of zonas) {
        if (ZONAS_PROCESADOR.includes(tipo) && !conChip)
            elegidos.push({fuente: 'procesador', ruta});
        else if (ZONAS_PLACA.includes(tipo))
            elegidos.push({fuente: 'placa', ruta});
    }
    return elegidos;
}

/** Hardware del procesador en LibreHardwareMonitor u OpenHardwareMonitor ("/intelcpu/0/…"). */
const PROCESADOR_EN_MONITOR = /^\/(intel|amd)cpu\//;
/** "Core #1 Distance to TjMax": cuánto falta para el límite, no la temperatura. */
const NO_ES_TEMPERATURA = /distance|tjmax/i;

/**
 * @param {Array<{identificador: string, nombre: string, grados: number|null}>} sensores - Los de
 *   tipo temperatura de LibreHardwareMonitor.
 * @returns {number[]} °C de los del procesador (paquete y núcleos).
 */
export function gradosDelProcesador(sensores) {
    return (sensores ?? [])
        .filter(({identificador, nombre}) => PROCESADOR_EN_MONITOR.test(identificador ?? '') && !NO_ES_TEMPERATURA.test(nombre ?? ''))
        .map(({grados}) => grados);
}

/** @returns {boolean} La cifra puede ser de verdad (las de la placa muy bajas suelen ser falsas). */
function esCreible({fuente, grados}) {
    const minimo = fuente === 'placa' ? MONITOR_SISTEMA.TEMPERATURA_MINIMA_PLACA_C : 1;
    return Number.isFinite(grados) && grados >= minimo && grados <= MONITOR_SISTEMA.TEMPERATURA_MAXIMA_C;
}

/**
 * La temperatura que se muestra: la fuente más fiable que dé una cifra creíble y, dentro de
 * ella, la más alta (varios núcleos, varias zonas, dos gráficas).
 * @param {Array<{fuente: 'procesador'|'placa'|'grafica', grados: number|null}>} lecturas
 * @returns {{grados: number, fuente: 'procesador'|'placa'|'grafica'}|null}
 */
export function elegirTemperatura(lecturas) {
    for (const fuente of FUENTES_TEMPERATURA) {
        const creibles = lecturas.filter(lectura => lectura.fuente === fuente && esCreible(lectura));
        if (creibles.length > 0)
            return {grados: Math.round(Math.max(...creibles.map(({grados}) => grados))), fuente};
    }
    return null;
}

/**
 * @param {number} grados
 * @returns {'normal'|'alto'|'critico'} Color de la barra de la temperatura.
 */
export function nivelDeTemperatura(grados) {
    if (grados >= MONITOR_SISTEMA.TEMPERATURA_CRITICA_C)
        return 'critico';
    if (grados >= MONITOR_SISTEMA.TEMPERATURA_ALTA_C)
        return 'alto';
    return 'normal';
}

/**
 * @param {number|null} porcentaje
 * @returns {'normal'|'alto'|'critico'}
 */
export function nivelDe(porcentaje) {
    if (porcentaje >= MONITOR_SISTEMA.UMBRAL_CRITICO)
        return 'critico';
    if (porcentaje >= MONITOR_SISTEMA.UMBRAL_ALTO)
        return 'alto';
    return 'normal';
}
