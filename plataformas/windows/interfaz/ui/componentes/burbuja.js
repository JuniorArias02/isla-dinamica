// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Burbuja — el círculo junto a la cápsula con la segunda actividad: portada de la música,
 * aro del temporizador o batería de los auriculares. Pieza visual sin lógica.
 */

import {crear} from '../dom.js';
import {ICONOS, icono} from '../iconos.js';
import {AnilloProgreso} from './anilloProgreso.js';
import {Caratula} from './caratula.js';
import {ACTIVIDADES} from '../../logica/constantes.js';

export class Burbuja {
    constructor() {
        this._caratula = new Caratula('isla-caratula-burbuja');
        this._anilloTemporizador = new AnilloProgreso('isla-anillo-temporizador', icono(ICONOS.TEMPORIZADOR, 'isla-icono-mini'));
        this._anilloBateria = new AnilloProgreso('isla-anillo-bateria', icono(ICONOS.AURICULARES, 'isla-icono-mini'));
        this._audio = icono(ICONOS.NOTA, 'isla-burbuja-audio');

        this._vistas = {
            [ACTIVIDADES.MUSICA]: this._caratula.elemento,
            [ACTIVIDADES.TEMPORIZADOR]: this._anilloTemporizador.elemento,
            [ACTIVIDADES.AURICULARES]: this._anilloBateria.elemento,
            [ACTIVIDADES.AUDIO]: this._audio,
        };
        this.elemento = crear('div', 'isla-burbuja-contenido', Object.values(this._vistas));
        this._actividad = null;
    }

    /** @returns {string|null} */
    get actividad() {
        return this._actividad;
    }

    /**
     * @param {string|null} actividad - Actividad secundaria (o null: sin círculo).
     * @param {object} vista - La vista completa del controlador.
     * @returns {boolean} true si hay algo que mostrar.
     */
    actualizar(actividad, vista) {
        const visible = Boolean(actividad && actividad in this._vistas);
        this._actividad = visible ? actividad : null;
        for (const [nombre, elemento] of Object.entries(this._vistas))
            elemento.classList.toggle('isla-oculto', nombre !== this._actividad);

        this._caratula.actualizar(vista.pista?.portada ?? null);
        this._caratula.establecerCargando(this._actividad === ACTIVIDADES.MUSICA && Boolean(vista.pista?.cargando));

        const temporizador = vista.temporizador;
        if (temporizador?.totalMs > 0)
            this._anilloTemporizador.establecer(temporizador.restanteMs / temporizador.totalMs);

        const conBateria = vista.dispositivos?.find(dispositivo => Number.isFinite(dispositivo.bateria));
        this._anilloBateria.establecer((conBateria?.bateria ?? 0) / 100);
        return visible;
    }
}
