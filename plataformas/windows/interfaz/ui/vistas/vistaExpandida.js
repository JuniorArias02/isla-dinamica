// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * VistaExpandida — la isla abierta: arriba la fecha (lleva al calendario) y la hora; debajo un
 * carrusel de páginas (Calendario, Clima, Música, Notificaciones, Bandeja, Portapapeles, Notas, Dispositivos, Controles, Sistema, Apps, Temporizador) con puntos
 * (debajo, o en columna a la derecha con el estilo Sólido). Al cambiar de página avisa con
 * `alCambiarPagina` para que la isla ajuste su alto a la página nueva.
 */

import {crear, ponerTexto} from '../dom.js';
import {animar, animarConResorte} from '../movimiento.js';
import {PaginaCalendario} from './paginaCalendario.js';
import {PaginaClima} from './paginaClima.js';
import {PaginaControles} from './paginaControles.js';
import {PaginaDispositivos} from './paginaDispositivos.js';
import {PaginaMusica} from './paginaMusica.js';
import {PaginaNotificaciones} from './paginaNotificaciones.js';
import {PaginaPortapapeles} from './paginaPortapapeles.js';
import {PaginaBandeja} from './paginaBandeja.js';
import {PaginaNotas} from './paginaNotas.js';
import {PaginaSistema} from './paginaSistema.js';
import {PaginaApps} from './paginaApps.js';
import {PaginaTemporizador} from './paginaTemporizador.js';
import {ACTIVIDADES, ESTADOS_TEMPORIZADOR, RESORTES} from '../../logica/constantes.js';
import {protegido} from '../../nucleo/registro.js';
import {AJUSTES, ajuste} from '../../logica/ajustes.js';

/** Nombres de las páginas, en el orden del carrusel. */
export const PAGINAS = Object.freeze({
    CALENDARIO: 'calendario',
    CLIMA: 'clima',
    MUSICA: 'musica',
    NOTIFICACIONES: 'notificaciones',
    BANDEJA: 'bandeja',
    PORTAPAPELES: 'portapapeles',
    NOTAS: 'notas',
    DISPOSITIVOS: 'dispositivos',
    CONTROLES: 'controles',
    SISTEMA: 'sistema',
    APPS: 'apps',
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
            [PAGINAS.BANDEJA]: new PaginaBandeja(acciones.bandeja),
            [PAGINAS.PORTAPAPELES]: new PaginaPortapapeles(acciones.portapapeles),
            [PAGINAS.NOTAS]: new PaginaNotas(acciones.notas),
            [PAGINAS.DISPOSITIVOS]: new PaginaDispositivos(),
            [PAGINAS.CONTROLES]: new PaginaControles(acciones.controles),
            [PAGINAS.SISTEMA]: new PaginaSistema(acciones.sistema),
            [PAGINAS.APPS]: new PaginaApps(acciones.apps),
            [PAGINAS.TEMPORIZADOR]: new PaginaTemporizador(acciones.temporizador),
        };
        this._alCambiarPagina = alCambiarPagina;
        this._pista = crear('div', 'isla-carrusel-pista', Object.values(this._paginas).map(pagina => pagina.elemento));
        this._puntos = crear('div', 'isla-carrusel-puntos');
        this._carrusel = crear('div', 'isla-carrusel', [this._pista]);
        this._fecha = crear('button', 'isla-cabecera-fecha isla-captura-clic');
        this._fecha.type = 'button';
        this._fecha.addEventListener('click', protegido('expandida: fecha', evento => {
            evento.stopPropagation();
            this._irA(PAGINAS.CALENDARIO);
        }));
        this._hora = crear('span', 'isla-cabecera-hora');
        const cabecera = crear('div', 'isla-cabecera', [this._fecha, this._hora]);
        const cuerpo = crear('div', 'isla-expandida-cuerpo', [this._carrusel, this._puntos]);
        this.elemento = crear('div', 'isla-expandida', [cabecera, cuerpo]);
        this._cabecera = cabecera;

        this._disponibles = [PAGINAS.CALENDARIO];
        this._actual = PAGINAS.CALENDARIO;
        // Una página cambió su alto por dentro (pestañas, listas): la isla se ajusta.
        this.elemento.addEventListener('isla-cambio-alto', protegido('expandida: cambio de alto', () => this._alCambiarPagina?.()));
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
        const estiloPuntos = getComputedStyle(this._puntos);
        // Con los puntos en columna (Sólido) no suman alto: van al lado.
        const puntosDebajo = !this._puntos.classList.contains('isla-oculto') && estiloPuntos.position !== 'absolute';
        const altoPuntos = puntosDebajo ? this._puntos.offsetHeight + parseFloat(estiloPuntos.marginTop || '0') : 0;
        const estiloCabecera = getComputedStyle(this._cabecera);
        const altoCabecera = this._cabecera.offsetHeight + parseFloat(estiloCabecera.marginBottom || '0');
        return altoCabecera + altoPagina + altoPuntos + parseFloat(estilo.paddingTop) + parseFloat(estilo.paddingBottom);
    }

    /** @returns {boolean} Se está escribiendo una nota (la isla no se cierra sola). */
    get escribiendo() {
        return this._paginas[PAGINAS.NOTAS].escribiendo;
    }

    /**
     * @param {object} vista - Vista del controlador.
     */
    actualizar(vista) {
        ponerTexto(this._fecha, vista.reloj?.fecha ?? '');
        ponerTexto(this._hora, vista.reloj?.hora ?? '');
        const temporizadorEnMarcha = [ESTADOS_TEMPORIZADOR.CORRIENDO, ESTADOS_TEMPORIZADOR.PAUSADO].includes(vista.temporizador?.estado);
        const disponibles = [PAGINAS.CALENDARIO];
        if (vista.clima)
            disponibles.push(PAGINAS.CLIMA);
        if (vista.pista || vista.audio)
            disponibles.push(PAGINAS.MUSICA);
        if (vista.notificaciones?.length > 0)
            disponibles.push(PAGINAS.NOTIFICACIONES);
        if (vista.bandeja?.length > 0 || vista.descargas?.length > 0)
            disponibles.push(PAGINAS.BANDEJA);
        if (vista.portapapeles?.length > 0)
            disponibles.push(PAGINAS.PORTAPAPELES);
        if (vista.notas?.activas)
            disponibles.push(PAGINAS.NOTAS);
        if (vista.dispositivos?.length > 0)
            disponibles.push(PAGINAS.DISPOSITIVOS);
        if (vista.controles)
            disponibles.push(PAGINAS.CONTROLES);
        if (ajuste(AJUSTES.PAGINA_SISTEMA))
            disponibles.push(PAGINAS.SISTEMA);
        if (ajuste(AJUSTES.PAGINA_APPS))
            disponibles.push(PAGINAS.APPS);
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
