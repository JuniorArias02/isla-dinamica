// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Lanzador de las pruebas del núcleo con GJS (el motor de GNOME):
 *
 *   gjs -m pruebas/conGjs.js pruebas/nucleo/controlador.prueba.js
 *
 * GJS necesita un bucle principal de GLib en marcha para los temporizadores y las
 * importaciones; las pruebas son las mismas que con Node (pruebas/utilidades.js avisa aquí
 * al terminar con `globalThis.terminarPruebas`).
 */

import GLib from 'gi://GLib';
import System from 'system';

const bucle = new GLib.MainLoop(null, false);
let codigo = 1;

globalThis.terminarPruebas = resultado => {
    codigo = resultado;
    bucle.quit();
};

const ruta = GLib.canonicalize_filename(ARGV[0], GLib.get_current_dir());
import(GLib.filename_to_uri(ruta, null)).catch(error => {
    print(`  ✘ no se pudo cargar ${ARGV[0]}: ${error}\n${error.stack}`);
    bucle.quit();
});
bucle.run();
System.exit(codigo);
