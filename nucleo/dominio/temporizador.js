// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Temporizador (núcleo) — el temporizador propio de la isla.
 *
 * Ni GNOME ni Windows publican sus temporizadores para otros programas, así que la isla
 * tiene el suyo: se pone desde la página "Temporizador" y la cuenta atrás se ve en la
 * cápsula, como una actividad en vivo del iPhone. El reloj, los temporizadores y el sonido
 * de la alarma los da la plataforma (contratos Programador y SonarAlarma).
 *
 * Modo enfoque (pomodoro): `iniciarEnfoque()` arranca una ronda de trabajo. Al acabar suena
 * y empieza sola el descanso (largo cada ENFOQUE.RONDAS_HASTA_DESCANSO_LARGO rondas); al acabar
 * el descanso suena y queda terminado, listo para otra ronda. `fase` y `ronda` van en el resumen.
 *
 * Precisión: se guarda la HORA DE FIN (reloj monotónico) y lo que falta se
 * calcula a partir de ella, así no se acumulan desfases.
 *
 * Excepción a "nada de sondeo" (documentada en CONTRIBUIR.md): mientras corre, un
 * temporizador de una sola vez se reprograma al siguiente cambio de segundo
 * para refrescar la cuenta atrás. Pausado o inactivo, no hay ningún temporizador.
 */

import {ENFOQUE, ESTADOS_TEMPORIZADOR, FASES_ENFOQUE} from '../constantes.js';
import {registrarInfo, registrarAviso, registrarError} from '../registro.js';

export class Temporizador {
    /**
     * @param {Function} alCambiar - Recibe {estado, totalMs, restanteMs} en cada cambio y cada segundo.
     * @param {object} plataforma
     * @param {import('../contratos.js').Programador} plataforma.programador
     * @param {import('../contratos.js').SonarAlarma} plataforma.sonar - La alarma al terminar.
     */
    constructor(alCambiar, {programador, sonar}) {
        this._alCambiar = alCambiar;
        this._programador = programador;
        this._sonar = sonar;
        this._estado = ESTADOS_TEMPORIZADOR.INACTIVO;
        this._totalMs = 0;
        this._finMs = 0;
        this._restantePausadoMs = 0;
        this._idTic = null;
        /** Fase del modo enfoque (FASES_ENFOQUE) o null. */
        this._fase = null;
        /** Rondas de enfoque terminadas en esta sesión de enfoque. */
        this._rondas = 0;
        this._duracionesEnfoque = ENFOQUE;
    }

    /**
     * @returns {{estado: string, totalMs: number, restanteMs: number, fase: string|null, ronda: number}}
     *   `ronda`: la ronda de enfoque en curso (o la última terminada, en el descanso), desde 1.
     */
    get resumen() {
        return {
            estado: this._estado,
            totalMs: this._totalMs,
            restanteMs: this._restanteMs(),
            fase: this._fase,
            ronda: this._fase === FASES_ENFOQUE.ENFOQUE ? this._rondas + 1 : this._rondas,
        };
    }

    /**
     * Arranca una cuenta atrás nueva (reemplaza la que hubiera y sale del modo enfoque).
     * @param {number} duracionMs
     */
    iniciar(duracionMs) {
        if (!(duracionMs > 0))
            return;
        this._fase = null;
        this._rondas = 0;
        this._arrancar(duracionMs);
    }

    /**
     * Empieza una ronda de enfoque (sigue contando las rondas si ya había una sesión).
     * @param {object} [duraciones=ENFOQUE] - Para las pruebas: las mismas claves que ENFOQUE.
     */
    iniciarEnfoque(duraciones = ENFOQUE) {
        if (this._fase === null)
            this._rondas = 0;
        this._duracionesEnfoque = duraciones;
        this._fase = FASES_ENFOQUE.ENFOQUE;
        registrarInfo(`Modo enfoque: ronda ${this._rondas + 1}.`);
        this._arrancar(duraciones.ENFOQUE_MS);
    }

    _arrancar(duracionMs) {
        this._totalMs = duracionMs;
        this._finMs = this._programador.monotonicoMs() + duracionMs;
        this._estado = ESTADOS_TEMPORIZADOR.CORRIENDO;
        const segundos = Math.round(duracionMs / 1000);
        registrarInfo(`Temporizador iniciado: ${segundos >= 60 ? `${Math.round(segundos / 60)} min` : `${segundos} s`}.`);
        this._programarTic();
        this._emitir();
    }

    /**
     * Suma tiempo (ej. "+1 min"). Si ya había terminado, vuelve a arrancar con ese tiempo.
     * @param {number} ms
     */
    sumar(ms) {
        if (this._estado === ESTADOS_TEMPORIZADOR.CORRIENDO) {
            this._finMs += ms;
            this._totalMs += ms;
        } else if (this._estado === ESTADOS_TEMPORIZADOR.PAUSADO) {
            this._restantePausadoMs += ms;
            this._totalMs += ms;
        } else {
            this.iniciar(ms);
            return;
        }
        this._emitir();
    }

    pausar() {
        if (this._estado !== ESTADOS_TEMPORIZADOR.CORRIENDO)
            return;
        this._restantePausadoMs = this._restanteMs();
        this._estado = ESTADOS_TEMPORIZADOR.PAUSADO;
        this._cancelarTic();
        this._emitir();
    }

    reanudar() {
        if (this._estado !== ESTADOS_TEMPORIZADOR.PAUSADO)
            return;
        this._finMs = this._programador.monotonicoMs() + this._restantePausadoMs;
        this._estado = ESTADOS_TEMPORIZADOR.CORRIENDO;
        this._programarTic();
        this._emitir();
    }

    /** Detiene y olvida la cuenta atrás (también quita el aviso de "tiempo cumplido"). */
    cancelar() {
        this._cancelarTic();
        this._estado = ESTADOS_TEMPORIZADOR.INACTIVO;
        this._totalMs = 0;
        this._restantePausadoMs = 0;
        this._fase = null;
        this._rondas = 0;
        this._emitir();
    }

    destruir() {
        this._cancelarTic();
        this._alCambiar = null;
    }

    // ───────────────────────── Métodos privados ─────────────────────────

    _restanteMs() {
        switch (this._estado) {
        case ESTADOS_TEMPORIZADOR.CORRIENDO:
            return Math.max(0, this._finMs - this._programador.monotonicoMs());
        case ESTADOS_TEMPORIZADOR.PAUSADO:
            return this._restantePausadoMs;
        default:
            return 0;
        }
    }

    /** Reprograma el siguiente refresco justo cuando cambie el segundo mostrado. */
    _programarTic() {
        this._cancelarTic();
        const restante = this._restanteMs();
        const hastaSiguienteSegundo = (restante % 1000) || 1000;
        this._idTic = this._programador.programar(Math.ceil(hastaSiguienteSegundo), () => {
            this._idTic = null;
            try {
                this._alTic();
            } catch (error) {
                registrarError('temporizador: tic', error);
            }
        });
    }

    _cancelarTic() {
        if (this._idTic) {
            this._programador.cancelar(this._idTic);
            this._idTic = null;
        }
    }

    _alTic() {
        if (this._estado !== ESTADOS_TEMPORIZADOR.CORRIENDO)
            return;
        if (this._restanteMs() <= 0) {
            this._terminar();
            return;
        }
        this._programarTic();
        this._emitir();
    }

    _terminar() {
        try {
            this._sonar();
        } catch (error) {
            registrarAviso(`Temporizador: no se pudo reproducir el sonido: ${error?.message ?? error}`);
        }
        // Acabó una ronda de enfoque: empieza sola el descanso.
        if (this._fase === FASES_ENFOQUE.ENFOQUE) {
            this._rondas++;
            const duraciones = this._duracionesEnfoque;
            const largo = this._rondas % duraciones.RONDAS_HASTA_DESCANSO_LARGO === 0;
            this._fase = FASES_ENFOQUE.DESCANSO;
            registrarInfo(`Modo enfoque: ronda ${this._rondas} terminada; descanso${largo ? ' largo' : ''}.`);
            this._arrancar(largo ? duraciones.DESCANSO_LARGO_MS : duraciones.DESCANSO_MS);
            return;
        }
        this._estado = ESTADOS_TEMPORIZADOR.TERMINADO;
        registrarInfo(this._fase === FASES_ENFOQUE.DESCANSO ? 'Modo enfoque: descanso terminado.' : 'Temporizador: ¡tiempo cumplido!');
        this._emitir();
    }

    _emitir() {
        try {
            this._alCambiar?.(this.resumen);
        } catch (error) {
            registrarError('temporizador: avisar a la isla', error);
        }
    }
}
