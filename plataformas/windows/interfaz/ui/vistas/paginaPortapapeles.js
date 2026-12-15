// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaPortapapeles — las últimas copias (ajuste "Historial del portapapeles"), como en Ubuntu:
 *
 *   Portapapeles                                   Borrar
 *   Nos vemos a las cinco en la entrada…               ✕
 *   [▣] Imagen · 25 min                                ✕
 *
 * Tocar una copia la vuelve a poner en el portapapeles (para pegarla con Ctrl+V) y la isla
 * se cierra. ✕ la borra; "Borrar" borra todas. Las filas usan el aspecto de las notificaciones.
 */

import {crear, crearBoton, mostrar, ponerTexto} from '../dom.js';
import {ICONOS, icono} from '../iconos.js';
import {PORTAPAPELES} from '../../logica/constantes.js';
import {textoTiempoRestante} from '../../nucleo/dominio/portapapeles.js';
import {protegido} from '../../nucleo/registro.js';

/** Una copia de la lista. */
class FilaPortapapeles {
    /** @param {object} acciones - {copiar(id), quitar(id)} */
    constructor(acciones) {
        this._entrada = null;
        this._miniatura = crear('img', 'isla-portapapeles-miniatura');
        this._miniatura.alt = '';
        this._texto = crear('span', 'isla-fila-cuerpo isla-portapapeles-texto');
        const borrar = crearBoton('isla-fila-cerrar', [icono(ICONOS.CERRAR, 'isla-icono-mini')], () => {
            if (this._entrada)
                acciones.quitar(this._entrada.id);
        }, 'Borrar');
        this.elemento = crear('div', 'isla-fila-notificacion isla-fila-portapapeles isla-captura-clic', [
            this._miniatura,
            this._texto,
            borrar,
        ]);
        this.elemento.addEventListener('click', protegido('portapapeles: copiar otra vez', evento => {
            evento.stopPropagation();
            if (this._entrada)
                acciones.copiar(this._entrada.id);
        }));
    }

    /** @param {object} entrada - Del historial (nucleo/dominio/portapapeles.js). */
    actualizar(entrada) {
        const anterior = this._entrada;
        this._entrada = entrada;
        const esImagen = entrada.tipo === 'imagen';
        mostrar(this._miniatura, esImagen);
        // La miniatura solo se vuelve a cargar si es otra imagen.
        if (esImagen && anterior?.huella !== entrada.huella)
            this._miniatura.src = `data:image/bmp;base64,${entrada.imagen.bmp}`;
        else if (!esImagen && anterior?.tipo === 'imagen')
            this._miniatura.removeAttribute('src');
        ponerTexto(this._texto, esImagen ? `Imagen · ${textoTiempoRestante(entrada.venceMs, Date.now())}` : entrada.vistaPrevia);
    }
}

export class PaginaPortapapeles {
    /** @param {object} acciones - {copiar(id), quitar(id), limpiar()} */
    constructor(acciones) {
        this._filas = Array.from({length: PORTAPAPELES.MAXIMO}, () => new FilaPortapapeles(acciones));
        this.elemento = crear('div', 'isla-pagina isla-pagina-notificaciones isla-pagina-portapapeles', [
            crear('div', 'isla-notificaciones-cabecera', [
                crear('span', 'isla-pagina-titulo', ['Portapapeles']),
                crearBoton('isla-boton-pastilla isla-boton-claro isla-boton-borrar', ['Borrar'], () => acciones.limpiar()),
            ]),
            crear('div', 'isla-lista-notificaciones isla-lista-portapapeles', this._filas.map(fila => fila.elemento)),
        ]);
    }

    /** @param {object} vista */
    actualizar(vista) {
        const entradas = vista.portapapeles ?? [];
        this._filas.forEach((fila, indice) => {
            const entrada = entradas[indice];
            mostrar(fila.elemento, Boolean(entrada));
            if (entrada)
                fila.actualizar(entrada);
        });
    }

    establecerVisible() {
        // Página estática.
    }
}
