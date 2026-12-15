// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitorRed — Capa 3: "Sin internet", "Conectado" y la VPN (como en Ubuntu).
 *
 * La parte nativa avisa con el evento `red` {enLinea, propio, tipo, red, vpn}
 * (nativo/src/servicios/red.rs, NetworkStatusChanged de Windows). Qué avisar lo decide el
 * controlador (nucleo/dominio/red.js). Los nombres de las redes no van al registro.
 */

import {escuchar, invocar} from './puente.js';
import {protegido} from '../nucleo/registro.js';

export class MonitorRed {
    /** @param {(estado: import('../nucleo/dominio/red.js').EstadoRed) => void} alCambiar */
    constructor(alCambiar) {
        this._alCambiar = alCambiar;
        this._dejarDeEscuchar = null;
    }

    async iniciar() {
        const dejar = await escuchar('red', protegido('red: evento', estado => this._entregar(estado)));
        if (!this._alCambiar) {
            dejar?.();
            return;
        }
        this._dejarDeEscuchar = dejar;
        this._entregar(await invocar('red_estado'));
    }

    destruir() {
        this._dejarDeEscuchar?.();
        this._dejarDeEscuchar = null;
        this._alCambiar = null;
    }

    _entregar(estado) {
        if (!estado)
            return;
        this._alCambiar?.({
            enLinea: Boolean(estado.enLinea),
            propio: Boolean(estado.propio),
            tipo: estado.tipo ?? null,
            red: estado.red ?? null,
            vpn: estado.vpn ?? null,
        });
    }
}
