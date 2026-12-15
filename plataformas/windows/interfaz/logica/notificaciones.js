// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Notificaciones — código PURO (sin Windows ni interfaz, se prueba con Node).
 *
 *   normalizarNotificacion() → convierte lo que manda la parte nativa en los mismos datos
 *                              que entregaba el capturador de Ubuntu (título, detalle,
 *                              app reconocida, clave de chat...).
 *
 * Agrupar por chat y contar mensajes es del núcleo (nucleo/dominio/conversaciones.js).
 */

import {reconocerApp} from '../nucleo/dominio/reconocedorApps.js';
import {reconocerLlamadaEntrante} from '../nucleo/dominio/reconocedorLlamadas.js';
import {esComandoTerminado} from '../nucleo/dominio/terminal.js';

/** Un texto que solo es una web ("web.whatsapp.com"): el origen que pone el navegador. */
const PATRON_WEB = /^(?:https?:\/\/)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)\/?$/i;

/**
 * @param {object} nativa - Lo que manda Rust: {id, idApp, nombreApp, textos[], origen,
 *   imagen, icono, botones[], llegadaMs}.
 * @returns {object|null} Datos de la notificación (null si no trae ningún texto).
 */
export function normalizarNotificacion(nativa) {
    const textos = (nativa?.textos ?? []).map(texto => String(texto).trim()).filter(Boolean);
    if (textos.length === 0)
        return null;

    // El origen lo marca Windows (método 2) o viene como una línea suelta (método 1).
    let origen = nativa.origen ? String(nativa.origen).trim().toLowerCase() : null;
    let cuerpo = textos.slice(1);
    if (!origen) {
        const indice = cuerpo.findIndex(texto => PATRON_WEB.test(texto));
        if (indice >= 0 && textos.length > 2) {
            origen = cuerpo[indice].match(PATRON_WEB)[1].toLowerCase();
            cuerpo = cuerpo.filter((_, i) => i !== indice);
        }
    } else {
        cuerpo = cuerpo.filter(texto => texto.toLowerCase() !== origen);
    }
    // Solo cuenta como origen si es una web (Windows a veces pone "vía Google Chrome").
    origen = origen ? (origen.match(PATRON_WEB)?.[1]?.toLowerCase() ?? null) : null;

    const titulo = textos[0];
    const detalle = cuerpo.join('\n');
    const app = reconocerApp({nombreApp: nativa.nombreApp, idApp: nativa.idApp, origen});
    // Sin app conocida: si vino de una web, la web es lo que el usuario reconoce.
    const nombre = app?.nombre ?? (origen ? origen.replace(/^www\./, '') : (nativa.nombreApp || 'Windows'));
    const llamada = reconocerLlamadaEntrante({titulo, texto: detalle, botones: nativa.botones ?? []});

    return {
        id: String(nativa.id),
        titulo,
        detalle,
        aplicacion: {id: app?.id ?? null, nombre, esChat: app?.esChat ?? false},
        // Mensajes del mismo chat (misma app + mismo remitente) se agrupan.
        claveConversacion: `${app?.id ?? nombre}|${titulo}`,
        imagen: nativa.imagen ?? null,
        iconoApp: nativa.icono ?? null,
        marcaTiempoMs: Number(nativa.llegadaMs) || Date.now(),
        origen,
        idApp: nativa.idApp ?? '',
        critica: false,
        silenciosa: false,
        // Llamada sonando (sus avisos propios llegarán en otra fase): de momento, solo se marca.
        esLlamada: Boolean(llamada),
        // La terminal terminó un comando (su aviso "Comando completado"), como en Ubuntu.
        terminal: esComandoTerminado({titulo, nombreApp: nativa.nombreApp ?? '', idApp: nativa.idApp ?? ''}),
    };
}
