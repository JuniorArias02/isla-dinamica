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
    /** Solo en el círculo: una descarga del navegador en curso (si no hay otra actividad). */
    DESCARGA: 'descarga',
    /** Solo en el círculo del celular (KDE Connect), que va aparte del círculo de siempre. */
    TELEFONO: 'telefono',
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
    /** Bandeja de archivos: "suéltalo aquí" mientras se arrastra y "guardado" al soltar. */
    BANDEJA: 'bandeja',
    /** El celular de KDE Connect: se conectó, le queda poca batería o se le envió un archivo. */
    TELEFONO: 'telefono',
    /** La terminal terminó un comando (su aviso "Comando completado"). */
    TERMINAL: 'terminal',
    /** Se conectó una memoria USB (o ya se puede sacar). */
    USB: 'usb',
    /** Se cayó internet o volvió; se conectó o desconectó la VPN. */
    RED: 'red',
    /** La impresora: imprimiendo, lista, cancelada o con un problema. */
    IMPRESION: 'impresion',
    /** Se conectó un monitor o un proyector (con Extender / Duplicar). */
    PANTALLA: 'pantalla',
    /** Va a llover pronto (con el clima encendido). */
    LLUVIA: 'lluvia',
    /** Llevas 20 minutos frente a la pantalla: mira algo lejos. */
    DESCANSO: 'descanso',
});

/**
 * Prioridad de cada tipo de alerta (número mayor = más prioritaria).
 * La multimedia no es una alerta: es el estado base cuando hay reproducción.
 */
export const PRIORIDADES = Object.freeze({
    // Arrastrar archivos a la isla: el usuario la está usando en ese mismo instante.
    [TIPOS_ALERTA.BANDEJA]: 7,
    // Una llamada sonando va por delante de todo lo demás: hay que contestar ya.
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
    [TIPOS_ALERTA.TERMINAL]: 3,
    // La memoria recién conectada: el usuario la acaba de enchufar.
    [TIPOS_ALERTA.USB]: 4,
    [TIPOS_ALERTA.PANTALLA]: 4,
    [TIPOS_ALERTA.IMPRESION]: 3,
    [TIPOS_ALERTA.RED]: 2,
    [TIPOS_ALERTA.LLUVIA]: 2,
    // Puede esperar a que pase cualquier otro aviso.
    [TIPOS_ALERTA.DESCANSO]: 1,
    [TIPOS_ALERTA.BLUETOOTH]: 2,
    [TIPOS_ALERTA.TELEFONO]: 2,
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

/**
 * Una pieza de los AirPods que no contesta (apagada, sin batería o lejos) se queda con su último
 * nivel, apagada a esta opacidad. El cambio dura DURACION_CAMBIO_PIEZA_MS.
 */
export const OPACIDAD_PIEZA_DESCONECTADA = 0.38;
export const DURACION_CAMBIO_PIEZA_MS = 320;

/** Opacidad del tinte de la canción sobre el vidrio: arriba y abajo (degradado). */
export const OPACIDAD_TINTE_ARRIBA = 0.46;

export const OPACIDAD_TINTE_ABAJO = 0.20;

/**
 * Estilo Sólido: el color de la canción es un lavado suave sobre el material oscuro (no un
 * vidrio teñido), más presente arriba y casi nada abajo.
 */
export const OPACIDAD_TINTE_SOLIDO_ARRIBA = 0.30;
export const OPACIDAD_TINTE_SOLIDO_ABAJO = 0.05;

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

/** Tiempo en pantalla de una alerta Bluetooth (audífonos conectados o desconectados). */
export const TIEMPO_ALERTA_BLUETOOTH_MS = 3500;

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

/** Fases del modo enfoque (pomodoro) del temporizador. null = temporizador normal. */
export const FASES_ENFOQUE = Object.freeze({
    ENFOQUE: 'enfoque',
    DESCANSO: 'descanso',
});

/** Modo enfoque: 25 min de trabajo y 5 de descanso; cada 4 rondas, 15 de descanso. */
export const ENFOQUE = Object.freeze({
    ENFOQUE_MS: 25 * 60 * 1000,
    DESCANSO_MS: 5 * 60 * 1000,
    DESCANSO_LARGO_MS: 15 * 60 * 1000,
    RONDAS_HASTA_DESCANSO_LARGO: 4,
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

/** Bandeja de archivos (ajuste "Bandeja de archivos"): lo que se arrastra a la isla. */
export const BANDEJA = Object.freeze({
    /** Grupos que se guardan (cada vez que sueltas es un grupo): con uno más, se va el más viejo. */
    MAXIMO: 10,
    /** Archivos por grupo: si sueltas más, se guardan estos. */
    MAXIMO_ARCHIVOS: 50,
    /** Cada grupo se quita solo a la hora (los archivos no se tocan: solo se guarda dónde están). */
    DURACION_MS: 60 * 60 * 1000,
    /** "Guardado en la bandeja" tras soltar. */
    TIEMPO_ALERTA_GUARDADO_MS: 2200,
    /** "Suéltalo aquí" se quita solo si el sistema nunca avisa del final del arrastre. */
    TIEMPO_MAXIMO_SOLTAR_MS: 60000,
    /** Letras del nombre del archivo de un texto copiado (sus primeras palabras). */
    LARGO_NOMBRE_TEXTO: 40,
});

/** Fases de la alerta de la bandeja (datos.fase). */
export const FASES_BANDEJA = Object.freeze({
    /** Hay archivos encima de la isla: crece para recibirlos. */
    SOLTAR: 'soltar',
    /** Se soltaron: los "traga" y dice qué guardó. */
    GUARDADO: 'guardado',
    /** Terminó una descarga del navegador (y, si la bandeja está encendida, va a ella). */
    DESCARGADO: 'descargado',
    /** Se soltaron sobre "Celular": van al celular de KDE Connect (no a la bandeja). Solo GNOME. */
    ENVIADO: 'enviado',
});

/** Descargas del navegador (nucleo/dominio/descargas.js). */
export const DESCARGAS = Object.freeze({
    /**
     * Archivos a medio bajar: Chrome, Edge, Brave y Vivaldi (.crdownload), Firefox (.part),
     * Opera (.opdownload), Safari y otros (.download) y el Edge antiguo (.partial).
     */
    EXTENSIONES_TEMPORALES: Object.freeze(['crdownload', 'part', 'opdownload', 'download', 'partial']),
    /** Una descarga sin cambios en este tiempo (en pausa o abandonada) deja de mostrarse. */
    SIN_CAMBIOS_MS: 5 * 60 * 1000,
    /** "Descarga lista". */
    TIEMPO_ALERTA_MS: 4000,
    /** Descargas en curso que se ven a la vez en la página Bandeja. */
    VISIBLES: 3,
    /** La velocidad se mide entre tamaños separados al menos esto. */
    MUESTRA_VELOCIDAD_MS: 1000,
    /** Cuánto pesa la medida nueva al suavizar la velocidad (0–1; más alto, más nerviosa). */
    SUAVIZADO_VELOCIDAD: 0.4,
});

/** El celular vinculado con KDE Connect (nucleo/dominio/telefono.js). */
export const TELEFONO = Object.freeze({
    /** Tipos de dispositivo de KDE Connect que cuentan como celular. */
    TIPOS: Object.freeze(['phone', 'smartphone']),
    /** Barras de cobertura como mucho. */
    BARRAS: 4,
    /** Cómo se llama cada tipo de red del celular, en corto. */
    REDES: Object.freeze({
        GSM: '2G', GPRS: '2G', EDGE: '2G', CDMA: '2G', IDEN: '2G',
        UMTS: '3G', HSPA: '3G', HSDPA: '3G', HSUPA: '3G', 'HSPA+': '3G', CDMA2000: '3G', EVDO: '3G',
        LTE: '4G', '4G': '4G', NR: '5G', '5G': '5G',
    }),
    /** Al bajar de cada uno de estos porcentajes (sin cargar) sale un aviso. De mayor a menor. */
    AVISOS_BATERIA: Object.freeze([20, 10]),
    /** Si vuelve antes de esto, no se avisa "Conectado" otra vez (el Wi-Fi del celular duerme a ratos). */
    OLVIDAR_MS: 2 * 60 * 1000,
    /** Las conversaciones de SMS que se ven en la página Celular. */
    CONVERSACIONES_VISIBLES: 3,
    /** Letras del último mensaje que se ven en la lista. */
    LARGO_VISTA_PREVIA: 80,
    /** Cifras finales de un número con las que se busca el contacto (sin el prefijo del país). */
    CIFRAS_COMPARADAS: 9,
    /** Un número más corto que esto (un código de servicio) no se busca en los contactos. */
    CIFRAS_MINIMAS: 6,
});

/** Lo que dura en pantalla el aviso del celular (conectado o batería baja). */
export const TIEMPO_ALERTA_TELEFONO_MS = 3500;

/**
 * Modos del sistema que la isla anuncia al cambiar.
 * @enum {string}
 */
export const MODOS = Object.freeze({
    NO_MOLESTAR: 'no-molestar',
    AVION: 'avion',
    /** Bloq Mayús (el teclado, no un modo del sistema: se avisa igual, en pequeño). */
    MAYUSCULAS: 'mayusculas',
});

/** Tiempo en pantalla del aviso de "No molestar", modo avión o Bloq Mayús. */
export const TIEMPO_ALERTA_MODO_MS = 2200;

/** Lo que dura en pantalla "Terminó" (la terminal acabó un comando): da tiempo a volver la vista. */
export const TIEMPO_ALERTA_TERMINAL_MS = 5000;

/** Lo que dura "USB conectada": da tiempo a tocar "Expulsar". */
export const TIEMPO_ALERTA_USB_MS = 6000;

/** Lo que dura "Pantalla conectada": da tiempo a elegir Extender o Duplicar. */
export const TIEMPO_ALERTA_PANTALLA_MS = 8000;

/** Lo que dura "Va a llover". */
export const TIEMPO_ALERTA_LLUVIA_MS = 6000;

/** Lo que dura "Descansa la vista": los 20 segundos de mirar lejos. */
export const TIEMPO_ALERTA_DESCANSO_MS = 20000;

/** Descanso de la vista (regla 20-20-20): cada 20 min de uso, mirar lejos 20 s. */
export const DESCANSO_VISTA = Object.freeze({
    CADA_MS: 20 * 60 * 1000,
    /** Sin tocar el teclado ni el ratón este tiempo, cuenta como descanso: se empieza de nuevo. */
    INACTIVO_MS: 5 * 60 * 1000,
});

/** Lo que duran "Sin internet", "Conectado" y los de la VPN. */
export const TIEMPO_ALERTA_RED_MS = 3500;

/** Lo que dura cada aviso de la impresora ("Imprimiendo…", "Listo"…). */
export const TIEMPO_ALERTA_IMPRESION_MS = 5000;

/**
 * "Sin internet" espera esto antes de salir: al cambiar de red, la conexión se va un momento y
 * vuelve sola. Si vuelve antes, no se avisa nada.
 */
export const ESPERA_SIN_INTERNET_MS = 8000;

/** Trabajos de impresión acabados que se recuerdan (CUPS avisa el final dos veces: se dice una). */
export const MAXIMO_TRABAJOS_RECORDADOS = 20;

/** Historial del portapapeles (ajuste "Historial del portapapeles", apagado por defecto). */
/** Notas rápidas (nucleo/dominio/notas.js): se guardan en los ajustes, en el equipo. */
export const NOTAS = Object.freeze({
    /** Notas que se guardan: con una más, se va la más vieja. */
    MAXIMO: 10,
    /** Letras por nota. */
    LARGO_MAXIMO: 200,
});

export const PORTAPAPELES = Object.freeze({
    /** Copias que se guardan: con una más, se va la más vieja. */
    MAXIMO: 10,
    /** Las imágenes se borran solas a los 30 minutos (pesan y suelen ser de un momento). */
    DURACION_IMAGEN_MS: 30 * 60 * 1000,
    /** Un texto más largo no se guarda (letras). */
    LARGO_MAXIMO_TEXTO: 100000,
    /** Una imagen más pesada no se guarda (bytes). */
    PESO_MAXIMO_IMAGEN: 25 * 1024 * 1024,
    /** Letras que se ven de cada texto en la lista. */
    LARGO_VISTA_PREVIA: 160,
});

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

/** Cuánto hay que mover el puntero sobre una fila de la bandeja para sacarla arrastrando (Windows). */
export const UMBRAL_SACAR_BANDEJA_PX = 6;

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
    /** Un archivo soltado vuela hasta la isla: rápido, con un pequeño rebote al llegar. */
    VUELO: {respuesta: 0.48, amortiguacion: 0.80},
});

/**
 * Estilos de movimiento (ajuste "Movimiento"): cada uno transforma los resortes de RESORTES
 * con `ajustarResorte()` (presentacion/resortes.js). "equilibrado" los deja como están.
 * @enum {string}
 */
export const MOVIMIENTOS = Object.freeze({
    /** Sin rebote: llega y frena suave. */
    SUAVE: 'suave',
    /** Rebote moderado, como la Dynamic Island. */
    EQUILIBRADO: 'equilibrado',
    /** Más elástico: se pasa más y tarda un poco más en asentarse. */
    REBOTE: 'rebote',
    /** Rápido y firme, casi sin rebote. */
    RAPIDO: 'rapido',
});

/**
 * Cómo cambia cada estilo de movimiento un resorte:
 *   respuesta    × factorRespuesta (más bajo = más rápido)
 *   amortiguacion × factorAmortiguacion, y nunca menos que amortiguacionMinima.
 */
export const AJUSTE_MOVIMIENTOS = Object.freeze({
    [MOVIMIENTOS.SUAVE]: Object.freeze({factorRespuesta: 1.08, factorAmortiguacion: 1, amortiguacionMinima: 0.92}),
    [MOVIMIENTOS.EQUILIBRADO]: Object.freeze({factorRespuesta: 1, factorAmortiguacion: 1, amortiguacionMinima: 0}),
    [MOVIMIENTOS.REBOTE]: Object.freeze({factorRespuesta: 1.12, factorAmortiguacion: 0.74, amortiguacionMinima: 0}),
    [MOVIMIENTOS.RAPIDO]: Object.freeze({factorRespuesta: 0.72, factorAmortiguacion: 1.1, amortiguacionMinima: 0.78}),
});

/** Velocidad de las animaciones con resorte (ajuste, en %): 100 = normal. */
export const VELOCIDAD_MOVIMIENTO = Object.freeze({MINIMA: 50, NORMAL: 100, MAXIMA: 200});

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

/** Una vuelta del aro de una descarga sin porcentaje (gira mientras baja). */
export const DURACION_GIRO_MS = 1100;
/** Cuánto del aro se ve mientras gira (0–1). */
export const ARCO_GIRO = 0.28;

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
    /**
     * Por debajo de esta lluvia (mm por hora), una "llovizna" o "lluvia ligera" del pronóstico
     * se muestra como parcialmente nublado: los modelos marcan llovizna con 0,03 mm aunque
     * haga sol (pasa mucho en el trópico).
     */
    LLUVIA_MINIMA_MM_HORA: 0.2,
    /** "Va a llover" solo con lluvia de verdad (mm por hora): la llovizna del modelo no cuenta. */
    LLUVIA_AVISO_MM_HORA: 0.5,
    /** "Va a llover" mira la próxima hora, en tramos de 15 minutos (los que da Open-Meteo). */
    AVISO_LLUVIA_ANTES_MIN: 60,
    MINUTOS_POR_TRAMO: 15,
    TRAMOS_PRONOSTICO: 8,
    /** Tras avisar "Va a llover", no se repite en este tiempo (el clima se pide cada 30 min). */
    AVISO_LLUVIA_REPETIR_MS: 2 * 60 * 60 * 1000,
    /** Columnas de la fila de horas, contando "Ahora". */
    HORAS_PRONOSTICO: 5,
    RESULTADOS_BUSQUEDA: 6,
    MINIMO_LETRAS_BUSQUEDA: 2,
    /** Pausa tras dejar de escribir antes de buscar la ciudad. */
    ESPERA_ESCRIBIR_MS: 350,
});

/** Letras de las canciones (LRCLIB: gratis, sin cuenta). Apagadas por defecto. */
export const LETRAS = Object.freeze({
    URL_OBTENER: 'https://lrclib.net/api/get',
    URL_BUSCAR: 'https://lrclib.net/api/search',
    TIEMPO_MAXIMO_PETICION_MS: 10000,
    /** Canciones recordadas (solo en memoria; se olvidan al cerrar sesión). */
    MAXIMO_EN_MEMORIA: 30,
    /** Diferencia de duración aceptada al buscar sin álbum (s). */
    TOLERANCIA_DURACION_S: 4,
});

/**
 * Monitor del sistema. Excepción a "nada de sondeo" (documentada en CONTRIBUIR.md): lee
 * /proc cada INTERVALO_MS, pero solo mientras su página está a la vista.
 */
export const MONITOR_SISTEMA = Object.freeze({
    INTERVALO_MS: 2000,
    /** La segunda lectura llega antes: el uso del procesador y la red necesitan dos. */
    PRIMER_INTERVALO_MS: 500,
    /** Con este porcentaje o más, la barra se pone naranja; con el siguiente, roja. */
    UMBRAL_ALTO: 70,
    UMBRAL_CRITICO: 90,
    /** La barra de la temperatura se llena a esta cifra (°C). */
    TEMPERATURA_BARRA_LLENA_C: 100,
    /** Desde aquí la barra de la temperatura va naranja; desde la siguiente, roja (°C). */
    TEMPERATURA_ALTA_C: 80,
    TEMPERATURA_CRITICA_C: 95,
    /**
     * Las zonas térmicas de la placa (ACPI) por debajo de esto no se creen: en muchas torres
     * dan siempre la misma cifra falsa (27,8 °C, 16,8 °C…).
     */
    TEMPERATURA_MINIMA_PLACA_C: 30,
    /** Por encima de esto la lectura está rota (°C). */
    TEMPERATURA_MAXIMA_C: 125,
});

/** Estilos de la barra de la canción (ajuste "Barra de la canción"). */
export const ESTILOS_BARRA_MUSICA = Object.freeze({
    FINA: 'fina',
    GRUESA: 'gruesa',
    PERILLA: 'perilla',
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
/** Página Apps: las apps más usadas que se muestran y cuántas van por fila. */
export const APPS_FAVORITAS = Object.freeze({
    MAXIMO: 8,
    COLUMNAS: 4,
});

/** Cuentas regresivas de la página Calendario ("Faltan 12 días"). */
export const CUENTA_REGRESIVA = Object.freeze({
    /** Cuántas se recuerdan (se ve la más cercana). */
    MAXIMO: 5,
});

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
