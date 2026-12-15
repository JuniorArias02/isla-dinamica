// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaSistema — el monitor del sistema en seis tarjetas, cada una con su icono de color:
 *
 *   Sistema
 *   ╭ ▣ PROCESADOR    ╮  ╭ ↑ SUBIDA        ╮
 *   │   34 %          │  │   1,2 Mbps      │
 *   ╰   ████──────    ╯  ╰                 ╯
 *   ╭ ▤ MEMORIA       ╮  ╭ ↓ BAJADA        ╮
 *   │   12,4 / 15,9 GB│  │   8,6 Mbps      │
 *   ╰   ███████───    ╯  ╰                 ╯
 *   ╭ 🌡 TEMPERATURA  ╮  ╭ ⛁ DISCO         ╮
 *   │   78 °C         │  │   61 %          │
 *   ╰   ████████──    ╯  ╰   ██████────    ╯
 *
 * Solo lee mientras está a la vista: al verse pide una lectura, otra enseguida
 * (MONITOR_SISTEMA.PRIMER_INTERVALO_MS) y luego una cada MONITOR_SISTEMA.INTERVALO_MS
 * (excepción documentada a "nada de sondeo"); al dejar de verse, para. Con mucho uso, la
 * barra pasa a naranja y luego a rojo. La temperatura es la del procesador; si no hay, la de
 * la gráfica (algunas torres), y entonces la tarjeta dice "TEMP. GRÁFICA". Sin ningún sensor,
 * esa tarjeta no sale.
 */

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {MONITOR_SISTEMA} from '../../constantes.js';
import {protegido, registrarDepuracion} from '../../registro.js';
import {BarraNivel} from '../componentes/barraNivel.js';
import {ICONOS, icono} from '../iconos.js';
import {formatearBytes, formatearVelocidad, nivelDe, nivelDeTemperatura} from '../../../nucleo/dominio/sistema.js';

const NIVELES = ['normal', 'alto', 'critico'];

/** Nombre de la tarjeta de temperatura según de dónde sale. */
const NOMBRE_TEMPERATURA = 'TEMPERATURA';
const NOMBRE_TEMPERATURA_GRAFICA = 'TEMP. GRÁFICA';

/**
 * Una tarjeta: icono de color a la izquierda; nombre, valor y (opcional) barra a la derecha.
 * @param {string} nombreIcono - De ICONOS.
 * @param {string} nombre - En mayúsculas pequeñas ("PROCESADOR").
 * @param {string} color - Clase de color: azul, amarillo, rojo o verde.
 */
function crearTarjeta(nombreIcono, nombre, color, {conBarra = true} = {}) {
    const caja = new St.BoxLayout({
        style_class: `isla-baldosa isla-sistema-tarjeta ${color}`,
        x_expand: true,
    });
    caja.add_child(new St.Icon({
        gicon: icono(nombreIcono),
        style_class: 'isla-sistema-icono',
        y_align: Clutter.ActorAlign.START,
    }));
    const textos = new St.BoxLayout({
        orientation: Clutter.Orientation.VERTICAL,
        x_expand: true,
        style_class: 'isla-sistema-textos',
    });
    const etiqueta = new St.Label({text: nombre, style_class: 'isla-sistema-nombre'});
    textos.add_child(etiqueta);
    const valor = new St.Label({style_class: 'isla-sistema-valor'});
    textos.add_child(valor);
    const barra = conBarra
        ? new BarraNivel({estiloBarra: 'isla-sistema-barra', estiloRelleno: 'isla-sistema-relleno', x_expand: true})
        : null;
    if (barra)
        textos.add_child(barra);
    caja.add_child(textos);
    return {caja, etiqueta, valor, barra};
}

/**
 * Pone la barra a la fracción y le da el color de alerta.
 * @param {string} nivel - 'normal' | 'alto' | 'critico' (nivelDe o nivelDeTemperatura).
 */
function pintarBarra(tarjeta, fraccion, nivel) {
    if (!tarjeta.barra)
        return;
    tarjeta.barra.establecerFraccion(fraccion ?? 0, {duracionMs: 400});
    for (const otro of NIVELES) {
        if (otro === nivel)
            tarjeta.barra.relleno.add_style_class_name(otro);
        else
            tarjeta.barra.relleno.remove_style_class_name(otro);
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

export const PaginaSistema = GObject.registerClass(
class PaginaSistema extends St.BoxLayout {
    /**
     * @param {object} acciones - {leer() → Promise<datos>, reiniciar()} (servicios/sistema.js).
     */
    _init(acciones) {
        super._init({
            style_class: 'isla-pagina isla-pagina-sistema',
            orientation: Clutter.Orientation.VERTICAL,
        });
        this._acciones = acciones;
        this._activa = false;
        this._idLectura = 0;
        this._leyendo = false;
        /** Ya llegó una lectura de verdad (antes, todo son "…"). */
        this._conDatos = false;

        this.add_child(new St.Label({text: 'Sistema', style_class: 'isla-sistema-titulo'}));

        this._cpu = crearTarjeta(ICONOS.PROCESADOR, 'PROCESADOR', 'azul');
        this._memoria = crearTarjeta(ICONOS.MEMORIA, 'MEMORIA', 'amarillo');
        this._temperatura = crearTarjeta(ICONOS.TERMOMETRO, NOMBRE_TEMPERATURA, 'rojo');
        this._subida = crearTarjeta(ICONOS.SUBIDA, 'SUBIDA', 'azul', {conBarra: false});
        this._bajada = crearTarjeta(ICONOS.BAJADA, 'BAJADA', 'verde', {conBarra: false});
        this._disco = crearTarjeta(ICONOS.DISCO, 'DISCO', 'azul');

        // Por filas: las dos tarjetas de una fila miden lo mismo, tengan barra o no.
        const filas = new St.BoxLayout({
            style_class: 'isla-sistema-filas',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });
        for (const tarjetas of [[this._cpu, this._subida], [this._memoria, this._bajada], [this._temperatura, this._disco]]) {
            const fila = new St.BoxLayout({style_class: 'isla-sistema-fila', x_expand: true});
            fila.layout_manager.homogeneous = true;
            for (const tarjeta of tarjetas)
                fila.add_child(tarjeta.caja);
            filas.add_child(fila);
        }
        this.add_child(filas);
        this._mostrar({cpu: null, temperatura: null, memoria: null, disco: null, red: null});

        this.connect('destroy', () => this._detener());
    }

    /**
     * La página está (o deja de estar) a la vista: empieza o para de leer.
     * @param {boolean} activa
     */
    establecerActiva(activa) {
        if (activa === this._activa)
            return;
        this._activa = activa;
        if (!activa) {
            this._detener();
            this._acciones.reiniciar();
            return;
        }
        this._leer();
        this._programar(MONITOR_SISTEMA.PRIMER_INTERVALO_MS);
    }

    /** Lee dentro de `ms` y, desde ahí, cada MONITOR_SISTEMA.INTERVALO_MS. */
    _programar(ms) {
        const leer = protegido('sistema: lectura periódica', () => this._leer());
        this._idLectura = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            leer();
            if (ms === MONITOR_SISTEMA.INTERVALO_MS)
                return GLib.SOURCE_CONTINUE;
            this._programar(MONITOR_SISTEMA.INTERVALO_MS);
            return GLib.SOURCE_REMOVE;
        });
    }

    _detener() {
        if (this._idLectura) {
            GLib.source_remove(this._idLectura);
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
            if (this._activa) {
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
        this._cpu.valor.text = cpu === null ? '…' : `${cpu} %`;
        pintarBarra(this._cpu, (cpu ?? 0) / 100, nivelDe(cpu ?? 0));

        const usoMemoria = memoria ? porcentajeDe(memoria.usadaBytes, memoria.totalBytes) : null;
        this._memoria.valor.text = memoria ? textoUsoDe(memoria.usadaBytes, memoria.totalBytes) : '…';
        pintarBarra(this._memoria, (usoMemoria ?? 0) / 100, nivelDe(usoMemoria ?? 0));

        // Sin sensor (algunas máquinas virtuales), no hay tarjeta de temperatura.
        this._temperatura.caja.visible = temperatura !== null || !this._conDatos;
        if (temperatura !== null) {
            this._temperatura.etiqueta.text = temperatura.fuente === 'grafica' ? NOMBRE_TEMPERATURA_GRAFICA : NOMBRE_TEMPERATURA;
            this._temperatura.valor.text = `${temperatura.grados} °C`;
            pintarBarra(this._temperatura, Math.min(1, temperatura.grados / MONITOR_SISTEMA.TEMPERATURA_BARRA_LLENA_C),
                nivelDeTemperatura(temperatura.grados));
        } else {
            this._temperatura.valor.text = '…';
        }

        const usoDisco = disco ? porcentajeDe(disco.usadoBytes, disco.totalBytes) : null;
        this._disco.valor.text = usoDisco === null ? '…' : `${usoDisco} %`;
        pintarBarra(this._disco, (usoDisco ?? 0) / 100, nivelDe(usoDisco ?? 0));

        this._subida.valor.text = red ? formatearVelocidad(red.subidaBps) : '…';
        this._bajada.valor.text = red ? formatearVelocidad(red.bajadaBps) : '…';
    }
});
