// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Catálogo de iconos propios (capa 1: presentación).
 *
 * Son los mismos SVG de Ubuntu (`iconos/*-symbolic.svg`, solo rellenos). Se pintan como
 * máscara CSS, así toman el `color` del CSS igual que los iconos simbólicos de GNOME.
 * Cada icono tiene su clase `isla-icono-<nombre>` en `estilos/base.css`.
 */

import {crear} from './dom.js';

export const ICONOS = Object.freeze({
    ADELANTE: 'adelante',
    AIRPODS_MAX: 'airpods-max',
    AIRPODS_PRO: 'airpods-pro',
    ANTERIOR: 'anterior',
    ATRAS: 'atras',
    AURICULARES: 'auriculares',
    AVION: 'avion',
    BAJADA: 'bajada',
    BATERIA: 'bateria',
    BLUETOOTH: 'bluetooth',
    BRILLO: 'brillo',
    CALENDARIO: 'calendario',
    CAMARA: 'camara',
    CAMPANA: 'campana',
    CANDADO: 'candado',
    CAPTURA: 'captura',
    CERRAR: 'cerrar',
    BANDEJA: 'bandeja',
    DESCARGA: 'descarga',
    CARPETA: 'carpeta',
    CHECK: 'check',
    COLGAR: 'colgar',
    DETENER: 'detener',
    DISCO: 'disco',
    ENCENDIDO: 'encendido',
    ENGRANAJE: 'engranaje',
    ENVIAR: 'enviar',
    ESTUCHE: 'estuche',
    GOTA: 'gota',
    GRABAR: 'grabar',
    LUNA: 'luna',
    MAS: 'mas',
    MEMORIA: 'memoria',
    MICROFONO: 'microfono',
    MICROFONO_SILENCIADO: 'microfono-silenciado',
    NOTA: 'nota',
    PAUSA: 'pausa',
    PROCESADOR: 'procesador',
    RAYO: 'rayo',
    REINICIAR: 'reiniciar',
    REPRODUCIR: 'reproducir',
    RESPONDER: 'responder',
    RUIDO_ADAPTATIVO: 'ruido-adaptativo',
    RUIDO_APAGADO: 'ruido-apagado',
    RUIDO_CANCELACION: 'ruido-cancelacion',
    RUIDO_TRANSPARENCIA: 'ruido-transparencia',
    SIGUIENTE: 'siguiente',
    SUBIDA: 'subida',
    SUSPENDER: 'suspender',
    TELEFONO: 'telefono',
    TEMPORIZADOR: 'temporizador',
    TERMOMETRO: 'termometro',
    VIENTO: 'viento',
    VOLUMEN: 'volumen',
    VOLUMEN_SILENCIADO: 'volumen-silenciado',
    CABLE: 'cable',
    CELULAR: 'celular',
    IMPRESORA: 'impresora',
    MAYUSCULAS: 'mayusculas',
    OJO: 'ojo',
    PANTALLA: 'pantalla',
    TERMINAL: 'terminal',
    USB: 'usb',
    WIFI: 'wifi',
});

/**
 * @param {string} nombre - Uno de ICONOS.
 * @param {string} [clases] - Clases extra (tamaño, color).
 * @returns {HTMLSpanElement}
 */
export function icono(nombre, clases = '') {
    const elemento = crear('span', `isla-icono isla-icono-${nombre} ${clases}`.trim());
    elemento.setAttribute('aria-hidden', 'true');
    return elemento;
}

/**
 * Cambia el icono de un elemento creado con `icono()`.
 * @param {HTMLSpanElement} elemento
 * @param {string} nombre - Uno de ICONOS.
 */
export function cambiarIcono(elemento, nombre) {
    for (const clase of [...elemento.classList]) {
        if (clase.startsWith('isla-icono-'))
            elemento.classList.remove(clase);
    }
    elemento.classList.add(`isla-icono-${nombre}`);
}

const ICONO_POR_FORMA = Object.freeze({pro: ICONOS.AIRPODS_PRO, max: ICONOS.AIRPODS_MAX});

/**
 * Icono para unos audífonos: Pro con almohadilla, de diadema o los de siempre.
 * @param {object|null} modelo - De nucleo/dominio/airpods.js (o null).
 * @returns {string} Uno de ICONOS.
 */
export function iconoDeAudifonos(modelo) {
    return ICONO_POR_FORMA[modelo?.forma] ?? ICONOS.AURICULARES;
}
