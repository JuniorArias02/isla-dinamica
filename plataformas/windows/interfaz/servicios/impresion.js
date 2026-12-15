// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitorImpresion — Capa 3: la impresora, "Imprimiendo…", "Listo", cancelada o con un problema
 * (como en Ubuntu).
 *
 * La parte nativa avisa con el evento `impresion` {id, estado, impresora, paginas, quitado}
 * cada vez que cambia un trabajo de la cola de Windows (nativo/src/servicios/impresion.rs). El
 * núcleo lo traduce (leerTrabajoDeWindows) y el controlador decide qué decir. La isla no
 * imprime ni toca la cola; los nombres de las impresoras no van al registro.
 */

import {escuchar} from './puente.js';
import {protegido} from '../nucleo/registro.js';
import {leerTrabajoDeWindows} from '../nucleo/dominio/impresion.js';

export class MonitorImpresion {
    /** @param {(trabajo: import('../nucleo/dominio/impresion.js').TrabajoImpresion) => void} alCambiar */
    constructor(alCambiar) {
        this._alCambiar = alCambiar;
        this._dejarDeEscuchar = null;
    }

    async iniciar() {
        const dejar = await escuchar('impresion', protegido('impresión: evento', datos => {
            const trabajo = leerTrabajoDeWindows(datos ?? {});
            if (trabajo)
                this._alCambiar?.(trabajo);
        }));
        if (this._alCambiar)
            this._dejarDeEscuchar = dejar;
        else
            dejar?.();
    }

    destruir() {
        this._dejarDeEscuchar?.();
        this._dejarDeEscuchar = null;
        this._alCambiar = null;
    }
}
