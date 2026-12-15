// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Modo demostración (solo fuera de la app de Windows): simula lo que mandaría Windows
 * para revisar el diseño en un navegador y sacar capturas desde Ubuntu.
 *
 * Escenas: index.html#escena=<nombre>[&estilo=…][&tema=…][&forma=…]. Sin escena, la isla queda en reposo.
 *   reposo · musica · musica-temporizador · volumen · cargador · copiado · auriculares
 *   abierta-musica · abierta-musica-letra · abierta-calendario · abierta-temporizador · fin-temporizador · menu
 *   cargando · abierta-cargando (cambio de canción: esqueleto)
 *   whatsapp · whatsapp-varios · telegram · sistema · abierta-notificaciones
 *   clima-reposo · abierta-clima · abierta-clima-lluvia · abierta-clima-sin-ciudad
 */

import {simular, simularComando} from './puente.js';
import {AJUSTES, guardarAjuste} from '../logica/ajustes.js';
import {CLIMA, LETRAS, MODOS_CLIMA, RECORDATORIOS, TIEMPO_ALERTA_BLUETOOTH_MS} from '../logica/constantes.js';
import {armarEvento, nuevoIdEvento} from '../nucleo/dominio/eventos.js';
import {agregarCuentaRegresiva} from '../nucleo/dominio/cuentaRegresiva.js';
import {registrarInfo} from '../nucleo/registro.js';

const ESPERA_ABRIR_MS = 400;

/** Portada de prueba dibujada aquí (un degradado: no es ninguna carátula real). */
function portadaDePrueba() {
    const lado = 120;
    const lienzo = document.createElement('canvas');
    lienzo.width = lado;
    lienzo.height = lado;
    const contexto = lienzo.getContext('2d');
    const degradado = contexto.createLinearGradient(0, 0, lado, lado);
    degradado.addColorStop(0, '#ff5f6d');
    degradado.addColorStop(1, '#7b2ff7');
    contexto.fillStyle = degradado;
    contexto.fillRect(0, 0, lado, lado);
    contexto.fillStyle = 'rgba(255, 255, 255, 0.85)';
    contexto.beginPath();
    contexto.arc(lado * 0.5, lado * 0.5, lado * 0.22, 0, Math.PI * 2);
    contexto.fill();
    return lienzo.toDataURL('image/png');
}

/** Foto de contacto de prueba (un degradado con una silueta: no es ninguna persona real). */
function fotoDePrueba(color1, color2) {
    const lado = 96;
    const lienzo = document.createElement('canvas');
    lienzo.width = lado;
    lienzo.height = lado;
    const contexto = lienzo.getContext('2d');
    const degradado = contexto.createLinearGradient(0, 0, 0, lado);
    degradado.addColorStop(0, color1);
    degradado.addColorStop(1, color2);
    contexto.fillStyle = degradado;
    contexto.fillRect(0, 0, lado, lado);
    contexto.fillStyle = 'rgba(255, 255, 255, 0.85)';
    contexto.beginPath();
    contexto.arc(lado / 2, lado * 0.4, lado * 0.17, 0, Math.PI * 2);
    contexto.fill();
    contexto.beginPath();
    contexto.ellipse(lado / 2, lado * 0.95, lado * 0.32, lado * 0.27, 0, 0, Math.PI * 2);
    contexto.fill();
    return lienzo.toDataURL('image/png');
}

let siguienteIdDemo = 1;

/** Simula una notificación de Windows (como la manda nativo/src/servicios/notificaciones). */
function notificacion({idApp = '', nombreApp = '', textos, origen = null, imagen = null}) {
    simular('notificacion', {
        id: `demo-${siguienteIdDemo++}`, idApp, nombreApp, textos, origen, imagen, icono: null, botones: [], llegadaMs: Date.now(),
    });
}

/**
 * Respuesta de prueba de Open-Meteo (mismo formato): la demo no sale a internet.
 * @param {number[]} codigos - Código del tiempo de cada hora desde las 10:00.
 */
function pronosticoDePrueba(temperatura, codigos) {
    const horas = Array.from({length: 24}, (_, h) => `2026-11-30T${String(h).padStart(2, '0')}:00`);
    return {
        current: {time: '2026-11-30T10:45', temperature_2m: temperatura, apparent_temperature: temperatura + 1, weather_code: codigos[0], is_day: 1,
            relative_humidity_2m: 68, wind_speed_10m: 11, wind_direction_10m: 225},
        hourly: {
            time: horas,
            temperature_2m: horas.map((_, h) => temperatura + Math.round(Math.sin((h - 9) / 4) * 3)),
            weather_code: horas.map((_, h) => codigos[Math.max(0, Math.min(codigos.length - 1, h - 10))]),
            is_day: horas.map((_, h) => (h >= 6 && h < 18 ? 1 : 0)),
        },
        daily: {temperature_2m_max: [temperatura + 3], temperature_2m_min: [temperatura - 8]},
    };
}

/** Cambia `fetch` solo para las direcciones del clima, y elige ciudad y modo. */
function climaDePrueba(modo, respuesta, {conCiudad = true} = {}) {
    const fetchReal = globalThis.fetch.bind(globalThis);
    globalThis.fetch = async (url, opciones) => {
        if (!String(url).startsWith(CLIMA.URL_PRONOSTICO))
            return fetchReal(url, opciones);
        return new Response(JSON.stringify(respuesta), {status: 200, headers: {'Content-Type': 'application/json'}});
    };
    guardarAjuste(AJUSTES.CLIMA_LUGAR, conCiudad ? {nombre: 'Medellín', region: 'Antioquia', pais: 'Colombia', latitud: 6.2518, longitud: -75.5636} : null);
    guardarAjuste(AJUSTES.CLIMA_MODO, modo);
}

/** Enciende las letras y responde a LRCLIB con una letra inventada (la línea de 1:14 suena). */
function letrasDePrueba() {
    const fetchReal = globalThis.fetch.bind(globalThis);
    globalThis.fetch = async (url, opciones) => {
        if (!String(url).startsWith(LETRAS.URL_OBTENER))
            return fetchReal(url, opciones);
        const lineas = ['[01:05.00] Cruzo la ciudad con la ventana abierta', '[01:12.00] y la isla canta lo que suena',
            '[01:20.00] cada línea a su tiempo'];
        return new Response(JSON.stringify({syncedLyrics: lineas.join('\n'), instrumental: false}),
            {status: 200, headers: {'Content-Type': 'application/json'}});
    };
    guardarAjuste(AJUSTES.LETRAS_CANCIONES, true);
}

/** Abre la isla y va a la página del clima (la segunda). */
function abrirEnClima() {
    setTimeout(() => {
        tocarIsla();
        setTimeout(() => document.querySelectorAll('.isla-carrusel-punto')[1]?.click(), ESPERA_ABRIR_MS);
    }, ESPERA_ABRIR_MS);
}

const WHATSAPP = {idApp: '5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App', nombreApp: 'WhatsApp'};

function musica(reproduciendo = true) {
    simular('musica', {
        aplicacion: 'Spotify',
        titulo: 'Canción de prueba',
        artista: 'Artista de prueba',
        album: 'Álbum',
        portada: portadaDePrueba(),
        duracionMs: 213000,
        posicionMs: 74000,
        reproduciendo,
        puedeSiguiente: true,
        puedeAnterior: true,
        puedeAlternar: true,
        puedeBuscar: true,
        fuentes: [
            {id: 'Spotify.exe', nombre: 'Spotify', reproduciendo: reproduciendo, elegida: true},
            {id: 'MSEdge', nombre: 'Microsoft Edge', reproduciendo: false, elegida: false},
        ],
    });
}

/**
 * Eventos de ejemplo: hoy por la tarde, mañana todo el día y dentro de 3 días. Lo usa
 * también el script de capturas para la ventana "Nuevo evento".
 */
export function sembrarEventos() {
    const ahora = new Date();
    const dia = dias => new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + dias);
    const eventos = [
        {titulo: 'Cita con el médico', dia: dia(0), hora: Math.min(23, ahora.getHours() + 2), minuto: 30, duracionMin: 30, recordatorio: RECORDATORIOS.MIN_15},
        {titulo: 'Cumpleaños de Ana', dia: dia(1), todoElDia: true, recordatorio: RECORDATORIOS.MISMO_DIA},
        {titulo: 'Entrega del proyecto', dia: dia(3), hora: 10, minuto: 0, recordatorio: RECORDATORIOS.HORA_1},
    ].map(datos => ({id: nuevoIdEvento(), ...armarEvento(datos)}));
    guardarAjuste(AJUSTES.EVENTOS, eventos);
    // "Contar días" en la isla: la entrega del proyecto.
    guardarAjuste(AJUSTES.CUENTAS_REGRESIVAS, agregarCuentaRegresiva([], eventos[2], ahora));
}

/** Un evento que empieza en 15 minutos y cuyo aviso toca ya. */
function recordatorioDePrueba() {
    const ahora = new Date();
    const inicio = new Date(ahora.getTime() + 15 * 60 * 1000);
    const evento = {id: nuevoIdEvento(), ...armarEvento({
        titulo: 'Cita con el médico', dia: inicio, hora: inicio.getHours(), minuto: inicio.getMinutes(),
        recordatorio: RECORDATORIOS.MIN_15,
    })};
    guardarAjuste(AJUSTES.EVENTOS, [{...evento, avisoMs: ahora.getTime() - 1000}]);
}

/** Toca la isla como lo haría el usuario (solo para la demostración). */
function tocarIsla() {
    document.querySelector('.isla-forma')?.click();
}

function tocarTemporizador(minutos) {
    const boton = [...document.querySelectorAll('.isla-temporizador-preset')]
        .find(elemento => elemento.textContent.startsWith(String(minutos)));
    boton?.click();
}

/** Centro de control de prueba: Wi-Fi conectado, Bluetooth, volumen, brillo de dos pantallas y batería. */
function controlesDePrueba() {
    simularComando('controles_estado', () => ({
        wifi: {activo: true, red: 'Casa'},
        bluetooth: {activo: true},
        brillo: {pantallas: [
            {id: 'interna', nombre: 'Pantalla del portátil', nivel: 0.7},
            {id: '\\\\.\\DISPLAY2#0', nombre: 'DELL U2419H', nivel: 0.35},
        ]},
        volumen: {nivel: 0.45, silenciado: false},
        sistema: {bloquear: true, suspender: true, apagar: true},
    }));
    simularComando('controles_vigilar', ({lista, activa}) => {
        if (!activa)
            return null;
        setTimeout(() => {
            if (lista === 'redes') {
                simular('controles-redes', {bloqueado: false, redes: [
                    {nombre: 'Casa', senal: 92, segura: true, conectada: true, guardada: true},
                    {nombre: 'Vecinos 5G', senal: 64, segura: true, conectada: false, guardada: false},
                    {nombre: 'Cafetería', senal: 38, segura: false, conectada: false, guardada: true},
                    {nombre: 'Oficina', senal: 20, segura: true, conectada: false, guardada: false},
                ]});
            } else {
                simular('controles-dispositivos', [
                    {ruta: 'a', nombre: 'AirPods de Ana', conectado: true, emparejado: true},
                    {ruta: 'b', nombre: 'Teclado', conectado: false, emparejado: true},
                ]);
            }
        }, 100);
        return null;
    });
    simular('energia', {hayBateria: true, enchufado: true, porcentaje: 80, llena: false, minutosRestantes: 80});
}

/** Unos AirPods Pro 2 que se conectan y, un instante después, anuncian su batería. */
function airpodsDePrueba() {
    simular('audifonos', [{ruta: 'airpods', nombre: 'AirPods de Ana'}]);
    // Izquierdo 80 %, derecho 70 %, estuche 50 % cargando (ver nucleo/dominio/airpods.js).
    setTimeout(() => simular('airpods-anuncio', {bytes: [0x07, 0x19, 0x01, 0x14, 0x20, 0x00, 0x87, 0x45, 0x00]}), 400);
}

/** Contadores de Windows que avanzan como en un equipo con algo de uso (página Sistema). */
function sistemaDePrueba() {
    let vuelta = 0;
    simularComando('sistema_leer', () => {
        vuelta++;
        const GB = 1024 ** 3;
        return {
            cpu: {ocupado: vuelta * 34, total: vuelta * 100},
            memoria: {usadaBytes: 12.4 * GB, totalBytes: 15.9 * GB},
            disco: {usadoBytes: 290 * GB, totalBytes: 476 * GB},
            red: {recibidos: vuelta * 1_075_000, enviados: vuelta * 150_000},
            // Una torre: la zona de la placa da la cifra falsa de siempre; la gráfica, la de verdad.
            temperatura: {zonas: [27.85], graficas: [0, 54.6]},
        };
    });
}

/** Un .bmp de 24 bits (lo que da la parte nativa al copiar una imagen), en base64. */
function bmpDePrueba(ancho, alto) {
    const fila = Math.ceil(ancho * 3 / 4) * 4;
    const bytes = new Uint8Array(54 + fila * alto);
    const vista = new DataView(bytes.buffer);
    bytes.set([0x42, 0x4D]);
    vista.setUint32(2, bytes.length, true);
    vista.setUint32(10, 54, true);
    vista.setUint32(14, 40, true);
    vista.setInt32(18, ancho, true);
    vista.setInt32(22, alto, true);
    vista.setUint16(26, 1, true);
    vista.setUint16(28, 24, true);
    for (let y = 0; y < alto; y++) {
        for (let x = 0; x < ancho; x++) {
            const i = 54 + y * fila + x * 3;
            bytes.set([255, Math.round(120 + 100 * y / alto), Math.round(60 + 150 * x / ancho)], i);
        }
    }
    return btoa(String.fromCharCode(...bytes));
}

/** Bandeja de archivos: las rutas soltadas y lo que diría Windows de cada una. */
function bandejaDePrueba() {
    const iconos = {
        'Vacaciones.jpg': fotoDePrueba('#ffb347', '#ff5e62'),
        'Captura.png': fotoDePrueba('#4cd', '#26a'),
    };
    simularComando('bandeja_archivos_describir', ({rutas}) => rutas.map(ruta => {
        const nombre = ruta.split('\\').pop();
        return {ruta, nombre, carpeta: !nombre.includes('.'), icono: iconos[nombre] ?? null};
    }));
}

/** Historial del portapapeles: tres textos y una imagen, y la isla abierta en su página. */
function portapapelesDePrueba() {
    guardarAjuste(AJUSTES.HISTORIAL_PORTAPAPELES, true);
    const copias = [
        {tipo: 'texto', texto: 'https://github.com/JuniorArias02/isla-dinamica'},
        {tipo: 'texto', texto: 'Nos vemos a las cinco en la entrada del centro comercial, llevo lo que me pediste'},
        {tipo: 'imagen', bmp: bmpDePrueba(64, 40), huella: 'demo-1', ancho: 64, alto: 40},
        {tipo: 'texto', texto: 'npm run probar:todo'},
    ];
    let siguiente = 0;
    simularComando('portapapeles_leer', () => copias[siguiente++] ?? null);
    copias.forEach((_copia, i) => setTimeout(() => simular('portapapeles', {tipo: 'texto', aplicacion: null}), 100 + i * 500));
}

/** El derecho se queda sin batería y el estuche se cierra: los dos quedan en gris con su último nivel. */
function apagarDerechoDePrueba() {
    simular('airpods-anuncio', {bytes: [0x07, 0x19, 0x01, 0x14, 0x20, 0x00, 0x8F, 0x0F, 0x00]});
}

/** Abre la página Dispositivos después de que se va la alerta de conexión. */
const ABRIR_DISPOSITIVOS_MS = TIEMPO_ALERTA_BLUETOOTH_MS + 600;

function abrirDispositivos() {
    airpodsDePrueba();
    setTimeout(() => {
        tocarIsla();
        setTimeout(() => {
            document.querySelector('.isla-carrusel-punto[aria-label="controles"]')?.click();
        }, ESPERA_ABRIR_MS);
    }, ABRIR_DISPOSITIVOS_MS);
}

/** Los servicios empiezan a escuchar al arrancar: los eventos de prueba van un poco después. */
const ESPERA_SERVICIOS_MS = 400;
const EN_LINEA = {enLinea: true, propio: false, tipo: 'wifi', red: 'Casa', vpn: null};
const PORTATIL = {id: '0-1-1', nombre: 'Pantalla del portátil', integrada: true};

/** Las apps más usadas (página Apps), con el icono genérico. */
function appsDePrueba() {
    simularComando('apps_leer', () => ['Chrome', 'Spotify', 'Visual Studio Code', 'WhatsApp', 'Explorador de archivos', 'Word']
        .map((nombre, indice) => ({id: `app-${indice}`, nombre, icono: null})));
}

function abrirPagina(nombre) {
    tocarIsla();
    setTimeout(() => document.querySelector(`.isla-carrusel-punto[aria-label="${nombre}"]`)?.click(), ESPERA_ABRIR_MS);
}

const ESCENAS = {
    'usb': () => setTimeout(() => simular('usb', {
        tipo: 'conectada', id: 'E:\\', nombre: 'SANDISK', tamanoBytes: 64e9, libreBytes: 21e9,
    }), ESPERA_SERVICIOS_MS),
    'vpn': () => setTimeout(() => {
        simular('red', EN_LINEA);
        simular('red', {...EN_LINEA, vpn: 'Trabajo'});
    }, ESPERA_SERVICIOS_MS),
    'impresion': () => setTimeout(() => {
        simular('impresion', {id: 7, estado: 0x10, impresora: 'POS-80', paginas: 1, quitado: false});
    }, ESPERA_SERVICIOS_MS),
    'mayusculas': () => setTimeout(() => simular('mayusculas', {activas: true}), ESPERA_SERVICIOS_MS),
    'pantalla': () => {
        // La demostración arranca con los servicios ya leídos: primero, solo el portátil.
        simularComando('pantallas_leer', () => ({pantallas: [PORTATIL], modo: 'integrada', puedeCambiar: true}));
        simular('pantallas', null);
        setTimeout(() => {
            simularComando('pantallas_leer', () => ({
                pantallas: [PORTATIL, {id: '0-1-2', nombre: 'DELL U2419H', integrada: false}], modo: 'extender', puedeCambiar: true,
            }));
            simular('pantallas', null);
        }, ESPERA_SERVICIOS_MS);
    },
    'terminal': () => notificacion({
        idApp: 'Microsoft.WindowsTerminal_8wekyb3d8bbwe!App', nombreApp: 'Terminal', textos: ['Comando completado', 'npm run probar'],
    }),
    'abierta-apps': () => {
        appsDePrueba();
        abrirPagina('apps');
    },
    'abierta-controles-sonido': () => {
        controlesDePrueba();
        tocarIsla();
        setTimeout(() => {
            document.querySelector('.isla-carrusel-punto[aria-label="controles"]')?.click();
            document.querySelector('.isla-control-sonido-apps')?.click();
            simular('volumen-apps', [
                {id: 11, nombre: 'Spotify', icono: null, nivel: 0.8, silenciado: false},
                {id: 12, nombre: 'Google Chrome', icono: null, nivel: 0.45, silenciado: false},
                {id: 13, nombre: 'Discord', icono: null, nivel: 0.3, silenciado: true},
            ]);
        }, ESPERA_ABRIR_MS);
    },
    'airpods': () => airpodsDePrueba(),
    'abierta-dispositivos': () => abrirDispositivos(),
    'abierta-dispositivos-sin-derecho': () => {
        abrirDispositivos();
        setTimeout(apagarDerechoDePrueba, ABRIR_DISPOSITIVOS_MS + ESPERA_ABRIR_MS + 600);
    },
    'abierta-controles': () => {
        controlesDePrueba();
        tocarIsla();
        setTimeout(() => {
            document.querySelector('.isla-carrusel-punto[aria-label="controles"]')?.click();
        }, ESPERA_ABRIR_MS);
    },
    'abierta-controles-wifi': () => {
        controlesDePrueba();
        tocarIsla();
        setTimeout(() => {
            document.querySelector('.isla-carrusel-punto[aria-label="controles"]')?.click();
            document.querySelector('.isla-control-boton-etiqueta')?.click();
        }, ESPERA_ABRIR_MS);
    },
    'abierta-controles-bluetooth': () => {
        controlesDePrueba();
        tocarIsla();
        setTimeout(() => {
            document.querySelector('.isla-carrusel-punto[aria-label="controles"]')?.click();
            document.querySelectorAll('.isla-control-boton-etiqueta')[1]?.click();
        }, ESPERA_ABRIR_MS);
    },
    'abierta-sistema': () => {
        sistemaDePrueba();
        abrirPagina('sistema');
    },
    'reposo': () => {},
    'musica': () => musica(),
    'musica-temporizador': () => {
        musica();
        tocarIsla();
        setTimeout(() => {
            document.querySelectorAll('.isla-carrusel-punto')[2]?.click();
            tocarTemporizador(5);
            window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}));
        }, ESPERA_ABRIR_MS);
    },
    'volumen': () => simular('volumen', {nivel: 0.64, silenciado: false}),
    'cargador': () => {
        simular('energia', {hayBateria: true, enchufado: false, porcentaje: 76, llena: false, minutosRestantes: null});
        simular('energia', {hayBateria: true, enchufado: true, porcentaje: 76, llena: false, minutosRestantes: 48});
    },
    'copiado': () => simular('portapapeles', {tipo: 'texto', aplicacion: 'Chrome'}),
    'bandeja-soltar': () => {
        bandejaDePrueba();
        simular('tauri://drag-enter', {paths: ['C:\\Users\\Ana\\Fotos\\Vacaciones.jpg'], position: {x: 0, y: 0}});
    },
    'bandeja-guardado': () => {
        bandejaDePrueba();
        simular('tauri://drag-enter', {paths: ['C:\\Users\\Ana\\Fotos\\Vacaciones.jpg'], position: {x: 0, y: 0}});
        setTimeout(() => simular('tauri://drag-drop', {
            paths: ['C:\\Users\\Ana\\Fotos\\Vacaciones.jpg', 'C:\\Users\\Ana\\Fotos\\Captura.png'], position: {x: 0, y: 0},
        }), 600);
    },
    // Con el celular de KDE Connect al alcance: dos destinos, y el puntero sobre "Celular".
    'bandeja-celular': () => {
        bandejaDePrueba();
        guardarAjuste(AJUSTES.CELULAR, true);
        simularComando('telefono_celulares', () => ({instalado: true, celulares: [{id: 'demo', nombre: 'Pixel de Ana'}]}));
        simular('tauri://drag-enter', {paths: ['C:\\Users\\Ana\\Fotos\\Vacaciones.jpg'], position: {x: 0, y: 0}});
        setTimeout(() => simular('tauri://drag-over', {position: {x: 370, y: 60}}), 900);
    },
    // Se arrastra una foto sobre la isla (su copia sigue al puntero) y se suelta: vuela hasta "En la bandeja" (capturar con @ms).
    'bandeja-vuelo': () => {
        bandejaDePrueba();
        simular('tauri://drag-enter', {paths: ['C:\\Users\\Ana\\Fotos\\Vacaciones.jpg'], position: {x: 0, y: 0}});
        // El puntero entra y se mueve sobre la isla (la copia del archivo lo sigue, atraída).
        [[250, 130], [290, 110], [330, 95], [360, 85]].forEach(([x, y], vez) =>
            setTimeout(() => simular('tauri://drag-over', {position: {x, y}}), 300 + vez * 150));
        setTimeout(() => simular('tauri://drag-drop', {paths: ['C:\\Users\\Ana\\Fotos\\Vacaciones.jpg'], position: {x: 360, y: 85}}), 1400);
    },
    'descarga-circulo': () => {
        simular('descargas', {tipo: 'creado', nombre: 'Unconfirmed 4821.crdownload', carpeta: 'C:\\Users\\Ana\\Downloads'});
        simular('descargas', {tipo: 'renombrado', nombre: 'Unconfirmed 4821.crdownload', nuevo: 'Vacaciones.jpg.crdownload',
            carpeta: 'C:\\Users\\Ana\\Downloads'});
    },
    'descarga-lista': () => {
        bandejaDePrueba();
        simular('descargas', {tipo: 'creado', nombre: 'Vacaciones.jpg.crdownload', carpeta: 'C:\\Users\\Ana\\Downloads'});
        setTimeout(() => simular('descargas', {tipo: 'renombrado', nombre: 'Vacaciones.jpg.crdownload', nuevo: 'Vacaciones.jpg',
            carpeta: 'C:\\Users\\Ana\\Downloads'}), 800);
    },
    'abierta-notas': () => {
        guardarAjuste(AJUSTES.NOTAS, ['Llamar a Ana a las 5', 'Comprar pan', 'Contraseña del wifi en la nevera, junto a la lista de la compra']);
        setTimeout(() => {
            tocarIsla();
            setTimeout(() => document.querySelector('.isla-carrusel-punto[aria-label="notas"]')?.click(), ESPERA_ABRIR_MS);
        }, 300);
    },
    'abierta-bandeja': () => {
        bandejaDePrueba();
        const soltar = (rutas, retraso) => setTimeout(() => simular('tauri://drag-drop', {paths: rutas, position: {x: 0, y: 0}}), retraso);
        soltar(['C:\\Users\\Ana\\Documentos\\Informe final.pdf'], 100);
        soltar(['C:\\Users\\Ana\\Fotos\\Vacaciones.jpg', 'C:\\Users\\Ana\\Fotos\\Captura.png'], 300);
        soltar(['C:\\Users\\Ana\\Proyectos'], 500);
        // Una descarga en curso que crece (sale arriba, con lo bajado y la velocidad).
        const carpeta = 'C:\\Users\\Ana\\Downloads';
        simular('descargas', {tipo: 'creado', nombre: 'Instalador.exe.crdownload', carpeta});
        [4_200_000, 9_100_000, 13_400_000].forEach((tamano, vez) => setTimeout(() =>
            simular('descargas', {tipo: 'cambiado', nombre: 'Instalador.exe.crdownload', tamano, carpeta}), 200 + vez * 1100));
        setTimeout(() => {
            tocarIsla();
            setTimeout(() => document.querySelectorAll('.isla-carrusel-punto')[1]?.click(), ESPERA_ABRIR_MS);
        }, 3200);
    },
    'abierta-portapapeles': () => {
        portapapelesDePrueba();
        setTimeout(() => {
            tocarIsla();
            setTimeout(() => document.querySelectorAll('.isla-carrusel-punto')[1]?.click(), ESPERA_ABRIR_MS);
        }, 2000);
    },
    'abierta-musica': () => {
        musica();
        setTimeout(tocarIsla, ESPERA_ABRIR_MS);
    },
    'abierta-musica-letra': () => {
        letrasDePrueba();
        musica();
        setTimeout(tocarIsla, ESPERA_ABRIR_MS);
    },
    'abierta-calendario': () => tocarIsla(),
    'whatsapp': () => notificacion({...WHATSAPP, textos: ['Laura', '¿Ya viste la isla en Windows? Quedó igualita 😮'], imagen: fotoDePrueba('#f6a', '#a3f')}),
    'whatsapp-varios': () => {
        const foto = fotoDePrueba('#4cd', '#26a');
        ['Oye', '¿Vas a venir hoy?', 'Te espero a las 5 🙌'].forEach((texto, i) => {
            setTimeout(() => notificacion({...WHATSAPP, textos: ['Carlos', texto], imagen: foto}), i * 150);
        });
    },
    'telegram': () => notificacion({idApp: 'TelegramMessengerLLP.TelegramDesktop_t4vj0pshhgkwm!Telegram.TelegramDesktop.Store', nombreApp: 'Telegram', textos: ['Grupo de la U', 'Ana: mañana no hay clase']}),
    'sistema': () => notificacion({idApp: 'Windows.SystemToast.SecurityAndMaintenance', nombreApp: 'Seguridad de Windows', textos: ['Análisis completado', 'No se encontraron amenazas.']}),
    'abierta-notificaciones': () => {
        notificacion({...WHATSAPP, textos: ['Laura', 'Nos vemos mañana'], imagen: fotoDePrueba('#f6a', '#a3f')});
        notificacion({...WHATSAPP, textos: ['Carlos', 'Oye'], imagen: fotoDePrueba('#4cd', '#26a')});
        notificacion({...WHATSAPP, textos: ['Carlos', '¿Vas a venir hoy?'], imagen: fotoDePrueba('#4cd', '#26a')});
        notificacion({idApp: 'Chrome', nombreApp: 'Chrome', textos: ['Grupo de la U', 'Ana: mañana no hay clase'], origen: 'web.telegram.org'});
        // Tocar un aviso abre la app: se espera a que terminen los avisos para abrir la isla.
        const espera = setInterval(() => {
            if (document.querySelector('.isla-forma .isla-alerta'))
                return;
            clearInterval(espera);
            tocarIsla();
            setTimeout(() => document.querySelector('.isla-carrusel-punto[aria-label="notificaciones"]')?.click(), ESPERA_ABRIR_MS);
        }, ESPERA_ABRIR_MS);
    },
    // Cambio de canción: Windows vacía los datos un momento.
    'cargando': () => {
        musica();
        setTimeout(() => simular('musica', null), ESPERA_ABRIR_MS);
    },
    'abierta-cargando': () => {
        musica();
        setTimeout(tocarIsla, ESPERA_ABRIR_MS);
        setTimeout(() => simular('musica', null), ESPERA_ABRIR_MS * 3);
    },
    'abierta-temporizador-elegir': () => {
        tocarIsla();
        setTimeout(() => document.querySelectorAll('.isla-carrusel-punto')[1]?.click(), ESPERA_ABRIR_MS);
    },
    'abierta-enfoque': () => {
        tocarIsla();
        setTimeout(() => {
            document.querySelectorAll('.isla-carrusel-punto')[1]?.click();
            document.querySelectorAll('.isla-temporizador-pestana')[1]?.click();
        }, ESPERA_ABRIR_MS);
    },
    'abierta-enfoque-corriendo': () => {
        tocarIsla();
        setTimeout(() => {
            document.querySelectorAll('.isla-carrusel-punto')[1]?.click();
            document.querySelector('.isla-temporizador-iniciar.isla-enfoque')?.click();
        }, ESPERA_ABRIR_MS);
    },
    'abierta-temporizador': () => {
        tocarIsla();
        setTimeout(() => {
            document.querySelectorAll('.isla-carrusel-punto')[1]?.click();
            tocarTemporizador(15);
        }, ESPERA_ABRIR_MS);
    },
    'clima-reposo': () => climaDePrueba(MODOS_CLIMA.REPOSO, pronosticoDePrueba(24, [1, 1, 2, 2, 61, 3])),
    'abierta-clima': () => {
        climaDePrueba(MODOS_CLIMA.ABIERTA, pronosticoDePrueba(24, [0, 1, 2, 80, 61, 3]));
        abrirEnClima();
    },
    'abierta-clima-lluvia': () => {
        climaDePrueba(MODOS_CLIMA.REPOSO, pronosticoDePrueba(17, [63, 63, 95, 61, 3, 45]));
        abrirEnClima();
    },
    'abierta-clima-sin-ciudad': () => {
        climaDePrueba(MODOS_CLIMA.ABIERTA, null, {conCiudad: false});
        abrirEnClima();
    },
    'abierta-calendario-eventos': () => {
        sembrarEventos();
        tocarIsla();
    },
    'recordatorio': () => recordatorioDePrueba(),
    'menu': () => {
        document.querySelector('.isla-zona')?.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, clientX: 320, clientY: 20}));
    },
};

export function iniciarDemostracion() {
    const parametros = new URLSearchParams(location.hash.slice(1));
    const escena = parametros.get('escena') ?? 'reposo';
    for (const [parametro, clave] of [['estilo', AJUSTES.ESTILO_ISLA], ['tema', AJUSTES.TEMA_ISLA], ['forma', AJUSTES.FORMA_ISLA]]) {
        if (parametros.get(parametro))
            guardarAjuste(clave, parametros.get(parametro));
    }
    registrarInfo(`Demostración: escena "${escena}".`);
    document.body.classList.add('isla-demostracion');
    // Como si el complemento del navegador estuviera conectado (se ve el botón ↩).
    simular('respuestas-listas', true);
    (ESCENAS[escena] ?? ESCENAS.reposo)();
}
