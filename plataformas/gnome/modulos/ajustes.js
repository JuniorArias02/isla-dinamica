// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Ajustes — único punto de acceso a las opciones del usuario (GSettings).
 *
 * Las opciones viven en schemas/org.gnome.shell.extensions.isla-dinamica.gschema.xml
 * y se editan desde la ventana de ajustes (prefs.js). Cada parte de la isla las
 * LEE EN EL MOMENTO DE USARLAS (ajuste(clave)), así un cambio se aplica al
 * instante sin reiniciar nada. Lo que necesita reaccionar enseguida (ej. volver a
 * mostrar el reloj de Ubuntu) se suscribe con alCambiarAjuste().
 *
 * Como registro.js, lo pueden importar todas las capas. Solo depende de Gio y GLib,
 * así que también sirve en prefs.js (que corre en otro proceso, sin Shell).
 */

import GLib from 'gi://GLib';

import {registrarAviso} from './registro.js';
import {AJUSTES_COMUNES, ESTILOS_ISLA, FORMAS_ISLA, POR_DEFECTO_COMUNES, TEMAS_ISLA, lugarValido} from '../nucleo/ajustes.js';
import {ESTILOS_BARRA_MUSICA, MOVIMIENTOS, VELOCIDAD_MOVIMIENTO} from '../nucleo/constantes.js';

/** Estilos, temas y formas son comunes (nucleo/ajustes.js). */
export {ESTILOS_ISLA, FORMAS_ISLA, TEMAS_ISLA};
export {ESTILOS_BARRA_MUSICA, MOVIMIENTOS, VELOCIDAD_MOVIMIENTO};

/**
 * Claves de las opciones (deben coincidir con el esquema): las comunes (nucleo/ajustes.js)
 * más las propias de GNOME.
 * @enum {string}
 */
export const AJUSTES = Object.freeze({
    ...AJUSTES_COMUNES,
    NOTIFICAR_EN_NO_MOLESTAR: 'notificar-en-no-molestar',
    ABRIR_CON_PUNTERO: 'abrir-con-puntero',
    OCULTAR_RELOJ_GNOME: 'ocultar-reloj-gnome',
    /** Brillo de los monitores externos por DDC/CI (con ddcutil) en la página Controles. */
    BRILLO_MONITORES: 'brillo-monitores',
    /** Ocultar el menú del sistema y el de teclado del panel (los reemplaza la página Controles). */
    OCULTAR_PANEL_DERECHO: 'ocultar-panel-derecho',
    /** Cómo se ve la barra de la canción (ESTILOS_BARRA_MUSICA). */
    ESTILO_BARRA_MUSICA: 'estilo-barra-musica',
    /** Con una ventana en pantalla completa, los avisos no la tapan (salvo las llamadas). */
    OCULTAR_EN_PANTALLA_COMPLETA: 'ocultar-en-pantalla-completa',
    /** Atajo de teclado para abrir y cerrar la isla. */
    ATAJO_ABRIR: 'atajo-abrir',
    ATAJO_BANDEJA: 'atajo-bandeja',
    ARRASTRE_CAPSULA: 'arrastre-capsula',
    AVISAR_MODOS: 'avisar-modos',
    AVISAR_CAPTURAS: 'avisar-capturas',
    AVISAR_LLAMADAS: 'avisar-llamadas',
    OCULTAR_INDICADOR_GRABACION: 'ocultar-indicador-grabacion',
    MOSTRAR_PRIVACIDAD: 'mostrar-privacidad',
    /** Dónde se escribe la respuesta a un chat (MODOS_RESPUESTA). */
    MODO_RESPUESTA: 'modo-respuesta',
});

/**
 * Valores de AJUSTES.MODO_RESPUESTA.
 * @enum {string}
 */
export const MODOS_RESPUESTA = Object.freeze({
    /** Una ventanita en el centro de la pantalla, con más mensajes del chat. */
    VENTANA: 'ventana',
    /** Dentro de la isla, sin tapar la pantalla. */
    ISLA: 'isla',
});

/**
 * Valores de AJUSTES.ARRASTRE_CAPSULA: qué pasa al arrastrar la cápsula a los lados.
 * @enum {string}
 */
export const ARRASTRE_CAPSULA = Object.freeze({
    /** La vista de al lado se asoma siguiendo al puntero; se queda al soltar pasada la mitad. */
    ASOMAR: 'asomar',
    /** La cápsula se estira un poco y, al soltar, cambia de vista con la transición por el círculo. */
    CAMBIAR: 'cambiar',
});

/**
 * Valores por defecto si aún no hay GSettings (ej. pruebas fuera del Shell).
 * Deben coincidir con los <default> del esquema (lo comprueba ajustes.prueba.js).
 */
const POR_DEFECTO = Object.freeze({
    ...POR_DEFECTO_COMUNES,
    [AJUSTES.ESTILO_ISLA]: ESTILOS_ISLA.CRISTAL,
    [AJUSTES.CLIMA_LUGAR]: '',
    [AJUSTES.NOTIFICAR_EN_NO_MOLESTAR]: false,
    [AJUSTES.ABRIR_CON_PUNTERO]: false,
    [AJUSTES.OCULTAR_RELOJ_GNOME]: true,
    [AJUSTES.OCULTAR_PANEL_DERECHO]: false,
    [AJUSTES.ESTILO_BARRA_MUSICA]: ESTILOS_BARRA_MUSICA.FINA,
    [AJUSTES.OCULTAR_EN_PANTALLA_COMPLETA]: true,
    [AJUSTES.BRILLO_MONITORES]: true,
    [AJUSTES.ATAJO_ABRIR]: ['<Super><Alt>i'],
    [AJUSTES.ATAJO_BANDEJA]: ['<Super><Alt>b'],
    [AJUSTES.ARRASTRE_CAPSULA]: ARRASTRE_CAPSULA.ASOMAR,
    [AJUSTES.AVISAR_MODOS]: true,
    [AJUSTES.AVISAR_CAPTURAS]: true,
    [AJUSTES.AVISAR_LLAMADAS]: true,
    [AJUSTES.OCULTAR_INDICADOR_GRABACION]: true,
    [AJUSTES.MOSTRAR_PRIVACIDAD]: true,
    [AJUSTES.MODO_RESPUESTA]: MODOS_RESPUESTA.VENTANA,
});

/** @type {Gio.Settings|null} */
let ajustes = null;

/**
 * Conecta con GSettings. Se llama en enable() con `this.getSettings()`.
 * @param {Gio.Settings} configuracion
 */
export function configurarAjustes(configuracion) {
    ajustes = configuracion;
}

/** Suelta GSettings y todas las suscripciones. Se llama en disable(). */
/**
 * El objeto de ajustes de GNOME (para lo que lo pide tal cual, como los atajos de teclado).
 * @returns {Gio.Settings|null}
 */
export function objetoAjustes() {
    return ajustes;
}

export function liberarAjustes() {
    ajustes = null;
}

/**
 * Valor actual de una opción.
 * @param {string} clave - Una de AJUSTES.
 * @returns {boolean|number|string}
 */
export function ajuste(clave) {
    if (!ajustes)
        return POR_DEFECTO[clave];
    return ajustes.get_value(clave).deepUnpack();
}

/**
 * Avisa cuando una opción cambia (para lo que debe reaccionar al instante).
 * @param {string} clave - Una de AJUSTES.
 * @param {Function} alCambiar - Recibe el valor nuevo.
 * @param {object} dueno - Objeto para desconectar luego con dejarDeEscucharAjustes(dueno).
 */
export function alCambiarAjuste(clave, alCambiar, dueno) {
    ajustes?.connectObject(`changed::${clave}`, () => alCambiar(ajuste(clave)), dueno);
}

/**
 * Avisa ante CUALQUIER cambio de opciones (ej. para redibujar la isla).
 * @param {Function} alCambiar - Recibe la clave que cambió.
 * @param {object} dueno
 */
export function alCambiarCualquierAjuste(alCambiar, dueno) {
    ajustes?.connectObject('changed', (_ajustes, clave) => alCambiar(clave), dueno);
}

/**
 * Desconecta todas las suscripciones de un dueño.
 * @param {object} dueno
 */
export function dejarDeEscucharAjustes(dueno) {
    ajustes?.disconnectObject(dueno);
}

/**
 * La ciudad del clima (GSettings no guarda objetos: va como JSON en un texto).
 * @returns {{nombre: string, region: string, pais: string, latitud: number, longitud: number}|null}
 */
export function lugarDelClima() {
    const texto = ajuste(AJUSTES.CLIMA_LUGAR);
    if (!texto)
        return null;
    try {
        return lugarValido(JSON.parse(texto));
    } catch (error) {
        registrarAviso(`ajustes: ciudad del clima dañada (${error.message}); se ignora`);
        return null;
    }
}

/**
 * Guarda un valor (solo para estado que la isla recuerda, ej. la última duración
 * del temporizador; las opciones las cambia el usuario en la ventana de ajustes).
 * @param {string} clave - Una de AJUSTES.
 * @param {boolean|number} valor
 */
export function guardarAjuste(clave, valor) {
    if (!ajustes)
        return;
    const tipo = ajustes.settings_schema.get_key(clave).get_value_type().dup_string();
    ajustes.set_value(clave, new GLib.Variant(tipo, valor));
}
