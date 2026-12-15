// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * AlertaBandeja — la isla recibe archivos (bandeja de archivos). Dos fases (FASES_BANDEJA):
 *
 *   Soltar (hay archivos encima: la isla crece para recibirlos)
 *            ( ⤓ )
 *        Suéltalo aquí
 *    Se guarda en la bandeja una hora
 *
 *   Con el celular de KDE Connect cerca, dos destinos; se ilumina el que está bajo el puntero:
 *       ( ⤓ )      ( ▯ )
 *      Bandeja    Celular
 *
 *   Enviado (se soltó sobre "Celular"): como Guardado, con "Enviado al celular".
 *
 *   Guardado (al soltar: la isla los "traga" y vuelve a su tamaño)
 *   [▣]  En la bandeja          (o "Descarga lista", al terminar una descarga)
 *        foto.png y 2 más
 *
 * Tocar "En la bandeja" abre su página.
 *
 * Con un archivo soltado en camino (ui/componentes/iconoArrastre.js), la miniatura espera
 * oculta (`esperarVuelo`) y aparece con un rebote cuando el icono llega (`recibirVuelo`).
 */

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {FASES_BANDEJA} from '../../constantes.js';
import {icono, ICONOS} from '../iconos.js';
import {aparecerConRebote, aterrizar, deslizarEntrada} from '../animaciones.js';
import {nombreDeGrupo} from '../../../nucleo/dominio/bandeja.js';

export const AlertaBandeja = GObject.registerClass(
class AlertaBandeja extends St.BoxLayout {
    _init() {
        super._init({style_class: 'isla-alerta isla-alerta-bandeja', orientation: Clutter.Orientation.VERTICAL});

        // Soltar.
        this._soltar = new St.BoxLayout({
            style_class: 'isla-bandeja-soltar',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
        });
        // Los destinos: la bandeja y, si hay celular, el celular.
        const crearDestino = (nombreIcono, texto, clase) => {
            const circulo = new St.Bin({
                style_class: `isla-bandeja-circulo ${clase}`,
                x_align: Clutter.ActorAlign.CENTER,
                child: new St.Icon({gicon: icono(nombreIcono), style_class: 'isla-bandeja-circulo-icono'}),
            });
            const etiqueta = new St.Label({text: texto, style_class: 'isla-bandeja-destino-texto', x_align: Clutter.ActorAlign.CENTER});
            const columna = new St.BoxLayout({style_class: 'isla-bandeja-destino', orientation: Clutter.Orientation.VERTICAL});
            columna.add_child(circulo);
            columna.add_child(etiqueta);
            return {circulo, etiqueta, columna};
        };
        const bandeja = crearDestino(ICONOS.BANDEJA, 'Bandeja', 'isla-bandeja-circulo-bandeja');
        const celular = crearDestino(ICONOS.CELULAR, 'Celular', 'isla-bandeja-circulo-celular');
        this._circulo = bandeja.circulo;
        this._etiquetaBandeja = bandeja.etiqueta;
        this._circuloCelular = celular.circulo;
        this._columnaCelular = celular.columna;
        this._destinos = new St.BoxLayout({style_class: 'isla-bandeja-destinos', x_align: Clutter.ActorAlign.CENTER});
        this._destinos.add_child(bandeja.columna);
        this._destinos.add_child(celular.columna);
        this._destino = 'bandeja';
        this._textosSoltar = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_align: Clutter.ActorAlign.CENTER});
        this._textosSoltar.add_child(new St.Label({
            text: 'Suéltalo aquí',
            style_class: 'isla-alerta-titulo isla-bandeja-soltar-titulo',
            x_align: Clutter.ActorAlign.CENTER,
        }));
        this._detalleSoltar = new St.Label({style_class: 'isla-bandeja-detalle', x_align: Clutter.ActorAlign.CENTER});
        this._textosSoltar.add_child(this._detalleSoltar);
        this._soltar.add_child(this._destinos);
        this._soltar.add_child(this._textosSoltar);

        // Guardado.
        this._guardado = new St.BoxLayout({style_class: 'isla-bandeja-guardado', x_expand: true});
        this._miniatura = new St.Icon({style_class: 'isla-bandeja-miniatura', y_align: Clutter.ActorAlign.CENTER});
        this._textosGuardado = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
        });
        this._tituloGuardado = new St.Label({text: 'En la bandeja', style_class: 'isla-alerta-titulo'});
        this._textosGuardado.add_child(this._tituloGuardado);
        this._nombre = new St.Label({style_class: 'isla-bandeja-detalle'});
        this._textosGuardado.add_child(this._nombre);
        this._guardado.add_child(this._miniatura);
        this._guardado.add_child(this._textosGuardado);

        this.add_child(this._soltar);
        this.add_child(this._guardado);
        this._fase = null;
        this._conVuelo = false;
    }

    /** @returns {Clutter.Actor} Adonde vuela el archivo soltado. */
    get miniatura() {
        return this._miniatura;
    }

    /** @returns {'bandeja'|'celular'} El destino marcado (adónde va lo que se suelte). */
    get destino() {
        return this._fase === FASES_BANDEJA.SOLTAR ? this._destino : 'bandeja';
    }

    /**
     * Marca el destino que está bajo el puntero: el celular si está más cerca de su círculo.
     * @param {number} x - Puntero en pantalla.
     */
    elegirDestino(x) {
        let destino = 'bandeja';
        if (this._fase === FASES_BANDEJA.SOLTAR && this._columnaCelular.visible && this._circuloCelular.mapped) {
            const centroBandeja = this._centroDe(this._circulo)?.[0];
            const centroCelular = this._centroDe(this._circuloCelular)?.[0];
            if (Number.isFinite(centroBandeja) && Number.isFinite(centroCelular) && x > (centroBandeja + centroCelular) / 2)
                destino = 'celular';
        }
        this._marcar(destino);
    }

    _marcar(destino) {
        this._destino = destino;
        // Con un solo destino, la bandeja va siempre iluminada.
        for (const [circulo, activo] of [[this._circulo, destino === 'bandeja'], [this._circuloCelular, destino === 'celular']]) {
            if (activo)
                circulo.add_style_class_name('activo');
            else
                circulo.remove_style_class_name('activo');
        }
    }

    /** @returns {number[]|null} Centro de un actor en pantalla. */
    _centroDe(actor) {
        if (!actor.mapped)
            return null;
        const [x, y] = actor.get_transformed_position();
        const [ancho, alto] = actor.get_transformed_size();
        return [x + ancho / 2, y + alto / 2];
    }

    /**
     * Hacia dónde atrae la isla lo que se arrastra encima: el círculo del destino marcado.
     * @returns {number[]|null} [x, y] en pantalla, o null si no se ve.
     */
    centroDeAtraccion() {
        if (this._fase !== FASES_BANDEJA.SOLTAR)
            return null;
        return this._centroDe(this._destino === 'celular' ? this._circuloCelular : this._circulo);
    }

    /** Un icono va volando hacia la miniatura: se oculta hasta que llegue. */
    esperarVuelo() {
        this._conVuelo = true;
        for (const propiedad of ['opacity', 'scale-x', 'scale-y'])
            this._miniatura.remove_transition(propiedad);
        this._miniatura.set({opacity: 0, scale_x: 1, scale_y: 1});
    }

    /** El icono llegó: la miniatura aparece y rebota. */
    recibirVuelo() {
        if (!this._conVuelo)
            return;
        this._conVuelo = false;
        this._miniatura.opacity = 255;
        aterrizar(this._miniatura);
    }

    /**
     * @param {object} datos - {fase: FASES_BANDEJA, archivos?: [{nombre, icono}], celular?: boolean}
     *   (`celular`: en Soltar, también se puede soltar sobre el celular).
     */
    actualizar(datos) {
        const nuevaFase = datos.fase !== this._fase;
        this._fase = datos.fase;
        const soltar = datos.fase === FASES_BANDEJA.SOLTAR;
        this._soltar.visible = soltar;
        this._guardado.visible = !soltar;
        if (soltar) {
            const conCelular = Boolean(datos.celular);
            this._columnaCelular.visible = conCelular;
            this._etiquetaBandeja.visible = conCelular;
            this._detalleSoltar.text = conCelular ? 'A la bandeja una hora, o a tu celular' : 'Se guarda en la bandeja una hora';
            if (nuevaFase || !conCelular)
                this._marcar('bandeja');
        } else {
            const archivos = datos.archivos ?? [];
            this._miniatura.gicon = archivos[0]?.icono ?? icono(ICONOS.BANDEJA);
            this._nombre.text = nombreDeGrupo(archivos);
            this._tituloGuardado.text = {
                [FASES_BANDEJA.DESCARGADO]: 'Descarga lista',
                [FASES_BANDEJA.ENVIADO]: 'Enviado al celular',
            }[datos.fase] ?? 'En la bandeja';
        }
    }

    animarEntrada() {
        if (this._fase === FASES_BANDEJA.SOLTAR) {
            aparecerConRebote(this._destinos, {retraso: 40, escalaInicial: 0.3});
            aparecerConRebote(this._textosSoltar, {retraso: 90, escalaInicial: 0.85});
        } else {
            this._tragar();
        }
    }

    /** De "Suéltalo aquí" a "En la bandeja": la miniatura cae dentro y la isla se encoge. */
    animarActualizacion() {
        if (this._fase !== FASES_BANDEJA.SOLTAR)
            this._tragar();
    }

    _tragar() {
        if (!this._conVuelo)
            aparecerConRebote(this._miniatura, {escalaInicial: 1.6});
        deslizarEntrada(this._textosGuardado, {retraso: 80});
    }
});
