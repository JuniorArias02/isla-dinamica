// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Puente con la parte nativa (capa 3: servicios) — el ÚNICO archivo que toca la API
 * de Tauri (`window.__TAURI__`).
 *
 *   - `escuchar(evento, fn)`: datos que manda Rust (música, energía, volumen...).
 *   - `invocar(comando, args)`: pedirle algo a Rust (pausar, zona de clic, salir...).
 *   - `emitir(evento, datos)`: avisar a las otras ventanas de la app.
 *
 * Sin Tauri (abriendo index.html en un navegador para revisar el diseño) funciona en
 * "modo demostración": `simular()` hace llegar eventos como si vinieran de Windows.
 */

import {registrarAviso, registrarDepuracion} from '../nucleo/registro.js';

const tauri = globalThis.__TAURI__;

/** @returns {boolean} true dentro de la app de Windows. */
export const hayNativo = Boolean(tauri?.core?.invoke && tauri?.event?.listen);

/** @type {Map<string, Set<Function>>} Oyentes del modo demostración. */
const simulados = new Map();

/** @type {Map<string, Function>} Respuestas del modo demostración a los comandos. */
const comandosSimulados = new Map();

/**
 * @param {string} evento - Nombre del evento que emite Rust (ver nativo/src/eventos.rs).
 * @param {Function} alRecibir - Recibe los datos del evento.
 * @returns {Promise<Function>} Llamarla deja de escuchar.
 */
export async function escuchar(evento, alRecibir) {
    if (hayNativo)
        return tauri.event.listen(evento, mensaje => alRecibir(mensaje.payload));
    if (!simulados.has(evento))
        simulados.set(evento, new Set());
    simulados.get(evento).add(alRecibir);
    return () => simulados.get(evento)?.delete(alRecibir);
}

/**
 * @param {string} comando - Comando de Rust (ver nativo/src/comandos.rs).
 * @param {object} [argumentos]
 * @returns {Promise<*>} Lo que devuelva Rust (null en modo demostración).
 */
export async function invocar(comando, argumentos = {}) {
    if (!hayNativo) {
        registrarDepuracion(`puente (demo): ${comando} ${JSON.stringify(argumentos)}`);
        return comandosSimulados.get(comando)?.(argumentos) ?? null;
    }
    try {
        return await tauri.core.invoke(comando, argumentos);
    } catch (error) {
        registrarAviso(`puente: el comando ${comando} falló: ${error}`);
        return null;
    }
}

/**
 * Avisa a las otras ventanas de la app (p. ej. la de Ajustes → la isla).
 * @param {string} evento
 * @param {*} datos
 */
export async function emitir(evento, datos) {
    if (!hayNativo)
        return;
    try {
        await tauri.event.emit(evento, datos);
    } catch (error) {
        registrarAviso(`puente: no se pudo avisar ${evento}: ${error}`);
    }
}

/**
 * Como `invocar`, pero un fallo no se anota en el registro (lo usa el propio registro:
 * anotarlo volvería a llamar aquí sin fin).
 * @param {string} comando
 * @param {object} [argumentos]
 */
export function invocarSinRegistro(comando, argumentos = {}) {
    if (hayNativo)
        tauri.core.invoke(comando, argumentos).catch(() => null);
}

/**
 * Modo demostración: hace llegar un evento como si lo mandara Windows.
 * @param {string} evento
 * @param {*} datos
 */
export function simular(evento, datos) {
    for (const alRecibir of simulados.get(evento) ?? [])
        alRecibir(datos);
}

/**
 * Modo demostración: lo que responde un comando (en vez de null).
 * @param {string} comando
 * @param {Function} responder - (argumentos) → respuesta.
 */
export function simularComando(comando, responder) {
    comandosSimulados.set(comando, responder);
}
