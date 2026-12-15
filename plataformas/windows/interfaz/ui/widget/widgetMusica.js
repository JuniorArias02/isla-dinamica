// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * WidgetMusica (capa 1: presentación) — la música en un recuadro que se pone en cualquier
 * parte de la pantalla (como en Ubuntu):
 *
 *   Pequeño:  ╭──────────────────────────────╮
 *             │ [▣] Canción               (⏸) │   portada, título, artista y pausar/reanudar
 *             │     Artista                   │
 *             ╰──────────────────────────────╯
 *   Abierto:  la página Música de la isla, igual (portada, letra, barra, anterior/siguiente…).
 *
 * - Tiene el fondo de la isla (clase `isla-forma` bajo las clases del estilo): cada estilo,
 *   tema y forma lo pinta igual que a la isla, con el tinte de la portada.
 * - Arrastrarlo lo mueve (el sitio lo guarda la raíz). Tocarlo lo abre; con el puntero fuera
 *   unos segundos, vuelve a ser pequeño (un temporizador de una vez, no un sondeo).
 * - Abrir y encoger se animan como la isla: la tarjeta cambia de tamaño con resortes y el
 *   contenido sale y entra con un fundido. La ventana de Windows no se anima (cambiarla
 *   fotograma a fotograma da tirones): crece de golpe antes (transparente, sin que se note),
 *   la tarjeta se anima dentro y, al terminar, la ventana se ajusta a ella. Pegada al borde de
 *   la pantalla, la ventana se corre y la tarjeta crece hacia dentro.
 * - Las acciones llegan en `acciones`: las de la página Música ({alternar, anterior, siguiente,
 *   irAPosicion, mostrarReproductor, elegirFuente, letrasActivas, obtenerLetras}) y las de la
 *   ventana ({arrastrar, tamano(ancho, alto)}).
 */

import {crear, crearBoton, mostrar, ponerTexto} from '../dom.js';
import {ICONOS, cambiarIcono, icono} from '../iconos.js';
import {Caratula} from '../componentes/caratula.js';
import {LuzVidrio} from '../componentes/luzVidrio.js';
import {clasesDeRaiz, coloresDeEstilo, definicionDe} from '../estilos/estilos.js';
import {animar} from '../movimiento.js';
import {PaginaMusica} from '../vistas/paginaMusica.js';
import {AJUSTES, ajuste} from '../../logica/ajustes.js';
import {animarConResorte} from '../movimiento.js';
import {
    ANCHO_EXPANDIDO_PX, DURACION_CAMBIO_COLOR_MS, DURACION_CONTENIDO_ENTRADA_MS, DURACION_CONTENIDO_SALIDA_MS,
    ESCALA_ENTRADA_CONTENIDO, ESCALA_SALIDA_CONTENIDO, RADIO_TARJETA_PX, RADIOS_FORMA, RESORTES, RETRASO_CONTENIDO_MS,
    WIDGET_MUSICA,
} from '../../logica/constantes.js';
import {protegido, registrarError} from '../../nucleo/registro.js';

/** Sin color de portada: el acento de siempre. */
const ACENTO_NEUTRO = 'rgba(255, 255, 255, 0.9)';

export class WidgetMusica {
    /** @param {object} acciones - Ver la cabecera. */
    constructor(acciones) {
        this._acciones = acciones;
        this._pista = null;
        this._abierto = false;
        this._idEncoger = 0;
        /** El tamaño al que va la tarjeta ("ancho x alto") y un turno por cada cambio. */
        this._destino = '';
        this._turno = 0;
        /** Dónde se apretó el botón (para distinguir tocar de arrastrar). */
        this._apretado = null;

        this._caratula = new Caratula('isla-widget-caratula');
        this._titulo = crear('span', 'isla-widget-titulo');
        this._artista = crear('span', 'isla-widget-artista');
        this._iconoAlternar = icono(ICONOS.PAUSA);
        this._compacto = crear('div', 'isla-widget-fila isla-widget-capa', [
            this._caratula.elemento,
            crear('div', 'isla-widget-textos', [this._titulo, this._artista]),
            crearBoton('isla-widget-boton', [this._iconoAlternar], () => acciones.alternar(), 'Pausar o reanudar'),
        ]);

        // Abierto: la misma página que la isla (con su letra), con el ancho de la isla abierta.
        this._pagina = new PaginaMusica(acciones);
        this._contenidoAbierto = crear('div', 'isla-expandida isla-widget-abierto isla-widget-capa', [this._pagina.elemento]);
        this._contenidoAbierto.style.width = `${ANCHO_EXPANDIDO_PX}px`;
        this._contenidoAbierto.addEventListener('isla-cambio-alto', protegido('widget: cambio de alto', () => this._ajustarTamano()));
        mostrar(this._contenidoAbierto, false);

        // Cada contenido tiene su tamaño final desde el principio: no se recoloca al animar.
        this._compacto.style.width = `${WIDGET_MUSICA.ANCHO_PX}px`;
        this._compacto.style.height = `${WIDGET_MUSICA.ALTO_PX}px`;
        this._tarjeta = crear('div', 'isla-widget isla-forma', [this._compacto, this._contenidoAbierto]);
        animar(this._tarjeta, {left: '0px', top: '0px', width: `${WIDGET_MUSICA.ANCHO_PX}px`, height: `${WIDGET_MUSICA.ALTO_PX}px`}, {duracion: 0});
        this.elemento = crear('div', 'isla-widget-raiz', [this._tarjeta]);
        this._luz = new LuzVidrio(this._tarjeta, [this._tarjeta]);

        this._tarjeta.addEventListener('pointerdown', protegido('widget: apretar', evento => this._alApretar(evento)));
        this._tarjeta.addEventListener('pointermove', protegido('widget: mover', evento => this._alMover(evento)));
        this._tarjeta.addEventListener('pointerup', protegido('widget: soltar', evento => this._alSoltar(evento)));
        this._tarjeta.addEventListener('pointerenter', protegido('widget: puntero dentro', () => this._cancelarEncoger()));
        this._tarjeta.addEventListener('pointerleave', protegido('widget: puntero fuera', () => this._programarEncoger()));
        this.aplicarEstilo();
    }

    /** Pone el estilo, el tema y la forma de la isla (los lee de los ajustes). */
    aplicarEstilo() {
        const estilo = ajuste(AJUSTES.ESTILO_ISLA);
        const definicion = definicionDe(estilo);
        const {poner, quitar} = clasesDeRaiz(estilo, ajuste(AJUSTES.TEMA_ISLA), ajuste(AJUSTES.FORMA_ISLA));
        this.elemento.classList.remove(...quitar);
        this.elemento.classList.add(...poner);
        const radio = definicion.formas ? RADIOS_FORMA[ajuste(AJUSTES.FORMA_ISLA)]?.tarjeta : null;
        this._tarjeta.style.borderRadius = `${radio ?? RADIO_TARJETA_PX}px`;
        this._luz.establecerActiva(definicion.luzQueSigue);
        this._pintarColores();
    }

    /** Se encendió o apagó "Letras de las canciones". */
    alCambiarLetras() {
        this._pagina.actualizar({pista: this._pista});
        this._ajustarTamano();
    }

    /** @param {object|null} pista - La de la isla (null = sin música). */
    actualizar(pista) {
        this._pista = pista;
        this._caratula.actualizar(pista?.portada ?? null);
        this._caratula.establecerCargando(Boolean(pista?.cargando));
        ponerTexto(this._titulo, pista?.titulo || 'Música');
        ponerTexto(this._artista, pista?.artista || pista?.aplicacion || '');
        cambiarIcono(this._iconoAlternar, pista?.reproduciendo ? ICONOS.PAUSA : ICONOS.REPRODUCIR);
        this._pagina.actualizar({pista});
        this._pintarColores();
        this._ajustarTamano();
    }

    destruir() {
        this._cancelarEncoger();
        this._luz.destruir();
        this._pagina.destruir();
        this._caratula.destruir();
    }

    // ───────────────────────── Colores ─────────────────────────

    /** El tinte y el acento de la portada, como la isla con la música (según el estilo). */
    _pintarColores() {
        const colores = coloresDeEstilo(ajuste(AJUSTES.ESTILO_ISLA), this._pista?.colorPortada ?? null);
        const destino = {
            '--isla-tinte-arriba': colores.tinteArriba,
            '--isla-tinte-abajo': colores.tinteAbajo,
            '--isla-acento': colores.acento ?? ACENTO_NEUTRO,
        };
        const clave = Object.values(destino).join('|');
        if (this._tarjeta.dataset.colores === clave)
            return;
        this._tarjeta.dataset.colores = clave;
        animar(this._tarjeta, destino, {duracion: DURACION_CAMBIO_COLOR_MS});
    }

    // ───────────────────────── Tocar y arrastrar ─────────────────────────

    /** Los botones y la barra de la canción son suyos: ni se arrastra ni se abre desde ahí. */
    _dentroDeControl(evento) {
        return evento.target instanceof Element && Boolean(evento.target.closest('button, .isla-barra-progreso'));
    }

    _alApretar(evento) {
        if (evento.button !== 0 || this._dentroDeControl(evento))
            return;
        this._apretado = {x: evento.screenX, y: evento.screenY};
    }

    _alMover(evento) {
        if (!this._apretado || (evento.buttons & 1) === 0)
            return;
        const distancia = Math.hypot(evento.screenX - this._apretado.x, evento.screenY - this._apretado.y);
        if (distancia < WIDGET_MUSICA.UMBRAL_ARRASTRE_PX)
            return;
        // Windows sigue el arrastre por su cuenta; al soltar no se cuenta como un toque.
        this._apretado = null;
        this._acciones.arrastrar();
    }

    _alSoltar(evento) {
        if (!this._apretado)
            return;
        this._apretado = null;
        // Abierto, tocar la página hace lo mismo que en la isla (la portada trae el reproductor).
        if (!this._abierto && !this._dentroDeControl(evento))
            this._establecerAbierto(true);
    }

    // ───────────────────────── Pequeño y abierto ─────────────────────────

    _establecerAbierto(abierto) {
        if (abierto === this._abierto)
            return;
        this._abierto = abierto;
        const [sale, entra] = abierto ? [this._compacto, this._contenidoAbierto] : [this._contenidoAbierto, this._compacto];
        // Lo de antes se desvanece; lo nuevo entra un poco después, como en la isla.
        animar(sale, {scale: String(ESCALA_SALIDA_CONTENIDO), opacity: '0'}, {duracion: DURACION_CONTENIDO_SALIDA_MS, curva: 'ease-in'})
            .then(protegido('widget: quitar lo de antes', () => {
                if (this._abierto !== abierto)
                    return;
                mostrar(sale, false);
                if (!abierto)
                    this._pagina.establecerVisible(false);
            }));
        mostrar(entra, true);
        if (abierto)
            this._pagina.establecerVisible(true);
        animar(entra, {scale: String(ESCALA_ENTRADA_CONTENIDO), opacity: '0'}, {duracion: 0});
        animar(entra, {scale: '1', opacity: '1'}, {duracion: DURACION_CONTENIDO_ENTRADA_MS, retraso: RETRASO_CONTENIDO_MS});
        this._ajustarTamano();
    }

    /** La tarjeta va a su tamaño (pequeña, o lo que ocupe la página Música) con resortes. */
    _ajustarTamano() {
        this._animarTamano().catch(error => registrarError('widget: cambiar de tamaño', error));
    }

    async _animarTamano() {
        const [ancho, alto] = this._abierto
            ? [ANCHO_EXPANDIDO_PX, Math.ceil(this._contenidoAbierto.offsetHeight)]
            : [WIDGET_MUSICA.ANCHO_PX, WIDGET_MUSICA.ALTO_PX];
        const clave = `${ancho}x${alto}`;
        if (alto <= 0 || clave === this._destino)
            return;
        this._destino = clave;
        const turno = ++this._turno;
        const ahora = this._tarjeta.getBoundingClientRect();
        // 1. La ventana crece primero para que la tarjeta quepa mientras se anima (con su rebote).
        const holgura = WIDGET_MUSICA.HOLGURA_REBOTE_PX;
        const corrido = await this._acciones.tamano(Math.max(ancho, Math.ceil(ahora.right)) + holgura,
            Math.max(alto, Math.ceil(ahora.bottom)) + holgura);
        if (turno !== this._turno)
            return;
        const dx = Number(corrido?.dx) || 0;
        const dy = Number(corrido?.dy) || 0;
        if (dx || dy)
            animar(this._tarjeta, {left: `${ahora.left - dx}px`, top: `${ahora.top - dy}px`}, {duracion: 0});
        // 2. La tarjeta se anima: con rebote al abrirse, firme al encoger.
        const crece = ancho * alto >= ahora.width * ahora.height;
        const [resorteAncho, resorteAlto] = crece ? [RESORTES.APERTURA_ANCHO, RESORTES.APERTURA_ALTO] : [RESORTES.CIERRE, RESORTES.CIERRE];
        const terminadas = await Promise.all([
            animarConResorte(this._tarjeta, {left: '0px', width: `${ancho}px`}, {resorte: resorteAncho}),
            animarConResorte(this._tarjeta, {top: '0px', height: `${alto}px`}, {resorte: resorteAlto}),
        ]);
        // 3. Al terminar, la ventana mide justo la tarjeta (fuera de ella no tapa clics).
        if (turno === this._turno && terminadas.every(Boolean))
            await this._acciones.tamano(ancho, alto);
    }

    _programarEncoger() {
        this._cancelarEncoger();
        if (this._abierto)
            this._idEncoger = setTimeout(protegido('widget: encoger', () => this._establecerAbierto(false)), WIDGET_MUSICA.ENCOGER_MS);
    }

    _cancelarEncoger() {
        clearTimeout(this._idEncoger);
        this._idEncoger = 0;
    }
}
