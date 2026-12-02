// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas de las notificaciones de Windows: lo que manda la parte nativa → los datos que usa
 * la isla. (Contar y agrupar por chat es del núcleo: pruebas/nucleo/conversaciones.prueba.js.)
 */

import {ejecutar, prueba, igual, verdadero} from '../utilidades.js';
import {normalizarNotificacion} from '../../interfaz/logica/notificaciones.js';

const base = {id: 'b-1', idApp: '', nombreApp: '', textos: [], origen: null, imagen: null, icono: null, botones: [], llegadaMs: 1000};

ejecutar('Notificaciones', async () => {
    await prueba('WhatsApp de escritorio (Tienda): se reconoce por su identificador', () => {
        const datos = normalizarNotificacion({...base, idApp: '5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App', nombreApp: 'WhatsApp', textos: ['Juan', 'Hola']});
        igual(datos.aplicacion, {id: 'whatsapp', nombre: 'WhatsApp', esChat: true});
        igual(datos.titulo, 'Juan');
        igual(datos.detalle, 'Hola');
        igual(datos.claveConversacion, 'whatsapp|Juan');
    });

    await prueba('WhatsApp Web en Chrome (método 2): el origen marcado por Windows', () => {
        const datos = normalizarNotificacion({...base, idApp: 'Chrome', nombreApp: 'Chrome', textos: ['Ana', '¿Vienes?'], origen: 'web.whatsapp.com'});
        igual(datos.aplicacion.nombre, 'WhatsApp');
        igual(datos.origen, 'web.whatsapp.com');
        igual(datos.detalle, '¿Vienes?');
    });

    await prueba('WhatsApp Web en Chrome (método 1): el origen llega como una línea más', () => {
        const datos = normalizarNotificacion({...base, idApp: 'Chrome', nombreApp: 'Google Chrome', textos: ['Ana', '¿Vienes?', 'web.whatsapp.com']});
        igual(datos.aplicacion.id, 'whatsapp');
        igual(datos.detalle, '¿Vienes?');
    });

    await prueba('Telegram de la Tienda', () => {
        const datos = normalizarNotificacion({...base, idApp: 'TelegramMessengerLLP.TelegramDesktop_t4vj0pshhgkwm!Telegram.TelegramDesktop.Store', nombreApp: 'Telegram Desktop', textos: ['Grupo', 'Pedro: listo']});
        igual(datos.aplicacion.id, 'telegram');
        verdadero(datos.aplicacion.esChat, 'es chat');
    });

    await prueba('aviso del sistema: no es chat, conserva el nombre de la app', () => {
        const datos = normalizarNotificacion({...base, idApp: 'Windows.SystemToast.SecurityAndMaintenance', nombreApp: 'Seguridad', textos: ['Analiza tu PC']});
        igual(datos.aplicacion, {id: null, nombre: 'Seguridad', esChat: false});
        igual(datos.detalle, '');
    });

    await prueba('una web cualquiera: el nombre es la web; "vía Chrome" no cuenta como origen', () => {
        const web = normalizarNotificacion({...base, idApp: 'Chrome', nombreApp: 'Chrome', textos: ['Nuevo correo', 'Hola'], origen: 'www.ejemplo.com'});
        igual(web.aplicacion.nombre, 'ejemplo.com');
        const via = normalizarNotificacion({...base, idApp: 'Chrome', nombreApp: 'Chrome', textos: ['Aviso', 'Hola'], origen: 'vía Google Chrome'});
        igual(via.origen, null);
        igual(via.aplicacion.nombre, 'Chrome');
    });

    await prueba('sin textos no hay notificación; un mensaje que es solo una web no se pierde', () => {
        igual(normalizarNotificacion({...base}), null);
        igual(normalizarNotificacion(null), null);
        const soloWeb = normalizarNotificacion({...base, nombreApp: 'WhatsApp', textos: ['Juan', 'google.com']});
        igual(soloWeb.detalle, 'google.com');
    });

    await prueba('llamada sonando: se marca', () => {
        const datos = normalizarNotificacion({...base, nombreApp: 'WhatsApp', textos: ['Juan', 'Llamada de voz entrante'], botones: ['Rechazar', 'Contestar']});
        verdadero(datos.esLlamada, 'es llamada');
    });
});
