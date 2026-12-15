// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Constantes propias de GNOME. Reexporta las del núcleo (nucleo/constantes.js): el resto
 * del código de esta plataforma importa todo desde aquí.
 */

export * from '../nucleo/constantes.js';

/** El widget de música (ui/widgetMusica.js). */
export const WIDGET_MUSICA = Object.freeze({
    /** Ancho del widget pequeño (abierto, el de la isla abierta). */
    ANCHO_PX: 300,
    /** Separación mínima con los bordes de la pantalla. */
    MARGEN_PX: 16,
    /** Con el puntero fuera, cuánto tarda en volver a ser pequeño. */
    ENCOGER_MS: 4000,
    /** Fundido al aparecer o esconderse. */
    FUNDIDO_MS: 220,
});

// ───────────── Bandeja de archivos (servicios/bandeja.js) ─────────────

/** La ventana que recibe lo soltado cubre la isla y este margen alrededor. */
export const MARGEN_ZONA_BANDEJA_PX = 14;

/**
 * El icono que se arrastra sobre la isla (ui/componentes/iconoArrastre.js): la isla lo atrae
 * hacia su centro (esta fracción del camino) y lo encoge un poco.
 */
export const ARRASTRE_ICONO = Object.freeze({
    ATRACCION: 0.3,
    ESCALA_ENCIMA: 0.86,
    /** Lo que tarda en notarse la atracción al entrar (y en soltarse al salir). */
    DURACION_ATRACCION_MS: 220,
    /** Altura del arco del vuelo hasta la miniatura (px). */
    ARCO_VUELO_PX: 26,
    /** Al soltar, si el icono de GNOME sigue vivo pasado este tiempo, no se aceptó: se cancela. */
    ESPERA_ACEPTADO_MS: 80,
    /** Si "En la bandeja" no llega en este tiempo, el icono se desvanece. */
    ESPERA_DESTINO_MS: 1200,
    /** Desvanecer el icono (al cancelar o al fundirse con la miniatura). */
    DURACION_DESVANECER_MS: 140,
});

/**
 * El historial del portapapeles lee lo copiado este tiempo después de la última copia (no al
 * instante): leer justo cuando la app cambia o suelta lo copiado hace fallar a Mutter
 * (memoria liberada) y cierra la sesión.
 */
export const ESPERA_LECTURA_PORTAPAPELES_MS = 400;

/**
 * GTK avisa "fuera" justo antes de "soltado": la isla espera esto antes de encogerse, por si
 * lo siguiente es soltar.
 */
export const ESPERA_FUERA_BANDEJA_MS = 220;

/** Veces que se relanza el receptor si se cierra solo (luego queda apagado hasta reactivar). */
export const INTENTOS_RECEPTOR_BANDEJA = 3;

/**
 * KDE Connect avisa de varios cambios seguidos (llega un celular: su batería, su cobertura...):
 * se lee una vez, este tiempo después del primero.
 */
export const ESPERA_LECTURA_TELEFONO_MS = 300;

/** Letras como mucho de un SMS que se responde desde la isla. */
export const LARGO_MAXIMO_SMS = 1000;

/** Archivos de imagen más pesados que esto no se usan como su propia miniatura (bytes). */
export const PESO_MAXIMO_MINIATURA_BANDEJA = 15 * 1024 * 1024;

// ───────────── Color de la portada (estilo Liquid Glass) ─────────────

/**
 * Diferencia media por píxel (0–255) por debajo de la cual una "carátula" es el logo
 * del propio reproductor (imagen de relleno de Brave, Chrome...) y no una portada.
 */
export const DIFERENCIA_MAXIMA_RELLENO = 22;

/** Fundido del tinte al irse (no hay música). */
export const DURACION_TINTE_MS = 420;

/** Después del destello, el color nuevo se asienta en su intensidad normal. */
export const DURACION_ASENTAR_COLOR_MS = 900;

/** Destello: el color nuevo llega este número de veces más intenso y luego se asienta. */
export const INTENSIDAD_DESTELLO_TINTE = 1.55;


// ───────────── Luz que sigue al puntero (estilo Liquid Glass, componentes/luzVidrio.js) ─────────────

/** La luz se enciende rápido al llegar el puntero y se apaga despacio al irse. */
export const DURACION_ENCENDER_LUZ_MS = 220;

export const DURACION_APAGAR_LUZ_MS = 520;

/** Ancho (px) de la franja del canto que brilla. */
export const ANCHO_CANTO_LUZ_PX = 3;

/** Intensidad (0–1) del halo suave alrededor del puntero. */
export const INTENSIDAD_HALO_LUZ = 0.10;

/** Hasta dónde llega la luz desde el puntero (px): en la cápsula y en la isla abierta. */
export const ALCANCE_LUZ_CAPSULA_PX = 46;

export const ALCANCE_LUZ_TARJETA_PX = 130;

// ───────────── Liquid Glass (componentes/vidrio.js) ─────────────

/** Margen de la copia de lo de detrás (px): el desenfoque más grande de RECETAS_VIDRIO. */
export const RADIO_DESENFOQUE_VIDRIO = 24;

/** Brillo de lo de detrás (1 = igual; menos = más oscuro, para que el texto blanco se lea). */
export const BRILLO_VIDRIO = 0.92;

/** En la isla abierta hay más texto: lo de detrás se oscurece algo más. */
export const BRILLO_VIDRIO_TARJETA = 0.68;

/**
 * Ventanita "Nuevo evento" (ui/dialogoEvento.js): radio de sus esquinas (debe coincidir con
 * .isla-evento-panel en el CSS) y brillo de lo de detrás (más oscuro: es un formulario).
 */
export const RADIO_DIALOGO_EVENTO_PX = 30;

export const BRILLO_VIDRIO_DIALOGO = 0.5;

/** Tipos de vidrio (campo `vidrio` de cada estilo en ui/estilos/estilos.js). */
export const TIPOS_VIDRIO = Object.freeze({
    /** Liquid Glass: esmerilado, lo de detrás muy desenfocado. */
    CRISTAL: 'cristal',
    /** Agua: transparente como el vidrio claro del iPhone; lente, arcoíris y reflejos en el canto. */
    AGUA: 'agua',
});

/**
 * Receta de cada vidrio (componentes/vidrio.js):
 *   desenfoque  → px de desenfoque de lo de detrás.
 *   aclarado    → 0 = el brillo de cada sitio (BRILLO_VIDRIO…); 1 = sin oscurecer nada.
 *   cantoPx     → ancho del canto que refracta como una lente.
 *   lente       → cuánto curva la imagen en el canto (0,10 = un 10 % hacia dentro).
 *   arcoiris    → separación de los colores en el canto (0 = nada).
 *   reflejo     → fuerza de los reflejos de luz del canto (0 = nada).
 */
export const RECETAS_VIDRIO = Object.freeze({
    [TIPOS_VIDRIO.CRISTAL]: Object.freeze({desenfoque: 24, aclarado: 0, cantoPx: 10, lente: 0.10, arcoiris: 0, reflejo: 0}),
    [TIPOS_VIDRIO.AGUA]: Object.freeze({desenfoque: 2, aclarado: 0.6, cantoPx: 28, lente: 0.16, arcoiris: 0.45, reflejo: 0.6}),
});

/** Notificaciones críticas (batería agotándose...): más tiempo que las normales. */
export const TIEMPO_ALERTA_CRITICA_MS = 10000;


/** Tiempo en pantalla del aviso de captura (con miniatura) y del de grabación terminada. */
export const TIEMPO_ALERTA_CAPTURA_MS = 3500;

export const TIEMPO_ALERTA_GRABACION_MS = 4500;

/**
 * Icono de la fuente de notificaciones de "Captura de pantalla" de GNOME
 * (ui/screenshot.js). Identifica sus avisos sin depender del idioma.
 */
export const ICONO_FUENTE_CAPTURAS = 'screenshooter-symbolic';

// ───────────── Rueda selectora (temporizador, estilo iPhone) ─────────────

/** Alto de cada fila de la rueda, en el centro (donde no hay curvatura). */
export const ALTO_FILA_RUEDA_PX = 30;

/** Ángulo (radianes) entre filas del cilindro: más ángulo = más curvatura. */
export const ANGULO_FILA_RUEDA = 0.36;

/** Alto visible de la rueda (unas 5 filas) y ancho de cada columna. */
export const ALTO_RUEDA_PX = 132;

export const ANCHO_RUEDA_PX = 48;

/** Inercia al soltar un arrastre: cuánto "sigue" la rueda según la velocidad (ms). */
export const INERCIA_RUEDA_MS = 220;

/**
 * Filas que avanza la rueda por cada unidad de desplazamiento suave del touchpad.
 * Una unidad ≈ 10 px de dedos y una fila mide 30 px: 0,33 = los números siguen a los dedos 1:1.
 */
export const FILAS_POR_UNIDAD_SCROLL = 0.33;

/** Sin más desplazamiento durante este tiempo, la rueda se asienta en el número más cercano. */
export const ESPERA_ASENTAR_RUEDA_MS = 140;

/** Duración del asentado (y mínimo del giro con inercia). */
export const DURACION_ASENTAR_RUEDA_MS = 260;

export const DURACION_MAXIMA_GIRO_RUEDA_MS = 650;

/** Sonido (del tema de sonidos del sistema) al terminar el temporizador. */
export const SONIDO_TEMPORIZADOR = 'alarm-clock-elapsed';

// ───────────── AirPods (protocolo AAP) ─────────────

/**
 * Modos de ruido de los AirPods (valores del protocolo AAP). Vive aquí porque
 * lo comparten el servicio (protocolo) y la interfaz (selector de modo).
 * @enum {number}
 */
export const MODOS_RUIDO = Object.freeze({
    APAGADO: 0x01,
    CANCELACION: 0x02,
    TRANSPARENCIA: 0x03,
    ADAPTATIVO: 0x04,
});

/** Espera antes de reintentar abrir el canal AAP (los audífonos tardan en estar listos al conectar). */
export const TIEMPO_REINTENTO_AAP_MS = 3000;

/** Intentos de abrir el canal AAP por cada conexión. */
export const INTENTOS_AAP = 3;

// ───────────── Interacción con el puntero ─────────────

/** Opacidad que conserva la vista actual al quedar convertida en círculo. */
export const OPACIDAD_ACTUAL_ASOMO = 0.35;

/** Escala de la hora o la cuenta atrás al quedar dentro del círculo (para que quepa). */
export const ESCALA_ACTUAL_ASOMO = 0.5;

/** Al confirmar: tiempo en que el círculo de la vista anterior desaparece. */
export const DURACION_SALIDA_ASOMO_MS = 220;

/** Tiempo con el puntero encima de la cápsula antes de abrir la tarjeta (si el ajuste "abrir-con-puntero" está activo). */
export const RETARDO_APERTURA_HOVER_MS = 350;

/** Distancia (en unidades de desplazamiento del touchpad) para considerar un deslizamiento. */
export const UMBRAL_DESLIZAR_TOUCHPAD = 1.6;

/**
 * Rueda del ratón (arriba/abajo) sobre la isla abierta: cuánto girar para pasar de página
 * (1 = un clic de la rueda). Los dos dedos del touchpad no cuentan: arriba/abajo cierran.
 */
export const UMBRAL_RUEDA_PAGINA = 1;

/** Cuánto cambia el volumen o el brillo por cada clic de la rueda sobre su barra (0–1). */
export const PASO_RUEDA_DESLIZADOR = 0.05;

/** Fracción del ancho de página que hay que arrastrar con el ratón para cambiar de página. */
export const UMBRAL_ARRASTRE_PAGINA = 0.22;

/** Distancia de touchpad (dos dedos, vertical) para cerrar la isla. */
export const UMBRAL_DESLIZAR_CERRAR_TOUCHPAD = 2.2;

// ───────────── Animaciones ─────────────

/**
 * true  → curva de resorte física propia (Clutter.Timeline.set_progress_func).
 * false → curvas integradas de GNOME (EASE_OUT_BACK, etc.), equivalentes y probadas.
 * El resorte físico está desactivado hasta validarlo en un GNOME real: en sesiones
 * reales llegó a dejar la isla detenida a mitad de animación.
 */
export const USAR_RESORTE_FISICO = false;

/**
 * Con las curvas integradas, cada resorte elige curva por su amortiguación (ya ajustada al
 * estilo de movimiento del usuario):
 *   ≥ AMORTIGUACION_SIN_REBOTE        → EASE_OUT_CUBIC (llega y frena, sin pasarse)
 *   ≥ AMORTIGUACION_REBOTE_FUERTE     → EASE_OUT_BACK (se pasa ~10 % y vuelve)
 *   por debajo                        → CURVA_REBOTE_FUERTE (se pasa ~20 %: estilo "Con rebote")
 * La duración sale de la `respuesta` del resorte × el factor de su curva.
 */
export const AMORTIGUACION_SIN_REBOTE = 0.8;
export const AMORTIGUACION_REBOTE_FUERTE = 0.5;
/** Cúbica de Bézier (x1, y1, x2, y2) del rebote fuerte. */
export const CURVA_REBOTE_FUERTE = Object.freeze([0.3, 1.9, 0.5, 1]);
export const FACTOR_DURACION_CON_REBOTE_MS = 1100;
export const FACTOR_DURACION_SIN_REBOTE_MS = 800;

// ───────────── Cambio de actividad en la cápsula (contraer → círculo → florecer) ─────────────

/**
 * El contenido que se va desaparece antes de que la forma se estreche de verdad
 * (si no, el texto se aprieta y se ve "…").
 */
export const DURACION_SALIDA_CONTENIDO_MS = 110;

/**
 * Fase 2: el contenido nuevo espera a que la forma tenga sitio para él. Con el resorte
 * FLORECER, hacia el 32 % del tiempo la forma ya supera el 90 % de su ancho (luego se
 * pasa y rebota): el contenido entra ahí, casi transparente, y nunca se ve cortado.
 */
export const FRACCION_RETRASO_FLORECER = 0.32;

export const DURACION_ENTRADA_CONTENIDO_MS = 220;

/** Al deslizar, el contenido nuevo entra un poco desde ese lado. */
export const DESPLAZAMIENTO_ENTRADA_PX = 14;

/** El círculo (actividad secundaria): se encoge hasta esta escala, cambia y vuelve a crecer. */
export const ESCALA_CAMBIO_BURBUJA = 0.25;

export const DURACION_CAMBIO_BURBUJA_MS = 140;

/**
 * Desenfoque del contenido al entrar/salir. Desactivado: Shell.BlurEffect dibuja el
 * contenido en un rectángulo aparte sin bordes redondeados y, durante la transición,
 * se veía un cuadrado opaco alrededor de la isla. La entrada usa solo transparencia + escala.
 */
export const USAR_DESENFOQUE = false;

/** Desenfoque (px) con el que entra y sale el contenido (si USAR_DESENFOQUE). */
export const DESENFOQUE_CONTENIDO_PX = 10;

/** Escala con la que se "aplasta" la isla al tocarla. */
export const ESCALA_PULSACION = 0.93;

/** Aparición de elementos internos (iconos, textos). */
export const DURACION_APARICION_MS = 380;

/** Cambio de página del carrusel. */
export const DURACION_PAGINA_MS = 340;

/** D-Bus del puente con el navegador (responder desde la isla): lo publica modulos/puente/. */
export const DBUS_RESPUESTAS = Object.freeze({
    NOMBRE: 'io.github.juniorarias02.IslaDinamica.Respuestas',
    RUTA: '/io/github/juniorarias02/IslaDinamica/Respuestas',
    INTERFAZ: 'io.github.juniorarias02.IslaDinamica.Respuestas',
    ERROR: 'io.github.juniorarias02.IslaDinamica.Respuestas.Error',
});

/**
 * Brillo de los monitores externos por DDC/CI (con `ddcutil`, modulos/servicios/ddc.js). Se
 * lee solo al abrir la página de controles: nada de sondeo.
 */
export const BRILLO_DDC = Object.freeze({
    /** Código VCP del brillo en el estándar MCCS. */
    CODIGO_VCP: '10',
    /** Si `ddcutil` no termina en este tiempo, se corta (un monitor colgado no frena la isla). */
    TIEMPO_MAXIMO_MS: 6000,
    /** Monitores que se leen como mucho. */
    MAXIMO_MONITORES: 6,
    /** Dispositivos I2C que se miran como mucho al comprobar el acceso. */
    MAXIMO_BUSES: 64,
});
