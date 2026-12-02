// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Utilidades mínimas para las pruebas del núcleo. Funcionan igual con Node (`node archivo`)
 * y con GJS (`gjs -m pruebas/conGjs.js archivo`): el núcleo corre en los dos (Windows y
 * GNOME), así que sus pruebas se ejecutan con los dos.
 *
 *   import {ejecutar, prueba, igual, verdadero, esperar, programadorDePrueba} from '../utilidades.js';
 *
 *   ejecutar('Controlador', async () => {
 *       await prueba('una alerta se muestra', () => {
 *           igual(controlador.alertaActual.tipo, 'notificacion');
 *       });
 *   });
 *
 * Cada archivo termina con código 0 si todo pasó y 1 si algo falló.
 */

/** En GJS no hay `process`; en Node no hay `print`. */
const enGjs = typeof globalThis.process === 'undefined';
const escribir = enGjs ? globalThis.print : texto => console.log(texto);

let aciertos = 0;
let fallos = 0;

/** Error de una comprobación fallida. */
class FalloDePrueba extends Error {}

/**
 * Comprueba que dos valores sean iguales (comparación profunda vía JSON).
 * @param {*} real
 * @param {*} esperado
 * @param {string} [detalle]
 */
export function igual(real, esperado, detalle = '') {
    const textoReal = JSON.stringify(real);
    const textoEsperado = JSON.stringify(esperado);
    if (textoReal !== textoEsperado)
        throw new FalloDePrueba(`${detalle ? `${detalle}: ` : ''}se obtuvo ${textoReal}, se esperaba ${textoEsperado}`);
}

/**
 * Comprueba que una condición se cumpla.
 * @param {boolean} condicion
 * @param {string} detalle
 */
export function verdadero(condicion, detalle) {
    if (!condicion)
        throw new FalloDePrueba(detalle);
}

/**
 * Ejecuta un caso de prueba y anota el resultado.
 * @param {string} nombre
 * @param {Function} cuerpo - Puede ser asíncrono.
 */
export async function prueba(nombre, cuerpo) {
    try {
        await cuerpo();
        aciertos++;
        escribir(`  ✔ ${nombre}`);
    } catch (error) {
        fallos++;
        escribir(`  ✘ ${nombre}`);
        escribir(`      ${error instanceof FalloDePrueba ? error.message : `${error}\n${error.stack}`}`);
    }
}

/**
 * Espera sin bloquear (para temporizadores).
 * @param {number} ms
 * @returns {Promise<void>}
 */
export function esperar(ms) {
    return new Promise(resolver => setTimeout(resolver, ms));
}

/**
 * Contrato Programador para las pruebas (temporizadores normales de JavaScript).
 * @type {import('../nucleo/contratos.js').Programador}
 */
export const programadorDePrueba = Object.freeze({
    programar: (ms, funcion) => setTimeout(funcion, ms),
    cancelar: id => clearTimeout(id),
    monotonicoMs: () => Date.now(),
});

/**
 * Ejecuta un grupo de pruebas y termina con el código adecuado (0 = todo bien).
 * Con GJS lo lanza pruebas/conGjs.js, que espera el aviso `terminarPruebas`.
 * @param {string} titulo
 * @param {Function} cuerpo - Función asíncrona que llama a prueba().
 */
export function ejecutar(titulo, cuerpo) {
    escribir(`\n${titulo}${enGjs ? ' (GJS)' : ' (Node)'}`);
    cuerpo()
        .catch(error => {
            fallos++;
            escribir(`  ✘ Error inesperado: ${error}\n${error.stack}`);
        })
        .finally(() => {
            escribir(`  ${aciertos} correctas, ${fallos} fallidas`);
            const codigo = fallos > 0 ? 1 : 0;
            if (enGjs)
                globalThis.terminarPruebas?.(codigo);
            else
                globalThis.process.exitCode = codigo;
        });
}
