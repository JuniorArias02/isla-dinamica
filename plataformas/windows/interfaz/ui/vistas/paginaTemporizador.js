// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaTemporizador — elegir una duración (atajos y la última usada) o, si está en
 * marcha, el aro con la cuenta atrás y los botones pausar, +1 min y cancelar.
 */

import {crear, crearBoton, mostrar, ponerTexto} from '../dom.js';
import {ICONOS, cambiarIcono, icono} from '../iconos.js';
import {AnilloProgreso} from '../componentes/anilloProgreso.js';
import {AJUSTES, ajuste} from '../../logica/ajustes.js';
import {ESTADOS_TEMPORIZADOR, PRESETS_TEMPORIZADOR_MIN} from '../../logica/constantes.js';
import {formatearCuentaAtras, formatearDuracionMin} from '../../nucleo/presentacion/formato.js';

const MS_POR_MINUTO = 60 * 1000;

export class PaginaTemporizador {
    /**
     * @param {object} acciones - {iniciar(ms), pausar, reanudar, sumar(ms), cancelar}.
     */
    constructor(acciones) {
        this._acciones = acciones;

        // Sin cuenta atrás: atajos y "la última".
        this._botonUltima = crearBoton('isla-boton-pastilla isla-boton-naranja isla-temporizador-iniciar', [''], () => {
            this._acciones.iniciar(ajuste(AJUSTES.ULTIMA_DURACION_TEMPORIZADOR_S) * 1000);
        });
        const atajos = PRESETS_TEMPORIZADOR_MIN.map(minutos => crearBoton(
            'isla-boton-pastilla isla-boton-claro', [`${minutos} min`], () => this._acciones.iniciar(minutos * MS_POR_MINUTO)));
        this._eleccion = crear('div', 'isla-temporizador-eleccion', [
            crear('span', 'isla-pagina-titulo', ['Temporizador']),
            crear('div', 'isla-temporizador-atajos', atajos),
            this._botonUltima,
        ]);

        // En marcha.
        this._cuenta = crear('span', 'isla-temporizador-cuenta');
        this._anillo = new AnilloProgreso('isla-anillo-temporizador isla-anillo-pagina', this._cuenta);
        this._iconoPausa = icono(ICONOS.PAUSA);
        this._botonPausa = crearBoton('isla-boton-redondo isla-boton-naranja', [this._iconoPausa], () => {
            if (this._estado === ESTADOS_TEMPORIZADOR.CORRIENDO)
                this._acciones.pausar();
            else
                this._acciones.reanudar();
        }, 'Pausar o seguir');
        this._marcha = crear('div', 'isla-temporizador-marcha', [
            this._anillo.elemento,
            crear('div', 'isla-temporizador-botones', [
                this._botonPausa,
                crearBoton('isla-boton-pastilla isla-boton-claro', [icono(ICONOS.MAS, 'isla-icono-mini'), '1 min'], () => this._acciones.sumar(MS_POR_MINUTO)),
                crearBoton('isla-boton-redondo isla-boton-claro', [icono(ICONOS.DETENER)], () => this._acciones.cancelar(), 'Cancelar'),
            ]),
        ]);

        this.elemento = crear('div', 'isla-pagina isla-pagina-temporizador', [this._eleccion, this._marcha]);
        this._estado = ESTADOS_TEMPORIZADOR.INACTIVO;
    }

    /** @param {object} vista */
    actualizar(vista) {
        const temporizador = vista.temporizador ?? {estado: ESTADOS_TEMPORIZADOR.INACTIVO, totalMs: 0, restanteMs: 0};
        this._estado = temporizador.estado;
        const enMarcha = temporizador.estado === ESTADOS_TEMPORIZADOR.CORRIENDO || temporizador.estado === ESTADOS_TEMPORIZADOR.PAUSADO;
        mostrar(this._eleccion, !enMarcha);
        mostrar(this._marcha, enMarcha);
        ponerTexto(this._botonUltima, `Iniciar ${formatearDuracionMin(ajuste(AJUSTES.ULTIMA_DURACION_TEMPORIZADOR_S) / 60)}`);
        if (!enMarcha)
            return;
        ponerTexto(this._cuenta, formatearCuentaAtras(temporizador.restanteMs));
        cambiarIcono(this._iconoPausa, temporizador.estado === ESTADOS_TEMPORIZADOR.CORRIENDO ? ICONOS.PAUSA : ICONOS.REPRODUCIR);
        if (temporizador.totalMs > 0)
            this._anillo.establecer(temporizador.restanteMs / temporizador.totalMs);
    }

    establecerVisible() {
        // Nada que encender o apagar: el temporizador ya avisa cada segundo.
    }
}
