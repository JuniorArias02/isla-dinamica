// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * LectorSistema — Capa 3: uso del procesador, la memoria, el disco, la red y la temperatura
 * (página "Sistema").
 *
 * No vigila nada por su cuenta: la página llama a `leer()` cada MONITOR_SISTEMA.INTERVALO_MS
 * solo mientras está a la vista (excepción documentada a "nada de sondeo", como en Ubuntu).
 * Windows da los contadores en crudo (comando `sistema_leer`, nativo/src/servicios/sistema.rs);
 * el uso y la velocidad salen del núcleo con dos lecturas seguidas.
 *
 * Temperatura: la del procesador si LibreHardwareMonitor está abierto (lo publica en WMI); si
 * no, Windows da sin permisos de administrador las zonas térmicas (ACPI, sobre todo en
 * portátiles) y la de la tarjeta gráfica dedicada (la del Administrador de tareas). El núcleo
 * elige la más fiable.
 */

import {invocar} from './puente.js';
import {elegirTemperatura, gradosDelProcesador, usoCpu, velocidadRed} from '../nucleo/dominio/sistema.js';

/**
 * @param {{procesador?: object[], zonas?: number[], graficas?: number[]}|null} lecturas - Los
 *   sensores de LibreHardwareMonitor y los °C de cada zona y gráfica.
 * @returns {{grados: number, fuente: string}|null}
 */
function temperaturaDe(lecturas) {
    return elegirTemperatura([
        ...gradosDelProcesador(lecturas?.procesador).map(grados => ({fuente: 'procesador', grados})),
        ...(lecturas?.zonas ?? []).map(grados => ({fuente: 'placa', grados})),
        ...(lecturas?.graficas ?? []).map(grados => ({fuente: 'grafica', grados})),
    ]);
}

export class LectorSistema {
    constructor() {
        this.reiniciar();
    }

    /**
     * Una lectura. La primera no trae CPU ni red (hacen falta dos para calcular el uso).
     * @returns {Promise<{cpu: number|null, temperatura: {grados: number, fuente: string}|null, memoria: object|null,
     *   disco: object|null, red: object|null}>}
     */
    async leer() {
        const contadores = await invocar('sistema_leer');
        if (!contadores)
            throw new Error('Windows no dio los contadores');
        const ahora = performance.now();
        const resultado = {
            cpu: usoCpu(this._cpuAnterior, contadores.cpu),
            temperatura: temperaturaDe(contadores.temperatura),
            memoria: contadores.memoria ?? null,
            disco: contadores.disco ?? null,
            red: velocidadRed(this._redAnterior, contadores.red, ahora - this._momentoAnterior),
        };
        this._cpuAnterior = contadores.cpu ?? null;
        this._redAnterior = contadores.red ?? null;
        this._momentoAnterior = ahora;
        return resultado;
    }

    /** Olvida la lectura anterior (la página dejó de verse: la próxima empieza de cero). */
    reiniciar() {
        this._cpuAnterior = null;
        this._redAnterior = null;
        this._momentoAnterior = 0;
    }
}
