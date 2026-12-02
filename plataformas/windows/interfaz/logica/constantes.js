// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Constantes propias de Windows. Reexporta las del núcleo (nucleo/constantes.js): el resto
 * del código de esta plataforma importa todo desde aquí.
 */

export * from '../nucleo/constantes.js';

// ───────────── Alertas y notificaciones ─────────────

/** El aviso de un evento se queda como el del temporizador: hay que verlo. */
export const TIEMPO_ALERTA_RECORDATORIO_MS = 20000;

/** Filas (chats) que caben en la página de notificaciones; el resto se resume en "y N más". */
export const FILAS_NOTIFICACIONES = 3;

// ───────────── Música ─────────────

/**
 * Tras pulsar "anterior", la app suele volver a empezar la MISMA canción. Si llega con la
 * posición por debajo de esto, el cambio terminó (no hay que esperar otra canción).
 */
export const UMBRAL_REINICIO_PISTA_MS = 3000;

/** Barras de la onda de la música y duración de cada subida y bajada. */
export const BARRAS_ONDA = 4;
export const DURACION_ONDA_MS = 520;

// ───────────── Ventana, zona de clic y medidas de la cápsula ─────────────

/**
 * Tamaño de la ventana transparente que aloja la isla (debe coincidir con
 * `nativo/tauri.conf.json`). Fuera de la isla, la ventana deja pasar los clics.
 */
export const ANCHO_VENTANA_PX = 640;
export const ALTO_VENTANA_PX = 400;

/** Alto de la cápsula y lado del círculo (en Windows no hay panel: se ven algo más grandes). */
export const ALTO_CAPSULA_PX = 34;
export const LADO_BURBUJA_PX = 34;

/** Separación entre la cápsula y el círculo. */
export const SEPARACION_BURBUJA_PX = 6;

/** Radio de la isla cuando muestra una alerta. */
export const RADIO_ALERTA_PX = 30;

/** Separación entre la isla y el menú del clic derecho. */
export const SEPARACION_MENU_PX = 10;

/** Margen alrededor de la isla que también cuenta como "dentro" para los clics. */
export const MARGEN_ZONA_CLIC_PX = 6;

// ───────────── Movimiento e interacción ─────────────

/** Curva CSS de un resorte: cuántos tramos se muestrean (presentacion/resortes.js). */
export const PUNTOS_CURVA_RESORTE = 60;

// ───────────── Luz que sigue al puntero (estilo vidrio, ui/componentes/luzVidrio.js) ─────────────

/** La luz se enciende rápido al llegar el puntero y se apaga despacio al irse (como en Ubuntu). */
export const DURACION_ENCENDER_LUZ_MS = 220;

export const DURACION_APAGAR_LUZ_MS = 520;

/** Hasta dónde llega la luz desde el puntero (px): en la cápsula y en la isla abierta. */
export const ALCANCE_LUZ_CAPSULA_PX = 46;

export const ALCANCE_LUZ_TARJETA_PX = 130;

/** Mientras la isla está abierta, salir con el puntero y no volver en este tiempo la cierra. */
export const TIEMPO_CIERRE_AL_SALIR_MS = 700;

/** Pasos de la rueda del ratón / touchpad (píxeles acumulados) para cambiar de vista o de página. */
export const UMBRAL_RUEDA_PX = 60;

// ───────────── Temporizador ─────────────

/** Alarma del temporizador: pitidos generados (sin archivo de sonido). */
export const ALARMA_TEMPORIZADOR = Object.freeze({
    PITIDOS: 3, SEPARACION_S: 0.32, DURACION_S: 0.18, SUBIDA_S: 0.02, FRECUENCIA_HZ: 880, VOLUMEN: 0.25, SILENCIO: 0.0001,
});
