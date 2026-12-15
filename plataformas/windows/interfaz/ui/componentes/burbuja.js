// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Burbuja — el círculo junto a la cápsula con la segunda actividad: portada de la música,
 * aro del temporizador, batería de los auriculares o una descarga (flecha con un aro azul; sin
 * porcentaje, un trozo del aro gira). Pieza visual sin lógica.
 */

import {crear} from '../dom.js';
import {ICONOS, cambiarIcono, icono, iconoDeAudifonos} from '../iconos.js';
import {AnilloProgreso} from './anilloProgreso.js';
import {nivelMostrado} from './bateriasAirpods.js';
import {Caratula} from './caratula.js';
import {animarSinFin, detenerTodo} from '../movimiento.js';
import {ACTIVIDADES, ARCO_GIRO, DURACION_GIRO_MS} from '../../logica/constantes.js';

export class Burbuja {
    constructor() {
        this._caratula = new Caratula('isla-caratula-burbuja');
        this._anilloTemporizador = new AnilloProgreso('isla-anillo-temporizador', icono(ICONOS.TEMPORIZADOR, 'isla-icono-mini'));
        this._iconoAudifonos = icono(ICONOS.AURICULARES, 'isla-icono-mini');
        this._anilloBateria = new AnilloProgreso('isla-anillo-bateria', this._iconoAudifonos);
        this._audio = icono(ICONOS.NOTA, 'isla-burbuja-audio');
        this._flechaDescarga = icono(ICONOS.DESCARGA, 'isla-icono-mini');
        this._anilloDescarga = new AnilloProgreso('isla-anillo-descarga', this._flechaDescarga);
        this._aroGirando = false;

        this._vistas = {
            [ACTIVIDADES.MUSICA]: this._caratula.elemento,
            [ACTIVIDADES.TEMPORIZADOR]: this._anilloTemporizador.elemento,
            [ACTIVIDADES.AURICULARES]: this._anilloBateria.elemento,
            [ACTIVIDADES.AUDIO]: this._audio,
            [ACTIVIDADES.DESCARGA]: this._anilloDescarga.elemento,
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

        // El auricular con menos batería (es el que se acabará primero), como en Ubuntu.
        const conBateria = vista.dispositivos?.find(dispositivo => nivelMostrado(dispositivo) !== null);
        this._anilloBateria.establecer((nivelMostrado(conBateria) ?? 0) / 100);
        cambiarIcono(this._iconoAudifonos, iconoDeAudifonos(vista.dispositivos?.[0]?.modelo ?? null));

        // Descarga: con porcentaje, el aro se llena; sin él, un trozo del aro gira (solo mientras se ve).
        const progreso = vista.descargas?.[0]?.progreso ?? null;
        this._anilloDescarga.establecer(progreso ?? ARCO_GIRO);
        this._girarAro(this._actividad === ACTIVIDADES.DESCARGA && progreso === null);
        return visible;
    }

    /** @param {boolean} girar */
    _girarAro(girar) {
        if (girar === this._aroGirando)
            return;
        this._aroGirando = girar;
        const svg = this._anilloDescarga.elemento.querySelector('.isla-anillo-svg');
        if (girar)
            animarSinFin(svg, [{transform: 'rotate(0deg)'}, {transform: 'rotate(360deg)'}], {duracion: DURACION_GIRO_MS, vaiven: false});
        else
            detenerTodo(svg);
    }
}
