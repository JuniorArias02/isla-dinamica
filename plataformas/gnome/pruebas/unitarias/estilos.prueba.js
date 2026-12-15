// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas de los estilos de GNOME: cada estilo tiene su definición y su hoja. (El color de
 * la portada y el tinte son del núcleo: pruebas/nucleo/tinte.prueba.js.)
 */

import GLib from 'gi://GLib';

import {ejecutar, prueba, igual, verdadero} from '../utilidades.js';
import {ESTILOS_ISLA} from '../../modulos/ajustes.js';
import {DEFINICIONES_ESTILOS, definicionDe} from '../../modulos/ui/estilos/estilos.js';
import {RECETAS_VIDRIO, TIPOS_VIDRIO} from '../../modulos/constantes.js';


ejecutar('Estilos', async () => {
    await prueba('cada estilo del ajuste tiene su definición, y su hoja existe', () => {
        for (const estilo of Object.values(ESTILOS_ISLA)) {
            const definicion = DEFINICIONES_ESTILOS[estilo];
            verdadero(Boolean(definicion), `falta la definición de "${estilo}"`);
            if (definicion.hoja) {
                const ruta = GLib.filename_from_uri(GLib.Uri.resolve_relative(import.meta.url,
                    `../../recursos/estilos/${definicion.hoja}`, GLib.UriFlags.NONE))[0];
                verdadero(GLib.file_test(ruta, GLib.FileTest.EXISTS), `no existe ${definicion.hoja}`);
            }
        }
        igual(definicionDe('desconocido').nombre, 'Liquid Glass', 'un valor raro usa el estilo por defecto');
        verdadero(definicionDe(ESTILOS_ISLA.CRISTAL).colorDeLaPortada, 'Liquid Glass usa el color de la portada');
        verdadero(!definicionDe(ESTILOS_ISLA.CLASICO).colorDeLaPortada && !definicionDe(ESTILOS_ISLA.CLASICO).vidrio,
            'el negro clásico no usa vidrio ni color');
    });

    await prueba('Agua: vidrio propio sobre las reglas del Liquid Glass, y cada vidrio tiene receta', () => {
        const agua = definicionDe(ESTILOS_ISLA.AGUA);
        igual(agua.vidrio, TIPOS_VIDRIO.AGUA);
        verdadero(agua.clase.split(' ').includes('isla-cristal'), 'Agua reutiliza cristal.css');
        for (const {vidrio} of Object.values(DEFINICIONES_ESTILOS)) {
            if (vidrio)
                verdadero(Boolean(RECETAS_VIDRIO[vidrio]), `falta la receta del vidrio "${vidrio}"`);
        }
    });

});
