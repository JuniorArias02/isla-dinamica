// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Registro de errores (núcleo) — lo usan el núcleo y las dos plataformas.
 *
 * El núcleo no sabe ADÓNDE van los mensajes: la plataforma pone su destino con
 * `fijarDestinoRegistro()` (GNOME: journal + archivo en ~/.cache; Windows: consola + archivo
 * que escribe la parte nativa). Sin destino, los mensajes van a la consola.
 *
 * `protegido()` envuelve callbacks (señales, D-Bus, temporizadores, eventos) para que un error
 * en uno de ellos quede registrado con su contexto y no rompa el resto. `intentar()` hace lo
 * mismo con cada paso de una limpieza.
 *
 * Privacidad: nunca se registra el texto de una notificación ni lo que se copia.
 */

import {NIVELES_REGISTRO, PREFIJO_LOG} from './constantes.js';

/**
 * Escribe en la consola. Es el destino mientras la plataforma no ponga el suyo, y las
 * plataformas lo pueden reutilizar dentro de su destino.
 * @type {import('./contratos.js').DestinoRegistro}
 */
export function destinoConsola(nivel, texto) {
    const linea = `${PREFIJO_LOG} ${texto}`;
    if (nivel === NIVELES_REGISTRO.ERROR)
        console.error(linea);
    else if (nivel === NIVELES_REGISTRO.AVISO)
        console.warn(linea);
    else if (nivel === NIVELES_REGISTRO.DEPURACION)
        console.debug(linea);
    else
        console.log(linea);
}

let destino = destinoConsola;

/**
 * Pone el destino de los mensajes (lo llama la raíz de cada plataforma al empezar).
 * @param {import('./contratos.js').DestinoRegistro|null} nuevo - null vuelve a la consola.
 */
export function fijarDestinoRegistro(nuevo) {
    destino = typeof nuevo === 'function' ? nuevo : destinoConsola;
}

function escribir(nivel, texto, opciones = {}) {
    try {
        destino(nivel, texto, opciones);
    } catch (error) {
        // El registro nunca debe romper a quien lo llama: el fallo del destino va a la consola.
        console.error(`${PREFIJO_LOG} registro: el destino falló (${error}); mensaje: ${texto}`);
    }
}

/**
 * Mensaje informativo (arranques y cambios de estado poco frecuentes).
 * @param {string} mensaje
 * @param {boolean} [alArchivo=false] - También al archivo de registro (si la plataforma distingue).
 */
export function registrarInfo(mensaje, alArchivo = false) {
    escribir(NIVELES_REGISTRO.INFO, mensaje, {alArchivo});
}

/**
 * Lo que ocurre a menudo (cada notificación, cada canción): solo para depurar.
 * @param {string} mensaje
 */
export function registrarDepuracion(mensaje) {
    escribir(NIVELES_REGISTRO.DEPURACION, mensaje);
}

/**
 * Algo inesperado pero no grave (ej. un reproductor que no responde).
 * @param {string} mensaje
 */
export function registrarAviso(mensaje) {
    escribir(NIVELES_REGISTRO.AVISO, mensaje);
}

/**
 * Error con su contexto y pila de llamadas completa.
 * @param {string} contexto - Dónde ocurrió (ej. "bluetooth: PropertiesChanged").
 * @param {*} error - Excepción capturada (o cualquier valor lanzado).
 */
export function registrarError(contexto, error) {
    const mensaje = error?.message ?? String(error);
    const pila = error?.stack ? `\n${error.stack.trim()}` : '';
    escribir(NIVELES_REGISTRO.ERROR, `${contexto}: ${mensaje}${pila}`);
}

/**
 * Envuelve una función para que cualquier excepción quede registrada con su contexto en
 * lugar de propagarse. Si la función devuelve una promesa, también se registra su rechazo.
 *
 * @param {string} contexto
 * @param {Function} funcion
 * @param {*} [valorSiFalla] - Lo que devuelve si falla (ej. Clutter.EVENT_PROPAGATE).
 * @returns {Function}
 */
export function protegido(contexto, funcion, valorSiFalla = undefined) {
    return (...argumentos) => {
        try {
            const resultado = funcion(...argumentos);
            if (resultado instanceof Promise)
                resultado.catch(error => registrarError(contexto, error));
            return resultado;
        } catch (error) {
            registrarError(contexto, error);
            return valorSiFalla;
        }
    };
}

/**
 * Ejecuta un paso de limpieza sin que su fallo impida los siguientes.
 * @param {string} contexto
 * @param {Function} paso
 */
export function intentar(contexto, paso) {
    try {
        paso();
    } catch (error) {
        registrarError(contexto, error);
    }
}
