// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * MonitorDescargas (capa 3: servicios) — lo que cambia en la carpeta Descargas, que vigila la
 * parte nativa (nativo/src/servicios/descargas.rs, evento `descargas`). Qué es una descarga lo
 * decide el núcleo (nucleo/dominio/descargas.js). Con cada cambio llega también el tamaño del
 * archivo: de ahí salen lo bajado y la velocidad (Windows no deja saber el porcentaje del
 * navegador). Los nombres nunca van al registro.
 */

import {escuchar} from './puente.js';
import {protegido} from '../nucleo/registro.js';

export class MonitorDescargas {
    /**
     * @param {object} opciones
     * @param {() => boolean} opciones.activo - Si el usuario quiere ver las descargas.
     * @param {(tipo: string, nombre: string, nuevo?: string) => void} opciones.alCambiar -
     *   'creado' | 'cambiado' | 'renombrado' (nombre → nuevo) | 'borrado'.
     * @param {(nombre: string, bytes: number) => void} [opciones.alTamano] - Cuánto ocupa un archivo que cambió.
     */
    constructor({activo, alCambiar, alTamano}) {
        this._activo = activo;
        this._alCambiar = alCambiar;
        this._alTamano = alTamano;
        this._carpeta = null;
        this._dejarDeEscuchar = null;
    }

    async iniciar() {
        this._dejarDeEscuchar = await escuchar('descargas', protegido('descargas: cambio en la carpeta', datos => {
            this._carpeta = datos?.carpeta ?? this._carpeta;
            if (!this._activo() || !datos?.tipo || !datos.nombre)
                return;
            this._alCambiar?.(datos.tipo, datos.nombre, datos.nuevo ?? undefined);
            if (Number.isFinite(datos.tamano))
                this._alTamano?.(datos.nombre, datos.tamano);
        }));
    }

    /**
     * Ruta de un archivo de la carpeta Descargas.
     * @param {string} nombre
     * @returns {string|null}
     */
    rutaDe(nombre) {
        return this._carpeta ? `${this._carpeta.replace(/\\+$/, '')}\\${nombre}` : null;
    }

    destruir() {
        this._dejarDeEscuchar?.();
        this._dejarDeEscuchar = null;
        this._alCambiar = null;
        this._alTamano = null;
    }
}
