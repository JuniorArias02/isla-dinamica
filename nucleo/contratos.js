// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Contratos del núcleo: lo que el núcleo NECESITA y cada plataforma le DA.
 *
 * El núcleo no sabe en qué sistema corre: no importa GNOME, ni el navegador, ni Node. Lo que
 * depende del sistema (temporizadores, sonido, adónde va el registro, dónde se guardan los
 * ajustes) le llega desde la raíz de composición de cada plataforma, que es la única que
 * conoce a las dos partes:
 *
 *   GNOME   (plataformas/gnome/extension.js)        → modulos/plataforma/*.js
 *   Windows (plataformas/windows/interfaz/principal.js) → interfaz/servicios/plataforma.js
 *
 * Son contratos pequeños y separados (no un "adaptador de plataforma" gigante): cada
 * plataforma da los que tiene. Este archivo solo documenta (JSDoc); no tiene código.
 */

/**
 * Temporizadores de UNA sola vez y el reloj. Nunca para sondear (ver CONTRIBUIR.md).
 *
 * @typedef {object} Programador
 * @property {(ms: number, funcion: Function) => *} programar - Llama a `funcion` una vez
 *   dentro de `ms` milisegundos. Devuelve un identificador para cancelar.
 * @property {(id: *) => void} cancelar - Cancela lo programado (un id ya vencido o vacío no hace nada).
 * @property {() => number} monotonicoMs - Milisegundos de un reloj que no salta si el usuario
 *   cambia la hora (para medir duraciones).
 */

/**
 * Adónde va cada mensaje del registro (lo pone `fijarDestinoRegistro`).
 *
 * @callback DestinoRegistro
 * @param {string} nivel - Uno de NIVELES_REGISTRO.
 * @param {string} texto - El mensaje, sin prefijo.
 * @param {{alArchivo?: boolean}} opciones - `alArchivo`: un mensaje informativo que también
 *   debe quedar en el archivo de registro.
 */

/**
 * Sonido de la alarma del temporizador (GNOME: el tema de sonidos; Windows: pitidos generados).
 *
 * @callback SonarAlarma
 */

/**
 * Lo que la interfaz de cada plataforma ofrece al controlador.
 *
 * @typedef {object} Interfaz
 * @property {(vista: object) => void} mostrarVista - Dibuja la vista (ver ControladorIsla).
 */

export {};
