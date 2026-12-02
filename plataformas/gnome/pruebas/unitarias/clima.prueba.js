// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas del clima en GNOME: los valores del esquema, los iconos y el ServicioClima en los
 * casos que no salen a internet. (La lógica pura se prueba en pruebas/nucleo/clima.prueba.js.)
 */

import GLib from 'gi://GLib';

import {ejecutar, prueba, igual, verdadero} from '../utilidades.js';
import {ICONOS_CLIMA} from '../../nucleo/dominio/clima.js';
import {ESTADOS_CLIMA, MODOS_CLIMA, UNIDADES_TEMPERATURA} from '../../modulos/constantes.js';
import {AJUSTES, ajuste, lugarDelClima} from '../../modulos/ajustes.js';
import {ServicioClima} from '../../modulos/servicios/clima.js';

const RUTA_ESQUEMA = GLib.Uri.resolve_relative(import.meta.url,
    '../../schemas/org.gnome.shell.extensions.isla-dinamica.gschema.xml', GLib.UriFlags.NONE);

/** Valores permitidos (<choices>) de una clave del esquema. */
function opcionesDe(clave) {
    const [, contenido] = GLib.file_get_contents(GLib.filename_from_uri(RUTA_ESQUEMA)[0]);
    const xml = new TextDecoder().decode(contenido);
    const bloque = xml.match(new RegExp(`<key name="${clave}"[\\s\\S]*?</key>`))[0];
    return [...bloque.matchAll(/<choice value="([^"]+)"\/>/g)].map(([, valor]) => valor).sort();
}

const MEDELLIN = {nombre: 'Medellín', region: 'Antioquia', pais: 'Colombia', latitud: 6.2518, longitud: -75.5636};

ejecutar('Clima', async () => {
    await prueba('el esquema permite los mismos modos y unidades que constantes.js', () => {
        igual(opcionesDe(AJUSTES.CLIMA_MODO), Object.values(MODOS_CLIMA).sort());
        igual(opcionesDe(AJUSTES.CLIMA_UNIDAD), Object.values(UNIDADES_TEMPERATURA).sort());
        igual(ajuste(AJUSTES.CLIMA_MODO), MODOS_CLIMA.APAGADO);
        igual(lugarDelClima(), null);
    });

    await prueba('cada icono del clima tiene su archivo', () => {
        for (const nombre of Object.values(ICONOS_CLIMA)) {
            const ruta = GLib.filename_from_uri(GLib.Uri.resolve_relative(import.meta.url,
                `../../recursos/iconos/clima/${nombre}.svg`, GLib.UriFlags.NONE))[0];
            verdadero(GLib.file_test(ruta, GLib.FileTest.EXISTS), `falta ${nombre}.svg`);
        }
    });

    await prueba('servicio: sin ciudad avisa "sin lugar"; apagado no hace nada', () => {
        const estados = [];
        const servicio = new ServicioClima(estado => estados.push(estado));
        servicio.configurar({activo: false, lugar: MEDELLIN, unidad: UNIDADES_TEMPERATURA.CELSIUS});
        igual(estados.length, 0);
        servicio.configurar({activo: true, lugar: null, unidad: UNIDADES_TEMPERATURA.CELSIUS});
        igual(estados.at(-1).estado, ESTADOS_CLIMA.SIN_LUGAR);
        servicio.destruir();
    });
});
