// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * ServicioClima (capa 3: servicios) — pide el clima de la ciudad elegida.
 *
 * Qué fuente usar (Open-Meteo y, si falla, MET Norway) y cómo leerla es del núcleo
 * (`nucleo/dominio/clima.js`); aquí solo va la red.
 * EXCEPCIÓN DOCUMENTADA a "nada de sondeo" (ver CLIMA en constantes.js): el clima no avisa
 * cuando cambia, así que se pide cada INTERVALO_ACTUALIZACION_MS con un temporizador de una
 * sola vez, que se vuelve a programar tras cada respuesta. Además se pide:
 *   - al volver internet (evento `online`),
 *   - al abrir la isla si los datos ya son viejos (`refrescarSiViejo`, p. ej. tras suspender).
 *
 * Entrega a `alCambiar`: {estado, lugar, unidad, datos, actualizadoMs}. Si falla, conserva los
 * últimos datos buenos (la página los muestra con "Sin conexión").
 */

import {interpretarBusqueda, pedirPronostico, urlBusqueda} from '../nucleo/dominio/clima.js';
import {CLIMA, ESTADOS_CLIMA, UNIDADES_TEMPERATURA} from '../logica/constantes.js';
import {protegido, registrarAviso, registrarDepuracion, registrarInfo} from '../nucleo/registro.js';

/**
 * Pide un JSON con tiempo máximo.
 * @param {string} url
 * @param {AbortSignal} [senal] - Para cancelar (p. ej. el usuario siguió escribiendo).
 * @returns {Promise<object>}
 */
async function pedirJson(url, senal = null) {
    const controlador = new AbortController();
    const limite = setTimeout(() => controlador.abort(), CLIMA.TIEMPO_MAXIMO_PETICION_MS);
    const cancelar = () => controlador.abort();
    senal?.addEventListener('abort', cancelar);
    try {
        const respuesta = await fetch(url, {signal: controlador.signal});
        if (!respuesta.ok)
            throw new Error(`el servidor del clima respondió ${respuesta.status}`);
        return await respuesta.json();
    } finally {
        clearTimeout(limite);
        senal?.removeEventListener('abort', cancelar);
    }
}

/**
 * Busca ciudades por nombre (lo usa la ventana de Ajustes).
 * @param {string} texto
 * @param {AbortSignal} [senal]
 * @returns {Promise<object[]>} Lugares ({nombre, region, pais, latitud, longitud}).
 */
export async function buscarLugares(texto, senal = null) {
    const url = urlBusqueda(texto);
    if (!url)
        return [];
    return interpretarBusqueda(await pedirJson(url, senal));
}

export class ServicioClima {
    /** @param {Function} alCambiar - Recibe el estado del clima. */
    constructor(alCambiar) {
        this._alCambiar = alCambiar;
        this._activo = false;
        this._lugar = null;
        this._unidad = UNIDADES_TEMPERATURA.CELSIUS;
        this._datos = null;
        this._actualizadoMs = 0;
        this._estado = ESTADOS_CLIMA.SIN_LUGAR;
        /** Nombre de la fuente que respondió la última vez (para registrar solo los cambios). */
        this._fuente = null;
        this._idProxima = 0;
        /** Cada petición lleva un número: si cambió la ciudad mientras tanto, la vieja se ignora. */
        this._peticion = 0;
        this._alVolverInternet = protegido('clima: volvió internet', () => {
            if (this._estado === ESTADOS_CLIMA.ERROR)
                this.actualizar();
        });
    }

    async iniciar() {
        globalThis.addEventListener?.('online', this._alVolverInternet);
    }

    destruir() {
        globalThis.removeEventListener?.('online', this._alVolverInternet);
        this._cancelarProxima();
        this._peticion++;
    }

    /**
     * Qué pedir (lo decide la raíz de composición con los ajustes).
     * @param {{activo: boolean, lugar: object|null, unidad: string}} configuracion
     */
    configurar({activo, lugar, unidad}) {
        const cambioLugar = JSON.stringify(lugar) !== JSON.stringify(this._lugar) || unidad !== this._unidad;
        this._activo = activo;
        this._lugar = lugar;
        this._unidad = unidad;
        if (cambioLugar) {
            this._datos = null;
            this._actualizadoMs = 0;
            // Lo que se estaba pidiendo era de la ciudad anterior: se ignora.
            this._peticion++;
        }
        if (!activo) {
            this._cancelarProxima();
            this._peticion++;
            return;
        }
        if (!lugar) {
            this._fijarEstado(ESTADOS_CLIMA.SIN_LUGAR);
            return;
        }
        // Sin datos, o sin próxima actualización programada (estaba apagado): se pide ya.
        if (cambioLugar || !this._datos || !this._idProxima)
            this.actualizar();
        else
            this._emitir();
    }

    /** Pide el clima si lo que hay es más viejo que el intervalo (p. ej. tras suspender el PC). */
    refrescarSiViejo() {
        if (this._activo && this._lugar && Date.now() - this._actualizadoMs > CLIMA.INTERVALO_ACTUALIZACION_MS
            && this._estado !== ESTADOS_CLIMA.CARGANDO)
            this.actualizar();
    }

    async actualizar() {
        if (!this._activo || !this._lugar)
            return;
        this._cancelarProxima();
        const numero = ++this._peticion;
        this._fijarEstado(ESTADOS_CLIMA.CARGANDO);
        try {
            const {datos, fuente, fallos} = await pedirPronostico(this._lugar, this._unidad, pedirJson,
                {cancelado: () => numero !== this._peticion});
            if (numero !== this._peticion)
                return;
            this._anotarFuente(fuente, fallos);
            this._datos = datos;
            this._actualizadoMs = Date.now();
            this._fijarEstado(ESTADOS_CLIMA.LISTO);
            this._programar(CLIMA.INTERVALO_ACTUALIZACION_MS);
        } catch (error) {
            if (numero !== this._peticion)
                return;
            // Sin internet es normal (portátil sin wifi): aviso, no error.
            registrarAviso(`clima: no se pudo actualizar (${error?.message ?? error})`);
            this._fijarEstado(ESTADOS_CLIMA.ERROR);
            this._programar(CLIMA.REINTENTO_TRAS_FALLO_MS);
        }
    }

    /** Registra qué fuente respondió, solo cuando cambia (no en cada actualización). */
    _anotarFuente(fuente, fallos) {
        for (const fallo of fallos)
            registrarDepuracion(`clima: ${fallo}`);
        if (fuente !== this._fuente)
            registrarInfo(`Clima: datos de ${fuente}.`);
        this._fuente = fuente;
    }

    _programar(esperaMs) {
        this._cancelarProxima();
        // Temporizador de una sola vez (se vuelve a programar tras cada respuesta).
        this._idProxima = setTimeout(protegido('clima: actualizar', () => {
            this._idProxima = 0;
            this.actualizar();
        }), esperaMs);
    }

    _cancelarProxima() {
        if (this._idProxima)
            clearTimeout(this._idProxima);
        this._idProxima = 0;
    }

    _fijarEstado(estado) {
        this._estado = estado;
        this._emitir();
    }

    _emitir() {
        this._alCambiar({
            estado: this._estado,
            lugar: this._lugar,
            unidad: this._unidad,
            datos: this._datos,
            actualizadoMs: this._actualizadoMs,
        });
    }
}
