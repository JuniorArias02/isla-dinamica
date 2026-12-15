// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * LectorSistema — Capa 3: uso del procesador, su temperatura, la memoria, el disco y la red
 * (página "Sistema").
 *
 * No vigila nada por su cuenta: la página llama a `leer()` cada MONITOR_SISTEMA.INTERVALO_MS
 * solo mientras está a la vista (excepción documentada a "nada de sondeo"). Lee /proc sin
 * bloquear (Gio asíncrono) y el espacio del disco de la carpeta raíz.
 *
 * Temperatura: la primera vez se buscan los sensores (/sys/class/hwmon: coretemp, k10temp…,
 * y las zonas de /sys/class/thermal) y el núcleo elige cuáles sirven; luego solo se leen esos,
 * por orden: procesador, placa y, si no hay nada más (algunas torres), la gráfica. Así no se
 * despierta la gráfica de un portátil.
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {
    CHIPS_CON_TEMPERATURA, FUENTES_TEMPERATURA, elegirTemperatura, leerCpu, leerMemoria, leerRed, sensoresDeTemperatura,
    usoCpu, velocidadRed,
} from '../../nucleo/dominio/sistema.js';
import {registrarDepuracion} from '../registro.js';

Gio._promisify(Gio.File.prototype, 'load_contents_async');
Gio._promisify(Gio.File.prototype, 'query_filesystem_info_async');
Gio._promisify(Gio.File.prototype, 'enumerate_children_async');
Gio._promisify(Gio.FileEnumerator.prototype, 'next_files_async');

const CARPETA_TERMICA = '/sys/class/thermal';
const CARPETA_HWMON = '/sys/class/hwmon';
/** Entradas que se piden de cada vez al listar una carpeta (coretemp tiene cinco por núcleo). */
const ENTRADAS_POR_VEZ = 64;

const decodificador = new TextDecoder();

/** @returns {Promise<string>} El contenido, o '' si no se pudo leer (queda en el registro). */
async function leerTexto(ruta, cancelable) {
    try {
        const [contenido] = await Gio.File.new_for_path(ruta).load_contents_async(cancelable);
        return decodificador.decode(contenido);
    } catch (error) {
        registrarDepuracion(`Sistema: no se pudo leer ${ruta} (${error.message}).`);
        return '';
    }
}

export class LectorSistema {
    constructor() {
        this._cancelable = new Gio.Cancellable();
        this._cpuAnterior = null;
        this._redAnterior = null;
        this._momentoAnterior = 0;
        /** @type {Array<{fuente: string, ruta: string}>|null} Sensores de temperatura (null = sin buscar). */
        this._sensores = null;
    }

    /**
     * Una lectura. La primera no trae CPU ni red (hacen falta dos para calcular el uso).
     * @returns {Promise<{cpu: number|null, temperatura: {grados: number, fuente: string}|null, memoria: object|null,
     *   disco: object|null, red: object|null}>}
     */
    async leer() {
        const [stat, meminfo, netdev, disco, temperatura] = await Promise.all([
            leerTexto('/proc/stat', this._cancelable),
            leerTexto('/proc/meminfo', this._cancelable),
            leerTexto('/proc/net/dev', this._cancelable),
            this._leerDisco(),
            this._leerTemperatura(),
        ]);
        const ahora = GLib.get_monotonic_time() / 1000;
        const cpu = leerCpu(stat);
        const red = netdev ? leerRed(netdev) : null;
        const resultado = {
            cpu: usoCpu(this._cpuAnterior, cpu),
            temperatura,
            memoria: leerMemoria(meminfo),
            disco,
            red: velocidadRed(this._redAnterior, red, ahora - this._momentoAnterior),
        };
        this._cpuAnterior = cpu;
        this._redAnterior = red;
        this._momentoAnterior = ahora;
        return resultado;
    }

    /** Olvida la lectura anterior (la página dejó de verse: la próxima empieza de cero). */
    reiniciar() {
        this._cpuAnterior = null;
        this._redAnterior = null;
    }

    destruir() {
        this._cancelable.cancel();
    }

    /** @returns {Promise<{grados: number, fuente: string}|null>} */
    async _leerTemperatura() {
        if (!this._sensores) {
            const [chips, zonas] = await Promise.all([this._buscarChips(), this._buscarZonas()]);
            this._sensores = sensoresDeTemperatura({chips, zonas});
        }
        // De fuente en fuente: la gráfica solo se lee si no hubo nada del procesador ni la placa.
        for (const fuente of FUENTES_TEMPERATURA) {
            const sensores = this._sensores.filter(sensor => sensor.fuente === fuente);
            const lecturas = await Promise.all(sensores.map(async ({ruta}) =>
                ({fuente, grados: Number(await leerTexto(ruta, this._cancelable)) / 1000})));
            const temperatura = elegirTemperatura(lecturas);
            if (temperatura)
                return temperatura;
        }
        return null;
    }

    /** @returns {Promise<string[]>} Los nombres de una carpeta de /sys ([] si no existe). */
    async _listar(carpeta) {
        try {
            const enumerador = await Gio.File.new_for_path(carpeta).enumerate_children_async(
                'standard::name', Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, this._cancelable);
            const nombres = [];
            for (;;) {
                const infos = await enumerador.next_files_async(ENTRADAS_POR_VEZ, GLib.PRIORITY_DEFAULT, this._cancelable);
                if (infos.length === 0)
                    break;
                nombres.push(...infos.map(info => info.get_name()));
            }
            return nombres;
        } catch (error) {
            registrarDepuracion(`Sistema: no se pudo listar ${carpeta} (${error.message}).`);
            return [];
        }
    }

    /** @returns {Promise<Array<{tipo: string, ruta: string}>>} Zonas de /sys/class/thermal. */
    async _buscarZonas() {
        const nombres = (await this._listar(CARPETA_TERMICA)).filter(nombre => nombre.startsWith('thermal_zone'));
        const zonas = await Promise.all(nombres.map(async nombre => {
            const carpeta = `${CARPETA_TERMICA}/${nombre}`;
            return {tipo: (await leerTexto(`${carpeta}/type`, this._cancelable)).trim(), ruta: `${carpeta}/temp`};
        }));
        return zonas.filter(zona => zona.tipo);
    }

    /**
     * Sensores de /sys/class/hwmon de los chips que interesan (los demás ni se abren).
     * @returns {Promise<Array<{chip: string, etiqueta: string, ruta: string}>>}
     */
    async _buscarChips() {
        const carpetas = (await this._listar(CARPETA_HWMON)).map(nombre => `${CARPETA_HWMON}/${nombre}`);
        const porChip = await Promise.all(carpetas.map(async carpeta => {
            const chip = (await leerTexto(`${carpeta}/name`, this._cancelable)).trim();
            if (!CHIPS_CON_TEMPERATURA.includes(chip))
                return [];
            const archivos = await this._listar(carpeta);
            const numeros = archivos.map(nombre => /^temp(\d+)_input$/.exec(nombre)?.[1]).filter(Boolean);
            return Promise.all(numeros.map(async numero => ({
                chip,
                etiqueta: archivos.includes(`temp${numero}_label`)
                    ? (await leerTexto(`${carpeta}/temp${numero}_label`, this._cancelable)).trim()
                    : '',
                ruta: `${carpeta}/temp${numero}_input`,
            })));
        }));
        return porChip.flat();
    }

    async _leerDisco() {
        try {
            // Gio · espacio del sistema de archivos de "/" (como el monitor de GNOME).
            const info = await Gio.File.new_for_path('/').query_filesystem_info_async(
                'filesystem::size,filesystem::free', GLib.PRIORITY_DEFAULT, this._cancelable);
            const total = info.get_attribute_uint64('filesystem::size');
            const libre = info.get_attribute_uint64('filesystem::free');
            return total > 0 ? {usadoBytes: total - libre, totalBytes: total} : null;
        } catch (error) {
            registrarDepuracion(`Sistema: no se pudo leer el disco (${error.message}).`);
            return null;
        }
    }
}
