// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Instalador del puente con el navegador (lo usan los Ajustes, prefs.js).
 *
 * Para que el complemento del navegador pueda arrancar el puente, cada navegador necesita un
 * archivo en su carpeta NativeMessagingHosts que diga dónde está el programa. Se escriben:
 *
 *   ~/.local/share/isla-dinamica/puente-navegador          lanzador (sh → gjs puenteNavegador.js)
 *   ~/.config/<navegador>/NativeMessagingHosts/<nombre>.json   uno por navegador instalado
 *
 * Solo navegadores instalados con el sistema (los de Flatpak o Snap no pueden arrancar
 * programas de fuera de su caja). Quitar borra todo lo anterior.
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {RESPUESTAS} from '../constantes.js';
import {manifiestoPuente} from '../../nucleo/dominio/respuestas.js';

/** Navegadores Chromium y la carpeta de su configuración (dentro de ~/.config). */
const NAVEGADORES = Object.freeze([
    {nombre: 'Brave', carpeta: 'BraveSoftware/Brave-Browser'},
    {nombre: 'Chrome', carpeta: 'google-chrome'},
    {nombre: 'Chromium', carpeta: 'chromium'},
    {nombre: 'Edge', carpeta: 'microsoft-edge'},
    {nombre: 'Vivaldi', carpeta: 'vivaldi'},
]);

const RUTA_LANZADOR = GLib.build_filenamev([GLib.get_user_data_dir(), 'isla-dinamica', 'puente-navegador']);
const PERMISOS_LANZADOR = 0o755;

function rutaManifiesto(navegador) {
    return GLib.build_filenamev([GLib.get_user_config_dir(), navegador.carpeta, 'NativeMessagingHosts',
        `${RESPUESTAS.NOMBRE_PUENTE}.json`]);
}

function instalado(navegador) {
    return GLib.file_test(GLib.build_filenamev([GLib.get_user_config_dir(), navegador.carpeta]), GLib.FileTest.IS_DIR);
}

function escribir(ruta, texto) {
    GLib.mkdir_with_parents(GLib.path_get_dirname(ruta), 0o755);
    GLib.file_set_contents(ruta, texto);
}

/** Para poner una ruta dentro de comillas simples en sh. */
const entreComillas = texto => `'${texto.replaceAll("'", "'\\''")}'`;

/**
 * @returns {string[]} Navegadores con el puente instalado (vacío = no está conectado).
 */
export function navegadoresConPuente() {
    return NAVEGADORES.filter(navegador => GLib.file_test(rutaManifiesto(navegador), GLib.FileTest.EXISTS))
        .map(navegador => navegador.nombre);
}

/**
 * Instala el puente en todos los navegadores que haya.
 * @param {string} rutaExtension - Carpeta de la extensión (`this.path`).
 * @returns {string[]} Navegadores donde quedó (vacío = no hay ninguno compatible).
 */
export function instalarPuente(rutaExtension) {
    const navegadores = NAVEGADORES.filter(instalado);
    if (navegadores.length === 0)
        return [];
    const programa = GLib.build_filenamev([rutaExtension, 'modulos', 'puente', 'puenteNavegador.js']);
    escribir(RUTA_LANZADOR, [
        '#!/bin/sh',
        '# Isla Dinámica: puente entre el navegador y la isla (Ajustes → Responder desde la isla).',
        '# La salida es del navegador: nada de mensajes de depuración por ella.',
        'unset G_MESSAGES_DEBUG',
        `exec gjs -m ${entreComillas(programa)}`,
        '',
    ].join('\n'));
    GLib.chmod(RUTA_LANZADOR, PERMISOS_LANZADOR);
    const manifiesto = `${JSON.stringify(manifiestoPuente(RUTA_LANZADOR), null, 2)}\n`;
    navegadores.forEach(navegador => escribir(rutaManifiesto(navegador), manifiesto));
    return navegadores.map(navegador => navegador.nombre);
}

/** Quita el puente de todos los navegadores. */
export function quitarPuente() {
    for (const ruta of [...NAVEGADORES.map(rutaManifiesto), RUTA_LANZADOR]) {
        const archivo = Gio.File.new_for_path(ruta);
        if (archivo.query_exists(null))
            archivo.delete(null);
    }
}
