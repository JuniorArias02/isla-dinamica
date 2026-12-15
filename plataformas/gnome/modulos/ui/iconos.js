// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Catálogo de iconos de la Isla Dinámica.
 *
 * Los iconos propios viven en `recursos/iconos/*-symbolic.svg`. Al llevar el
 * sufijo "-symbolic", GNOME los recolorea con el `color` del CSS, así un mismo
 * archivo sirve en blanco, verde o rojo.
 *
 * También resuelve el icono a color de una aplicación (Brave, Spotify...)
 * para mostrarlo junto a la música o las notificaciones.
 */

import Gio from 'gi://Gio';
import Shell from 'gi://Shell';

/**
 * Nombres de los iconos propios disponibles.
 * @enum {string}
 */
export const ICONOS = Object.freeze({
    REPRODUCIR: 'reproducir',
    PAUSA: 'pausa',
    SIGUIENTE: 'siguiente',
    ANTERIOR: 'anterior',
    AURICULARES: 'auriculares',
    AIRPODS_PRO: 'airpods-pro',
    AIRPODS_MAX: 'airpods-max',
    NOTA: 'nota',
    CAMPANA: 'campana',
    RAYO: 'rayo',
    ESTUCHE: 'estuche',
    RUIDO_APAGADO: 'ruido-apagado',
    RUIDO_CANCELACION: 'ruido-cancelacion',
    RUIDO_TRANSPARENCIA: 'ruido-transparencia',
    RUIDO_ADAPTATIVO: 'ruido-adaptativo',
    LUNA: 'luna',
    TEMPORIZADOR: 'temporizador',
    CHECK: 'check',
    BATERIA: 'bateria',
    AVION: 'avion',
    GRABAR: 'grabar',
    DETENER: 'detener',
    CAPTURA: 'captura',
    TELEFONO: 'telefono',
    /** El celular vinculado (KDE Connect). */
    CELULAR: 'celular',
    /** La terminal (aviso de comando terminado). */
    TERMINAL: 'terminal',
    USB: 'usb',
    IMPRESORA: 'impresora',
    CABLE: 'cable',
    MAYUSCULAS: 'mayusculas',
    PANTALLA: 'pantalla',
    OJO: 'ojo',
    COLGAR: 'colgar',
    MICROFONO: 'microfono',
    MICROFONO_SILENCIADO: 'microfono-silenciado',
    CAMARA: 'camara',
    CALENDARIO: 'calendario',
    MAS: 'mas',
    ATRAS: 'atras',
    ADELANTE: 'adelante',
    RESPONDER: 'responder',
    ENVIAR: 'enviar',
    CERRAR: 'cerrar',
    BANDEJA: 'bandeja',
    DESCARGA: 'descarga',
    CARPETA: 'carpeta',
    VIENTO: 'viento',
    TERMOMETRO: 'termometro',
    GOTA: 'gota',
    VOLUMEN: 'volumen',
    VOLUMEN_SILENCIADO: 'volumen-silenciado',
    BRILLO: 'brillo',
    WIFI: 'wifi',
    BLUETOOTH: 'bluetooth',
    CANDADO: 'candado',
    ENCENDIDO: 'encendido',
    REINICIAR: 'reiniciar',
    PROCESADOR: 'procesador',
    MEMORIA: 'memoria',
    DISCO: 'disco',
    SUBIDA: 'subida',
    BAJADA: 'bajada',
    SUSPENDER: 'suspender',
    ENGRANAJE: 'engranaje',
});

/** Icono según la forma de los audífonos (nucleo/dominio/airpods.js, FORMAS). */
const ICONO_POR_FORMA = Object.freeze({pro: ICONOS.AIRPODS_PRO, max: ICONOS.AIRPODS_MAX});

/**
 * Nombre del icono para unos audífonos: AirPods con palito, Pro con almohadilla o de diadema.
 * @param {object|null} modelo - De nucleo/dominio/airpods.js (o null: los de siempre).
 * @returns {string} Uno de ICONOS.
 */
export function iconoDeAudifonos(modelo) {
    return ICONO_POR_FORMA[modelo?.forma] ?? ICONOS.AURICULARES;
}

let rutaIconos = null;
const cache = new Map();

/**
 * Indica dónde está la carpeta de recursos. Se llama en enable().
 * @param {string} rutaExtension - `this.path` de la extensión.
 */
export function configurarIconos(rutaExtension) {
    rutaIconos = `${rutaExtension}/recursos/iconos`;
    cache.clear();
}

/** Olvida la ruta y la caché. Se llama en disable(). */
export function liberarIconos() {
    rutaIconos = null;
    cache.clear();
}

/**
 * Icono del clima EN COLOR (`recursos/iconos/clima/<nombre>.svg`, los mismos que en Windows).
 * Sin el sufijo "-symbolic": GNOME respeta sus colores.
 * @param {string} nombre - Uno de ICONOS_CLIMA (nucleo/dominio/clima.js).
 * @returns {Gio.Icon}
 */
export function iconoClima(nombre) {
    const clave = `clima/${nombre}`;
    if (!cache.has(clave)) {
        const archivo = Gio.File.new_for_path(`${rutaIconos}/clima/${nombre}.svg`);
        cache.set(clave, new Gio.FileIcon({file: archivo}));
    }
    return cache.get(clave);
}

/**
 * Devuelve un icono propio listo para St.Icon.gicon.
 * @param {string} nombre - Uno de ICONOS.
 * @returns {Gio.Icon}
 */
export function icono(nombre) {
    if (!cache.has(nombre)) {
        const archivo = Gio.File.new_for_path(`${rutaIconos}/${nombre}-symbolic.svg`);
        cache.set(nombre, new Gio.FileIcon({file: archivo}));
    }
    return cache.get(nombre);
}

/**
 * Icono a color de la app de un audio de chat (ej. la app "WhatsApp Web" de Brave).
 * @param {{nombre: string, entradasEscritorio: string[]}|null} app
 * @returns {Gio.Icon|null}
 */
export function iconoDeAppDeAudio(app) {
    if (!app)
        return null;
    for (const entrada of app.entradasEscritorio ?? []) {
        const encontrado = iconoDeAplicacion(null, entrada);
        if (encontrado)
            return encontrado;
    }
    return iconoDeAplicacion(app.nombre);
}

/**
 * Busca el icono a color de una aplicación instalada.
 * @param {string} [nombreVisible] - Nombre que reporta la app (ej. "Brave").
 * @param {string} [entradaEscritorio] - Nombre del .desktop sin extensión, si se conoce.
 * @returns {Gio.Icon|null}
 */
export function iconoDeAplicacion(nombreVisible, entradaEscritorio) {
    const sistema = Shell.AppSystem.get_default();

    let app = entradaEscritorio ? sistema.lookup_app(`${entradaEscritorio}.desktop`) : null;
    if (!app && nombreVisible) {
        const resultados = Shell.AppSystem.search(nombreVisible);
        const primerId = resultados?.[0]?.[0];
        app = primerId ? sistema.lookup_app(primerId) : null;
    }
    return app?.get_icon() ?? null;
}
