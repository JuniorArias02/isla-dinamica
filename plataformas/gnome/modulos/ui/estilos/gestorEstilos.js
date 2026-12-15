// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * GestorEstilos — aplica el estilo elegido (estilos.js) a la isla.
 *
 *   - Carga las hojas de estilos de todos los estilos al empezar y las quita al
 *     terminar. Sus reglas cuelgan de la clase de cada estilo, así que tenerlas
 *     cargadas no cambia nada hasta que se aplica el estilo. (Si el usuario cambia
 *     el tema de GNOME, GNOME conserva las hojas cargadas por las extensiones.)
 *   - aplicar(): pone la clase del estilo (y la del tema, si el estilo tiene temas) en las
 *     raíces (cápsula, tarjeta, vista abierta) y le pasa a cada una la definición del
 *     estilo con `establecerEstilo(definicion)`: cada raíz toma lo que le toca (el vidrio
 *     de verdad, la luz que sigue al puntero, el tinte, los puntos en columna…).
 *   - adaptarVista(): lo que el estilo no usa no llega a la interfaz (ej. sin
 *     "color de la portada", la pista llega sin color y nada se tiñe).
 */

import Gio from 'gi://Gio';
import St from 'gi://St';

import {registrarError, registrarInfo} from '../../registro.js';
import {FORMAS_ISLA, TEMAS_ISLA} from '../../ajustes.js';
import {DEFINICIONES_ESTILOS, claseDeForma, claseDeTema, definicionDe} from './estilos.js';

/** @returns {string[]} Las clases de un estilo (el campo `clase` puede traer varias). */
function clasesDe({clase}) {
    return clase ? clase.split(' ').filter(Boolean) : [];
}

/** Clases de todos los estilos (para quitar las del anterior al cambiar). */
const CLASES_ESTILOS = [...new Set(Object.values(DEFINICIONES_ESTILOS).flatMap(clasesDe))];

/** Clases de todos los temas (para quitar la anterior al cambiar). */
const CLASES_TEMAS = Object.values(TEMAS_ISLA).map(claseDeTema);

/** Clases de todas las formas. */
const CLASES_FORMAS = Object.values(FORMAS_ISLA).map(claseDeForma);

export class GestorEstilos {
    /**
     * @param {object} opciones
     * @param {string} opciones.rutaExtension - `this.path` de la extensión.
     * @param {Array<St.Widget>} opciones.raices - Actores que reciben la clase del estilo;
     *   cada uno tiene `establecerEstilo(definicion)`.
     */
    constructor({rutaExtension, raices}) {
        this._raices = raices;
        this._definicion = null;
        this._claseTema = null;
        this._claseForma = null;
        /** @type {Gio.File[]} */
        this._hojas = [];

        const tema = St.ThemeContext.get_for_stage(global.stage).get_theme();
        for (const {hoja} of Object.values(DEFINICIONES_ESTILOS)) {
            if (!hoja)
                continue;
            const archivo = Gio.File.new_for_path(`${rutaExtension}/recursos/estilos/${hoja}`);
            try {
                tema.load_stylesheet(archivo);
                this._hojas.push(archivo);
            } catch (error) {
                registrarError(`estilos: cargar ${hoja}`, error);
            }
        }
    }

    /** @returns {import('./estilos.js').DefinicionEstilo|null} El estilo aplicado. */
    get definicion() {
        return this._definicion;
    }

    /**
     * @param {string} estilo - Valor de ESTILOS_ISLA.
     * @param {string} tema - Valor de TEMAS_ISLA (solo cuenta si el estilo tiene temas).
     * @param {string} [forma] - Valor de FORMAS_ISLA (solo cuenta si el estilo admite formas).
     */
    aplicar(estilo, tema, forma) {
        const definicion = definicionDe(estilo);
        const claseTema = definicion.temas ? claseDeTema(tema) : null;
        const claseForma = definicion.formas ? claseDeForma(forma) : null;
        if (definicion === this._definicion && claseTema === this._claseTema && claseForma === this._claseForma)
            return;
        this._definicion = definicion;
        this._claseTema = claseTema;
        this._claseForma = claseForma;
        for (const raiz of this._raices)
            this._aplicarA(raiz);
        registrarInfo(`Estilo de la isla: ${definicion.nombre}${claseTema ? ` (${claseTema})` : ''}.`);
    }

    /**
     * Una raíz pasajera (ej. la ventanita "Nuevo evento"): toma el estilo actual y los
     * cambios mientras exista. Quien la crea la quita con `quitarRaiz` al destruirla.
     * @param {St.Widget} raiz - Con `establecerEstilo(definicion)`.
     */
    agregarRaiz(raiz) {
        this._raices.push(raiz);
        if (this._definicion)
            this._aplicarA(raiz);
    }

    /** @param {St.Widget} raiz */
    quitarRaiz(raiz) {
        this._raices = this._raices.filter(otra => otra !== raiz);
    }

    /**
     * Quita de la vista lo que el estilo no usa.
     * @param {import('../../../nucleo/estado/controlador.js').Vista} vista
     * @returns {import('../../../nucleo/estado/controlador.js').Vista}
     */
    adaptarVista(vista) {
        if (this._definicion?.colorDeLaPortada || !vista.pista?.colorPortada)
            return vista;
        return {...vista, pista: {...vista.pista, colorPortada: null}};
    }

    _aplicarA(raiz) {
        for (const clase of [...CLASES_ESTILOS, ...CLASES_TEMAS, ...CLASES_FORMAS])
            raiz.remove_style_class_name(clase);
        for (const clase of clasesDe(this._definicion))
            raiz.add_style_class_name(clase);
        if (this._claseTema)
            raiz.add_style_class_name(this._claseTema);
        if (this._claseForma)
            raiz.add_style_class_name(this._claseForma);
        raiz.establecerEstilo(this._definicion);
    }

    /** Quita las hojas de estilos (se llama en disable()). */
    destruir() {
        // El tema puede haber cambiado desde que se cargaron: se quitan del actual.
        const tema = St.ThemeContext.get_for_stage(global.stage).get_theme();
        for (const archivo of this._hojas)
            tema.unload_stylesheet(archivo);
        this._hojas = [];
        this._raices = [];
    }
}
