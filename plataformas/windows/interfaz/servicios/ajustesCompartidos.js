// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Ajustes compartidos entre ventanas (capa 3: servicios). La isla y la ventana de Ajustes
 * guardan en el mismo almacenamiento; cuando una cambia algo, la otra debe enterarse:
 *
 *   1. El evento `storage` del navegador (lo escucha logica/ajustes.js).
 *   2. Por si WebView2 no lo entrega entre ventanas: el evento `ajuste-cambiado` de la app.
 *
 * Si llegan los dos, `notificarCambioExterno` avisa una sola vez.
 */

import {escuchar, emitir} from './puente.js';
import {alCambiarAjuste, AJUSTES, escucharOtrasVentanas, notificarCambioExterno} from '../logica/ajustes.js';
import {protegido} from '../nucleo/registro.js';

const EVENTO = 'ajuste-cambiado';

export class AjustesCompartidos {
    constructor() {
        this._limpiezas = [];
        /** Mientras se aplica un cambio que vino de otra ventana, no se reenvía. */
        this._aplicandoExterno = false;
    }

    async iniciar() {
        this._limpiezas.push(escucharOtrasVentanas());
        this._limpiezas.push(await escuchar(EVENTO, protegido('ajustes: cambio de otra ventana', ({clave}) => {
            this._aplicandoExterno = true;
            try {
                notificarCambioExterno(clave);
            } finally {
                this._aplicandoExterno = false;
            }
        })));
        // Lo que se cambia en esta ventana se anuncia a las demás.
        for (const clave of Object.values(AJUSTES)) {
            this._limpiezas.push(alCambiarAjuste(clave, () => {
                if (!this._aplicandoExterno)
                    emitir(EVENTO, {clave});
            }));
        }
    }

    destruir() {
        this._limpiezas.forEach(limpiar => limpiar?.());
        this._limpiezas = [];
    }
}
