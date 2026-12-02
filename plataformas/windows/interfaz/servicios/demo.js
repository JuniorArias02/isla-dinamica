// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Modo demostración (solo fuera de la app de Windows): simula lo que mandaría Windows
 * para revisar el diseño en un navegador y sacar capturas desde Ubuntu.
 *
 * Escenas: index.html#escena=<nombre>[&estilo=cristal|clasico]. Sin escena, la isla queda en reposo.
 *   reposo · musica · musica-temporizador · volumen · cargador · copiado · auriculares
 *   abierta-musica · abierta-calendario · abierta-temporizador · fin-temporizador · menu
 *   cargando · abierta-cargando (cambio de canción: esqueleto)
 *   whatsapp · whatsapp-varios · telegram · sistema · abierta-notificaciones
 *   clima-reposo · abierta-clima · abierta-clima-lluvia · abierta-clima-sin-ciudad
 */

import {simular} from './puente.js';
import {AJUSTES, guardarAjuste} from '../logica/ajustes.js';
import {CLIMA, MODOS_CLIMA, RECORDATORIOS} from '../logica/constantes.js';
import {armarEvento, nuevoIdEvento} from '../nucleo/dominio/eventos.js';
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
        current: {time: '2026-11-30T10:45', temperature_2m: temperatura, apparent_temperature: temperatura + 1, weather_code: codigos[0], is_day: 1},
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
    const boton = [...document.querySelectorAll('.isla-temporizador-atajos .isla-boton')]
        .find(elemento => elemento.textContent.startsWith(String(minutos)));
    boton?.click();
}

const ESCENAS = {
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
    'abierta-musica': () => {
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
            setTimeout(() => {
                const puntos = document.querySelectorAll('.isla-carrusel-punto');
                puntos[puntos.length - 2]?.click();
            }, ESPERA_ABRIR_MS);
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
    if (parametros.get('estilo'))
        guardarAjuste(AJUSTES.ESTILO_ISLA, parametros.get('estilo'));
    registrarInfo(`Demostración: escena "${escena}".`);
    document.body.classList.add('isla-demostracion');
    // Como si el complemento del navegador estuviera conectado (se ve el botón ↩).
    simular('respuestas-listas', true);
    (ESCENAS[escena] ?? ESCENAS.reposo)();
}
