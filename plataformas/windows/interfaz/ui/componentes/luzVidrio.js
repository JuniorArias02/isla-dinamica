// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * LuzVidrio — el reflejo de luz que sigue al puntero (estilo vidrio), como en Ubuntu.
 *
 * Con el puntero encima de la isla, el canto del vidrio se ilumina más cerca de él, con un
 * halo muy suave alrededor:
 *
 *   ╭──────────────·✦·────────╮   ← el canto brilla junto al puntero
 *   │              (·)        │   ← halo suave
 *   ╰─────────────────────────╯
 *
 * Aquí solo se dice dónde está el puntero (--isla-luz-x/y, en px de cada superficie), hasta
 * dónde llega la luz (--isla-luz-alcance) y cuánto brilla (--isla-luz, 0–1). Lo dibuja
 * cristal.css (::before y ::after de la cápsula y del círculo). La luz se enciende al entrar
 * el puntero y se apaga al salir, con el motor de movimiento.
 */

import {animar} from '../movimiento.js';
import {protegido} from '../../nucleo/registro.js';
import {
    ALCANCE_LUZ_CAPSULA_PX, ALCANCE_LUZ_TARJETA_PX, ALTO_CAPSULA_PX, DURACION_APAGAR_LUZ_MS, DURACION_ENCENDER_LUZ_MS,
} from '../../logica/constantes.js';

export class LuzVidrio {
    /**
     * @param {HTMLElement} zona - Donde se mira el puntero (la isla entera).
     * @param {HTMLElement[]} superficies - Lo que se ilumina (la forma y el círculo).
     */
    constructor(zona, superficies) {
        this._zona = zona;
        this._superficies = superficies;
        this._activa = false;
        this._encendida = false;
        this._alMover = protegido('luz: seguir al puntero', evento => this._seguir(evento));
        this._alSalir = protegido('luz: apagar', () => this._llevarA(false));
        zona.addEventListener('pointermove', this._alMover);
        zona.addEventListener('pointerleave', this._alSalir);
    }

    /** @param {boolean} activa - Solo en el estilo vidrio. */
    establecerActiva(activa) {
        this._activa = activa;
        if (!activa)
            this._llevarA(false);
    }

    destruir() {
        this._zona.removeEventListener('pointermove', this._alMover);
        this._zona.removeEventListener('pointerleave', this._alSalir);
    }

    /** @param {PointerEvent} evento */
    _seguir(evento) {
        if (!this._activa)
            return;
        for (const superficie of this._superficies) {
            const rect = superficie.getBoundingClientRect();
            const alcance = rect.height > ALTO_CAPSULA_PX + 2 ? ALCANCE_LUZ_TARJETA_PX : ALCANCE_LUZ_CAPSULA_PX;
            superficie.style.setProperty('--isla-luz-x', `${evento.clientX - rect.left}px`);
            superficie.style.setProperty('--isla-luz-y', `${evento.clientY - rect.top}px`);
            superficie.style.setProperty('--isla-luz-alcance', `${alcance}px`);
        }
        this._llevarA(true);
    }

    /** @param {boolean} encendida */
    _llevarA(encendida) {
        if (this._encendida === encendida)
            return;
        this._encendida = encendida;
        const duracion = encendida ? DURACION_ENCENDER_LUZ_MS : DURACION_APAGAR_LUZ_MS;
        for (const superficie of this._superficies)
            animar(superficie, {'--isla-luz': encendida ? '1' : '0'}, {duracion});
    }
}
