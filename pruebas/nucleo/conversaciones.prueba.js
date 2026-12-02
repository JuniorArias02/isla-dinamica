// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas de las conversaciones (nucleo/dominio/conversaciones.js): "3 mensajes nuevos", la
 * lista agrupada por chat y cuándo una app de chat pasa al frente.
 */

import {ejecutar, prueba, igual} from '../utilidades.js';
import {ContadorConversaciones, DetectorChatAlFrente, agruparPorChat} from '../../nucleo/dominio/conversaciones.js';
import {VENTANA_AGRUPAR_MS} from '../../nucleo/constantes.js';

ejecutar('Conversaciones', async () => {
    await prueba('contador: mensajes del mismo chat se suman y guardan los últimos 3', () => {
        const contador = new ContadorConversaciones();
        contador.contar('whatsapp|Juan', 'uno', 0);
        contador.contar('whatsapp|Juan', 'dos', 10);
        contador.contar('whatsapp|Juan', 'tres', 20);
        const cuarto = contador.contar('whatsapp|Juan', 'cuatro', 30);
        igual(cuarto, {cantidad: 4, mensajes: ['dos', 'tres', 'cuatro']});
        igual(contador.contar('whatsapp|Ana', 'hola', 40).cantidad, 1);
    });

    await prueba('contador: pasado un rato, el chat empieza de cero', () => {
        const contador = new ContadorConversaciones();
        contador.contar('c', 'a', 0);
        igual(contador.contar('c', 'b', VENTANA_AGRUPAR_MS + 1).cantidad, 1);
        contador.olvidar('c');
        igual(contador.contar('c', 'c', VENTANA_AGRUPAR_MS + 2).cantidad, 1);
    });

    await prueba('agrupar: un grupo por chat, en orden; lo demás va suelto', () => {
        const chat = (id, quien) => ({id, aplicacion: {esChat: true}, claveConversacion: `whatsapp|${quien}`});
        const grupos = agruparPorChat([chat('3', 'Juan'), {id: '2', aplicacion: {esChat: false}}, chat('1', 'Juan')]);
        igual(grupos.map(g => [g.clave, g.cantidad, g.ids]), [['whatsapp|Juan', 2, ['3', '1']], ['2', 1, ['2']]]);
    });

    await prueba('al frente: avisa solo cuando una app de chat PASA al frente', () => {
        const detector = new DetectorChatAlFrente();
        // GNOME: la app de WhatsApp de Brave (por su .desktop).
        igual(detector.alCambiarVentana({titulo: 'WhatsApp', idApp: 'brave-hnpfjngllnobngcgfapefoaidbinmjnm-Default.desktop'}), 'whatsapp');
        // Llega un mensaje y cambia el título: sigue siendo WhatsApp, no se avisa otra vez.
        igual(detector.alCambiarVentana({titulo: '(2) WhatsApp', idApp: 'brave-hnpfjngllnobngcgfapefoaidbinmjnm-Default.desktop'}), null);
        // Otra app y vuelta a WhatsApp (Windows: WhatsApp.exe): se avisa de nuevo.
        igual(detector.alCambiarVentana({titulo: 'Documento - Word', idApp: 'WINWORD.EXE'}), null);
        igual(detector.alCambiarVentana({titulo: 'WhatsApp', idApp: 'WhatsApp.Root.exe'}), 'whatsapp');
        // Pestaña de WhatsApp Web en un navegador, luego Telegram.
        igual(detector.alCambiarVentana({titulo: 'Telegram Web - Microsoft Edge', idApp: 'msedge.exe'}), 'telegram');
    });

    await prueba('al frente: lo que no es de chat (Meet, Gmail, nada) no avisa', () => {
        const detector = new DetectorChatAlFrente();
        igual(detector.alCambiarVentana({titulo: 'Meet - Reunión', idApp: 'brave-browser.desktop'}), null);
        igual(detector.alCambiarVentana({titulo: 'Recibidos - Gmail', idApp: 'brave-browser.desktop'}), null);
        igual(detector.alCambiarVentana({}), null);
    });
});
