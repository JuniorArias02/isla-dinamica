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

import {MODOS_CLIMA, MOVIMIENTOS, UNIDADES_TEMPERATURA, VELOCIDAD_MOVIMIENTO} from './constantes.js';

/**
 * Claves comunes (minúsculas con guiones, como en GSettings).
 * @enum {string}
 */
export const AJUSTES_COMUNES = Object.freeze({
    /** Página "Sistema" (procesador, memoria, disco y red) en la isla abierta. */
    PAGINA_SISTEMA: 'pagina-sistema',
    /** Letras sincronizadas de LRCLIB en la página de la música (apagado por defecto). */
    LETRAS_CANCIONES: 'letras-canciones',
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
    /** Guardar en la isla lo que se copia (PORTAPAPELES). Apagado por defecto: lee lo copiado. */
    HISTORIAL_PORTAPAPELES: 'historial-portapapeles',
    /** Arrastrar archivos a la isla para dejarlos a mano un rato (BANDEJA). */
    BANDEJA_ARCHIVOS: 'bandeja-archivos',
    /** Descargas del navegador: su progreso en el círculo y, al terminar, a la bandeja. */
    DESCARGAS: 'descargas',
    /** Página "Notas" para apuntar algo rápido en la isla. */
    NOTAS_RAPIDAS: 'notas-rapidas',
    /** Estado, no opción: las notas rápidas, la más nueva primero (nucleo/dominio/notas.js). */
    NOTAS: 'notas',
    /** Dónde se ve el clima (MODOS_CLIMA). Apagado por defecto: consulta internet. */
    CLIMA_MODO: 'clima-modo',
    CLIMA_UNIDAD: 'clima-unidad',
    /** Ciudad elegida: {nombre, region, pais, latitud, longitud} (validar con `lugarValido`). */
    CLIMA_LUGAR: 'clima-lugar',
    /** Estado, no opción: la última duración usada en el temporizador. */
    ULTIMA_DURACION_TEMPORIZADOR_S: 'ultima-duracion-temporizador-s',
    /** Color de base de los estilos con temas (TEMAS_ISLA). */
    TEMA_ISLA: 'tema-isla',
    /** Redondeo de la isla (FORMAS_ISLA). */
    FORMA_ISLA: 'forma-isla',
    /** Cómo rebotan las animaciones (MOVIMIENTOS). */
    MOVIMIENTO_ISLA: 'movimiento-isla',
    /** Porcentaje de velocidad de las animaciones con resorte (VELOCIDAD_MOVIMIENTO). */
    VELOCIDAD_MOVIMIENTO: 'velocidad-movimiento',
    /** El celular vinculado con KDE Connect, en su propio círculo (solo si KDE Connect está instalado). */
    CELULAR: 'celular',
    /** "Terminó" cuando la terminal acaba un comando con su ventana fuera de la vista. */
    AVISAR_TERMINAL: 'avisar-terminal',
    AVISAR_USB: 'avisar-usb',
    AVISAR_RED: 'avisar-red',
    AVISAR_IMPRESION: 'avisar-impresion',
    AVISAR_MAYUSCULAS: 'avisar-mayusculas',
    AVISAR_PANTALLAS: 'avisar-pantallas',
    AVISAR_LLUVIA: 'avisar-lluvia',
    DESCANSO_VISTA: 'descanso-vista',
    PAGINA_APPS: 'pagina-apps',
    /** "Faltan 12 días" en la página Calendario (estado: lo marca el usuario al crear un evento). */
    CUENTAS_REGRESIVAS: 'cuentas-regresivas',
    WIDGET_MUSICA: 'widget-musica',
    /** [x, y] del widget de música (estado: se guarda al soltarlo; vacío = en su sitio de siempre). */
    WIDGET_MUSICA_POSICION: 'widget-musica-posicion',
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
    /** Sólido: material oscuro y plano con profundidad, tarjetas internas y temas de color. */
    SOLIDO: 'solido',
    /** Agua: vidrio transparente como el del iPhone (casi sin desenfoque, canto que refracta). */
    AGUA: 'agua',
});

/**
 * Valores de AJUSTES_COMUNES.TEMA_ISLA: el color de base de los estilos que tienen temas
 * (Sólido). Cada uno es una clase `isla-tema-<valor>` en la hoja del estilo.
 * @enum {string}
 */
export const TEMAS_ISLA = Object.freeze({
    OBSIDIANA: 'obsidiana',
    GRAFITO: 'grafito',
    PIZARRA: 'pizarra',
    NORD: 'nord',
    BOSQUE: 'bosque',
    ESPRESSO: 'espresso',
    CIRUELA: 'ciruela',
});

/**
 * Valores de AJUSTES_COMUNES.FORMA_ISLA: el redondeo de la cápsula y de la isla abierta. Solo
 * en los estilos sin vidrio. Clase `isla-forma-<valor>`.
 * @enum {string}
 */
export const FORMAS_ISLA = Object.freeze({
    CAPSULA: 'capsula',
    REDONDEADA: 'redondeada',
    CUADRADA: 'cuadrada',
});

/** Valores por defecto de los ajustes comunes (salvo los dos explicados arriba). */
export const POR_DEFECTO_COMUNES = Object.freeze({
    [AJUSTES_COMUNES.PAGINA_SISTEMA]: true,
    [AJUSTES_COMUNES.LETRAS_CANCIONES]: false,
    [AJUSTES_COMUNES.NOTIFICACIONES_PRIVADAS]: false,
    [AJUSTES_COMUNES.DURACION_NOTIFICACIONES_MS]: 4500,
    [AJUSTES_COMUNES.CADUCIDAD_NOTIFICACIONES_MIN]: 60,
    [AJUSTES_COMUNES.TIEMPO_CIERRE_MS]: 3000,
    [AJUSTES_COMUNES.FORZAR_ANIMACIONES]: true,
    [AJUSTES_COMUNES.MOSTRAR_VOLUMEN_BRILLO]: true,
    [AJUSTES_COMUNES.AVISAR_CARGADOR]: true,
    [AJUSTES_COMUNES.AVISAR_COPIADO]: true,
    [AJUSTES_COMUNES.HISTORIAL_PORTAPAPELES]: false,
    [AJUSTES_COMUNES.BANDEJA_ARCHIVOS]: true,
    [AJUSTES_COMUNES.DESCARGAS]: true,
    [AJUSTES_COMUNES.NOTAS_RAPIDAS]: true,
    [AJUSTES_COMUNES.NOTAS]: [],
    [AJUSTES_COMUNES.CLIMA_MODO]: MODOS_CLIMA.APAGADO,
    [AJUSTES_COMUNES.CLIMA_UNIDAD]: UNIDADES_TEMPERATURA.CELSIUS,
    [AJUSTES_COMUNES.ULTIMA_DURACION_TEMPORIZADOR_S]: 300,
    [AJUSTES_COMUNES.TEMA_ISLA]: TEMAS_ISLA.OBSIDIANA,
    [AJUSTES_COMUNES.FORMA_ISLA]: FORMAS_ISLA.CAPSULA,
    [AJUSTES_COMUNES.MOVIMIENTO_ISLA]: MOVIMIENTOS.EQUILIBRADO,
    [AJUSTES_COMUNES.VELOCIDAD_MOVIMIENTO]: VELOCIDAD_MOVIMIENTO.NORMAL,
    [AJUSTES_COMUNES.CELULAR]: true,
    [AJUSTES_COMUNES.AVISAR_TERMINAL]: true,
    [AJUSTES_COMUNES.AVISAR_USB]: true,
    [AJUSTES_COMUNES.AVISAR_RED]: true,
    [AJUSTES_COMUNES.AVISAR_IMPRESION]: true,
    [AJUSTES_COMUNES.AVISAR_MAYUSCULAS]: true,
    [AJUSTES_COMUNES.AVISAR_PANTALLAS]: true,
    [AJUSTES_COMUNES.AVISAR_LLUVIA]: true,
    [AJUSTES_COMUNES.DESCANSO_VISTA]: false,
    [AJUSTES_COMUNES.PAGINA_APPS]: true,
    [AJUSTES_COMUNES.CUENTAS_REGRESIVAS]: [],
    [AJUSTES_COMUNES.WIDGET_MUSICA]: false,
    [AJUSTES_COMUNES.WIDGET_MUSICA_POSICION]: [],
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
