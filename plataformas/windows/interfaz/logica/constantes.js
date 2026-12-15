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

/** Entrada de cada línea nueva de la letra: aparece mientras sube desde esta distancia. */
export const DURACION_LINEA_LETRA_MS = 280;
export const DESPLAZAMIENTO_LINEA_LETRA_PX = 10;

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

/**
 * Radios según el ajuste "Forma" (FORMAS_ISLA), en los estilos que lo admiten: el de la
 * cápsula (y las alertas compactas) y el de la isla abierta (y las alertas). La cápsula no
 * está: usa los radios de siempre. Los mismos que en Ubuntu (stylesheet.css).
 */
export const RADIOS_FORMA = Object.freeze({
    redondeada: Object.freeze({capsula: 10, tarjeta: 22}),
    cuadrada: Object.freeze({capsula: 5, tarjeta: 12}),
});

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

/** Opciones de "Cierre automático" en Ajustes: lo que sigue abierta la isla al sacar el puntero. */
export const TIEMPOS_CIERRE_MS = Object.freeze([1000, 2000, 3000, 5000, 10000]);

/** Pasos de la rueda del ratón / touchpad (píxeles acumulados) para cambiar de vista o de página. */
export const UMBRAL_RUEDA_PX = 60;

// ───────────── Temporizador ─────────────

/** Alarma del temporizador: pitidos generados (sin archivo de sonido). */
export const ALARMA_TEMPORIZADOR = Object.freeze({
    PITIDOS: 3, SEPARACION_S: 0.32, DURACION_S: 0.18, SUBIDA_S: 0.02, FRECUENCIA_HZ: 880, VOLUMEN: 0.25, SILENCIO: 0.0001,
});

// ───────────── Archivos que se sueltan en la isla (bandeja) ─────────────

/** Los destinos al arrastrar y el vuelo del archivo soltado (ui/componentes/vueloArchivo.js). */
export const ARRASTRE_ARCHIVO = Object.freeze({
    /** El destino bajo el puntero crece así (con dos destinos). */
    ESCALA_DESTINO_MARCADO: 1.1,
    /** Fundido de lo que aparece con un rebote. */
    FUNDIDO_APARECER_MS: 180,
    /** Al llegar el archivo, la miniatura parte de este tamaño y rebota hasta el suyo. */
    ESCALA_ATERRIZAJE: 1.25,
    /** Lado de la copia del archivo que se arrastra (como el icono que dibuja Windows). */
    LADO_INICIAL_PX: 56,
    /** Encima de la isla, la copia se acerca así al destino marcado (0 = pegada al puntero). */
    ATRACCION: 0.3,
    /** Encima de la isla, la copia es un poco más pequeña. */
    ESCALA_ENCIMA: 0.86,
    /** Lo que tarda la copia en alcanzar al puntero en cada movimiento (la hace suave). */
    DURACION_SEGUIR_MS: 110,
    /** Desvanecer la copia (al salir sin soltar o si no tuvo destino). */
    DURACION_DESVANECER_MS: 140,
    /** Si "En la bandeja" no sale en este tiempo, el archivo no vuela. */
    ESPERA_DESTINO_MS: 1200,
});

// ───────────── Widget de música ─────────────

/** El widget de música (ventana aparte, como en Ubuntu). */
export const WIDGET_MUSICA = Object.freeze({
    ANCHO_PX: 300,
    /** Pequeño: portada, título, artista y pausar. */
    ALTO_PX: 76,
    /** Con el puntero fuera, cuánto tarda en volver a ser pequeño. */
    ENCOGER_MS: 4000,
    /** Fundido de la página Música al abrirse. */
    FUNDIDO_MS: 220,
    /** Lo que hay que mover el puntero (apretado) para arrastrarlo en vez de tocarlo. */
    UMBRAL_ARRASTRE_PX: 4,
    /** Mientras se anima, la ventana es así de más grande: el rebote del resorte no se corta. */
    HOLGURA_REBOTE_PX: 32,
    /** Tras dejar de moverlo, cuándo se guarda su sitio. */
    GUARDAR_SITIO_MS: 400,
    /** La letra la busca la isla: si no contesta en este tiempo (algo más que LRCLIB), no hay. */
    ESPERA_LETRA_MS: 12000,
});
