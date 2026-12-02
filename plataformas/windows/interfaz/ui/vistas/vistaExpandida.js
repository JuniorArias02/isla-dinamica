// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * VistaExpandida — la isla abierta: un carrusel de páginas (Calendario, Clima, Música,
 * Notificaciones, Temporizador) con puntos debajo. Al cambiar de página avisa con `alCambiarPagina`
 * para que la isla ajuste su alto a la página nueva.
 */

import {crear} from '../dom.js';
import {animar, animarConResorte} from '../movimiento.js';
import {PaginaCalendario} from './paginaCalendario.js';
import {PaginaClima} from './paginaClima.js';
import {PaginaMusica} from './paginaMusica.js';
import {PaginaNotificaciones} from './paginaNotificaciones.js';
import {PaginaTemporizador} from './paginaTemporizador.js';
import {ACTIVIDADES, ESTADOS_TEMPORIZADOR, RESORTES} from '../../logica/constantes.js';
import {protegido} from '../../nucleo/registro.js';

/** Nombres de las páginas, en el orden del carrusel. */
export const PAGINAS = Object.freeze({
    CALENDARIO: 'calendario',
    CLIMA: 'clima',
    MUSICA: 'musica',
    NOTIFICACIONES: 'notificaciones',
    TEMPORIZADOR: 'temporizador',
});

/** Qué página abre cada actividad de la cápsula. */
const PAGINA_DE_ACTIVIDAD = Object.freeze({
    [ACTIVIDADES.HORA]: PAGINAS.CALENDARIO,
    [ACTIVIDADES.MUSICA]: PAGINAS.MUSICA,
    [ACTIVIDADES.AUDIO]: PAGINAS.MUSICA,
    [ACTIVIDADES.TEMPORIZADOR]: PAGINAS.TEMPORIZADOR,
});

export class VistaExpandida {
    /**
     * @param {object} acciones - {calendario: {...}, clima: {...}, multimedia: {...}, notificaciones: {...}, temporizador: {...}}.
     * @param {Function} alCambiarPagina - Se llama tras cambiar de página.
     */
    constructor(acciones, alCambiarPagina) {
        this._paginas = {
            [PAGINAS.CALENDARIO]: new PaginaCalendario(acciones.calendario),
            [PAGINAS.CLIMA]: new PaginaClima(acciones.clima),
            [PAGINAS.MUSICA]: new PaginaMusica(acciones.multimedia),
            [PAGINAS.NOTIFICACIONES]: new PaginaNotificaciones(acciones.notificaciones),
            [PAGINAS.TEMPORIZADOR]: new PaginaTemporizador(acciones.temporizador),
        };
        this._alCambiarPagina = alCambiarPagina;
        this._pista = crear('div', 'isla-carrusel-pista', Object.values(this._paginas).map(pagina => pagina.elemento));
        this._puntos = crear('div', 'isla-carrusel-puntos');
        this._carrusel = crear('div', 'isla-carrusel', [this._pista]);
        this.elemento = crear('div', 'isla-expandida', [this._carrusel, this._puntos]);

        this._disponibles = [PAGINAS.CALENDARIO];
        this._actual = PAGINAS.CALENDARIO;
    }

    /** @returns {string} Página que se ve (PAGINAS). */
    get paginaActual() {
        return this._actual;
    }

    /** @returns {HTMLElement} Elemento de la página que se ve (para medir su alto). */
    get elementoActual() {
        return this._paginas[this._actual].elemento;
    }

    /**
     * Alto que necesita la isla para la página actual. Debe llamarse con la vista en el
     * documento (la isla la mide dentro de su medidor). Ajusta también el alto del carrusel,
     * para que las páginas más altas no empujen los puntos fuera de la isla.
     * @returns {number} Píxeles.
     */
    altoNecesario() {
        const altoPagina = this.elementoActual.offsetHeight;
        this._carrusel.style.height = `${altoPagina}px`;
        const estilo = getComputedStyle(this.elemento);
        const conPuntos = !this._puntos.classList.contains('isla-oculto');
        const altoPuntos = conPuntos ? this._puntos.offsetHeight + parseFloat(getComputedStyle(this._puntos).marginTop || '0') : 0;
        return altoPagina + altoPuntos + parseFloat(estilo.paddingTop) + parseFloat(estilo.paddingBottom);
    }

    /**
     * @param {object} vista - Vista del controlador.
     */
    actualizar(vista) {
        const temporizadorEnMarcha = [ESTADOS_TEMPORIZADOR.CORRIENDO, ESTADOS_TEMPORIZADOR.PAUSADO].includes(vista.temporizador?.estado);
        const disponibles = [PAGINAS.CALENDARIO];
        if (vista.clima)
            disponibles.push(PAGINAS.CLIMA);
        if (vista.pista || vista.audio)
            disponibles.push(PAGINAS.MUSICA);
        if (vista.notificaciones?.length > 0)
            disponibles.push(PAGINAS.NOTIFICACIONES);
        disponibles.push(PAGINAS.TEMPORIZADOR);
        // Si la pista desaparece estando en su página, se vuelve a la primera.
        this._disponibles = disponibles;
        if (!disponibles.includes(this._actual))
            this._actual = disponibles[0];

        for (const [nombre, pagina] of Object.entries(this._paginas)) {
            pagina.elemento.classList.toggle('isla-oculto', !disponibles.includes(nombre));
            pagina.actualizar(vista);
        }
        this.elemento.classList.toggle('isla-temporizador-activo', temporizadorEnMarcha);
        this._dibujarPuntos();
        this._colocar({animado: false});
    }

    /**
     * Al abrir: va a la página de la actividad que se veía en la cápsula (o a la pedida).
     * @param {string} actividad - ACTIVIDADES.
     * @param {string|null} [paginaPedida] - Una de PAGINAS (p. ej. tras tocar una notificación).
     */
    abrirEn(actividad, paginaPedida = null) {
        const pagina = paginaPedida ?? PAGINA_DE_ACTIVIDAD[actividad] ?? PAGINAS.CALENDARIO;
        this._actual = this._disponibles.includes(pagina) ? pagina : this._disponibles[0];
        this._dibujarPuntos();
        this._colocar({animado: false});
        this._avisarVisibles();
    }

    /**
     * @param {number} direccion - +1 siguiente, -1 anterior.
     * @returns {boolean} true si cambió.
     */
    cambiarPagina(direccion) {
        const indice = this._disponibles.indexOf(this._actual) + direccion;
        if (indice < 0 || indice >= this._disponibles.length)
            return false;
        this._irA(this._disponibles[indice]);
        return true;
    }

    /** La isla se cerró: las páginas apagan lo que solo corre a la vista. */
    alCerrar() {
        for (const pagina of Object.values(this._paginas))
            pagina.establecerVisible(false);
    }

    destruir() {
        for (const pagina of Object.values(this._paginas))
            pagina.destruir?.();
    }

    _irA(pagina) {
        if (pagina === this._actual)
            return;
        this._actual = pagina;
        this._dibujarPuntos();
        this._colocar({animado: true});
        this._avisarVisibles();
        this._alCambiarPagina?.();
    }

    _avisarVisibles() {
        for (const [nombre, pagina] of Object.entries(this._paginas))
            pagina.establecerVisible(nombre === this._actual);
    }

    _colocar({animado}) {
        const indice = Math.max(0, this._disponibles.indexOf(this._actual));
        const destino = {transform: `translateX(${-indice * 100}%)`};
        if (animado)
            animarConResorte(this._pista, destino, {resorte: RESORTES.CAPSULA});
        else
            animar(this._pista, destino, {duracion: 0});
        for (const [nombre, pagina] of Object.entries(this._paginas))
            pagina.elemento.classList.toggle('isla-pagina-actual', nombre === this._actual);
    }

    _dibujarPuntos() {
        const puntos = this._disponibles.map(nombre => {
            const punto = crear('button', `isla-carrusel-punto isla-captura-clic${nombre === this._actual ? ' isla-activo' : ''}`);
            punto.type = 'button';
            punto.setAttribute('aria-label', nombre);
            punto.addEventListener('click', protegido('carrusel: punto', evento => {
                evento.stopPropagation();
                this._irA(nombre);
            }));
            return punto;
        });
        this._puntos.replaceChildren(...puntos);
        this._puntos.classList.toggle('isla-oculto', puntos.length < 2);
    }
}
