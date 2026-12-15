// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * ServicioAudifonos — Capa 3: los audífonos Bluetooth conectados y, si son AirPods o Beats,
 * su modelo y la batería de cada pieza (nativo/src/servicios/audifonos.rs).
 *
 *   alConectar(dispositivo, conectado) → se conectó o se desconectó uno (para la alerta).
 *   alCambiar(lista)                   → los conectados, con {ruta, nombre, bateria, modelo, airpods}.
 *   alCambiarAirpods(dispositivo)      → llegó la batería de las piezas (para completar la alerta).
 *
 * El anuncio BLE de los AirPods no dice de qué conexión es: se le pone a los audífonos
 * conectados que sean de Apple por el nombre o, si solo hay unos, a esos. Cada anuncio se
 * junta con lo anterior (nucleo: combinarBaterias): la pieza que se apaga, o el estuche al
 * cerrarse, se queda con su último nivel y `conectada: false` (la isla la pinta en gris).
 *
 * Privacidad: no se registran nombres de dispositivos.
 */

import {escuchar, invocar} from './puente.js';
import {cambiosDeConexion, combinarBaterias, leerAnuncioProximidad} from '../nucleo/dominio/airpods.js';
import {protegido, registrarInfo} from '../nucleo/registro.js';

const PARECE_DE_APPLE = /airpods|beats|powerbeats/i;

export class ServicioAudifonos {
    /** @param {{alConectar: Function, alCambiar: Function, alCambiarAirpods: Function}} avisos */
    constructor({alConectar, alCambiar, alCambiarAirpods}) {
        this._alConectar = alConectar;
        this._alCambiar = alCambiar;
        this._alCambiarAirpods = alCambiarAirpods;
        /** @type {Map<string, object>} Conectados, por ruta. */
        this._conectados = new Map();
        this._limpiezas = [];
    }

    async iniciar() {
        this._limpiezas.push(await escuchar('audifonos', protegido('audífonos: lista', lista => this._recibir(lista ?? []))));
        this._limpiezas.push(await escuchar('airpods-anuncio', protegido('audífonos: anuncio', datos => this._alAnuncio(datos?.bytes))));
        // Los que ya estaban conectados al abrir la isla no avisan.
        this._recibir(await invocar('audifonos_conectados') ?? [], {avisar: false});
    }

    destruir() {
        this._limpiezas.forEach(limpiar => limpiar?.());
        this._limpiezas = [];
    }

    _recibir(lista, {avisar = true} = {}) {
        const rutas = new Set(lista.map(d => d.ruta));
        for (const [ruta, anterior] of this._conectados) {
            if (rutas.has(ruta))
                continue;
            this._conectados.delete(ruta);
            registrarInfo('Audífonos: se desconectaron unos.');
            if (avisar)
                this._alConectar(anterior, false);
        }
        for (const {ruta, nombre} of lista) {
            const anterior = this._conectados.get(ruta);
            const dispositivo = {modelo: null, airpods: null, bateria: null, ...anterior, ruta, nombre: nombre || 'Audífonos'};
            this._conectados.set(ruta, dispositivo);
            if (!anterior) {
                registrarInfo('Audífonos: se conectaron unos.');
                if (avisar)
                    this._alConectar(dispositivo, true);
            }
        }
        this._alCambiar([...this._conectados.values()]);
    }

    _alAnuncio(bytes) {
        const anuncio = leerAnuncioProximidad(bytes);
        if (!anuncio)
            return;
        const conectados = [...this._conectados.values()];
        const deApple = conectados.filter(d => PARECE_DE_APPLE.test(d.nombre));
        const dispositivo = deApple.length === 1 ? deApple[0] : conectados.length === 1 ? conectados[0] : null;
        if (!dispositivo)
            return;
        const piezas = combinarBaterias(dispositivo.airpods, anuncio);
        // Solo cuando una pieza se conecta, se apaga o empieza a cargar (no cada porcentaje).
        const cambios = cambiosDeConexion(dispositivo.airpods, piezas);
        if (cambios.length > 0)
            registrarInfo(`AirPods: ${cambios.join(', ')} (${Array.from(bytes, b => b.toString(16).padStart(2, '0')).join(' ')}).`, true);
        dispositivo.modelo = anuncio.modelo ?? dispositivo.modelo;
        dispositivo.airpods = piezas;
        this._alCambiar(conectados);
        this._alCambiarAirpods(dispositivo);
    }
}
