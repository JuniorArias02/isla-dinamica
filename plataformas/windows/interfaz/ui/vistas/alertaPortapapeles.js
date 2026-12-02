// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * AlertaPortapapeles — "Copiado" con el tipo y la app. Nunca se muestra lo copiado.
 * datos: {tipo: TIPOS_COPIA, aplicacion?: string}
 */

import {crear, ponerTexto} from '../dom.js';
import {ICONOS, icono} from '../iconos.js';
import {TIPOS_COPIA} from '../../logica/constantes.js';

const NOMBRES_TIPO = Object.freeze({
    [TIPOS_COPIA.TEXTO]: 'Texto',
    [TIPOS_COPIA.IMAGEN]: 'Imagen',
    [TIPOS_COPIA.ARCHIVOS]: 'Archivos',
    [TIPOS_COPIA.OTRO]: 'Contenido',
});

export class AlertaPortapapeles {
    constructor() {
        this._detalle = crear('span', 'isla-alerta-detalle');
        this.elemento = crear('div', 'isla-alerta isla-alerta-compacta isla-alerta-portapapeles', [
            icono(ICONOS.CHECK, 'isla-portapapeles-icono'),
            crear('span', 'isla-alerta-titulo', ['Copiado']),
            this._detalle,
        ]);
    }

    /** @param {{tipo: string, aplicacion?: string}} datos */
    actualizar(datos) {
        const tipo = NOMBRES_TIPO[datos.tipo] ?? NOMBRES_TIPO[TIPOS_COPIA.OTRO];
        ponerTexto(this._detalle, datos.aplicacion ? `${tipo} · ${datos.aplicacion}` : tipo);
    }
}
