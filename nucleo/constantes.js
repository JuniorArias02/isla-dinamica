// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Constantes del núcleo: estados, prioridades, tiempos, medidas y enumeraciones que usan el
 * núcleo y LAS DOS plataformas con el mismo valor. Lo que solo usa una plataforma va en su
 * propio constantes.js (que reexporta este).
 *
 * Regla: un tiempo, tamaño o umbral nunca es un número suelto en el código; vive aquí o en
 * el constantes.js de su plataforma.
 */

/** Prefijo de los mensajes de consola (sin tildes para que el grep del README funcione). */
export const PREFIJO_LOG = '[isla-dinamica]';

/**
 * Niveles del registro (ver registro.js y el contrato DestinoRegistro).
 * @enum {string}
 */
export const NIVELES_REGISTRO = Object.freeze({
    INFO: 'info',
    DEPURACION: 'depuracion',
    AVISO: 'aviso',
    ERROR: 'error',
});

/**
 * Estados visuales de la isla.
 * @enum {string}
 */
export const ESTADOS = Object.freeze({
    REPOSO: 'reposo',
    MULTIMEDIA: 'multimedia',
    ALERTA: 'alerta',
    EXPANDIDO: 'expandido',
});

/**
 * Actividades "en vivo" que pueden ocupar la cápsula (principal) o el círculo
 * (secundaria), como las Live Activities del iPhone. Las notificaciones NO son
 * actividades: son alertas temporales.
 * @enum {string}
 */
export const ACTIVIDADES = Object.freeze({
    /** La hora (estado base): siempre disponible en la cápsula. */
    HORA: 'hora',
    TEMPORIZADOR: 'temporizador',
    MUSICA: 'musica',
    /** Un audio de un chat sonando (nota de voz de WhatsApp): va aparte de la música. */
    AUDIO: 'audio',
    /** Solo en el círculo: una llamada que suena y cuyo aviso se ocultó (al tocarlo vuelve). */
    LLAMADA_ENTRANTE: 'llamada-entrante',
    /** Solo en el círculo: batería de los auriculares cuando no hay otra actividad. */
    AURICULARES: 'auriculares',
    /** Grabación de pantalla en curso: mientras dura, ocupa siempre la cápsula. */
    GRABACION: 'grabacion',
    /** Llamada o videollamada en curso (Meet, WhatsApp, Zoom...): manda sobre todo lo demás. */
    LLAMADA: 'llamada',
});

/**
 * Qué suena en el reproductor (servicio de música → interfaz).
 * @enum {string}
 */
export const TIPOS_PISTA = Object.freeze({
    /** Una canción o un vídeo: portada, título, artista, anterior / siguiente. */
    MUSICA: 'musica',
    /** Un audio de un chat (nota de voz de WhatsApp...): icono de la app y solo reproducir/pausa. */
    AUDIO: 'audio',
});

/** Orden por defecto si el usuario no eligió ninguna (la primera disponible va en la cápsula). */
export const ORDEN_ACTIVIDADES = Object.freeze([ACTIVIDADES.AUDIO, ACTIVIDADES.TEMPORIZADOR, ACTIVIDADES.MUSICA]);

/**
 * Orden al deslizar sobre la cápsula (derecha → izquierda avanza):
 * hora → música → temporizador. Solo cuentan las que estén activas (la hora siempre).
 */
export const VISTAS_COMPACTAS = Object.freeze([
    ACTIVIDADES.HORA, ACTIVIDADES.MUSICA, ACTIVIDADES.AUDIO, ACTIVIDADES.TEMPORIZADOR,
]);

/**
 * Tipos de alerta temporal que puede recibir el controlador.
 * @enum {string}
 */
export const TIPOS_ALERTA = Object.freeze({
    NOTIFICACION: 'notificacion',
    BLUETOOTH: 'bluetooth',
    /** Volumen / brillo (reemplaza el aviso flotante de GNOME). */
    INDICADOR: 'indicador',
    /** Cargador enchufado / desenchufado. */
    ENERGIA: 'energia',
    /** El temporizador de la isla llegó a cero. */
    TEMPORIZADOR: 'temporizador',
    /** Se copió algo al portapapeles. */
    PORTAPAPELES: 'portapapeles',
    /** Se activó o desactivó "No molestar" o el modo avión. */
    MODO: 'modo',
    /** Captura de pantalla hecha (con miniatura). */
    CAPTURA: 'captura',
    /** Terminó una grabación de pantalla (guardada o con error, según GNOME). */
    GRABACION: 'grabacion',
    /** Está sonando una llamada (WhatsApp, Meet, Telegram...). */
    LLAMADA: 'llamada',
    /** Aviso de un evento creado desde la isla. */
    RECORDATORIO: 'recordatorio',
});

/**
 * Prioridad de cada tipo de alerta (número mayor = más prioritaria).
 * La multimedia no es una alerta: es el estado base cuando hay reproducción.
 */
export const PRIORIDADES = Object.freeze({
    // Una llamada sonando va por delante de todo: hay que contestar ya.
    [TIPOS_ALERTA.LLAMADA]: 6,
    // Lo que el usuario acaba de hacer (subir volumen, copiar) va primero: es respuesta inmediata.
    [TIPOS_ALERTA.INDICADOR]: 5,
    [TIPOS_ALERTA.TEMPORIZADOR]: 4,
    [TIPOS_ALERTA.RECORDATORIO]: 4,
    [TIPOS_ALERTA.PORTAPAPELES]: 4,
    [TIPOS_ALERTA.MODO]: 4,
    [TIPOS_ALERTA.CAPTURA]: 4,
    [TIPOS_ALERTA.GRABACION]: 4,
    [TIPOS_ALERTA.NOTIFICACION]: 3,
    [TIPOS_ALERTA.BLUETOOTH]: 2,
    [TIPOS_ALERTA.ENERGIA]: 2,
});

// ───────────── Tiempos de alertas ─────────────

/**
 * Una llamada sonando se ve mientras su aviso exista (la app lo quita al contestar,
 * rechazar o colgar quien llama). Esto es solo el máximo, por si la app no lo quita.
 */
export const TIEMPO_ALERTA_LLAMADA_MS = 45000;

/**
 * Una llamada que suena con su aviso oculto queda en el círculo hasta que la app quita
 * el aviso. Esto es solo el máximo, por si la app no lo quita nunca.
 */
export const TIEMPO_MAXIMO_LLAMADA_SONANDO_MS = 90000;

// ───────────── Color de la portada ─────────────

/** Lado (px) al que se reduce la carátula para sacar su color: basta y es rapidísimo. */
export const LADO_MUESTRA_COLOR_PX = 24;

/**
 * Una "carátula" con al menos esta parte transparente es un logo (el del navegador, que lo
 * publica mientras no tiene la portada), no la portada de la canción: las portadas son opacas.
 */
export const PROPORCION_TRANSPARENTE_LOGO = 0.15;

/** Colores de carátula que se recuerdan (cada uno es solo un color). */
export const MAXIMO_COLORES_EN_CACHE = 24;

/** Cambio de color entre canciones: el color nuevo entra cruzándose con el anterior. */
export const DURACION_CAMBIO_COLOR_MS = 650;

/** Opacidad del tinte de la canción sobre el vidrio: arriba y abajo (degradado). */
export const OPACIDAD_TINTE_ARRIBA = 0.46;

export const OPACIDAD_TINTE_ABAJO = 0.20;

// ───────────── Indicadores y más tiempos de alertas ─────────────

/**
 * Tipos de indicador (volumen, brillo...). Vocabulario común de servicio e interfaz.
 * @enum {string}
 */
export const TIPOS_INDICADOR = Object.freeze({
    VOLUMEN: 'volumen',
    MICROFONO: 'microfono',
    BRILLO: 'brillo',
    TECLADO: 'teclado',
});

/** Tiempo en pantalla del indicador de volumen / brillo (se reinicia con cada pulsación). */
export const TIEMPO_ALERTA_INDICADOR_MS = 1500;

/** Tiempo en pantalla del aviso de cargador. */
export const TIEMPO_ALERTA_ENERGIA_MS = 3000;

/** Tiempo en pantalla de "Copiado". */
export const TIEMPO_ALERTA_PORTAPAPELES_MS = 1600;

/** Tiempo en pantalla de "Tiempo cumplido" (si no se descarta antes). */
export const TIEMPO_ALERTA_TEMPORIZADOR_MS = 20000;

/** Tiempo extra que sigue visible una alerta después de quitarle el puntero de encima. */
export const TIEMPO_EXTRA_ALERTA_TRAS_HOVER_MS = 1500;

/** Máximo de alertas en espera; las más antiguas se descartan (siguen en el historial de GNOME). */
export const MAXIMO_ALERTAS_EN_COLA = 5;

// ───────────── Notificaciones ─────────────

/** Notificaciones recientes que guarda la isla (página "Notificaciones", agrupadas por chat). */
export const MAXIMO_NOTIFICACIONES_RECIENTES = 20;

/**
 * Opciones del ajuste "Quitar las notificaciones después de" (minutos). 0 = nunca: solo salen
 * al abrir su app, al tocarlas o al borrarlas.
 */
export const CADUCIDADES_NOTIFICACIONES_MIN = Object.freeze([30, 60, 180, 720, 0]);

/** Mensajes de un chat que se muestran en la alerta agrupada. */
export const MENSAJES_EN_ALERTA = 3;

/** Mensajes del mismo chat dentro de esta ventana se agrupan ("3 mensajes nuevos"). */
export const VENTANA_AGRUPAR_MS = 2 * 60 * 1000;

// ───────────── Temporizador ─────────────

/**
 * Estados del temporizador de la isla. Vocabulario común de servicio e interfaz.
 * @enum {string}
 */
export const ESTADOS_TEMPORIZADOR = Object.freeze({
    INACTIVO: 'inactivo',
    CORRIENDO: 'corriendo',
    PAUSADO: 'pausado',
    TERMINADO: 'terminado',
});

/** Duraciones rápidas (minutos) que ofrece la página del temporizador. */
export const PRESETS_TEMPORIZADOR_MIN = Object.freeze([1, 5, 15, 30]);

// ───────────── Portapapeles ─────────────

/**
 * Tipos de contenido copiado (solo el tipo: el contenido nunca se lee).
 * @enum {string}
 */
export const TIPOS_COPIA = Object.freeze({
    TEXTO: 'texto',
    IMAGEN: 'imagen',
    ARCHIVOS: 'archivos',
    OTRO: 'otro',
});

/** Copias seguidas dentro de este margen cuentan como una sola (algunas apps avisan dos veces). */
export const MARGEN_REPETICION_PORTAPAPELES_MS = 400;

// ───────────── Interacción con el puntero ─────────────

// Asomarse a la vista de al lado: arrastrar la cápsula con el ratón presionado.
// La vista de al lado crece siguiendo al puntero y la actual se encoge hasta un
// círculo; el cambio solo se confirma al soltar.

/** Con el ajuste "Cambiar al instante": píxeles que hay que arrastrar la cápsula para cambiar de vista. */
export const UMBRAL_ARRASTRE_VISTA_PX = 28;

/** Píxeles de arrastre antes de empezar a asomarse (evita moverla con un clic tembloroso). */
export const UMBRAL_INICIO_ASOMO_PX = 4;

/** Píxeles de arrastre para asomarse del todo (progreso 1: la vista de al lado a tamaño completo). */
export const DISTANCIA_ASOMO_PX = 120;

/** Progreso a partir del cual, al soltar, se confirma el cambio de vista. */
export const UMBRAL_CONFIRMAR_ASOMO = 0.5;

/** Con un gesto rápido (lanzar) basta con este progreso para confirmar. */
export const PROGRESO_MINIMO_LANZAR_ASOMO = 0.12;

/** Más allá del final, la vista de al lado solo crece este extra (como una goma). */
export const EXCESO_MAXIMO_ASOMO = 0.12;

/** Pausa entre cambios de página o de canción al deslizar con el touchpad. */
export const BLOQUEO_DESLIZAR_MS = 450;

/** Píxeles que hay que arrastrar la isla hacia arriba para cerrarla (como en el móvil). */
export const UMBRAL_ARRASTRE_CERRAR_PX = 45;

/** Velocidad (px/ms) a partir de la cual un arrastre corto cuenta como "lanzar". */
export const VELOCIDAD_LANZAR = 0.5;

// ───────────── Animaciones ─────────────

/**
 * Resortes físicos (como los de iOS): `respuesta` = segundos que tarda en llegar
 * (más bajo = más rápido); `amortiguacion` entre 0 y 1 (más bajo = más rebote).
 */
/**
 * Un resorte se da por quieto cuando su vaivén baja de esta fracción del recorrido; y ninguna
 * animación con resorte dura más de DURACION_MAXIMA_RESORTE_MS (presentacion/resortes.js).
 */
export const AMPLITUD_ASENTADO_RESORTE = 0.002;
export const DURACION_MAXIMA_RESORTE_MS = 1800;

export const RESORTES = Object.freeze({
    /** Cápsula → isla grande: rebote notorio, como la Dynamic Island. */
    APERTURA_ANCHO: {respuesta: 0.46, amortiguacion: 0.66},
    APERTURA_ALTO: {respuesta: 0.52, amortiguacion: 0.70},
    /** Isla grande → cápsula: más firme, casi sin rebote. */
    CIERRE: {respuesta: 0.40, amortiguacion: 0.86},
    /** Golpecito al tocar o al "aterrizar" la isla en la cápsula. */
    REBOTE: {respuesta: 0.34, amortiguacion: 0.52},
    /** Cambios de tamaño de la cápsula del panel. */
    CAPSULA: {respuesta: 0.42, amortiguacion: 0.72},
    /** Cambio de actividad: la cápsula renace desde el círculo, con un rebote marcado. */
    FLORECER: {respuesta: 0.46, amortiguacion: 0.60},
});

// ───────────── Cambio de actividad en la cápsula (contraer → círculo → florecer) ─────────────

/** Fase 1: la cápsula se cierra hasta un círculo. */
export const DURACION_CONTRAER_CAPSULA_MS = 170;

/** Escala a la que se encoge el contenido que se va y desde la que nace el nuevo. */
export const ESCALA_SALIDA_CONTENIDO = 0.55;

export const ESCALA_ENTRADA_CONTENIDO = 0.7;

/** Retraso del contenido respecto a la forma al abrir (primero crece la forma). */
export const RETRASO_CONTENIDO_MS = 110;

/** Entrada del contenido (desenfoque → nítido, transparente → visible). */
export const DURACION_CONTENIDO_ENTRADA_MS = 300;

/** Salida del contenido al cerrar o cambiar (rápida, va antes que la forma). */
export const DURACION_CONTENIDO_SALIDA_MS = 140;

/** Llenado del anillo de batería. */
export const DURACION_ANILLO_MS = 800;

// ───────────── Dimensiones ─────────────

/** Radio de las esquinas de la isla abierta (debe coincidir con el CSS de cada plataforma). */
export const RADIO_TARJETA_PX = 36;

/** Ancho de la tarjeta cuando muestra una alerta. */
export const ANCHO_ALERTA_PX = 380;

/** Ancho de la isla para alertas compactas (volumen, brillo, copiado). */
export const ANCHO_ALERTA_COMPACTA_PX = 300;

/** Ancho de la tarjeta expandida. */
export const ANCHO_EXPANDIDO_PX = 420;

/** Margen mínimo entre la tarjeta y el borde de la pantalla. */
export const MARGEN_PANTALLA_PX = 8;

/** Intervalo de refresco de la barra de progreso (solo con la tarjeta abierta y sonando). */
export const INTERVALO_PROGRESO_MS = 1000;

/**
 * Al pasar de canción, los navegadores vacían los datos de la pista un momento
 * mientras cargan la siguiente. Durante este tiempo la isla muestra un esqueleto
 * en lugar de dar la música por terminada.
 */
export const TIEMPO_ESPERA_PISTA_MS = 6000;

/** Latido del esqueleto de carga: duración de cada media oscilación y opacidad mínima (0–255). */
export const DURACION_LATIDO_MS = 750;

export const OPACIDAD_LATIDO = 90;

// ───────────── Clima ─────────────

/**
 * Open-Meteo: gratis, sin cuenta ni clave. Solo se envían las coordenadas de la ciudad
 * elegida (nada del usuario). El clima no avisa cuando cambia: EXCEPCIÓN DOCUMENTADA a
 * "nada de sondeo", se pide cada INTERVALO_ACTUALIZACION_MS (y al volver internet o al
 * abrir la isla con datos viejos).
 */
export const CLIMA = Object.freeze({
    URL_PRONOSTICO: 'https://api.open-meteo.com/v1/forecast',
    /** Respaldo si Open-Meteo no responde: MET Norway (gratis, sin cuenta, todo el mundo). */
    URL_PRONOSTICO_RESPALDO: 'https://api.met.no/weatherapi/locationforecast/2.0/compact',
    /** MET Norway no da máxima ni mínima del día: se calculan con las próximas horas. */
    HORAS_MAXIMA_MINIMA_RESPALDO: 24,
    URL_BUSQUEDA: 'https://geocoding-api.open-meteo.com/v1/search',
    INTERVALO_ACTUALIZACION_MS: 30 * 60 * 1000,
    REINTENTO_TRAS_FALLO_MS: 5 * 60 * 1000,
    TIEMPO_MAXIMO_PETICION_MS: 15000,
    /** Columnas de la fila de horas, contando "Ahora". */
    HORAS_PRONOSTICO: 5,
    RESULTADOS_BUSQUEDA: 6,
    MINIMO_LETRAS_BUSQUEDA: 2,
    /** Pausa tras dejar de escribir antes de buscar la ciudad. */
    ESPERA_ESCRIBIR_MS: 350,
});

/** Dónde se ve el clima (ajuste "Mostrar clima"). */
export const MODOS_CLIMA = Object.freeze({
    APAGADO: 'apagado',
    /** Solo la página "Clima" de la isla abierta. */
    ABIERTA: 'abierta',
    /** Además, el icono y la temperatura junto a la hora en reposo. */
    REPOSO: 'reposo',
});

/** Unidades (los mismos nombres que usa Open-Meteo). */
export const UNIDADES_TEMPERATURA = Object.freeze({
    CELSIUS: 'celsius',
    FAHRENHEIT: 'fahrenheit',
});

/** Estados del servicio de clima. */
export const ESTADOS_CLIMA = Object.freeze({
    SIN_LUGAR: 'sin-lugar',
    CARGANDO: 'cargando',
    LISTO: 'listo',
    ERROR: 'error',
});

// ───────────── Eventos y recordatorios ─────────────

/**
 * Eventos creados desde la isla. En Ubuntu se guardan en el calendario de GNOME (el aviso
 * lo da GNOME); en Windows los guarda la isla y avisa ella misma con un temporizador de una
 * sola vez hasta el próximo aviso (sin sondeo).
 */
export const EVENTOS = Object.freeze({
    LARGO_MAXIMO_TITULO: 120,
    /** Duraciones que se ofrecen (minutos) y la elegida al empezar. */
    DURACIONES_MIN: Object.freeze([15, 30, 60, 120]),
    DURACION_PREDETERMINADA_MIN: 60,
    /** Hora propuesta para un día que no es hoy (hoy: la siguiente hora en punto). */
    HORA_PREDETERMINADA: 9,
    /** Eventos de todo el día: hora del aviso ("ese día a las 9:00"). */
    HORA_AVISO_TODO_EL_DIA: 9,
    /** Windows: un aviso perdido (PC apagado) solo se muestra si pasó hace menos de esto. */
    TOLERANCIA_AVISO_TARDIO_MS: 15 * 60 * 1000,
    /** Windows: los eventos que terminaron hace más de esto se borran solos. */
    DIAS_CONSERVAR_PASADOS: 30,
    MAXIMO_GUARDADOS: 500,
    /** Página Calendario: días hacia adelante y eventos que caben en la lista. */
    DIAS_PROXIMOS: 7,
    MAXIMO_EN_LISTA: 3,
});

/** Cuándo avisar (se guarda este nombre, no el texto). */
export const RECORDATORIOS = Object.freeze({
    NINGUNO: 'ninguno',
    A_LA_HORA: 'a-la-hora',
    MIN_5: '5-min',
    MIN_15: '15-min',
    MIN_30: '30-min',
    HORA_1: '1-hora',
    DIA_1: '1-dia',
    /** Solo eventos de todo el día. */
    MISMO_DIA: 'mismo-dia',
    DIA_ANTES: 'dia-antes',
});

/**
 * Responder desde la isla (experimental). La respuesta la escribe el complemento del
 * navegador (plataformas/navegador/) en la pestaña de WhatsApp Web; la isla le llega a
 * través de un "puente" (native messaging del navegador).
 */
export const RESPUESTAS = Object.freeze({
    /** Apps de las que se puede responder (ids de reconocedorApps). */
    APPS: Object.freeze(['whatsapp']),
    /** Nombre del puente para el navegador (native messaging). */
    NOMBRE_PUENTE: 'io.github.juniorarias02.isla_dinamica',
    /** Id fijo del complemento del navegador (sale de la "key" de su manifest.json). */
    ID_COMPLEMENTO: 'jenllpddogdnfdklokdondhlbpcioiep',
    LARGO_MAXIMO: 1000,
    /** Lo que puede tardar el navegador en abrir el chat y enviar. */
    TIEMPO_MAXIMO_MS: 25000,
    /** Un mensaje del puente más grande que esto se descarta (el navegador limita a 1 MB). */
    BYTES_MAXIMOS_MENSAJE: 1024 * 1024,
});
