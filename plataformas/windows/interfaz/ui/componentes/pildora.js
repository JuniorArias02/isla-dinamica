// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pildora — lo que se ve dentro de la cápsula: la hora (con el clima, si se pidió), la música, el audio de un chat
 * o la cuenta atrás. Pieza visual: recibe la actividad y los datos ya decididos
 * por el controlador; no decide nada.
 */

import {crear, mostrar, ponerTexto} from '../dom.js';
import {ICONOS, icono} from '../iconos.js';
import {Caratula} from './caratula.js';
import {Esqueleto} from './esqueleto.js';
import {cambiarIconoClima, iconoClima} from './iconoClima.js';
import {Onda} from './onda.js';
import {ACTIVIDADES, ESTADOS_TEMPORIZADOR} from '../../logica/constantes.js';
import {formatearCuentaAtras} from '../../nucleo/presentacion/formato.js';
import {formatearTemperatura} from '../../nucleo/dominio/clima.js';

export class Pildora {
    constructor() {
        // Hora (y, si el usuario lo eligió, el clima: "☀ 24°  10:42")
        this._hora = crear('span', 'isla-pildora-hora');
        this._iconoClima = iconoClima('isla-clima-icono-mini');
        this._temperatura = crear('span', 'isla-pildora-temperatura');
        this._clima = crear('span', 'isla-pildora-clima isla-oculto', [this._iconoClima, this._temperatura]);
        this._vistaHora = crear('div', 'isla-pildora-vista isla-pildora-reposo', [this._clima, this._hora]);

        // Música
        this._caratula = new Caratula('isla-caratula-mini');
        this._titulo = crear('span', 'isla-pildora-titulo');
        // Mientras carga la canción siguiente: barra gris en lugar del título.
        this._esqueleto = new Esqueleto('isla-esqueleto-capsula');
        this._onda = new Onda();
        this._vistaMusica = crear('div', 'isla-pildora-vista isla-pildora-musica', [
            this._caratula.elemento, this._titulo, this._esqueleto.elemento, this._onda.elemento,
        ]);

        // Audio de un chat (nota de voz)
        this._tituloAudio = crear('span', 'isla-pildora-titulo');
        this._ondaAudio = new Onda();
        this._vistaAudio = crear('div', 'isla-pildora-vista isla-pildora-audio', [
            icono(ICONOS.NOTA, 'isla-pildora-icono-audio'), this._tituloAudio, this._ondaAudio.elemento,
        ]);

        // Temporizador
        this._cuenta = crear('span', 'isla-pildora-cuenta');
        this._vistaTemporizador = crear('div', 'isla-pildora-vista isla-pildora-temporizador', [
            icono(ICONOS.TEMPORIZADOR, 'isla-pildora-icono-temporizador'), this._cuenta,
        ]);

        this._vistas = {
            [ACTIVIDADES.HORA]: this._vistaHora,
            [ACTIVIDADES.MUSICA]: this._vistaMusica,
            [ACTIVIDADES.AUDIO]: this._vistaAudio,
            [ACTIVIDADES.TEMPORIZADOR]: this._vistaTemporizador,
        };
        this.elemento = crear('div', 'isla-pildora', Object.values(this._vistas));
        this._actividad = null;
    }

    /** @returns {string|null} Actividad que se ve ahora (ACTIVIDADES). */
    get actividad() {
        return this._actividad;
    }

    /**
     * @param {string} actividad - ACTIVIDADES.HORA, MUSICA, AUDIO o TEMPORIZADOR.
     * @param {object} vista - La vista completa del controlador.
     */
    actualizar(actividad, vista) {
        const conocida = actividad in this._vistas ? actividad : ACTIVIDADES.HORA;
        this._actividad = conocida;
        for (const [nombre, elemento] of Object.entries(this._vistas))
            elemento.classList.toggle('isla-oculto', nombre !== conocida);

        ponerTexto(this._hora, vista.reloj?.hora ?? '');
        const datosClima = vista.clima?.enReposo ? vista.clima.datos : null;
        mostrar(this._clima, Boolean(datosClima));
        cambiarIconoClima(this._iconoClima, datosClima?.icono ?? null);
        ponerTexto(this._temperatura, datosClima ? formatearTemperatura(datosClima.temperatura) : '');

        const pista = vista.pista;
        const musica = conocida === ACTIVIDADES.MUSICA;
        const cargando = musica && Boolean(pista?.cargando);
        this._caratula.actualizar(pista?.portada ?? null);
        this._caratula.establecerCargando(cargando);
        ponerTexto(this._titulo, cargando ? '' : (pista?.titulo ?? ''));
        mostrar(this._titulo, !cargando);
        this._esqueleto.establecerVisible(cargando);
        mostrar(this._onda.elemento, !cargando);
        this._onda.establecerActiva(musica && !cargando && Boolean(pista?.reproduciendo));

        ponerTexto(this._tituloAudio, vista.audio?.appAudio?.nombre ?? 'Audio');
        this._ondaAudio.establecerActiva(conocida === ACTIVIDADES.AUDIO && Boolean(vista.audio?.reproduciendo));

        const temporizador = vista.temporizador;
        ponerTexto(this._cuenta, formatearCuentaAtras(temporizador?.restanteMs ?? 0));
        this._vistaTemporizador.classList.toggle('isla-pausado', temporizador?.estado === ESTADOS_TEMPORIZADOR.PAUSADO);
    }

    destruir() {
        this._esqueleto.destruir();
        this._caratula.destruir();
        this._onda.destruir();
        this._ondaAudio.destruir();
    }
}
