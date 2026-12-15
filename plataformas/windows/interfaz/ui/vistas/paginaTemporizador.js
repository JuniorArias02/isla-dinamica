// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaTemporizador — la misma de Ubuntu:
 *
 *   Sin temporizador:   [ Temporizador | Enfoque ]          ← dos pestañas
 *
 *     Temporizador:        00     05     00
 *                       ╭ 00 h ─ 05 min ─ 00 s ╮   (▶)    ← ruedas + Iniciar
 *                          01     06     01
 *                       (1 min) (5 min) (15 min) (30 min) ← atajos: arrancan al instante
 *
 *     Enfoque:          ◯ 25:00   Enfoque de 25 min        (▶)
 *                                 · 5 min de descanso
 *                                 · 15 min cada 4 rondas
 *
 *   En marcha / en pausa:   ◯ 4:32    ENFOQUE · RONDA 1
 *                                     Termina a las 2:53 p. m.
 *                                     [+1 min]  (⏸)  (✕)
 *
 *   Terminado:              ◯ 0:00    ¡TIEMPO CUMPLIDO!   [+1 min] [Listo]
 *
 * Las ruedas se mueven con la rueda del ratón, arrastrando o tocando el número de arriba o
 * de abajo. El anillo va naranja en el temporizador, rojo mientras se trabaja y verde en el
 * descanso; al acabar el descanso, "Otra ronda". La hora de fin sigue el formato de Windows.
 */

import {crear, crearBoton, mostrar, ponerTexto} from '../dom.js';
import {ICONOS, cambiarIcono, icono} from '../iconos.js';
import {AnilloProgreso} from '../componentes/anilloProgreso.js';
import {AJUSTES, ajuste} from '../../logica/ajustes.js';
import {ENFOQUE, ESTADOS_TEMPORIZADOR, FASES_ENFOQUE, PRESETS_TEMPORIZADOR_MIN} from '../../logica/constantes.js';
import {formatearCuentaAtras} from '../../nucleo/presentacion/formato.js';
import {protegido} from '../../nucleo/registro.js';

const UN_SEGUNDO_MS = 1000;
const UN_MINUTO_MS = 60 * UN_SEGUNDO_MS;

/** Píxeles de arrastre por cada número de la rueda. */
const PASO_ARRASTRE_PX = 18;

const PESTANAS = Object.freeze({TEMPORIZADOR: 'temporizador', ENFOQUE: 'enfoque'});

/** "5 min", "1 h" */
function textoPreset(minutos) {
    return minutos >= 60 && minutos % 60 === 0 ? `${minutos / 60} h` : `${minutos} min`;
}

const dosCifras = n => String(n).padStart(2, '0');

/** Una rueda (horas, minutos o segundos): el número de antes, el elegido y el de después. */
class Rueda {
    /**
     * @param {string} unidad - "h", "min" o "s".
     * @param {number} maximo - El último valor (después vuelve a 0).
     * @param {Function} alCambiar
     */
    constructor(unidad, maximo, alCambiar) {
        this._maximo = maximo;
        this._alCambiar = alCambiar;
        this.valor = 0;
        this._antes = crearBoton('isla-rueda-vecino', [''], () => this._mover(-1), `Menos ${unidad}`);
        this._actual = crear('span', 'isla-rueda-actual');
        this._despues = crearBoton('isla-rueda-vecino', [''], () => this._mover(1), `Más ${unidad}`);
        this.elemento = crear('div', 'isla-rueda isla-captura-clic', [
            this._antes,
            crear('div', 'isla-rueda-centro', [this._actual, crear('span', 'isla-rueda-unidad', [unidad])]),
            this._despues,
        ]);
        this.elemento.addEventListener('wheel', protegido('temporizador: rueda', evento => {
            evento.preventDefault();
            evento.stopPropagation();
            this._mover(Math.sign(evento.deltaY));
        }), {passive: false});
        this._arrastre = null;
        this.elemento.addEventListener('pointerdown', protegido('temporizador: arrastrar rueda', evento => {
            this._arrastre = {y: evento.clientY};
            this.elemento.setPointerCapture?.(evento.pointerId);
        }));
        this.elemento.addEventListener('pointermove', protegido('temporizador: arrastrando rueda', evento => {
            if (!this._arrastre)
                return;
            const pasos = Math.trunc((this._arrastre.y - evento.clientY) / PASO_ARRASTRE_PX);
            if (pasos !== 0) {
                this._arrastre.y -= pasos * PASO_ARRASTRE_PX;
                this._mover(-pasos);
            }
        }));
        const soltar = () => {
            this._arrastre = null;
        };
        this.elemento.addEventListener('pointerup', soltar);
        this.elemento.addEventListener('pointercancel', soltar);
        this._pintar();
    }

    /** @param {number} valor */
    establecer(valor) {
        this.valor = Math.min(this._maximo, Math.max(0, Math.round(valor)));
        this._pintar();
    }

    _mover(pasos) {
        const total = this._maximo + 1;
        this.valor = (this.valor + pasos + total * 10) % total;
        this._pintar();
        this._alCambiar();
    }

    _pintar() {
        const total = this._maximo + 1;
        ponerTexto(this._antes, dosCifras((this.valor - 1 + total) % total));
        ponerTexto(this._actual, dosCifras(this.valor));
        ponerTexto(this._despues, dosCifras((this.valor + 1) % total));
    }
}

export class PaginaTemporizador {
    /**
     * @param {object} acciones - {iniciar(ms), iniciarEnfoque(), pausar, reanudar, sumar(ms), cancelar}.
     */
    constructor(acciones) {
        this._acciones = acciones;
        this._estado = null;
        this._formatoHora = new Intl.DateTimeFormat(undefined, {hour: 'numeric', minute: '2-digit'});

        this._elegir = this._construirElegir();
        this._activo = this._construirActivo();
        this.elemento = crear('div', 'isla-pagina isla-pagina-temporizador', [this._elegir, this._activo]);
        this._ponerSegundos(ajuste(AJUSTES.ULTIMA_DURACION_TEMPORIZADOR_S));
    }

    // ───────────────────────── Elegir ─────────────────────────

    _construirElegir() {
        this._botonesPestana = new Map();
        const pestanas = crear('div', 'isla-temporizador-pestanas', [
            [PESTANAS.TEMPORIZADOR, 'Temporizador'], [PESTANAS.ENFOQUE, 'Enfoque'],
        ].map(([id, texto]) => {
            const boton = crearBoton('isla-temporizador-pestana', [texto], () => this._mostrarPestana(id));
            this._botonesPestana.set(id, boton);
            return boton;
        }));

        // Ruedas, Iniciar y atajos.
        const alCambiar = () => this._actualizarBotonIniciar();
        this._horas = new Rueda('h', 23, alCambiar);
        this._minutos = new Rueda('min', 59, alCambiar);
        this._segundos = new Rueda('s', 59, alCambiar);
        this._botonIniciar = crearBoton('isla-temporizador-iniciar', [icono(ICONOS.REPRODUCIR)], () => {
            const segundos = this._segundosElegidos();
            if (segundos > 0)
                this._acciones.iniciar(segundos * UN_SEGUNDO_MS);
        }, 'Iniciar');
        const atajos = PRESETS_TEMPORIZADOR_MIN.map(minutos => crearBoton('isla-temporizador-preset', [textoPreset(minutos)],
            () => this._acciones.iniciar(minutos * UN_MINUTO_MS)));
        this._panelTemporizador = crear('div', 'isla-temporizador-panel', [
            crear('div', 'isla-temporizador-fila-selector', [
                crear('div', 'isla-temporizador-ruedas', [this._horas.elemento, this._minutos.elemento, this._segundos.elemento]),
                this._botonIniciar,
            ]),
            crear('div', 'isla-temporizador-presets', atajos),
        ]);

        // Modo enfoque: la muestra, el plan y su botón.
        const muestraTexto = crear('span', 'isla-temporizador-muestra', [formatearCuentaAtras(ENFOQUE.ENFOQUE_MS)]);
        const muestra = new AnilloProgreso('isla-anillo-enfoque isla-anillo-muestra', muestraTexto);
        muestra.establecer(1, {animado: false});
        const minutosDe = ms => Math.round(ms / UN_MINUTO_MS);
        this._panelEnfoque = crear('div', 'isla-tarjeta isla-temporizador-panel-enfoque', [
            muestra.elemento,
            crear('div', 'isla-temporizador-plan', [
                crear('span', 'isla-temporizador-plan-titulo', [`Enfoque de ${minutosDe(ENFOQUE.ENFOQUE_MS)} min`]),
                ...[
                    ['descanso', `${minutosDe(ENFOQUE.DESCANSO_MS)} min de descanso`],
                    ['largo', `${minutosDe(ENFOQUE.DESCANSO_LARGO_MS)} min cada ${ENFOQUE.RONDAS_HASTA_DESCANSO_LARGO} rondas`],
                ].map(([clase, texto]) => crear('span', 'isla-temporizador-plan-linea', [
                    crear('span', `isla-temporizador-plan-punto isla-${clase}`), texto,
                ])),
            ]),
            crearBoton('isla-temporizador-iniciar isla-enfoque', [icono(ICONOS.REPRODUCIR)],
                () => this._acciones.iniciarEnfoque(), 'Iniciar el modo enfoque'),
        ]);

        const caja = crear('div', 'isla-temporizador-elegir', [pestanas, this._panelTemporizador, this._panelEnfoque]);
        this._mostrarPestana(PESTANAS.TEMPORIZADOR);
        return caja;
    }

    _mostrarPestana(id) {
        for (const [otra, boton] of this._botonesPestana)
            boton.classList.toggle('isla-activo', otra === id);
        mostrar(this._panelTemporizador, id === PESTANAS.TEMPORIZADOR);
        mostrar(this._panelEnfoque, id === PESTANAS.ENFOQUE);
        // Las pestañas tienen alto distinto: la isla se ajusta.
        this.elemento?.dispatchEvent(new CustomEvent('isla-cambio-alto', {bubbles: true}));
    }

    _ponerSegundos(total) {
        const segundos = Math.max(0, Math.round(total || 0));
        this._horas.establecer(Math.floor(segundos / 3600));
        this._minutos.establecer(Math.floor((segundos % 3600) / 60));
        this._segundos.establecer(segundos % 60);
        this._actualizarBotonIniciar();
    }

    _segundosElegidos() {
        return this._horas.valor * 3600 + this._minutos.valor * 60 + this._segundos.valor;
    }

    /** Con todo en cero no hay nada que iniciar. */
    _actualizarBotonIniciar() {
        this._botonIniciar.disabled = this._segundosElegidos() <= 0;
    }

    // ───────────────────────── En marcha ─────────────────────────

    _construirActivo() {
        this._cuenta = crear('span', 'isla-temporizador-cuenta');
        this._anillo = new AnilloProgreso('isla-anillo-temporizador isla-anillo-pagina', this._cuenta);
        this._mensaje = crear('span', 'isla-temporizador-mensaje');
        this._fin = crear('span', 'isla-temporizador-fin');

        this._botonOtraRonda = crearBoton('isla-boton-pastilla isla-temporizador-otra', ['Otra ronda'], () => this._acciones.iniciarEnfoque());
        this._botonSumar = crearBoton('isla-boton-pastilla isla-boton-claro', [icono(ICONOS.MAS, 'isla-icono-mini'), '1 min'],
            () => this._acciones.sumar(UN_MINUTO_MS));
        this._iconoPausa = icono(ICONOS.PAUSA);
        this._botonPausa = crearBoton('isla-boton-redondo isla-temporizador-pausa', [this._iconoPausa], () => {
            if (this._estado === ESTADOS_TEMPORIZADOR.CORRIENDO)
                this._acciones.pausar();
            else
                this._acciones.reanudar();
        }, 'Pausar o seguir');
        this._botonCancelar = crearBoton('isla-boton-redondo isla-boton-claro', [icono(ICONOS.CERRAR)], () => this._acciones.cancelar(), 'Cancelar');
        this._botonListo = crearBoton('isla-boton-pastilla isla-boton-claro', ['Listo'], () => this._acciones.cancelar());

        return crear('div', 'isla-temporizador-en-marcha', [
            this._anillo.elemento,
            crear('div', 'isla-temporizador-derecha', [
                this._mensaje,
                this._fin,
                crear('div', 'isla-temporizador-botones', [
                    this._botonOtraRonda, this._botonSumar, this._botonPausa, this._botonCancelar, this._botonListo,
                ]),
            ]),
        ]);
    }

    /** @param {object} vista */
    actualizar(vista) {
        const temporizador = vista.temporizador ?? {estado: ESTADOS_TEMPORIZADOR.INACTIVO, totalMs: 0, restanteMs: 0};
        const estado = temporizador.estado;
        const cambio = estado !== this._estado;
        this._estado = estado;

        const inactivo = estado === ESTADOS_TEMPORIZADOR.INACTIVO;
        mostrar(this._elegir, inactivo);
        mostrar(this._activo, !inactivo);
        if (inactivo) {
            // Al volver a elegir, las ruedas muestran la última duración usada.
            if (cambio)
                this._ponerSegundos(ajuste(AJUSTES.ULTIMA_DURACION_TEMPORIZADOR_S));
            return;
        }

        const terminado = estado === ESTADOS_TEMPORIZADOR.TERMINADO;
        const corriendo = estado === ESTADOS_TEMPORIZADOR.CORRIENDO;
        const {totalMs, restanteMs} = temporizador;
        ponerTexto(this._cuenta, formatearCuentaAtras(restanteMs));
        this._anillo.establecer(totalMs > 0 ? restanteMs / totalMs : 0);

        const fase = temporizador.fase ?? null;
        ponerTexto(this._mensaje, this._textoMensaje(estado, fase, temporizador.ronda).toUpperCase());
        ponerTexto(this._fin, corriendo ? `Termina a las ${this._formatoHora.format(new Date(Date.now() + restanteMs))}` : '');
        mostrar(this._fin, corriendo);
        // El anillo, el mensaje y la pausa van del color de la fase.
        for (const otra of Object.values(FASES_ENFOQUE))
            this._activo.classList.toggle(`isla-${otra}`, otra === fase);

        const otraRonda = terminado && fase === FASES_ENFOQUE.DESCANSO;
        mostrar(this._botonOtraRonda, otraRonda);
        mostrar(this._botonSumar, !otraRonda);
        mostrar(this._botonPausa, !terminado);
        cambiarIcono(this._iconoPausa, corriendo ? ICONOS.PAUSA : ICONOS.REPRODUCIR);
        mostrar(this._botonCancelar, !terminado);
        mostrar(this._botonListo, terminado);
    }

    _textoMensaje(estado, fase, ronda) {
        if (estado === ESTADOS_TEMPORIZADOR.PAUSADO)
            return fase === FASES_ENFOQUE.ENFOQUE ? `En pausa · ronda ${ronda}` : 'En pausa';
        if (estado === ESTADOS_TEMPORIZADOR.TERMINADO)
            return fase === FASES_ENFOQUE.DESCANSO ? 'Descanso terminado' : '¡Tiempo cumplido!';
        if (fase === FASES_ENFOQUE.ENFOQUE)
            return `Enfoque · ronda ${ronda}`;
        if (fase === FASES_ENFOQUE.DESCANSO)
            return 'Descanso';
        return 'Temporizador';
    }

    establecerVisible() {
        // Nada que encender o apagar: el temporizador ya avisa cada segundo.
    }
}
