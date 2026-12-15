// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaBandeja — lo que se arrastró a la isla (bandeja de archivos), un grupo por fila, como
 * en Ubuntu:
 *
 *   Bandeja                                          Borrar
 *   [↓] video.mp4                                (descarga en curso)
 *       12,4 MB · 3,1 MB/s
 *   [▣] foto.png y 2 más                          🗀   ✕
 *       3 archivos · 52 min
 *
 * Arriba, las descargas del navegador en curso: lo bajado y la velocidad, en vivo (Windows no
 * deja saber el porcentaje; si algún día llega, la fila lleva su barra).
 *
 * Arrastrar una fila saca sus archivos hacia otra app (una carpeta, un correo, un chat), con el
 * arrastre del propio Windows. Tocarla los copia (para pegarlos con Ctrl+V) y la isla se cierra. 🗀 abre su carpeta; ✕ quita la fila; "Borrar", todas. Los archivos
 * nunca se tocan: solo se olvida dónde estaban.
 *
 * Con "Celular" encendido y KDE Connect, al abrir la página se mira si hay un celular al alcance;
 * si lo hay, cada fila lleva 📱 para enviárselo.
 */

import {crear, crearBoton, mostrar, ponerTexto} from '../dom.js';
import {ICONOS, icono} from '../iconos.js';
import {ponerMiniatura} from './alertaBandeja.js';
import {BANDEJA, DESCARGAS, UMBRAL_SACAR_BANDEJA_PX} from '../../logica/constantes.js';
import {nombreDeGrupo, textoCantidad} from '../../nucleo/dominio/bandeja.js';
import {textoDescarga} from '../../nucleo/dominio/descargas.js';
import {textoTiempoRestante} from '../../nucleo/dominio/portapapeles.js';
import {protegido} from '../../nucleo/registro.js';

/** Un grupo de archivos de la lista. */
class FilaBandeja {
    /** @param {object} acciones - {copiar(id), sacar(id), mostrarEnCarpeta(id), quitar(id), enviarAlCelular(id)} */
    constructor(acciones) {
        this._entrada = null;
        /** Dónde se apretó el botón sobre la fila (para saber si se arrastra). */
        this._inicio = null;
        this._miniatura = crear('div', 'isla-bandeja-fila-miniatura');
        this._nombre = crear('span', 'isla-fila-titulo isla-bandeja-fila-nombre');
        this._meta = crear('span', 'isla-fila-meta');
        const carpeta = crearBoton('isla-fila-cerrar', [icono(ICONOS.CARPETA, 'isla-icono-mini')], () => {
            if (this._entrada)
                acciones.mostrarEnCarpeta(this._entrada.id);
        }, 'Mostrar en la carpeta');
        // Con un celular de KDE Connect al alcance: enviárselo.
        this._botonCelular = crearBoton('isla-fila-cerrar', [icono(ICONOS.CELULAR, 'isla-icono-mini')], () => {
            if (this._entrada)
                acciones.enviarAlCelular(this._entrada.id);
        }, 'Enviar al celular');
        mostrar(this._botonCelular, false);
        const quitar = crearBoton('isla-fila-cerrar', [icono(ICONOS.CERRAR, 'isla-icono-mini')], () => {
            if (this._entrada)
                acciones.quitar(this._entrada.id);
        }, 'Quitar');
        this.elemento = crear('div', 'isla-fila-notificacion isla-fila-bandeja isla-captura-clic', [
            this._miniatura,
            crear('div', 'isla-fila-textos', [this._nombre, this._meta]),
            this._botonCelular,
            carpeta,
            quitar,
        ]);
        this.elemento.addEventListener('click', protegido('bandeja: copiar', evento => {
            evento.stopPropagation();
            if (this._entrada)
                acciones.copiar(this._entrada.id);
        }));
        // Apretar y mover: empieza el arrastre de Windows (sigue hasta soltar en otra app).
        this.elemento.addEventListener('pointerdown', protegido('bandeja: apretar la fila', evento => {
            const enBoton = evento.target.closest?.('button');
            this._inicio = evento.button === 0 && !enBoton ? {x: evento.clientX, y: evento.clientY} : null;
        }));
        this.elemento.addEventListener('pointermove', protegido('bandeja: arrastrar la fila', evento => {
            if (!this._inicio || !this._entrada)
                return;
            if ((evento.buttons & 1) === 0) {
                this._inicio = null;
                return;
            }
            const distancia = Math.hypot(evento.clientX - this._inicio.x, evento.clientY - this._inicio.y);
            if (distancia < UMBRAL_SACAR_BANDEJA_PX)
                return;
            this._inicio = null;
            acciones.sacar(this._entrada.id);
        }));
    }

    /** @param {boolean} conCelular - Hay un celular al que enviarla. */
    establecerCelular(conCelular) {
        mostrar(this._botonCelular, conCelular);
    }

    /** @param {object} entrada - Del núcleo (nucleo/dominio/bandeja.js). */
    actualizar(entrada) {
        if (this._entrada?.id !== entrada.id)
            ponerMiniatura(this._miniatura, entrada.archivos[0]?.icono ?? null);
        this._entrada = entrada;
        ponerTexto(this._nombre, nombreDeGrupo(entrada.archivos));
        ponerTexto(this._meta, `${textoCantidad(entrada.archivos)} · ${textoTiempoRestante(entrada.venceMs, Date.now())}`);
    }
}

/** Una descarga en curso (solo se mira: el navegador es quien la maneja). */
class FilaDescarga {
    constructor() {
        this._nombre = crear('span', 'isla-fila-titulo isla-bandeja-fila-nombre');
        this._meta = crear('span', 'isla-fila-meta');
        this._relleno = crear('div', 'isla-descarga-relleno');
        this._barra = crear('div', 'isla-descarga-barra', [this._relleno]);
        this.elemento = crear('div', 'isla-fila-notificacion isla-fila-bandeja isla-fila-descarga', [
            crear('div', 'isla-descarga-fila-icono', [icono(ICONOS.DESCARGA, 'isla-icono-mini')]),
            crear('div', 'isla-fila-textos', [this._nombre, this._meta, this._barra]),
        ]);
    }

    /** @param {object} descarga - {nombre, progreso, bytes, velocidad} (nucleo/dominio/descargas.js). */
    actualizar(descarga) {
        ponerTexto(this._nombre, descarga.nombre);
        ponerTexto(this._meta, textoDescarga(descarga));
        mostrar(this._barra, descarga.progreso !== null);
        if (descarga.progreso !== null)
            this._relleno.style.transform = `scaleX(${descarga.progreso})`;
    }
}

export class PaginaBandeja {
    /**
     * @param {object} acciones - {copiar(id), sacar(id), mostrarEnCarpeta(id), quitar(id), limpiar(), enviarAlCelular(id),
     *   buscarCelular() → Promise<boolean>}
     */
    constructor(acciones) {
        this._acciones = acciones;
        /** Cuenta las búsquedas del celular: solo vale la última. */
        this._busqueda = 0;
        this._filas = Array.from({length: BANDEJA.MAXIMO}, () => new FilaBandeja(acciones));
        this._filasDescarga = Array.from({length: DESCARGAS.VISIBLES}, () => new FilaDescarga());
        this._botonBorrar = crearBoton('isla-boton-pastilla isla-boton-claro isla-boton-borrar', ['Borrar'], () => acciones.limpiar());
        this.elemento = crear('div', 'isla-pagina isla-pagina-notificaciones isla-pagina-bandeja', [
            crear('div', 'isla-notificaciones-cabecera', [
                crear('span', 'isla-pagina-titulo', ['Bandeja']),
                this._botonBorrar,
            ]),
            crear('div', 'isla-lista-notificaciones isla-lista-descargas', this._filasDescarga.map(fila => fila.elemento)),
            crear('div', 'isla-lista-notificaciones isla-lista-bandeja', this._filas.map(fila => fila.elemento)),
        ]);
    }

    /** @param {object} vista */
    actualizar(vista) {
        const entradas = vista.bandeja ?? [];
        const descargas = vista.descargas ?? [];
        mostrar(this._botonBorrar, entradas.length > 0);
        this._filasDescarga.forEach((fila, indice) => {
            const descarga = descargas[indice];
            mostrar(fila.elemento, Boolean(descarga));
            if (descarga)
                fila.actualizar(descarga);
        });
        this._filas.forEach((fila, indice) => {
            const entrada = entradas[indice];
            mostrar(fila.elemento, Boolean(entrada));
            if (entrada)
                fila.actualizar(entrada);
        });
    }

    /** @param {boolean} visible - Al verse, mira si hay un celular al alcance (KDE Connect). */
    establecerVisible(visible) {
        if (!visible)
            return;
        const busqueda = ++this._busqueda;
        this._acciones.buscarCelular().then(protegido('bandeja: celular al alcance', conCelular => {
            if (busqueda === this._busqueda)
                this._filas.forEach(fila => fila.establecerCelular(Boolean(conCelular)));
        }));
    }
}
