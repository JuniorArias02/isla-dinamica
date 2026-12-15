// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * La terminal terminó un comando — núcleo (sin plataforma).
 *
 * Las terminales de GNOME (Ptyxis, Consola, Terminal) mandan un aviso "Comando completado"
 * cuando un comando termina y su ventana no está a la vista. La isla lo reconoce y lo muestra
 * a su manera: "Terminó", con el nombre de la pestaña. La isla no mira la terminal: solo ese
 * aviso, que la propia terminal ya manda.
 */

/** Las apps de terminal (por su nombre o su id). */
const PATRON_TERMINAL = /ptyxis|kgx|console|consola|terminal/i;

/** El título del aviso de comando terminado, en los idiomas más comunes. */
const PATRON_TERMINADO = /^(?:command completed|comando completado|orden completada|commande termin[ée]e|comando conclu[íi]do|befehl abgeschlossen)$/i;

/**
 * ¿Este aviso es el de una terminal que terminó un comando?
 * @param {{titulo?: string, nombreApp?: string, idApp?: string}} aviso
 * @returns {boolean}
 */
export function esComandoTerminado({titulo = '', nombreApp = '', idApp = ''}) {
    return PATRON_TERMINADO.test(String(titulo).trim()) && PATRON_TERMINAL.test(`${nombreApp} ${idApp}`);
}

/**
 * Lo que muestra el aviso: "Terminó" y, debajo, la pestaña (lo que la terminal pone en su aviso).
 * @param {{detalle?: string, aplicacion?: {nombre?: string}}} datos - Los de la notificación.
 * @returns {{titulo: string, detalle: string}}
 */
export function textosComandoTerminado({detalle = '', aplicacion = {}}) {
    const pestana = String(detalle ?? '').replace(/\s+/g, ' ').trim();
    return {titulo: 'Terminó', detalle: pestana || aplicacion?.nombre || 'Terminal'};
}
