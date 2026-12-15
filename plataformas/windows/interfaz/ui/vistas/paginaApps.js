// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaApps — las apps que más usas, para abrirlas desde la isla:
 *
 *   Apps
 *   [▣]     [▣]     [▣]     [▣]
 *   Brave   Spotify Explorador Code
 *   [▣]     [▣]     [▣]     [▣]
 *
 * Se leen al ver la página (acciones.leer). Tocar una la abre y cierra la isla.
 */

import {crear, crearBoton} from '../dom.js';
import {ICONOS, icono} from '../iconos.js';
import {APPS_FAVORITAS} from '../../logica/constantes.js';
import {protegido, registrarError} from '../../nucleo/registro.js';

export class PaginaApps {
    /** @param {{leer: () => Promise<object[]>, abrir: (id: string) => void}} acciones */
    constructor(acciones) {
        this._acciones = acciones;
        this._clave = null;
        this._lectura = 0;
        this._rejilla = crear('div', 'isla-apps-rejilla');
        this._rejilla.style.setProperty('--isla-apps-columnas', String(APPS_FAVORITAS.COLUMNAS));
        this._vacia = crear('span', 'isla-apps-vacia isla-oculto', ['Aquí saldrán las apps que más usas']);
        this.elemento = crear('div', 'isla-pagina isla-pagina-apps', [
            crear('span', 'isla-sistema-titulo', ['Apps']),
            this._rejilla,
            this._vacia,
        ]);
    }

    actualizar() {
        // Las apps no vienen en la vista: se leen al ver la página.
    }

    /** @param {boolean} visible - Al verse, se leen otra vez. */
    establecerVisible(visible) {
        if (!visible)
            return;
        const lectura = ++this._lectura;
        this._acciones.leer()
            .then(apps => {
                if (lectura === this._lectura)
                    this._mostrar(apps ?? []);
            })
            .catch(error => registrarError('apps: leer', error));
    }

    _mostrar(apps) {
        const clave = apps.map(app => `${app.id}:${app.nombre}`).join('|');
        if (clave === this._clave)
            return;
        this._clave = clave;
        this._rejilla.replaceChildren(...apps.map(app => this._crearApp(app)));
        this._vacia.classList.toggle('isla-oculto', apps.length > 0);
        this.elemento.dispatchEvent(new CustomEvent('isla-cambio-alto', {bubbles: true}));
    }

    _crearApp({id, nombre, icono: imagen}) {
        const figura = imagen
            ? crear('img', 'isla-app-icono')
            : icono(ICONOS.PANTALLA, 'isla-app-icono isla-app-icono-generico');
        if (imagen) {
            figura.src = imagen;
            figura.alt = '';
            figura.draggable = false;
        }
        return crearBoton('isla-app-boton', [figura, crear('span', 'isla-app-nombre', [nombre])],
            protegido('apps: abrir', () => this._acciones.abrir(id)), nombre);
    }
}
