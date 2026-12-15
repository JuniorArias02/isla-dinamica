// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Motor de movimiento (capa 1: presentación) — el ÚNICO sitio que anima.
 *
 * Igual que en Ubuntu, ninguna otra pieza llama a `element.animate()` ni usa
 * `transition` del CSS: todo pasa por aquí para que los resortes, los tiempos y el
 * ajuste "forzar animaciones" sean los mismos en toda la isla.
 *
 * Los resortes no se calculan fotograma a fotograma desde JavaScript: se simula la
 * física una vez, se convierte en una curva CSS `linear(...)` y la anima el propio
 * navegador (Web Animations API). Así un hilo ocupado no hace tartamudear la isla.
 *
 * Si una animación interrumpe a otra de la misma propiedad, parte del valor que se
 * está viendo en ese instante (no salta).
 */

import {AJUSTES, ajuste} from '../logica/ajustes.js';
import {PUNTOS_CURVA_RESORTE} from '../logica/constantes.js';
import {ajustarResorte, muestrasResorte} from '../nucleo/presentacion/resortes.js';
import {registrarError} from '../nucleo/registro.js';

/** @type {WeakMap<Element, Map<string, Animation>>} Animaciones en curso por elemento y propiedad. */
const enCurso = new WeakMap();

/** @type {Map<string, {curva: string, duracionMs: number}>} Curvas ya calculadas por resorte. */
const curvasCalculadas = new Map();

/** Propiedades CSS → nombre en camelCase para `style` y keyframes. */
const aCamel = propiedad => propiedad.replace(/-([a-z])/g, (_, letra) => letra.toUpperCase());

/** ¿Hay que animar? (Windows con "Efectos de animación" apagados pide movimiento reducido.) */
function animacionesActivas() {
    if (ajuste(AJUSTES.FORZAR_ANIMACIONES))
        return true;
    return !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Un resorte (la física es del núcleo: presentacion/resortes.js) como curva CSS `linear(...)`.
 * @param {{respuesta: number, amortiguacion: number}} resorte - Como en RESORTES (segundos, 0–1).
 * @returns {{curva: string, duracionMs: number}}
 */
export function curvaResorte(resorte) {
    const clave = `${resorte.respuesta}/${resorte.amortiguacion}`;
    const guardada = curvasCalculadas.get(clave);
    if (guardada)
        return guardada;
    const {puntos, duracionMs} = muestrasResorte(resorte, PUNTOS_CURVA_RESORTE);
    const resultado = {curva: `linear(${puntos.map(punto => Number(punto.toFixed(4))).join(', ')})`, duracionMs};
    curvasCalculadas.set(clave, resultado);
    return resultado;
}

/**
 * Anima propiedades CSS desde su valor actual (el que se ve) hasta `propiedades`.
 * El valor final queda fijado en el estilo del elemento.
 *
 * @param {HTMLElement} elemento
 * @param {Object<string, string|number>} propiedades - Ej. {width: '230px', opacity: 1}.
 * @param {object} [opciones]
 * @param {number} [opciones.duracion=250] - Milisegundos.
 * @param {string} [opciones.curva='cubic-bezier(0.22, 1, 0.36, 1)'] - Curva CSS.
 * @param {number} [opciones.retraso=0] - Milisegundos.
 * @returns {Promise<boolean>} true si terminó; false si otra animación la interrumpió.
 */
export function animar(elemento, propiedades, {duracion = 250, curva = 'cubic-bezier(0.22, 1, 0.36, 1)', retraso = 0} = {}) {
    if (!elemento)
        return Promise.resolve(false);

    const nombres = Object.keys(propiedades);
    const actuales = getComputedStyle(elemento);
    const desde = {};
    const hasta = {};
    for (const nombre of nombres) {
        const camel = aCamel(nombre);
        desde[camel] = actuales.getPropertyValue(nombre);
        hasta[camel] = String(propiedades[nombre]);
    }

    detener(elemento, nombres);
    for (const nombre of nombres)
        elemento.style.setProperty(nombre, String(propiedades[nombre]));

    if (!animacionesActivas() || duracion <= 0)
        return Promise.resolve(true);

    let animacion;
    try {
        // `fill: backwards` mantiene el valor de partida durante el retraso.
        animacion = elemento.animate([desde, hasta], {duration: duracion, easing: curva, delay: retraso, fill: 'backwards'});
    } catch (error) {
        registrarError('movimiento: animar', error);
        return Promise.resolve(true);
    }

    const mapa = enCurso.get(elemento) ?? new Map();
    enCurso.set(elemento, mapa);
    for (const nombre of nombres)
        mapa.set(nombre, animacion);

    return animacion.finished
        .then(() => true)
        .catch(() => false)
        .finally(() => {
            for (const nombre of nombres) {
                if (mapa.get(nombre) === animacion)
                    mapa.delete(nombre);
            }
        });
}

/**
 * Anima con un resorte (para todo lo que cambia de forma o de posición).
 * @param {HTMLElement} elemento
 * @param {Object<string, string|number>} propiedades
 * @param {object} opciones
 * @param {{respuesta: number, amortiguacion: number}} opciones.resorte - Uno de RESORTES.
 * @param {number} [opciones.retraso=0]
 * @returns {Promise<boolean>}
 */
export function animarConResorte(elemento, propiedades, {resorte, retraso = 0}) {
    // El estilo de movimiento y la velocidad que eligió el usuario (como en Ubuntu).
    const delUsuario = ajustarResorte(resorte, ajuste(AJUSTES.MOVIMIENTO_ISLA), ajuste(AJUSTES.VELOCIDAD_MOVIMIENTO));
    const {curva, duracionMs} = curvaResorte(delUsuario);
    return animar(elemento, propiedades, {duracion: duracionMs, curva, retraso});
}

/**
 * Animación que se repite sin fin (la onda de la música). Solo debe correr mientras
 * se ve: quien la crea la detiene con `detener()` o `detenerTodo()`.
 *
 * @param {HTMLElement} elemento
 * @param {object[]} fotogramas - Keyframes de la Web Animations API.
 * @param {object} opciones
 * @param {number} opciones.duracion - Milisegundos de una ida.
 * @param {number} [opciones.retraso=0]
 * @param {boolean} [opciones.vaiven=true] - Ida y vuelta (un latido); sin él, siempre hacia
 *   delante a ritmo constante (un giro).
 * @returns {Animation|null}
 */
export function animarSinFin(elemento, fotogramas, {duracion, retraso = 0, vaiven = true}) {
    if (!elemento || !animacionesActivas())
        return null;
    detenerTodo(elemento);
    try {
        const animacion = elemento.animate(fotogramas, {
            duration: duracion, delay: retraso, iterations: Infinity,
            direction: vaiven ? 'alternate' : 'normal', easing: vaiven ? 'ease-in-out' : 'linear',
        });
        const mapa = enCurso.get(elemento) ?? new Map();
        enCurso.set(elemento, mapa);
        mapa.set('*', animacion);
        return animacion;
    } catch (error) {
        registrarError('movimiento: animarSinFin', error);
        return null;
    }
}

/**
 * Detiene las animaciones de esas propiedades dejando el elemento como se ve ahora.
 * @param {HTMLElement} elemento
 * @param {string[]} nombres - Propiedades CSS.
 */
export function detener(elemento, nombres) {
    const mapa = enCurso.get(elemento);
    if (!mapa)
        return;
    for (const nombre of nombres) {
        const animacion = mapa.get(nombre);
        if (!animacion)
            continue;
        mapa.delete(nombre);
        animacion.cancel();
    }
}

/**
 * Detiene todas las animaciones del elemento.
 * @param {HTMLElement} elemento
 */
export function detenerTodo(elemento) {
    const mapa = enCurso.get(elemento);
    if (!mapa)
        return;
    for (const animacion of new Set(mapa.values()))
        animacion.cancel();
    mapa.clear();
}
