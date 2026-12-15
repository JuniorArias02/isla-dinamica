// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * El celular vinculado con KDE Connect: su batería y su señal, en su propio círculo junto a la
 * isla y en la página "Celular", con lo que suena en él y sus últimas conversaciones de SMS.
 * También decide cuándo avisar (se conectó, le queda poca batería).
 *
 * La plataforma lee KDE Connect y pasa aquí lo que ve de cada dispositivo vinculado y al alcance
 * (hoy solo GNOME: en Windows, KDE Connect no se deja leer desde otra app). Aquí se elige qué
 * celular se muestra y cómo se describe. Ni el nombre del celular, ni los mensajes, ni los
 * números o nombres de los contactos van nunca al registro.
 */

import {TELEFONO} from '../constantes.js';

/**
 * @typedef {object} Telefono
 * @property {string} id - El de KDE Connect.
 * @property {string} nombre - Como se llama el celular.
 * @property {number|null} bateria - 0–100, o null si no se sabe.
 * @property {boolean} cargando
 * @property {number|null} senal - Barras de cobertura (0–4), o null si no se sabe.
 * @property {string|null} red - "4G", "5G"... o null.
 * @property {Musica|null} musica - Lo que suena en el celular, o null.
 * @property {Conversacion[]} conversaciones - Las últimas, de la más nueva a la más vieja.
 */

/**
 * @typedef {object} Musica
 * @property {string} titulo
 * @property {string} artista - Puede ser ''.
 * @property {boolean} sonando
 */

/**
 * @typedef {object} Conversacion
 * @property {number} id - El de la conversación en el celular (para responder).
 * @property {string} contacto - Su nombre si está en los contactos; si no, el número.
 * @property {string} texto - El último mensaje, en corto ("Tú: ..." si lo mandaste tú).
 * @property {number} fechaMs
 * @property {boolean} leida
 */

/**
 * De lo que llega de KDE Connect, el celular que se muestra: el primero que sea un teléfono
 * (no una tableta ni otro PC) y esté al alcance.
 * @param {object[]} dispositivos - [{id, nombre, tipo, alcanzable, bateria, cargando, senal, tipoRed,
 *   musica: {titulo, artista, sonando}|null, mensajes: [mensaje de KDE Connect], contactos: [{nombre, numeros}]}]
 * @returns {Telefono|null}
 */
export function elegirTelefono(dispositivos) {
    const elegido = (dispositivos ?? []).find(({tipo, alcanzable}) => alcanzable && TELEFONO.TIPOS.includes(tipo));
    if (!elegido)
        return null;
    return {
        id: String(elegido.id),
        nombre: String(elegido.nombre || 'Celular'),
        bateria: porcentaje(elegido.bateria),
        cargando: Boolean(elegido.cargando),
        senal: barras(elegido.senal),
        red: textoRed(elegido.tipoRed),
        musica: leerMusica(elegido.musica),
        conversaciones: leerConversaciones(elegido.mensajes, elegido.contactos),
    };
}

/**
 * @param {unknown} musica - {titulo, artista, sonando} de KDE Connect.
 * @returns {Musica|null}
 */
function leerMusica(musica) {
    const titulo = String(musica?.titulo ?? '').trim();
    if (!titulo)
        return null;
    return {titulo, artista: String(musica.artista ?? '').trim(), sonando: Boolean(musica.sonando)};
}

// ───────────────────────── Mensajes (SMS) ─────────────────────────

/** Tipo de un mensaje en Android: 2 = lo mandó el dueño del celular. */
const TIPO_ENVIADO = 2;

/**
 * Un mensaje como lo da KDE Connect (org.kde.kdeconnect.device.conversations): la estructura
 * (evento, texto, [[dirección]], fecha, tipo, leído, conversación, id, línea, adjuntos).
 * @param {unknown} tupla
 * @returns {{conversacion: number, texto: string, direcciones: string[], fechaMs: number,
 *   enviado: boolean, leido: boolean, adjuntos: number}|null}
 */
export function mensajeDeKde(tupla) {
    if (!Array.isArray(tupla) || tupla.length < 7)
        return null;
    const [, texto, direcciones, fecha, tipo, leido, conversacion, , , adjuntos] = tupla;
    const id = Number(conversacion);
    if (!Number.isFinite(id))
        return null;
    return {
        conversacion: id,
        texto: String(texto ?? ''),
        direcciones: (Array.isArray(direcciones) ? direcciones : [])
            .map(direccion => String(Array.isArray(direccion) ? direccion[0] ?? '' : direccion ?? '').trim())
            .filter(Boolean),
        fechaMs: Number(fecha) || 0,
        enviado: Number(tipo) === TIPO_ENVIADO,
        leido: Number(leido) !== 0,
        adjuntos: Array.isArray(adjuntos) ? adjuntos.length : 0,
    };
}

/**
 * Las cifras de un número que se comparan ("+57 300 123-4567" → "001234567").
 * @param {string} numero
 * @returns {string}
 */
function cifras(numero) {
    return String(numero ?? '').replace(/\D/g, '').slice(-TELEFONO.CIFRAS_COMPARADAS);
}

/**
 * El nombre del contacto de un número, o el número tal cual si no está.
 * @param {string} numero
 * @param {{nombre: string, numeros: string[]}[]} contactos
 * @returns {string}
 */
export function nombreDeNumero(numero, contactos = []) {
    const buscado = cifras(numero);
    if (buscado.length >= TELEFONO.CIFRAS_MINIMAS) {
        const contacto = contactos.find(({numeros}) => numeros.some(otro => cifras(otro) === buscado));
        if (contacto)
            return contacto.nombre;
    }
    return numero || 'Desconocido';
}

/**
 * Los contactos de una tarjeta vCard (los que KDE Connect copia del celular): nombre y números.
 * @param {string} texto - Una o varias tarjetas.
 * @returns {{nombre: string, numeros: string[]}[]}
 */
export function contactosDeVcard(texto) {
    // Las líneas largas siguen en la siguiente, empezando por un espacio.
    const lineas = String(texto ?? '').replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
    const contactos = [];
    let actual = null;
    for (const linea of lineas) {
        const separador = linea.indexOf(':');
        const clave = (separador >= 0 ? linea.slice(0, separador) : linea).split(';')[0].toUpperCase();
        const valor = separador >= 0 ? linea.slice(separador + 1).trim() : '';
        if (clave === 'BEGIN')
            actual = {nombre: '', numeros: []};
        else if (clave === 'END' && actual) {
            if (actual.nombre && actual.numeros.length > 0)
                contactos.push(actual);
            actual = null;
        } else if (actual && clave === 'FN')
            actual.nombre = valor.replace(/\\([,;\\])/g, '$1');
        else if (actual && clave === 'TEL' && valor)
            actual.numeros.push(valor);
    }
    return contactos;
}

/**
 * Las últimas conversaciones, para la lista: con quién y su último mensaje en corto.
 * @param {unknown[]} mensajes - El último mensaje de cada conversación, como lo da KDE Connect.
 * @param {{nombre: string, numeros: string[]}[]} [contactos]
 * @returns {Conversacion[]}
 */
function leerConversaciones(mensajes, contactos = []) {
    return (Array.isArray(mensajes) ? mensajes : [])
        .map(mensajeDeKde)
        .filter(Boolean)
        .sort((a, b) => b.fechaMs - a.fechaMs)
        .slice(0, TELEFONO.CONVERSACIONES_VISIBLES)
        .map(mensaje => ({
            id: mensaje.conversacion,
            contacto: mensaje.direcciones.map(numero => nombreDeNumero(numero, contactos ?? [])).join(', ') || 'Desconocido',
            texto: vistaPrevia(mensaje),
            fechaMs: mensaje.fechaMs,
            leida: mensaje.leido || mensaje.enviado,
        }));
}

/**
 * @param {{texto: string, enviado: boolean, adjuntos: number}} mensaje
 * @returns {string}
 */
function vistaPrevia({texto, enviado, adjuntos}) {
    let corto = texto.replace(/\s+/g, ' ').trim();
    if (!corto)
        corto = adjuntos > 0 ? 'Adjunto' : 'Mensaje';
    if (corto.length > TELEFONO.LARGO_VISTA_PREVIA)
        corto = `${corto.slice(0, TELEFONO.LARGO_VISTA_PREVIA - 1).trimEnd()}…`;
    return enviado ? `Tú: ${corto}` : corto;
}

// ───────────────────────── Avisos ─────────────────────────

/**
 * El porcentaje de aviso más bajo al que ya llegó la batería (o null si a ninguno).
 * @param {number} bateria
 * @returns {number|null}
 */
function umbralAlcanzado(bateria) {
    const alcanzados = TELEFONO.AVISOS_BATERIA.filter(umbral => bateria <= umbral);
    return alcanzados.length > 0 ? Math.min(...alcanzados) : null;
}

/**
 * Si hay que avisar algo del celular al pasar de una lectura a la siguiente.
 *   - "conectado": llegó un celular (no si es el mismo que se fue hace un momento).
 *   - "bateria-baja": sin cargar, bajó del 20 % o del 10 % (una vez cada uno).
 * @param {Telefono|null} anterior
 * @param {Telefono|null} actual
 * @param {object} [opciones]
 * @param {boolean} [opciones.volvioEnseguida=false] - Es el mismo que se fue hace poco.
 * @returns {{tipo: 'conectado'}|{tipo: 'bateria-baja', umbral: number}|null}
 */
export function avisoDeTelefono(anterior, actual, {volvioEnseguida = false} = {}) {
    if (!actual)
        return null;
    if (!anterior || anterior.id !== actual.id)
        return volvioEnseguida ? null : {tipo: 'conectado'};
    if (actual.cargando || anterior.cargando || actual.bateria === null || anterior.bateria === null)
        return null;
    const ahora = umbralAlcanzado(actual.bateria);
    const antes = umbralAlcanzado(anterior.bateria);
    if (ahora !== null && (antes === null || ahora < antes))
        return {tipo: 'bateria-baja', umbral: ahora};
    return null;
}

/**
 * Lo que muestra el aviso del celular.
 * @param {Telefono} telefono
 * @param {{tipo: string}} aviso
 * @returns {{titulo: string, detalle: string, bateria: number|null, cargando: boolean, baja: boolean}}
 */
export function datosAvisoTelefono(telefono, aviso) {
    const baja = aviso.tipo === 'bateria-baja';
    return {
        titulo: telefono.nombre,
        detalle: baja ? 'Batería baja' : 'Conectado',
        bateria: telefono.bateria,
        cargando: telefono.cargando,
        baja,
    };
}

/**
 * La batería como porcentaje válido (KDE Connect da -1 si no la sabe).
 * @param {unknown} valor
 * @returns {number|null}
 */
function porcentaje(valor) {
    return Number.isFinite(valor) && valor >= 0 ? Math.min(100, Math.round(valor)) : null;
}

/**
 * Las barras de cobertura (KDE Connect da 0–4, o -1 sin datos).
 * @param {unknown} valor
 * @returns {number|null}
 */
function barras(valor) {
    return Number.isFinite(valor) && valor >= 0 ? Math.min(TELEFONO.BARRAS, Math.round(valor)) : null;
}

/**
 * El tipo de red como lo dice el celular ("LTE", "HSPA", "5G"...), en corto: "4G", "3G"...
 * @param {unknown} tipo
 * @returns {string|null}
 */
export function textoRed(tipo) {
    const valor = String(tipo ?? '').trim();
    if (!valor || /^(unknown|desconocid)/i.test(valor))
        return null;
    return TELEFONO.REDES[valor.toUpperCase()] ?? valor;
}

/**
 * "82 % · Cargando", "82 %" o "Batería desconocida".
 * @param {Telefono} telefono
 * @returns {string}
 */
export function textoBateria({bateria, cargando}) {
    if (bateria === null)
        return cargando ? 'Cargando' : 'Batería desconocida';
    return cargando ? `${bateria} % · Cargando` : `${bateria} %`;
}

/**
 * Si dos lecturas del celular se ven igual (para no redibujar sin motivo).
 * @param {Telefono|null} a
 * @param {Telefono|null} b
 * @returns {boolean}
 */
export function mismoTelefono(a, b) {
    if (!a || !b)
        return a === b;
    return a.id === b.id && a.nombre === b.nombre && a.bateria === b.bateria && a.cargando === b.cargando &&
        a.senal === b.senal && a.red === b.red && JSON.stringify(a.musica ?? null) === JSON.stringify(b.musica ?? null) &&
        JSON.stringify(a.conversaciones ?? []) === JSON.stringify(b.conversaciones ?? []);
}
