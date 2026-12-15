// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaNotas — notas rápidas: apuntar algo sin abrir ninguna app (como en Ubuntu).
 *
 *   Notas
 *   [ Escribe una nota…                    ] (+)
 *   Comprar pan                              ✕
 *   Llamar a Ana a las 5                     ✕
 *
 * Al tocar el campo, la isla toma el teclado. Enter o (+) guarda la nota y deja el campo listo
 * para otra; Esc deja de escribir. Tocar una nota la copia (para pegarla con Ctrl+V) y la isla
 * se cierra; ✕ la borra. Las notas se guardan en el equipo (los ajustes de la app).
 */

import {crear, crearBoton, mostrar, ponerTexto} from '../dom.js';
import {ICONOS, icono} from '../iconos.js';
import {NOTAS} from '../../logica/constantes.js';
import {protegido} from '../../nucleo/registro.js';

/** Una nota de la lista. */
class FilaNota {
    /** @param {object} acciones - {copiar(texto), quitar(texto)} */
    constructor(acciones) {
        this._texto = '';
        this._etiqueta = crear('span', 'isla-fila-titulo isla-nota-texto');
        const quitar = crearBoton('isla-fila-cerrar', [icono(ICONOS.CERRAR, 'isla-icono-mini')], () => {
            if (this._texto)
                acciones.quitar(this._texto);
        }, 'Borrar la nota');
        this.elemento = crear('div', 'isla-fila-notificacion isla-fila-nota isla-captura-clic', [
            crear('div', 'isla-fila-textos', [this._etiqueta]),
            quitar,
        ]);
        this.elemento.addEventListener('click', protegido('notas: copiar', evento => {
            evento.stopPropagation();
            if (this._texto)
                acciones.copiar(this._texto);
        }));
    }

    /** @param {string} texto */
    actualizar(texto) {
        this._texto = texto;
        ponerTexto(this._etiqueta, texto);
        this._etiqueta.title = texto;
    }
}

export class PaginaNotas {
    /**
     * @param {object} acciones - {agregar(texto), copiar(texto), quitar(texto), escribir()}:
     *   `escribir()` pide el teclado para la isla.
     */
    constructor(acciones) {
        this._acciones = acciones;
        this._campo = crear('input', 'isla-notas-campo isla-captura-clic');
        Object.assign(this._campo, {type: 'text', maxLength: NOTAS.LARGO_MAXIMO, placeholder: 'Escribe una nota…', spellcheck: false});
        this._campo.addEventListener('focus', protegido('notas: escribir', () => acciones.escribir()));
        this._campo.addEventListener('keydown', protegido('notas: tecla', evento => {
            if (evento.key === 'Enter') {
                evento.preventDefault();
                this._guardar();
            } else if (evento.key === 'Escape') {
                this._campo.blur();
            }
        }));
        const agregar = crearBoton('isla-notas-agregar', [icono(ICONOS.MAS, 'isla-notas-agregar-icono')],
            () => this._guardar(), 'Guardar la nota');

        this._filas = Array.from({length: NOTAS.MAXIMO}, () => new FilaNota(acciones));
        this.elemento = crear('div', 'isla-pagina isla-pagina-notificaciones isla-pagina-notas', [
            crear('div', 'isla-notificaciones-cabecera', [crear('span', 'isla-pagina-titulo', ['Notas'])]),
            crear('div', 'isla-notas-escribir', [this._campo, agregar]),
            crear('div', 'isla-lista-notificaciones isla-lista-notas', this._filas.map(fila => fila.elemento)),
        ]);
    }

    /** @returns {boolean} Se está escribiendo una nota (la isla no se cierra sola). */
    get escribiendo() {
        return document.activeElement === this._campo;
    }

    /** @param {object} vista */
    actualizar(vista) {
        const notas = vista.notas?.lista ?? [];
        this._filas.forEach((fila, indice) => {
            const texto = notas[indice];
            mostrar(fila.elemento, Boolean(texto));
            if (texto)
                fila.actualizar(texto);
        });
    }

    /** @param {boolean} visible */
    establecerVisible(visible) {
        // Al irse de la página (o cerrarse la isla), se deja de escribir.
        if (!visible && this.escribiendo)
            this._campo.blur();
    }

    _guardar() {
        const texto = this._campo.value;
        if (!texto.trim())
            return;
        this._acciones.agregar(texto);
        this._campo.value = '';
    }
}
