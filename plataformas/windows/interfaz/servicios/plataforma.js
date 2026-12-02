// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Contratos del núcleo cumplidos con Windows (ver nucleo/contratos.js). Solo los usan las
 * raíces de composición (principal.js y las de las otras ventanas).
 *
 *   programador          → setTimeout / clearTimeout del navegador (WebView2)
 *   crearDestinoRegistro → consola + archivo de registro (lo escribe la parte nativa)
 *   sonarAlarma          → tres pitidos suaves generados con Web Audio (sin archivo de sonido)
 */

import {ALARMA_TEMPORIZADOR, NIVELES_REGISTRO} from '../logica/constantes.js';
import {destinoConsola, protegido} from '../nucleo/registro.js';

/** @type {import('../nucleo/contratos.js').Programador} */
export const programador = Object.freeze({
    programar(ms, funcion) {
        return setTimeout(protegido('temporizador del núcleo', funcion), Math.max(0, Math.round(ms)));
    },
    cancelar(id) {
        if (id)
            clearTimeout(id);
    },
    monotonicoMs() {
        return performance.now();
    },
});

/**
 * Destino del registro: la consola (para revisar en las herramientas de WebView2) y el
 * archivo que escribe la parte nativa. La depuración no va al archivo.
 * @param {(nivel: string, texto: string) => void} enviarAlArchivo - p. ej. ServicioVentana.registrar.
 * @returns {import('../nucleo/contratos.js').DestinoRegistro}
 */
export function crearDestinoRegistro(enviarAlArchivo) {
    return (nivel, texto, opciones) => {
        destinoConsola(nivel, texto, opciones);
        if (nivel !== NIVELES_REGISTRO.DEPURACION)
            enviarAlArchivo(nivel, texto);
    };
}

/** @type {import('../nucleo/contratos.js').SonarAlarma} */
export function sonarAlarma() {
    const {PITIDOS, SEPARACION_S, DURACION_S, SUBIDA_S, FRECUENCIA_HZ, VOLUMEN, SILENCIO} = ALARMA_TEMPORIZADOR;
    const contexto = new AudioContext();
    for (let i = 0; i < PITIDOS; i++) {
        const oscilador = contexto.createOscillator();
        const ganancia = contexto.createGain();
        const inicio = contexto.currentTime + i * SEPARACION_S;
        oscilador.frequency.value = FRECUENCIA_HZ;
        ganancia.gain.setValueAtTime(SILENCIO, inicio);
        ganancia.gain.exponentialRampToValueAtTime(VOLUMEN, inicio + SUBIDA_S);
        ganancia.gain.exponentialRampToValueAtTime(SILENCIO, inicio + DURACION_S);
        oscilador.connect(ganancia).connect(contexto.destination);
        oscilador.start(inicio);
        oscilador.stop(inicio + DURACION_S);
    }
    // Temporizador de una sola vez: cerrar el audio cuando terminan los pitidos.
    setTimeout(protegido('alarma: cerrar audio', () => contexto.close()), (PITIDOS + 1) * SEPARACION_S * 1000);
}
