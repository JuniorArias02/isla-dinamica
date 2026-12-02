// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Utilidades mínimas para las pruebas unitarias (se ejecutan con Node, sin Windows).
 * Mismo contrato que las de Ubuntu: ejecutar(), prueba(), igual(), verdadero(), esperar().
 */

let aciertos = 0;
let fallos = 0;

class FalloDePrueba extends Error {}

export function igual(real, esperado, detalle = '') {
    const textoReal = JSON.stringify(real);
    const textoEsperado = JSON.stringify(esperado);
    if (textoReal !== textoEsperado)
        throw new FalloDePrueba(`${detalle ? `${detalle}: ` : ''}se obtuvo ${textoReal}, se esperaba ${textoEsperado}`);
}

export function verdadero(condicion, detalle) {
    if (!condicion)
        throw new FalloDePrueba(detalle);
}

export async function prueba(nombre, cuerpo) {
    try {
        await cuerpo();
        aciertos++;
        console.log(`  ✔ ${nombre}`);
    } catch (error) {
        fallos++;
        console.log(`  ✘ ${nombre}`);
        console.log(`      ${error instanceof FalloDePrueba ? error.message : `${error}\n${error.stack}`}`);
    }
}

export function esperar(ms) {
    return new Promise(resolver => setTimeout(resolver, ms));
}

export function ejecutar(titulo, cuerpo) {
    console.log(`\n${titulo}`);
    cuerpo()
        .catch(error => {
            fallos++;
            console.log(`  ✘ Error inesperado: ${error}\n${error.stack}`);
        })
        .finally(() => {
            console.log(`  ${aciertos} correctas, ${fallos} fallidas`);
            process.exit(fallos > 0 ? 1 : 0);
        });
}
