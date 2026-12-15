// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Ajustes — opciones que el usuario puede cambiar (versión de Windows).
 *
 * Las claves y valores comunes son del núcleo (nucleo/ajustes.js). En Windows no hay
 * GSettings: los valores se guardan en el almacenamiento de la propia interfaz (localStorage
 * de WebView2, en el perfil del usuario). API: `ajuste(clave)`, `guardarAjuste()`,
 * `alCambiarAjuste()`.
 *
 * Para añadir una opción: ver CONTRIBUIR.md ("Un ajuste nuevo").
 */

import {registrarAviso} from '../nucleo/registro.js';
import {AJUSTES_COMUNES, ESTILOS_ISLA, FORMAS_ISLA, POR_DEFECTO_COMUNES, TEMAS_ISLA} from '../nucleo/ajustes.js';

export {ESTILOS_ISLA, FORMAS_ISLA, TEMAS_ISLA};

const PREFIJO_ALMACEN = 'isla-dinamica:';

/** Claves: las comunes (nucleo/ajustes.js) más las propias de Windows. */
export const AJUSTES = Object.freeze({
    ...AJUSTES_COMUNES,
    /**
     * Estado, no opción: los eventos creados desde la isla (nucleo/dominio/eventos.js). Van
     * aquí para que la ventana "Nuevo evento" y la isla se enteren al momento de los cambios.
     */
    EVENTOS: 'eventos',
    /** Mientras la isla corre, Windows no muestra su propio aviso de las apps que ya llegan a la isla. */
    SOLO_EN_LA_ISLA: 'avisos-solo-en-la-isla',
    /** Responder WhatsApp desde la isla (con el complemento del navegador). Experimental. */
    RESPONDER_DESDE_LA_ISLA: 'responder-desde-la-isla',
    /** Atajo que abre y cierra la isla ("Win+Alt+I"; "" = sin atajo). Ver logica/atajo.js. */
    ATAJO_ABRIR: 'atajo-abrir',
    /** Atajo que guarda lo copiado en la bandeja ("Win+Alt+B"; "" = sin atajo). */
    ATAJO_BANDEJA: 'atajo-bandeja',
});

const POR_DEFECTO = Object.freeze({
    ...POR_DEFECTO_COMUNES,
    // Negro clásico: la ventana de Windows no puede desenfocar lo de detrás con la forma de la isla.
    [AJUSTES.ESTILO_ISLA]: ESTILOS_ISLA.CLASICO,
    [AJUSTES.CLIMA_LUGAR]: null,
    [AJUSTES.EVENTOS]: [],
    [AJUSTES.SOLO_EN_LA_ISLA]: true,
    // Apagado: en Windows todavía no se confirmó que funcione (se enciende en Ajustes).
    [AJUSTES.RESPONDER_DESDE_LA_ISLA]: false,
    // Como Super + Alt + I en Ubuntu.
    [AJUSTES.ATAJO_ABRIR]: 'Win+Alt+I',
    // Como Super + Alt + B en Ubuntu.
    [AJUSTES.ATAJO_BANDEJA]: 'Win+Alt+B',
});

/** @type {Map<string, Set<Function>>} */
const oyentes = new Map();

/** Último texto guardado de cada clave que se conoce (para avisar solo cambios de verdad). */
const ultimosTextos = new Map();

/** @returns {Storage|null} */
function almacen() {
    try {
        return globalThis.localStorage ?? null;
    } catch (error) {
        registrarAviso(`ajustes: sin almacenamiento (${error})`);
        return null;
    }
}

/**
 * @param {string} clave - Una de AJUSTES.
 * @returns {*} Valor guardado, o el valor por defecto.
 */
export function ajuste(clave) {
    const texto = almacen()?.getItem(PREFIJO_ALMACEN + clave);
    if (texto === null || texto === undefined)
        return POR_DEFECTO[clave];
    try {
        return JSON.parse(texto);
    } catch (error) {
        registrarAviso(`ajustes: valor inválido en ${clave} (${error}); se usa el de por defecto`);
        return POR_DEFECTO[clave];
    }
}

/**
 * @param {string} clave - Una de AJUSTES.
 * @param {*} valor
 */
export function guardarAjuste(clave, valor) {
    const texto = JSON.stringify(valor);
    almacen()?.setItem(PREFIJO_ALMACEN + clave, texto);
    ultimosTextos.set(clave, texto);
    avisar(clave, valor);
}

function avisar(clave, valor) {
    for (const alCambiar of oyentes.get(clave) ?? [])
        alCambiar(valor);
}

/**
 * Otra ventana (la de Ajustes, o la isla) cambió un ajuste: se avisa aquí también, una sola
 * vez aunque el aviso llegue por dos caminos (evento `storage` y evento de la app).
 * @param {string} clave - Una de AJUSTES.
 */
export function notificarCambioExterno(clave) {
    if (!Object.values(AJUSTES).includes(clave))
        return;
    const texto = almacen()?.getItem(PREFIJO_ALMACEN + clave) ?? null;
    if (ultimosTextos.get(clave) === texto)
        return;
    ultimosTextos.set(clave, texto);
    avisar(clave, ajuste(clave));
}

/**
 * Escucha los cambios que hacen las otras ventanas de la app (comparten el almacenamiento).
 * @returns {Function} Llamarla deja de escuchar.
 */
export function escucharOtrasVentanas() {
    const alCambiarAlmacen = evento => {
        if (evento.key?.startsWith(PREFIJO_ALMACEN))
            notificarCambioExterno(evento.key.slice(PREFIJO_ALMACEN.length));
    };
    globalThis.addEventListener?.('storage', alCambiarAlmacen);
    // Se recuerda lo guardado ahora: el primer aviso de otra ventana se compara con esto.
    for (const clave of Object.values(AJUSTES))
        ultimosTextos.set(clave, almacen()?.getItem(PREFIJO_ALMACEN + clave) ?? null);
    return () => globalThis.removeEventListener?.('storage', alCambiarAlmacen);
}

/**
 * @param {string} clave - Una de AJUSTES.
 * @param {Function} alCambiar - Recibe el valor nuevo.
 * @returns {Function} Llamarla deja de escuchar.
 */
export function alCambiarAjuste(clave, alCambiar) {
    if (!oyentes.has(clave))
        oyentes.set(clave, new Set());
    oyentes.get(clave).add(alCambiar);
    return () => oyentes.get(clave)?.delete(alCambiar);
}

/** @returns {object} Los valores por defecto (para las pruebas). */
export function valoresPorDefecto() {
    return POR_DEFECTO;
}
