// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Contratos del núcleo cumplidos con GNOME (ver nucleo/contratos.js). Solo los usa la raíz
 * de composición (extension.js), que se los da al núcleo.
 *
 *   programador → temporizadores de una sola vez de GLib (se quitan con source_remove)
 *   sonarAlarma → el sonido "alarm-clock-elapsed" del tema de sonidos del sistema
 *
 * El registro tiene su propio archivo (registro.js), porque lo importan todos los módulos.
 */

import GLib from 'gi://GLib';

import {SONIDO_TEMPORIZADOR} from './constantes.js';
import {protegido} from './registro.js';

/** @type {import('../nucleo/contratos.js').Programador} */
export const programador = Object.freeze({
    programar(ms, funcion) {
        return GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.max(0, Math.round(ms)), () => {
            protegido('temporizador del núcleo', funcion)();
            return GLib.SOURCE_REMOVE;
        });
    },
    cancelar(id) {
        if (id)
            GLib.source_remove(id);
    },
    monotonicoMs() {
        return GLib.get_monotonic_time() / 1000;
    },
});

/** @type {import('../nucleo/contratos.js').SonarAlarma} */
export function sonarAlarma() {
    global.display.get_sound_player().play_from_theme(SONIDO_TEMPORIZADOR, 'Temporizador', null);
}
