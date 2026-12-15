// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * AlertaBandeja — la isla recibe archivos (bandeja de archivos), como en Ubuntu. Dos fases:
 *
 *   Soltar (hay archivos encima: la isla crece para recibirlos)
 *            ( ⤓ )
 *        Suéltalo aquí
 *    Se guarda en la bandeja una hora
 *
 *   Con el celular de KDE Connect al alcance, dos destinos; se ilumina el que está bajo el puntero:
 *       ( ⤓ )      ( ▯ )
 *      Bandeja    Celular
 *
 *   Guardado (al soltar: la isla los "traga" y vuelve a su tamaño)
 *   [▣]  En la bandeja          (o "Descarga lista", o "Enviado al celular")
 *        foto.png y 2 más
 *
 * Con un archivo soltado en camino (ui/componentes/vueloArchivo.js), la miniatura espera
 * oculta (`esperarVuelo`) y aparece con un rebote cuando llega (`recibirVuelo`).
 *
 * datos: {fase: FASES_BANDEJA, archivos?: [{nombre, icono (data URL o null)}], celular?: boolean}
 */

import {crear, mostrar, ponerTexto} from '../dom.js';
import {ICONOS, icono} from '../iconos.js';
import {animar, animarConResorte} from '../movimiento.js';
import {ARRASTRE_ARCHIVO, FASES_BANDEJA, RESORTES} from '../../logica/constantes.js';
import {nombreDeGrupo} from '../../nucleo/dominio/bandeja.js';

/** Aparece desde `escala` con un rebote (como aparecerConRebote en Ubuntu). */
function aparecer(elemento, escala, retraso = 0) {
    animar(elemento, {transform: `scale(${escala})`, opacity: 0}, {duracion: 0});
    animar(elemento, {opacity: 1}, {duracion: ARRASTRE_ARCHIVO.FUNDIDO_APARECER_MS, retraso});
    animarConResorte(elemento, {transform: 'scale(1)'}, {resorte: RESORTES.REBOTE, retraso});
}

/**
 * Miniatura de un archivo: su imagen (la del Explorador) o, sin ella, el icono de la bandeja.
 * @param {HTMLElement} caja
 * @param {string|null} imagen
 */
export function ponerMiniatura(caja, imagen) {
    caja.replaceChildren(imagen
        ? Object.assign(crear('img', 'isla-bandeja-imagen'), {src: imagen, alt: ''})
        : icono(ICONOS.BANDEJA, 'isla-bandeja-icono-respaldo'));
}

/** Centro de un elemento en la ventana. */
function centroDe(elemento) {
    const caja = elemento.getBoundingClientRect();
    return caja.width > 0 ? {x: caja.left + caja.width / 2, y: caja.top + caja.height / 2} : null;
}

export class AlertaBandeja {
    constructor() {
        const crearDestino = (nombreIcono, texto, clase) => {
            const circulo = crear('div', `isla-bandeja-circulo ${clase}`, [icono(nombreIcono, 'isla-bandeja-circulo-icono')]);
            const etiqueta = crear('span', 'isla-bandeja-destino-texto', [texto]);
            return {circulo, etiqueta, columna: crear('div', 'isla-bandeja-destino', [circulo, etiqueta])};
        };
        const bandeja = crearDestino(ICONOS.BANDEJA, 'Bandeja', 'isla-bandeja-circulo-bandeja');
        const celular = crearDestino(ICONOS.CELULAR, 'Celular', 'isla-bandeja-circulo-celular');
        this._circulo = bandeja.circulo;
        this._etiquetaBandeja = bandeja.etiqueta;
        this._circuloCelular = celular.circulo;
        this._columnaCelular = celular.columna;
        this._destinos = crear('div', 'isla-bandeja-destinos', [bandeja.columna, celular.columna]);
        this._destino = 'bandeja';

        this._detalleSoltar = crear('span', 'isla-alerta-detalle');
        this._textosSoltar = crear('div', 'isla-bandeja-textos-soltar', [
            crear('span', 'isla-alerta-titulo isla-bandeja-soltar-titulo', ['Suéltalo aquí']),
            this._detalleSoltar,
        ]);
        this._soltar = crear('div', 'isla-bandeja-soltar', [this._destinos, this._textosSoltar]);

        this._miniatura = crear('div', 'isla-bandeja-miniatura');
        this._nombre = crear('span', 'isla-alerta-detalle');
        this._textosGuardado = crear('div', 'isla-alerta-textos', [
            this._tituloGuardado = crear('span', 'isla-alerta-titulo', ['En la bandeja']),
            this._nombre,
        ]);
        this._guardado = crear('div', 'isla-bandeja-guardado', [this._miniatura, this._textosGuardado]);

        this.elemento = crear('div', 'isla-alerta isla-alerta-bandeja', [this._soltar, this._guardado]);
        this._fase = null;
        this._conVuelo = false;
    }

    /** @returns {HTMLElement} Adonde vuela el archivo soltado. */
    get miniatura() {
        return this._miniatura;
    }

    /** @returns {'bandeja'|'celular'} El destino marcado (adónde va lo que se suelte). */
    get destino() {
        return this._fase === FASES_BANDEJA.SOLTAR ? this._destino : 'bandeja';
    }

    /**
     * Marca el destino que está bajo el puntero: el celular si está más cerca de su círculo.
     * @param {number} x - Puntero en la ventana (px CSS).
     */
    elegirDestino(x) {
        let destino = 'bandeja';
        if (this._fase === FASES_BANDEJA.SOLTAR && !this._columnaCelular.classList.contains('isla-oculto')) {
            const bandeja = centroDe(this._circulo);
            const celular = centroDe(this._circuloCelular);
            if (bandeja && celular && x > (bandeja.x + celular.x) / 2)
                destino = 'celular';
        }
        this._marcar(destino);
    }

    /**
     * Hacia dónde atrae la isla lo que se arrastra encima: el círculo del destino marcado.
     * @returns {{x: number, y: number}|null}
     */
    centroDeAtraccion() {
        if (this._fase !== FASES_BANDEJA.SOLTAR)
            return null;
        return centroDe(this._destino === 'celular' ? this._circuloCelular : this._circulo);
    }

    /** Un archivo va volando hacia la miniatura: se oculta hasta que llegue. */
    esperarVuelo() {
        this._conVuelo = true;
        animar(this._miniatura, {opacity: '0', transform: 'scale(1)'}, {duracion: 0});
    }

    /** El archivo llegó: la miniatura aparece y rebota (como al aterrizar en Ubuntu). */
    recibirVuelo() {
        if (!this._conVuelo)
            return;
        this._conVuelo = false;
        animar(this._miniatura, {opacity: '1', transform: `scale(${ARRASTRE_ARCHIVO.ESCALA_ATERRIZAJE})`}, {duracion: 0});
        animarConResorte(this._miniatura, {transform: 'scale(1)'}, {resorte: RESORTES.REBOTE});
    }

    /** @param {{fase: string, archivos?: object[], celular?: boolean}} datos */
    actualizar(datos) {
        const nuevaFase = datos.fase !== this._fase;
        this._fase = datos.fase;
        const soltar = datos.fase === FASES_BANDEJA.SOLTAR;
        mostrar(this._soltar, soltar);
        mostrar(this._guardado, !soltar);
        if (soltar) {
            const conCelular = Boolean(datos.celular);
            mostrar(this._columnaCelular, conCelular);
            mostrar(this._etiquetaBandeja, conCelular);
            ponerTexto(this._detalleSoltar, conCelular ? 'A la bandeja una hora, o a tu celular' : 'Se guarda en la bandeja una hora');
            if (nuevaFase || !conCelular)
                this._marcar('bandeja', false);
        } else {
            const archivos = datos.archivos ?? [];
            ponerMiniatura(this._miniatura, archivos[0]?.icono ?? null);
            ponerTexto(this._nombre, nombreDeGrupo(archivos));
            ponerTexto(this._tituloGuardado, {
                [FASES_BANDEJA.DESCARGADO]: 'Descarga lista',
                [FASES_BANDEJA.ENVIADO]: 'Enviado al celular',
            }[datos.fase] ?? 'En la bandeja');
        }
    }

    /** "Suéltalo aquí" salta; al soltar, la miniatura cae dentro de la isla, que se encoge. */
    animarEntrada() {
        if (this._fase === FASES_BANDEJA.SOLTAR) {
            aparecer(this._destinos, 0.3, 40);
            aparecer(this._textosSoltar, 0.85, 90);
        } else {
            if (!this._conVuelo)
                aparecer(this._miniatura, 1.6);
            aparecer(this._textosGuardado, 0.9, 80);
        }
    }

    /**
     * @param {'bandeja'|'celular'} destino
     * @param {boolean} [animado=true] - El círculo marcado crece un poco con un resorte.
     */
    _marcar(destino, animado = true) {
        const cambio = destino !== this._destino;
        this._destino = destino;
        // Con un solo destino, la bandeja va iluminada y de su tamaño.
        const dosDestinos = !this._columnaCelular.classList.contains('isla-oculto');
        for (const [circulo, activo] of [[this._circulo, destino === 'bandeja'], [this._circuloCelular, destino === 'celular']]) {
            circulo.classList.toggle('isla-activo', activo);
            const escala = activo && dosDestinos ? String(ARRASTRE_ARCHIVO.ESCALA_DESTINO_MARCADO) : '1';
            if (animado && cambio)
                animarConResorte(circulo, {scale: escala}, {resorte: RESORTES.REBOTE});
            else if (!animado)
                animar(circulo, {scale: escala}, {duracion: 0});
        }
    }
}
