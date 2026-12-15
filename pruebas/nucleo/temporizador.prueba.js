// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas del temporizador propio de la isla (con tiempos reales cortos).
 */

import {ejecutar, prueba, igual, verdadero, esperar, programadorDePrueba} from '../utilidades.js';
import {Temporizador} from '../../nucleo/dominio/temporizador.js';
import {ESTADOS_TEMPORIZADOR, FASES_ENFOQUE} from '../../nucleo/constantes.js';

/** La alarma la pone la plataforma (contrato SonarAlarma): aquí solo se cuenta. */
let sonidos = 0;
const plataforma = {programador: programadorDePrueba, sonar: () => sonidos++};

ejecutar('Temporizador', async () => {
    await prueba('cuenta atrás y termina con sonido', async () => {
        const estados = [];
        const temporizador = new Temporizador(resumen => estados.push(resumen.estado), plataforma);
        temporizador.iniciar(1000);
        igual(temporizador.resumen.estado, ESTADOS_TEMPORIZADOR.CORRIENDO);
        await esperar(1400);
        igual(temporizador.resumen.estado, ESTADOS_TEMPORIZADOR.TERMINADO);
        igual(sonidos, 1, 'sonidos');
        temporizador.destruir();
    });

    await prueba('el tiempo en pausa no cuenta', async () => {
        const temporizador = new Temporizador(() => {}, plataforma);
        temporizador.iniciar(5000);
        temporizador.pausar();
        const antes = temporizador.resumen.restanteMs;
        await esperar(600);
        igual(temporizador.resumen.restanteMs, antes, 'restante en pausa');
        igual(temporizador.resumen.estado, ESTADOS_TEMPORIZADOR.PAUSADO);
        temporizador.reanudar();
        igual(temporizador.resumen.estado, ESTADOS_TEMPORIZADOR.CORRIENDO);
        temporizador.destruir();
    });

    await prueba('sumar tiempo alarga la cuenta y el total', () => {
        const temporizador = new Temporizador(() => {}, plataforma);
        temporizador.iniciar(5000);
        temporizador.sumar(60000);
        igual(temporizador.resumen.totalMs, 65000);
        verdadero(temporizador.resumen.restanteMs > 60000, 'debe quedar más de 1 min');
        temporizador.destruir();
    });

    await prueba('cancelar lo deja inactivo', () => {
        const temporizador = new Temporizador(() => {}, plataforma);
        temporizador.iniciar(5000);
        temporizador.cancelar();
        igual(temporizador.resumen.estado, ESTADOS_TEMPORIZADOR.INACTIVO);
        temporizador.destruir();
    });

    await prueba('una duración inválida no arranca nada', () => {
        const temporizador = new Temporizador(() => {}, plataforma);
        temporizador.iniciar(0);
        temporizador.iniciar(-5);
        igual(temporizador.resumen.estado, ESTADOS_TEMPORIZADOR.INACTIVO);
        temporizador.destruir();
    });

    await prueba('enfoque: al acabar la ronda suena y empieza solo el descanso; luego termina', async () => {
        const duraciones = {ENFOQUE_MS: 300, DESCANSO_MS: 300, DESCANSO_LARGO_MS: 600, RONDAS_HASTA_DESCANSO_LARGO: 2};
        const antes = sonidos;
        const temporizador = new Temporizador(() => {}, plataforma);
        temporizador.iniciarEnfoque(duraciones);
        igual(temporizador.resumen.fase, FASES_ENFOQUE.ENFOQUE);
        igual(temporizador.resumen.ronda, 1);
        await esperar(450);
        igual(temporizador.resumen.fase, FASES_ENFOQUE.DESCANSO);
        igual(temporizador.resumen.estado, ESTADOS_TEMPORIZADOR.CORRIENDO);
        igual(temporizador.resumen.totalMs, 300, 'descanso corto');
        igual(temporizador.resumen.ronda, 1);
        await esperar(450);
        igual(temporizador.resumen.estado, ESTADOS_TEMPORIZADOR.TERMINADO);
        igual(temporizador.resumen.fase, FASES_ENFOQUE.DESCANSO);
        igual(sonidos - antes, 2, 'suena al acabar cada fase');

        // Otra ronda: la segunda lleva descanso largo.
        temporizador.iniciarEnfoque(duraciones);
        igual(temporizador.resumen.ronda, 2);
        await esperar(450);
        igual(temporizador.resumen.totalMs, 600, 'descanso largo');
        temporizador.destruir();
    });

    await prueba('enfoque: un temporizador normal o cancelar salen del modo enfoque', () => {
        const temporizador = new Temporizador(() => {}, plataforma);
        temporizador.iniciarEnfoque();
        temporizador.iniciar(5000);
        igual(temporizador.resumen.fase, null);
        temporizador.iniciarEnfoque();
        temporizador.cancelar();
        igual(temporizador.resumen.fase, null);
        igual(temporizador.resumen.ronda, 0);
        temporizador.destruir();
    });
});
