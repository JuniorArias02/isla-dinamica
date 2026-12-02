// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitorPortapapeles (capa 3: servicios) — "Copiado". Evento `portapapeles` de la parte
 * nativa (aviso WM_CLIPBOARDUPDATE de Windows). Solo llega el TIPO y la app: el contenido
 * nunca se lee (CONTRIBUIR.md, privacidad).
 */

import {escuchar} from './puente.js';
import {MARGEN_REPETICION_PORTAPAPELES_MS, TIPOS_COPIA} from '../logica/constantes.js';
import {protegido} from '../nucleo/registro.js';

export class MonitorPortapapeles {
    /** @param {Function} alCopiar - Recibe {tipo: TIPOS_COPIA, aplicacion: string|null}. */
    constructor(alCopiar) {
        this._alCopiar = alCopiar;
        this._ultimaMs = 0;
        this._dejarDeEscuchar = null;
    }

    async iniciar() {
        this._dejarDeEscuchar = await escuchar('portapapeles', protegido('portapapeles: evento', datos => {
            const ahora = Date.now();
            // Algunas apps avisan dos veces por copia: cuenta como una sola.
            if (ahora - this._ultimaMs < MARGEN_REPETICION_PORTAPAPELES_MS)
                return;
            this._ultimaMs = ahora;
            const tipo = Object.values(TIPOS_COPIA).includes(datos?.tipo) ? datos.tipo : TIPOS_COPIA.OTRO;
            this._alCopiar({tipo, aplicacion: datos?.aplicacion || null});
        }));
    }

    destruir() {
        this._dejarDeEscuchar?.();
        this._dejarDeEscuchar = null;
    }
}
