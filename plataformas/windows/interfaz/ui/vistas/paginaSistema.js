// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaSistema — el monitor del sistema en tarjetas, cada una con su icono de color (la
 * misma de Ubuntu):
 *
 *   Sistema
 *   ╭ ▣ PROCESADOR    ╮  ╭ ↑ SUBIDA        ╮
 *   │   34 %          │  │   1,2 Mbps      │
 *   ╰   ████──────    ╯  ╰                 ╯
 *   ╭ ▤ MEMORIA       ╮  ╭ ↓ BAJADA        ╮
 *   │   12,4 / 15,9 GB│  │   8,6 Mbps      │
 *   ╰   ███████───    ╯  ╰                 ╯
 *   ╭ ⛁ DISCO         ╮
 *   │   61 %          │
 *   ╰   ██████────    ╯
 *
 * Solo lee mientras está a la vista: al verse pide una lectura, otra enseguida
 * (MONITOR_SISTEMA.PRIMER_INTERVALO_MS) y luego una cada MONITOR_SISTEMA.INTERVALO_MS
 * (excepción documentada a "nada de sondeo"); al dejar de verse, para. Con mucho uso, la
 * barra pasa a naranja y luego a rojo. La temperatura es la de las zonas térmicas; si no son
 * creíbles (muchas torres), la de la gráfica, y entonces la tarjeta dice "TEMP. GRÁFICA". Sin
 * ningún sensor, esa tarjeta no sale.
 */

import {crear, mostrar, ponerTexto} from '../dom.js';
import {ICONOS, icono} from '../iconos.js';
import {BarraNivel} from '../componentes/barraNivel.js';
import {MONITOR_SISTEMA} from '../../logica/constantes.js';
import {formatearBytes, formatearVelocidad, nivelDe, nivelDeTemperatura} from '../../nucleo/dominio/sistema.js';
import {protegido, registrarDepuracion} from '../../nucleo/registro.js';

const NIVELES = ['normal', 'alto', 'critico'];

/** Nombre de la tarjeta de temperatura según de dónde sale. */
const NOMBRE_TEMPERATURA = 'TEMPERATURA';
const NOMBRE_TEMPERATURA_GRAFICA = 'TEMP. GRÁFICA';

/** Tiempo de la barra al moverse entre lecturas. */
const DURACION_BARRA_MS = 400;

/** Una tarjeta: icono de color a la izquierda; nombre, valor y (opcional) barra a la derecha. */
class Tarjeta {
    /**
     * @param {string} nombreIcono - De ICONOS.
     * @param {string} nombre - "PROCESADOR".
     * @param {string} color - azul, amarillo, rojo o verde.
     */
    constructor(nombreIcono, nombre, color, {conBarra = true} = {}) {
        this.nombre = crear('span', 'isla-sistema-nombre', [nombre]);
        this.valor = crear('span', 'isla-sistema-valor', ['…']);
        this.barra = conBarra ? new BarraNivel('isla-sistema-barra') : null;
        this.elemento = crear('div', `isla-tarjeta isla-sistema-tarjeta isla-${color}`, [
            icono(nombreIcono, 'isla-sistema-icono'),
            crear('div', 'isla-sistema-textos', [
                this.nombre,
                this.valor,
                this.barra?.elemento ?? null,
            ]),
        ]);
    }

    /**
     * Pone la barra a la fracción y le da el color de alerta.
     * @param {number} fraccion - 0–1.
     * @param {string} nivel - 'normal' | 'alto' | 'critico' (nivelDe o nivelDeTemperatura).
     */
    pintar(fraccion, nivel) {
        if (!this.barra)
            return;
        this.barra.establecer(fraccion ?? 0, {duracion: DURACION_BARRA_MS});
        for (const otro of NIVELES)
            this.barra.elemento.classList.toggle(`isla-nivel-${otro}`, otro === nivel);
    }
}

function porcentajeDe(usado, total) {
    return total > 0 ? Math.round(usado / total * 100) : null;
}

/** "12,4 / 15,9 GB": la unidad solo al final si las dos cifras la comparten. */
function textoUsoDe(usado, total) {
    const [cifraUsado, unidadUsado] = formatearBytes(usado).split(' ');
    const [cifraTotal, unidadTotal] = formatearBytes(total).split(' ');
    return unidadUsado === unidadTotal
        ? `${cifraUsado} / ${cifraTotal} ${unidadTotal}`
        : `${cifraUsado} ${unidadUsado} / ${cifraTotal} ${unidadTotal}`;
}

export class PaginaSistema {
    /**
     * @param {object} acciones - {leer() → Promise<datos>, reiniciar()} (servicios/sistema.js).
     */
    constructor(acciones) {
        this._acciones = acciones;
        this._visible = false;
        this._idLectura = 0;
        this._leyendo = false;
        /** Ya llegó una lectura de verdad (antes, todo son "…"). */
        this._conDatos = false;

        this._cpu = new Tarjeta(ICONOS.PROCESADOR, 'PROCESADOR', 'azul');
        this._memoria = new Tarjeta(ICONOS.MEMORIA, 'MEMORIA', 'amarillo');
        this._temperatura = new Tarjeta(ICONOS.TERMOMETRO, NOMBRE_TEMPERATURA, 'rojo');
        this._subida = new Tarjeta(ICONOS.SUBIDA, 'SUBIDA', 'azul', {conBarra: false});
        this._bajada = new Tarjeta(ICONOS.BAJADA, 'BAJADA', 'verde', {conBarra: false});
        this._disco = new Tarjeta(ICONOS.DISCO, 'DISCO', 'azul');

        // Rejilla de dos columnas, como en Ubuntu: procesador y subida, memoria y bajada,
        // temperatura y disco (sin sensor, el disco sube a la izquierda).
        this.elemento = crear('div', 'isla-pagina isla-pagina-sistema', [
            crear('span', 'isla-sistema-titulo', ['Sistema']),
            crear('div', 'isla-sistema-rejilla', [this._cpu, this._subida, this._memoria, this._bajada, this._temperatura, this._disco]
                .map(tarjeta => tarjeta.elemento)),
        ]);
        this._mostrar({cpu: null, temperatura: null, memoria: null, disco: null, red: null});
    }

    actualizar() {
        // Los datos no vienen en la vista: los pide la página mientras se ve.
    }

    /**
     * La página está (o deja de estar) a la vista: empieza o para de leer.
     * @param {boolean} visible
     */
    establecerVisible(visible) {
        if (visible === this._visible)
            return;
        this._visible = visible;
        if (!visible) {
            this._detener();
            this._acciones.reiniciar();
            return;
        }
        this._leer();
        this._programar(MONITOR_SISTEMA.PRIMER_INTERVALO_MS);
    }

    destruir() {
        this._detener();
    }

    /** Lee dentro de `ms` y después cada MONITOR_SISTEMA.INTERVALO_MS. */
    _programar(ms) {
        this._idLectura = setTimeout(protegido('sistema: lectura periódica', () => {
            this._leer();
            this._programar(MONITOR_SISTEMA.INTERVALO_MS);
        }), ms);
    }

    _detener() {
        if (this._idLectura) {
            clearTimeout(this._idLectura);
            this._idLectura = 0;
        }
    }

    async _leer() {
        // Si una lectura tarda más que el intervalo, no se apilan.
        if (this._leyendo)
            return;
        this._leyendo = true;
        try {
            const datos = await this._acciones.leer();
            if (this._visible) {
                this._conDatos = true;
                this._mostrar(datos);
            }
        } catch (error) {
            registrarDepuracion(`Sistema: lectura fallida (${error.message}).`);
        } finally {
            this._leyendo = false;
        }
    }

    _mostrar({cpu, temperatura, memoria, disco, red}) {
        ponerTexto(this._cpu.valor, cpu === null ? '…' : `${cpu} %`);
        this._cpu.pintar((cpu ?? 0) / 100, nivelDe(cpu ?? 0));

        const usoMemoria = memoria ? porcentajeDe(memoria.usadaBytes, memoria.totalBytes) : null;
        ponerTexto(this._memoria.valor, memoria ? textoUsoDe(memoria.usadaBytes, memoria.totalBytes) : '…');
        this._memoria.pintar((usoMemoria ?? 0) / 100, nivelDe(usoMemoria ?? 0));

        const usoDisco = disco ? porcentajeDe(disco.usadoBytes, disco.totalBytes) : null;
        ponerTexto(this._disco.valor, usoDisco === null ? '…' : `${usoDisco} %`);
        this._disco.pintar((usoDisco ?? 0) / 100, nivelDe(usoDisco ?? 0));

        // Sin sensor, no hay tarjeta de temperatura.
        mostrar(this._temperatura.elemento, temperatura !== null);
        if (temperatura !== null) {
            ponerTexto(this._temperatura.nombre, temperatura.fuente === 'grafica' ? NOMBRE_TEMPERATURA_GRAFICA : NOMBRE_TEMPERATURA);
            ponerTexto(this._temperatura.valor, `${temperatura.grados} °C`);
            this._temperatura.pintar(Math.min(1, temperatura.grados / MONITOR_SISTEMA.TEMPERATURA_BARRA_LLENA_C),
                nivelDeTemperatura(temperatura.grados));
        }

        ponerTexto(this._subida.valor, red ? formatearVelocidad(red.subidaBps) : '…');
        ponerTexto(this._bajada.valor, red ? formatearVelocidad(red.bajadaBps) : '…');
    }
}
