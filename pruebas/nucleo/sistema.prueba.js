// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas del monitor del sistema (nucleo/dominio/sistema.js): lectura de /proc y formatos.
 */

import {ejecutar, prueba, igual} from '../utilidades.js';
import {
    elegirTemperatura, formatearBytes, gradosDelProcesador, formatearVelocidad, leerCpu, leerMemoria, leerRed, nivelDe, nivelDeTemperatura,
    sensoresDeTemperatura, usoCpu, velocidadRed,
} from '../../nucleo/dominio/sistema.js';

const STAT_1 = 'cpu  100 0 100 700 100 0 0 0 0 0\ncpu0 50 0 50 350 50 0 0 0 0 0\nintr 1';
const STAT_2 = 'cpu  250 0 150 800 100 0 0 0 0 0\ncpu0 1 1 1 1 1 0 0 0 0 0';

const RED = `Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo: 9999 1 0 0 0 0 0 0 9999 1 0 0 0 0 0 0
  wlp2s0: 1000 5 0 0 0 0 0 0 400 3 0 0 0 0 0 0
enp0s31f6:  24 1 0 0 0 0 0 0 100 1 0 0 0 0 0 0`;

ejecutar('Sistema', async () => {
    await prueba('CPU: uso entre dos lecturas (espera de disco cuenta como libre)', () => {
        const antes = leerCpu(STAT_1);
        igual(antes, {ocupado: 200, total: 1000});
        igual(usoCpu(antes, leerCpu(STAT_2)), 67);
        igual(usoCpu(null, antes), null);
        igual(usoCpu(antes, antes), null);
        igual(leerCpu('nada'), null);
    });

    await prueba('memoria: usada = total − disponible', () => {
        igual(leerMemoria('MemTotal:  8000 kB\nMemFree: 100 kB\nMemAvailable:   3000 kB\n'),
            {usadaBytes: 5000 * 1024, totalBytes: 8000 * 1024});
        igual(leerMemoria('MemFree: 1 kB'), null);
    });

    await prueba('red: suma las interfaces menos "lo" y calcula la velocidad', () => {
        const actual = leerRed(RED);
        igual(actual, {recibidos: 1024, enviados: 500});
        igual(velocidadRed({recibidos: 0, enviados: 0}, actual, 2000), {bajadaBps: 512, subidaBps: 250});
        igual(velocidadRed(null, actual, 2000), null);
    });

    await prueba('temperatura en un portátil Intel: el paquete de coretemp, sin repetir la zona', () => {
        const sensores = sensoresDeTemperatura({
            chips: [
                {chip: 'coretemp', etiqueta: 'Package id 0', ruta: 'hwmon4/temp1_input'},
                {chip: 'coretemp', etiqueta: 'Core 0', ruta: 'hwmon4/temp2_input'},
            ],
            zonas: [{tipo: 'acpitz', ruta: 'zona0/temp'}, {tipo: 'x86_pkg_temp', ruta: 'zona7/temp'}, {tipo: 'TSKN', ruta: 'zona3/temp'}],
        });
        igual(sensores, [{fuente: 'procesador', ruta: 'hwmon4/temp1_input'}, {fuente: 'placa', ruta: 'zona0/temp'}]);
    });

    await prueba('temperatura en una torre AMD: Tdie de k10temp; sin chip, la zona del procesador', () => {
        const chips = [
            {chip: 'k10temp', etiqueta: 'Tctl', ruta: 'hwmon2/temp1_input'},
            {chip: 'k10temp', etiqueta: 'Tdie', ruta: 'hwmon2/temp2_input'},
            {chip: 'k10temp', etiqueta: 'Tccd1', ruta: 'hwmon2/temp3_input'},
            {chip: 'amdgpu', etiqueta: 'edge', ruta: 'hwmon5/temp1_input'},
            {chip: 'amdgpu', etiqueta: 'junction', ruta: 'hwmon5/temp2_input'},
        ];
        igual(sensoresDeTemperatura({chips}), [
            {fuente: 'procesador', ruta: 'hwmon2/temp2_input'},
            {fuente: 'grafica', ruta: 'hwmon5/temp1_input'},
        ]);
        igual(sensoresDeTemperatura({zonas: [{tipo: 'x86_pkg_temp', ruta: 'zona1/temp'}]}),
            [{fuente: 'procesador', ruta: 'zona1/temp'}]);
    });

    await prueba('temperatura: procesador, si no la placa (si es creíble), si no la gráfica', () => {
        igual(elegirTemperatura([{fuente: 'placa', grados: 41}, {fuente: 'procesador', grados: 78.4}, {fuente: 'procesador', grados: 70}]),
            {grados: 78, fuente: 'procesador'});
        // La placa de muchas torres da siempre 27,8 °C: no vale, se usa la gráfica.
        igual(elegirTemperatura([{fuente: 'placa', grados: 27.85}, {fuente: 'grafica', grados: 52.3}]), {grados: 52, fuente: 'grafica'});
        igual(elegirTemperatura([{fuente: 'placa', grados: 45}, {fuente: 'grafica', grados: 60}]), {grados: 45, fuente: 'placa'});
        igual(elegirTemperatura([{fuente: 'procesador', grados: 0}, {fuente: 'grafica', grados: null}]), null);
        igual(elegirTemperatura([{fuente: 'procesador', grados: 300}]), null);
        igual(elegirTemperatura([]), null);
    });

    await prueba('temperatura de LibreHardwareMonitor: solo el procesador, sin "Distance to TjMax"', () => {
        const sensores = [
            {identificador: '/intelcpu/0/temperature/0', nombre: 'CPU Core #1', grados: 41},
            {identificador: '/intelcpu/0/temperature/6', nombre: 'CPU Package', grados: 44},
            {identificador: '/intelcpu/0/temperature/7', nombre: 'Core #1 Distance to TjMax', grados: 59},
            {identificador: '/gpu-intel-integrated/0/temperature/0', nombre: 'GPU Core', grados: 70},
            {identificador: '/nvme/0/temperature/0', nombre: 'Temperature', grados: 38},
        ];
        igual(gradosDelProcesador(sensores), [41, 44]);
        igual(elegirTemperatura(gradosDelProcesador(sensores).map(grados => ({fuente: 'procesador', grados}))),
            {grados: 44, fuente: 'procesador'});
        igual(gradosDelProcesador([{identificador: '/amdcpu/0/temperature/2', nombre: 'Core (Tctl/Tdie)', grados: 52.5}]), [52.5]);
        igual(gradosDelProcesador(null), []);
    });

    await prueba('temperatura: verde, naranja desde 80 °C y roja desde 95 °C', () => {
        igual(nivelDeTemperatura(69), 'normal');
        igual(nivelDeTemperatura(80), 'alto');
        igual(nivelDeTemperatura(96), 'critico');
    });

    await prueba('formatos y niveles', () => {
        igual(formatearBytes(512), '512 B');
        igual(formatearBytes(1536), '1,5 KB');
        igual(formatearBytes(8.4 * 1024 ** 3), '8,4 GB');
        igual(formatearBytes(250 * 1024 ** 2), '250 MB');
        igual(formatearVelocidad(1_075_000), '8,6 Mbps');
        igual(formatearVelocidad(106_250), '850 Kbps');
        igual(formatearVelocidad(0), '0 Kbps');
        igual(formatearVelocidad(150_000_000), '1,2 Gbps');
        igual(nivelDe(10), 'normal');
        igual(nivelDe(75), 'alto');
        igual(nivelDe(95), 'critico');
    });
});
