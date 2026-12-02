// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Catálogo de los ajustes que tienen LAS DOS plataformas: su clave, sus valores posibles y su
 * valor por defecto. Es la única fuente de esos nombres.
 *
 * Dónde se guardan es de cada plataforma (GNOME: GSettings y su esquema; Windows: el
 * almacenamiento de la app). Cada una arma su `AJUSTES` = AJUSTES_COMUNES + los suyos, y sus
 * valores por defecto = POR_DEFECTO_COMUNES + los suyos. Las pruebas de GNOME comprueban que
 * el esquema coincida con este catálogo.
 *
 * No están aquí (a propósito):
 *   - ESTILO_ISLA por defecto: GNOME usa Liquid Glass; Windows, negro clásico, porque su
 *     ventana no puede desenfocar lo de detrás con la forma de la isla.
 *   - CLIMA_LUGAR por defecto: GSettings no guarda objetos (texto JSON vacío), Windows sí (null).
 */

import {MODOS_CLIMA, UNIDADES_TEMPERATURA} from './constantes.js';

/**
 * Claves comunes (minúsculas con guiones, como en GSettings).
 * @enum {string}
 */
export const AJUSTES_COMUNES = Object.freeze({
    NOTIFICACIONES_PRIVADAS: 'notificaciones-privadas',
    DURACION_NOTIFICACIONES_MS: 'duracion-notificaciones-ms',
    /** Minutos que una notificación sigue en la lista (CADUCIDADES_NOTIFICACIONES_MIN; 0 = nunca). */
    CADUCIDAD_NOTIFICACIONES_MIN: 'caducidad-notificaciones-min',
    TIEMPO_CIERRE_MS: 'tiempo-cierre-ms',
    ESTILO_ISLA: 'estilo-isla',
    FORZAR_ANIMACIONES: 'forzar-animaciones',
    MOSTRAR_VOLUMEN_BRILLO: 'mostrar-volumen-brillo',
    AVISAR_CARGADOR: 'avisar-cargador',
    AVISAR_COPIADO: 'avisar-copiado',
    /** Dónde se ve el clima (MODOS_CLIMA). Apagado por defecto: consulta internet. */
    CLIMA_MODO: 'clima-modo',
    CLIMA_UNIDAD: 'clima-unidad',
    /** Ciudad elegida: {nombre, region, pais, latitud, longitud} (validar con `lugarValido`). */
    CLIMA_LUGAR: 'clima-lugar',
    /** Estado, no opción: la última duración usada en el temporizador. */
    ULTIMA_DURACION_TEMPORIZADOR_S: 'ultima-duracion-temporizador-s',
});

/**
 * Valores de AJUSTES_COMUNES.ESTILO_ISLA: el aspecto de la isla.
 * @enum {string}
 */
export const ESTILOS_ISLA = Object.freeze({
    /** Liquid Glass: vidrio translúcido con brillo especular y borde de luz. */
    CRISTAL: 'cristal',
    /** Negro sólido, como la Dynamic Island original. */
    CLASICO: 'clasico',
});

/** Valores por defecto de los ajustes comunes (salvo los dos explicados arriba). */
export const POR_DEFECTO_COMUNES = Object.freeze({
    [AJUSTES_COMUNES.NOTIFICACIONES_PRIVADAS]: false,
    [AJUSTES_COMUNES.DURACION_NOTIFICACIONES_MS]: 4500,
    [AJUSTES_COMUNES.CADUCIDAD_NOTIFICACIONES_MIN]: 60,
    [AJUSTES_COMUNES.TIEMPO_CIERRE_MS]: 3000,
    [AJUSTES_COMUNES.FORZAR_ANIMACIONES]: true,
    [AJUSTES_COMUNES.MOSTRAR_VOLUMEN_BRILLO]: true,
    [AJUSTES_COMUNES.AVISAR_CARGADOR]: true,
    [AJUSTES_COMUNES.AVISAR_COPIADO]: true,
    [AJUSTES_COMUNES.CLIMA_MODO]: MODOS_CLIMA.APAGADO,
    [AJUSTES_COMUNES.CLIMA_UNIDAD]: UNIDADES_TEMPERATURA.CELSIUS,
    [AJUSTES_COMUNES.ULTIMA_DURACION_TEMPORIZADOR_S]: 300,
});

/**
 * La ciudad del clima, si es válida (tiene coordenadas). Lo guardado puede venir de una
 * versión vieja o estar dañado.
 * @param {*} lugar
 * @returns {{nombre: string, region: string, pais: string, latitud: number, longitud: number}|null}
 */
export function lugarValido(lugar) {
    return Number.isFinite(lugar?.latitud) && Number.isFinite(lugar?.longitud) ? lugar : null;
}
