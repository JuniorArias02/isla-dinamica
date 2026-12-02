// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaMusica — portada, título, artista, barra de progreso y controles.
 *
 * Excepción a "nada de sondeo" (igual que en Ubuntu): la barra se refresca una vez por
 * segundo, SOLO mientras esta página se ve y la música suena. La posición se calcula a
 * partir de la última que dio Windows (`posicionMs` + tiempo transcurrido desde `posicionEn`).
 */

import {crear, crearBoton, mostrar, ponerTexto} from '../dom.js';
import {ICONOS, cambiarIcono, icono} from '../iconos.js';
import {BarraNivel} from '../componentes/barraNivel.js';
import {Caratula} from '../componentes/caratula.js';
import {Esqueleto} from '../componentes/esqueleto.js';
import {Onda} from '../componentes/onda.js';
import {INTERVALO_PROGRESO_MS} from '../../logica/constantes.js';
import {formatearTranscurrido} from '../../nucleo/presentacion/formato.js';
import {protegido} from '../../nucleo/registro.js';

/**
 * Posición actual estimada de la pista.
 * @param {object} pista
 * @returns {number} Milisegundos.
 */
export function posicionActualMs(pista) {
    if (!pista?.duracionMs)
        return 0;
    const transcurrido = pista.reproduciendo && pista.posicionEn ? Date.now() - pista.posicionEn : 0;
    return Math.min(pista.duracionMs, Math.max(0, (pista.posicionMs ?? 0) + transcurrido));
}

export class PaginaMusica {
    /**
     * @param {object} acciones - {alternar, anterior, siguiente, irAPosicion(ms), mostrarReproductor}.
     */
    constructor(acciones) {
        this._acciones = acciones;
        this._caratula = new Caratula('isla-caratula-grande');
        this._titulo = crear('span', 'isla-musica-titulo');
        this._artista = crear('span', 'isla-musica-artista');
        // Mientras carga la canción siguiente: dos barras grises en lugar de título y artista.
        this._esqueletoTitulo = new Esqueleto('isla-esqueleto-titulo');
        this._esqueletoArtista = new Esqueleto('isla-esqueleto-artista');
        this._onda = new Onda();

        this._barra = new BarraNivel('isla-barra-progreso');
        this._barra.elemento.addEventListener('click', protegido('música: buscar en la barra', evento => {
            evento.stopPropagation();
            if (!this._pista?.puedeBuscar)
                return;
            const caja = this._barra.elemento.getBoundingClientRect();
            const fraccion = (evento.clientX - caja.left) / caja.width;
            this._acciones.irAPosicion(Math.round(fraccion * this._pista.duracionMs));
        }));
        this._transcurrido = crear('span', 'isla-musica-tiempo');
        this._restante = crear('span', 'isla-musica-tiempo');
        this._filaProgreso = crear('div', 'isla-musica-progreso', [this._transcurrido, this._barra.elemento, this._restante]);

        this._botonAnterior = crearBoton('isla-boton-control', [icono(ICONOS.ANTERIOR)], () => this._acciones.anterior(), 'Anterior');
        this._iconoAlternar = icono(ICONOS.PAUSA);
        this._botonAlternar = crearBoton('isla-boton-control isla-boton-control-grande', [this._iconoAlternar], () => this._acciones.alternar(), 'Reproducir o pausar');
        this._botonSiguiente = crearBoton('isla-boton-control', [icono(ICONOS.SIGUIENTE)], () => this._acciones.siguiente(), 'Siguiente');

        const cabecera = crear('div', 'isla-musica-cabecera', [
            this._caratula.elemento,
            crear('div', 'isla-musica-textos', [
                this._titulo, this._esqueletoTitulo.elemento, this._artista, this._esqueletoArtista.elemento,
            ]),
            this._onda.elemento,
        ]);
        cabecera.addEventListener('click', protegido('música: traer el reproductor', evento => {
            evento.stopPropagation();
            this._acciones.mostrarReproductor();
        }));

        this.elemento = crear('div', 'isla-pagina isla-pagina-musica', [
            cabecera,
            this._filaProgreso,
            crear('div', 'isla-musica-controles', [this._botonAnterior, this._botonAlternar, this._botonSiguiente]),
        ]);

        this._pista = null;
        this._visible = false;
        this._idProgreso = 0;
    }

    /** @param {object} vista */
    actualizar(vista) {
        const pista = vista.pista;
        this._pista = pista;
        const cargando = Boolean(pista?.cargando);
        this._caratula.actualizar(pista?.portada ?? null);
        this._caratula.establecerCargando(cargando);
        ponerTexto(this._titulo, pista?.titulo ?? 'Nada sonando');
        ponerTexto(this._artista, pista?.artista || pista?.aplicacion || '');
        mostrar(this._titulo, !cargando);
        mostrar(this._artista, !cargando);
        this._esqueletoTitulo.establecerVisible(cargando);
        this._esqueletoArtista.establecerVisible(cargando);
        mostrar(this._onda.elemento, !cargando);
        this._onda.establecerActiva(this._visible && !cargando && Boolean(pista?.reproduciendo));
        cambiarIcono(this._iconoAlternar, pista?.reproduciendo ? ICONOS.PAUSA : ICONOS.REPRODUCIR);
        this._botonAnterior.disabled = !pista?.puedeAnterior;
        this._botonSiguiente.disabled = !pista?.puedeSiguiente;
        this._botonAlternar.disabled = !pista?.puedeAlternar;
        // Mientras carga, la fila de progreso se queda (vacía): así la isla no cambia de alto.
        mostrar(this._filaProgreso, Boolean(pista?.duracionMs) || cargando);
        this._filaProgreso.classList.toggle('isla-cargando', cargando);
        if (cargando) {
            this._barra.establecer(0, {duracion: 0});
            ponerTexto(this._transcurrido, '');
            ponerTexto(this._restante, '');
        }
        this._barra.elemento.classList.toggle('isla-buscable', Boolean(pista?.puedeBuscar));
        this._refrescarProgreso();
        this._programarProgreso();
    }

    /** @param {boolean} visible - Si esta página es la que se ve. */
    establecerVisible(visible) {
        this._visible = visible;
        this._onda.establecerActiva(visible && !this._pista?.cargando && Boolean(this._pista?.reproduciendo));
        this._programarProgreso();
    }

    destruir() {
        this._cancelarProgreso();
        this._esqueletoTitulo.destruir();
        this._esqueletoArtista.destruir();
        this._caratula.destruir();
        this._onda.destruir();
    }

    _refrescarProgreso() {
        const pista = this._pista;
        if (!pista?.duracionMs)
            return;
        const posicion = posicionActualMs(pista);
        this._barra.establecer(posicion / pista.duracionMs, {duracion: 0});
        ponerTexto(this._transcurrido, formatearTranscurrido(posicion));
        ponerTexto(this._restante, `-${formatearTranscurrido(pista.duracionMs - posicion)}`);
    }

    /** Un único refresco programado a la vez; solo si se ve y suena. */
    _programarProgreso() {
        this._cancelarProgreso();
        if (!this._visible || !this._pista?.reproduciendo || !this._pista?.duracionMs)
            return;
        this._idProgreso = setTimeout(protegido('música: progreso', () => {
            this._idProgreso = 0;
            this._refrescarProgreso();
            this._programarProgreso();
        }), INTERVALO_PROGRESO_MS);
    }

    _cancelarProgreso() {
        if (this._idProgreso) {
            clearTimeout(this._idProgreso);
            this._idProgreso = 0;
        }
    }
}
