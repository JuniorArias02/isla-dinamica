// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Avatar — la foto de una notificación (normalmente la del contacto), con la insignia de
 * la app abajo a la derecha. Sin foto: el icono de la app; sin icono: la inicial sobre el
 * color de la app (verde WhatsApp, azul Telegram...) o un color fijo según el nombre.
 */

import {crear, mostrar, ponerTexto} from '../dom.js';

/** Colores de relleno para la inicial (clases isla-avatar-color-N en el CSS). */
const COLORES_INICIAL = 6;

/** @param {string} texto @returns {number} 0..COLORES_INICIAL-1, siempre el mismo para el mismo texto. */
function colorDe(texto) {
    let suma = 0;
    for (const caracter of texto)
        suma = (suma * 31 + caracter.codePointAt(0)) % 9973;
    return suma % COLORES_INICIAL;
}

export class Avatar {
    /** @param {string} [clases] - Tamaño ('isla-avatar-grande' para las alertas). */
    constructor(clases = '') {
        this._foto = crear('img', 'isla-avatar-foto');
        this._foto.alt = '';
        this._foto.draggable = false;
        this._inicial = crear('span', 'isla-avatar-inicial');
        this._insignia = crear('img', 'isla-avatar-insignia');
        this._insignia.alt = '';
        this.elemento = crear('div', `isla-avatar ${clases}`.trim(), [this._inicial, this._foto, this._insignia]);
        this._clave = null;
    }

    /**
     * @param {object} datos - {titulo, imagen, iconoApp, aplicacion: {id, nombre}}.
     */
    actualizar(datos) {
        const foto = datos.imagen ?? datos.iconoApp ?? null;
        const insignia = datos.imagen && datos.iconoApp ? datos.iconoApp : null;
        const nombre = datos.titulo || datos.aplicacion?.nombre || '?';
        const clave = `${foto}|${insignia}|${nombre}|${datos.aplicacion?.id}`;
        if (clave === this._clave)
            return;
        this._clave = clave;

        mostrar(this._foto, Boolean(foto));
        if (foto)
            this._foto.src = foto;
        mostrar(this._insignia, Boolean(insignia));
        if (insignia)
            this._insignia.src = insignia;

        ponerTexto(this._inicial, [...nombre.trim()][0]?.toUpperCase() ?? '?');
        for (const clase of [...this.elemento.classList]) {
            if (clase.startsWith('isla-avatar-color-') || clase.startsWith('isla-avatar-app-'))
                this.elemento.classList.remove(clase);
        }
        this.elemento.classList.add(datos.aplicacion?.id
            ? `isla-avatar-app-${datos.aplicacion.id}`
            : `isla-avatar-color-${colorDe(nombre)}`);
    }
}
