// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaMusica — portada, título, artista, barra de progreso y controles.
 *
 * Como en Ubuntu:
 *   - Con más de un reproductor con música, arriba a la derecha salen sus iniciales en un
 *     círculo de su color: el que se ve lleva un aro y el que suena un punto verde. Tocar uno
 *     lo muestra.
 *   - Los botones toman el color de la portada (--isla-acento).
 *   - A la derecha de la barra va lo que falta de la canción ("-2:19").
 *   - Con "Letras de las canciones" encendido, la línea que suena va sobre la barra. La letra
 *     se pide solo mientras la página está a la vista; la línea cambia con el progreso y, si
 *     la siguiente llega antes del próximo refresco, con un temporizador de una vez.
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
import {animar, animarConResorte} from '../movimiento.js';
import {
    DESPLAZAMIENTO_LINEA_LETRA_PX, DURACION_LINEA_LETRA_MS, INTERVALO_PROGRESO_MS, RESORTES, TIPOS_PISTA,
} from '../../logica/constantes.js';
import {claveDeLetra, desdeMilisegundos, lineaEn, sePuedeBuscar} from '../../nucleo/dominio/letras.js';
import {formatearTranscurrido} from '../../nucleo/presentacion/formato.js';
import {protegido, registrarDepuracion} from '../../nucleo/registro.js';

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

/** Colores de los reproductores conocidos (clase `isla-fuente-<color>`); el resto, gris. */
const COLORES_FUENTES = [
    [/spotify/i, 'verde'], [/chrome|youtube/i, 'rojo'], [/edge|msedge/i, 'azul'], [/firefox/i, 'naranja'],
    [/brave/i, 'naranja'], [/vlc/i, 'naranja'], [/music|media|reproductor/i, 'rosa'], [/deezer|tidal/i, 'violeta'],
];

function colorDeFuente(nombre) {
    return COLORES_FUENTES.find(([patron]) => patron.test(nombre))?.[1] ?? 'gris';
}

/** "Microsoft Edge" → "E" (la marca, no el fabricante); "Spotify" → "S". */
function inicialDe(nombre) {
    const palabras = String(nombre ?? '?').replace(/^microsoft\s+/i, '').trim();
    return (palabras[0] ?? '?').toUpperCase();
}

export class PaginaMusica {
    /**
     * @param {object} acciones - {alternar, anterior, siguiente, irAPosicion(ms), mostrarReproductor,
     *   elegirFuente(id), letrasActivas() → bool, obtenerLetras(pista) → Promise<letra|null>}.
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
        this._fuentes = crear('div', 'isla-musica-fuentes');
        this._claveFuentes = '';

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
        this._lineaLetra = crear('span', 'isla-musica-letra');
        mostrar(this._lineaLetra, false);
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
            this._fuentes,
        ]);
        cabecera.addEventListener('click', protegido('música: traer el reproductor', evento => {
            evento.stopPropagation();
            this._acciones.mostrarReproductor();
        }));

        this.elemento = crear('div', 'isla-pagina isla-pagina-musica', [
            cabecera,
            this._lineaLetra,
            this._filaProgreso,
            crear('div', 'isla-musica-controles', [this._botonAnterior, this._botonAlternar, this._botonSiguiente]),
        ]);

        this._pista = null;
        this._visible = false;
        this._idProgreso = 0;
        /** Letra de la canción que se muestra: {clave, lineas|null, indice}. */
        this._letra = null;
        this._idLinea = 0;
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
        this._mostrarFuentes(pista?.fuentes ?? []);
        this._sincronizarLetra();
        this._refrescarProgreso();
        this._programarProgreso();
    }

    /** @param {boolean} visible - Si esta página es la que se ve. */
    establecerVisible(visible) {
        this._visible = visible;
        this._onda.establecerActiva(visible && !this._pista?.cargando && Boolean(this._pista?.reproduciendo));
        this._sincronizarLetra();
        this._refrescarProgreso();
        this._programarProgreso();
    }

    destruir() {
        this._cancelarProgreso();
        this._detenerLinea();
        this._esqueletoTitulo.destruir();
        this._esqueletoArtista.destruir();
        this._caratula.destruir();
        this._onda.destruir();
    }

    /** Los reproductores abiertos (si hay más de uno). Solo se rehacen si cambian. */
    _mostrarFuentes(fuentes) {
        const clave = JSON.stringify(fuentes);
        if (clave === this._claveFuentes)
            return;
        this._claveFuentes = clave;
        this._fuentes.replaceChildren(...fuentes.map(fuente => {
            const clases = ['isla-musica-fuente', 'isla-captura-clic', `isla-fuente-${colorDeFuente(fuente.nombre)}`];
            if (fuente.elegida)
                clases.push('isla-elegida');
            const boton = crearBoton(clases.join(' '), [
                crear('span', 'isla-musica-fuente-letra', [inicialDe(fuente.nombre)]),
                fuente.reproduciendo ? crear('span', 'isla-musica-fuente-punto') : null,
            ], () => this._acciones.elegirFuente(fuente.id), fuente.nombre);
            boton.title = fuente.nombre;
            return boton;
        }));
        mostrar(this._fuentes, fuentes.length > 1);
    }

    _refrescarProgreso() {
        const pista = this._pista;
        if (!pista?.duracionMs)
            return;
        const posicion = posicionActualMs(pista);
        this._barra.establecer(posicion / pista.duracionMs, {duracion: 0});
        ponerTexto(this._transcurrido, formatearTranscurrido(posicion));
        ponerTexto(this._restante, `-${formatearTranscurrido(pista.duracionMs - posicion)}`);
        this._mostrarLineaEn(posicion);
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

    // ───────────────────────── Letra ─────────────────────────

    /**
     * La fila de la letra se ve (con su alto fijo) mientras el ajuste está encendido y la
     * canción se puede buscar; así la isla no cambia de alto cuando llega la letra.
     */
    _sincronizarLetra() {
        const pista = this._pista;
        const activas = Boolean(this._acciones.letrasActivas?.());
        const datos = desdeMilisegundos(pista);
        const usar = activas && pista?.tipo !== TIPOS_PISTA.AUDIO && !pista?.cargando && sePuedeBuscar(datos);
        if (usar === this._lineaLetra.classList.contains('isla-oculto')) {
            mostrar(this._lineaLetra, usar);
            this.elemento.dispatchEvent(new CustomEvent('isla-cambio-alto', {bubbles: true}));
        }
        if (!usar) {
            this._detenerLinea();
            if (!pista || pista.tipo === TIPOS_PISTA.AUDIO || !activas)
                this._letra = null;
            return;
        }
        const clave = claveDeLetra(datos);
        if (this._letra?.clave === clave)
            return;
        this._detenerLinea();
        this._letra = null;
        this._ponerLinea('♪', true);
        // Solo se pide mirando la página (si no, nada sale a internet).
        if (!this._visible)
            return;
        this._letra = {clave, lineas: null, indice: -2};
        this._acciones.obtenerLetras(pista).then(protegido('música: letra recibida', letra => {
            if (this._letra?.clave !== clave)
                return;
            this._letra.lineas = letra?.lineas ?? null;
            if (!this._letra.lineas)
                this._ponerLinea('Sin letra para esta canción', true);
            else
                this._mostrarLineaEn(posicionActualMs(this._pista));
        })).catch(error => registrarDepuracion(`Letra no disponible: ${error.message}`));
    }

    /**
     * Muestra la línea que suena en `ms` y prepara el cambio a la siguiente si llega antes
     * del próximo refresco de la barra.
     * @param {number} ms
     */
    _mostrarLineaEn(ms) {
        const lineas = this._letra?.lineas;
        if (!lineas || this._lineaLetra.classList.contains('isla-oculto'))
            return;
        const indice = lineaEn(lineas, ms);
        if (indice !== this._letra.indice) {
            this._letra.indice = indice;
            this._ponerLinea(indice >= 0 && lineas[indice].texto ? lineas[indice].texto : '♪', false);
        }
        this._detenerLinea();
        const siguiente = lineas[indice + 1];
        const falta = siguiente ? siguiente.ms - ms : Infinity;
        if (this._visible && this._pista?.reproduciendo && falta > 0 && falta < INTERVALO_PROGRESO_MS) {
            this._idLinea = setTimeout(protegido('música: siguiente línea de la letra', () => {
                this._idLinea = 0;
                this._mostrarLineaEn(siguiente.ms);
            }), Math.ceil(falta));
        }
    }

    _ponerLinea(texto, apagada) {
        this._lineaLetra.classList.toggle('isla-apagada', apagada);
        if (this._lineaLetra.textContent === texto)
            return;
        ponerTexto(this._lineaLetra, texto);
        if (this._visible) {
            // Fundido con `animar`; el cambio de posición, con resorte (CONTRIBUIR, Animaciones).
            animar(this._lineaLetra, {'opacity': '0', 'translate': `0 ${DESPLAZAMIENTO_LINEA_LETRA_PX}px`}, {duracion: 0});
            animar(this._lineaLetra, {'opacity': '1'}, {duracion: DURACION_LINEA_LETRA_MS});
            animarConResorte(this._lineaLetra, {'translate': '0 0'}, {resorte: RESORTES.CAPSULA});
        }
    }

    _detenerLinea() {
        if (this._idLinea) {
            clearTimeout(this._idLinea);
            this._idLinea = 0;
        }
    }
}
