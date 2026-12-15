// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas de lo que se lee de `ddcutil` (modulos/servicios/ddc.js): qué monitores tienen
 * DDC/CI y su brillo. Con textos reales de ddcutil 2.2, sin hablar con ningún monitor.
 */

import {ejecutar, prueba, igual} from '../utilidades.js';
import {conectorDeGnome, leerBrillo, leerDeteccion} from '../../modulos/servicios/ddc.js';

/** `ddcutil detect --brief` con un monitor por HDMI y la pantalla de un portátil. */
const DETECCION = `Display 1
   I2C bus:          /dev/i2c-2
   DRM connector:    card1-HDMI-A-1
   drm_connector_id: 127
   Monitor:          SAC:LED MONITOR:

Invalid display
   I2C bus:          /dev/i2c-4
   DRM connector:    card1-eDP-1
   drm_connector_id: 110
   Monitor:          AUO::
`;

ejecutar('Brillo de los monitores (DDC/CI)', async () => {
    await prueba('detección: solo los monitores con DDC/CI, sin la pantalla del portátil', () => {
        igual(JSON.stringify(leerDeteccion(DETECCION)),
            JSON.stringify([{id: 'ddc-2', bus: 2, conector: 'HDMI-1', modelo: 'LED MONITOR'}]));
    });

    await prueba('detección: un portátil que contesta por DDC/CI no se repite (lo lleva GNOME)', () => {
        const portatil = DETECCION.replace('Invalid display', 'Display 2');
        igual(leerDeteccion(portatil).length, 1);
    });

    await prueba('detección: sin monitores o texto raro → lista vacía', () => {
        igual(leerDeteccion('No displays found.').length, 0);
        igual(leerDeteccion('').length, 0);
        igual(leerDeteccion(null).length, 0);
    });

    await prueba('brillo: "VCP 10 C actual máximo" → fracción', () => {
        igual(leerBrillo('VCP 10 C 100 100\n'), 1);
        igual(leerBrillo('VCP 10 C 35 100'), 0.35);
        igual(leerBrillo('VCP 10 C 40 80'), 0.5);
    });

    await prueba('brillo: si el monitor no contesta → null', () => {
        igual(leerBrillo('VCP 10 ERR'), null);
        igual(leerBrillo('VCP 10 C 10 0'), null);
        igual(leerBrillo(''), null);
    });

    await prueba('conector: el nombre del kernel pasa al de GNOME', () => {
        igual(conectorDeGnome('HDMI-A-1'), 'HDMI-1');
        igual(conectorDeGnome('DP-2'), 'DP-2');
    });
});
