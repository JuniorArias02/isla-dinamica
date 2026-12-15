// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Memorias USB — núcleo (sin plataforma).
 *
 * Al conectar una memoria, la isla dice su nombre y su tamaño, con "Expulsar". Al expulsarla
 * desde la isla: "Ya puedes sacarla". Los nombres de las memorias nunca van al registro.
 *
 *   datosAvisoUsb(evento)       → lo que muestra el aviso.
 *   textoTamano(bytes)          → "32 GB", "512 MB" (como GNOME: 1 GB = 1000 MB).
 *   esAvisoUsbDeGnome(aviso)    → el "«X» conectado" de GNOME (la isla ya lo dice a su manera).
 */

const UNIDADES = ['bytes', 'kB', 'MB', 'GB', 'TB'];
const BASE = 1000;

/** El aviso de GNOME al conectar un disco: "«X» conectado" / "“X” connected". */
const PATRON_CONECTADO_GNOME = /^[«“"].*[»”"] (?:conectad[oa]|connected)$/i;
const CUERPOS_CONECTADO_GNOME = new Set(['ya se puede usar el disco', 'disk can now be used']);

/**
 * @param {number|null} bytes
 * @returns {string} "32 GB", "1,5 GB", "512 MB"; vacío si no se sabe.
 */
export function textoTamano(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0)
        return '';
    let valor = bytes;
    let unidad = 0;
    while (valor >= BASE && unidad < UNIDADES.length - 1) {
        valor /= BASE;
        unidad++;
    }
    const redondeado = valor < 10 && unidad > 0 ? Math.round(valor * 10) / 10 : Math.round(valor);
    return `${String(redondeado).replace('.', ',')} ${UNIDADES[unidad]}`;
}

/**
 * @typedef {object} EventoUsb
 * @property {'conectada'|'expulsada'|'en-uso'|'fallo'} tipo
 * @property {string} id - Para "Expulsar" (lo entiende la plataforma).
 * @property {string} [nombre] - El de la memoria (nunca al registro).
 * @property {number|null} [tamanoBytes]
 * @property {number|null} [libreBytes]
 */

/**
 * @param {EventoUsb} evento
 * @returns {{id: string, icono: string, tono: string, titulo: string, detalle: string, botones: {id: string, texto: string}[]}}
 */
export function datosAvisoUsb(evento) {
    const nombre = evento.nombre || 'Memoria USB';
    const base = {id: evento.id, icono: 'usb', botones: []};
    switch (evento.tipo) {
    case 'conectada': {
        const tamano = textoTamano(evento.tamanoBytes);
        const libre = textoTamano(evento.libreBytes);
        let detalle = 'Conectada';
        if (tamano && libre)
            detalle = `${tamano} · ${libre} libres`;
        else if (tamano)
            detalle = tamano;
        return {...base, tono: 'azul', titulo: nombre, detalle, botones: [{id: 'expulsar', texto: 'Expulsar'}]};
    }
    case 'expulsada':
        return {...base, tono: 'verde', titulo: 'Ya puedes sacarla', detalle: nombre};
    case 'en-uso':
        return {...base, tono: 'naranja', titulo: 'Está en uso', detalle: 'Cierra lo que tengas abierto de ella'};
    default:
        return {...base, tono: 'rojo', titulo: 'No se pudo expulsar', detalle: nombre};
    }
}

/**
 * ¿Es el aviso de GNOME "«X» conectado" (el de abrir un disco recién conectado)?
 * @param {{titulo?: string, cuerpo?: string}} aviso
 * @returns {boolean}
 */
export function esAvisoUsbDeGnome({titulo = '', cuerpo = ''}) {
    return PATRON_CONECTADO_GNOME.test(String(titulo).trim()) &&
        (!cuerpo || CUERPOS_CONECTADO_GNOME.has(String(cuerpo).trim().toLowerCase()));
}
