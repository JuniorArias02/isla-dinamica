// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * AlertaTemporizador — el temporizador llegó a cero: aviso con "Repetir" y "Detener".
 */

import {crear, crearBoton} from '../dom.js';
import {ICONOS, icono} from '../iconos.js';

export class AlertaTemporizador {
    /**
     * @param {object} acciones
     * @param {Function} acciones.repetir - Vuelve a arrancar la misma duración.
     * @param {Function} acciones.detener - Quita el aviso.
     */
    constructor(acciones) {
        this.elemento = crear('div', 'isla-alerta isla-alerta-temporizador', [
            crear('div', 'isla-alerta-circulo', [icono(ICONOS.TEMPORIZADOR, 'isla-alerta-icono')]),
            crear('div', 'isla-alerta-textos', [
                crear('span', 'isla-alerta-titulo', ['Temporizador']),
                crear('span', 'isla-alerta-detalle', ['¡Tiempo cumplido!']),
            ]),
            crearBoton('isla-boton-pastilla isla-boton-naranja', ['Repetir'], () => acciones.repetir()),
            crearBoton('isla-boton-redondo isla-boton-claro', [icono(ICONOS.DETENER)], () => acciones.detener(), 'Detener'),
        ]);
    }

    actualizar() {
        // Siempre igual: no depende de los datos.
    }
}
