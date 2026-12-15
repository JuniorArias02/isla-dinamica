// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas del ServicioControles: el brillo de cada pantalla (portátil y monitores por
 * DDC/CI). Sin Tauri, el puente funciona en modo demostración: `simularComando()` responde.
 */

import {ejecutar, prueba, igual, esperar} from '../utilidades.js';
import {ServicioControles} from '../../interfaz/servicios/controles.js';
import {simularComando} from '../../interfaz/servicios/puente.js';

const PANTALLAS = [
    {id: 'interna', nombre: 'Pantalla del portátil', nivel: 0.7},
    {id: '\\\\.\\DISPLAY2#0', nombre: 'Monitor', nivel: 0.3},
];

/** Un servicio que guarda lo último recibido y los comandos `controles_accion` enviados. */
async function crear({lento = false} = {}) {
    const recibido = {};
    const enviados = [];
    const pendientes = [];
    simularComando('controles_estado', () => ({brillo: {pantallas: PANTALLAS}}));
    simularComando('controles_accion', argumentos => {
        enviados.push(argumentos);
        // "Lento": el comando no termina hasta que la prueba lo suelta (como DDC/CI).
        return lento ? new Promise(resolver => pendientes.push(resolver)) : null;
    });
    const servicio = new ServicioControles(parte => Object.assign(recibido, parte));
    await servicio.iniciar();
    return {servicio, recibido, enviados, soltar: () => pendientes.splice(0).forEach(resolver => resolver(null))};
}

ejecutar('Controles (brillo de cada pantalla)', async () => {
    await prueba('al refrescar llegan todas las pantallas', async () => {
        const {servicio, recibido} = await crear();
        igual(recibido.brillo.pantallas.length, 2);
        servicio.destruir();
    });

    await prueba('mover una pantalla cambia solo esa y manda su id', async () => {
        const {servicio, recibido, enviados} = await crear();
        servicio.establecerBrillo(PANTALLAS[1].id, 0.8);
        igual(recibido.brillo.pantallas[0].nivel, 0.7);
        igual(recibido.brillo.pantallas[1].nivel, 0.8);
        igual(JSON.stringify(enviados.at(-1)), JSON.stringify({accion: 'brillo', valor: 0.8, destino: PANTALLAS[1].id}));
        servicio.destruir();
    });

    await prueba('al arrastrar no se apilan: cada pantalla manda su último nivel', async () => {
        const {servicio, enviados, soltar} = await crear({lento: true});
        servicio.establecerBrillo('interna', 0.1);
        servicio.establecerBrillo('interna', 0.2);
        servicio.establecerBrillo('interna', 0.3);
        // La otra pantalla no espera a la primera.
        servicio.establecerBrillo(PANTALLAS[1].id, 0.9);
        igual(JSON.stringify(enviados.map(({destino, valor}) => [destino, valor])),
            JSON.stringify([['interna', 0.1], [PANTALLAS[1].id, 0.9]]));
        soltar();
        await esperar(0);
        igual(JSON.stringify(enviados.at(-1)), JSON.stringify({accion: 'brillo', valor: 0.3, destino: 'interna'}));
        igual(enviados.length, 3);
        soltar();
        servicio.destruir();
    });
});
