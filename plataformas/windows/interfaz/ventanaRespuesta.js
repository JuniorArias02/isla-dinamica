// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Raíz de composición de la ventana "Responder" (respuesta.html). Igual que ventanaEvento.js:
 * crea las piezas y las conecta, sin lógica propia.
 *
 *   PanelRespuesta (ui) ──enviar──▶ servicios/respuestas.js ──▶ parte nativa ──▶ WhatsApp Web
 *                                         └── respuesta-enviada ──▶ la isla quita ese chat
 *
 * El chat lo guardó la isla al pulsar ↩ (`respuesta_datos`). Si la ventana ya estaba
 * abierta, la parte nativa llama a `window.islaCargarRespuesta()` con el chat nuevo.
 *
 * Sin la app de Windows (abriendo respuesta.html en un navegador) muestra un chat de ejemplo.
 */

import {fijarDestinoRegistro, protegido, registrarError, registrarInfo} from './nucleo/registro.js';
import {AjustesCompartidos} from './servicios/ajustesCompartidos.js';
import {crearDestinoRegistro} from './servicios/plataforma.js';
import {hayNativo} from './servicios/puente.js';
import {avisarEnviada, cerrarVentanaRespuesta, datosDeRespuesta, enviarRespuesta} from './servicios/respuestas.js';
import {ServicioVentana} from './servicios/ventana.js';
import {PanelRespuesta} from './ui/respuesta/panelRespuesta.js';

/** Chat de ejemplo del modo demostración (para revisar el diseño). */
const DEMO = Object.freeze({
    titulo: 'Laura', nombreApp: 'WhatsApp', aplicacion: {id: 'whatsapp', nombre: 'WhatsApp'},
    imagen: null, iconoApp: null, mensajes: ['¿Ya viste la isla en Windows?', '¿Vienes hoy?'],
    claveConversacion: 'whatsapp|Laura', ids: ['demo-1'],
});

async function iniciar() {
    // Solo para escribir en el registro (no se inicia: esta ventana no es la isla).
    const ventana = new ServicioVentana(() => {});
    fijarDestinoRegistro(crearDestinoRegistro((nivel, texto) => ventana.registrar(nivel, texto)));
    registrarInfo('Ventana "Responder" abierta.');
    await new AjustesCompartidos().iniciar();

    let datos = null;
    const panel = new PanelRespuesta({
        enviar: async texto => {
            await enviarRespuesta(datos.titulo, texto);
            avisarEnviada({claveConversacion: datos.claveConversacion, ids: datos.ids ?? []});
            cerrarVentanaRespuesta();
        },
        cerrar: () => cerrarVentanaRespuesta(),
    });
    document.getElementById('raiz-respuesta').append(panel.elemento);

    const cargar = async () => {
        datos = hayNativo ? await datosDeRespuesta() : DEMO;
        if (!datos?.titulo) {
            registrarInfo('Responder: no hay chat que responder; se cierra.');
            cerrarVentanaRespuesta();
            return;
        }
        panel.mostrar(datos);
    };
    globalThis.islaCargarRespuesta = protegido('responder: otro chat',
        () => cargar().catch(error => registrarError('responder: cargar el chat', error)));
    await cargar();
}

iniciar().catch(error => registrarError('inicio de "Responder"', error));
