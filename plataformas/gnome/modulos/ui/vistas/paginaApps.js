// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaApps — las apps que más usas, para abrirlas desde la isla:
 *
 *   Apps
 *   [▣]     [▣]     [▣]     [▣]
 *   Brave   Spotify Archivos Code
 *   [▣]     [▣]     [▣]     [▣]
 *   …
 *
 * Se leen al ver la página (acciones.leer, del servicio de apps). Tocar una la abre y cierra
 * la isla.
 */

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {APPS_FAVORITAS} from '../../constantes.js';
import {protegido, registrarError} from '../../registro.js';

const ICONO_SIN_APP = 'application-x-executable';

export const PaginaApps = GObject.registerClass(
class PaginaApps extends St.BoxLayout {
    /**
     * @param {object} acciones - {leer() → [{id, nombre, icono}], abrir(id)}.
     * @param {() => void} [alCambiarTamano] - Cambió lo que se ve: la isla ajusta su alto.
     */
    _init(acciones, alCambiarTamano) {
        super._init({
            style_class: 'isla-pagina isla-pagina-apps',
            orientation: Clutter.Orientation.VERTICAL,
        });
        this._acciones = acciones;
        this._alCambiarTamano = alCambiarTamano;
        this._clave = null;

        this.add_child(new St.Label({text: 'Apps', style_class: 'isla-sistema-titulo'}));
        this._filas = new St.BoxLayout({
            style_class: 'isla-apps-filas',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });
        this._vacia = new St.Label({style_class: 'isla-apps-vacia', text: 'Aquí saldrán las apps que más usas', visible: false});
        this.add_child(this._filas);
        this.add_child(this._vacia);
        this._mostrar(this._leer());
    }

    /**
     * La página se ve (true) o deja de verse: al verse, se leen las apps otra vez.
     * @param {boolean} activa
     */
    establecerActiva(activa) {
        if (activa && this._mostrar(this._leer()))
            this._alCambiarTamano?.();
    }

    _leer() {
        try {
            return this._acciones.leer() ?? [];
        } catch (error) {
            registrarError('apps: leer', error);
            return [];
        }
    }

    /** @returns {boolean} Si cambió lo que se ve. */
    _mostrar(apps) {
        const clave = apps.map(app => app.id).join('|');
        if (clave === this._clave)
            return false;
        this._clave = clave;
        this._filas.destroy_all_children();
        for (let inicio = 0; inicio < apps.length; inicio += APPS_FAVORITAS.COLUMNAS) {
            const fila = new St.BoxLayout({style_class: 'isla-apps-fila', x_expand: true});
            fila.layout_manager.homogeneous = true;
            const deLaFila = apps.slice(inicio, inicio + APPS_FAVORITAS.COLUMNAS);
            deLaFila.forEach(app => fila.add_child(this._crearApp(app)));
            // Huecos vacíos: la última fila conserva el ancho de cada columna.
            for (let hueco = deLaFila.length; hueco < APPS_FAVORITAS.COLUMNAS; hueco++)
                fila.add_child(new St.Widget({x_expand: true}));
            this._filas.add_child(fila);
        }
        this._vacia.visible = apps.length === 0;
        return true;
    }

    _crearApp({id, nombre, icono}) {
        const caja = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true});
        caja.add_child(new St.Icon({
            gicon: icono ?? Gio.ThemedIcon.new(ICONO_SIN_APP),
            style_class: 'isla-app-icono',
            x_align: Clutter.ActorAlign.CENTER,
        }));
        const etiqueta = new St.Label({text: nombre, style_class: 'isla-app-nombre', x_align: Clutter.ActorAlign.CENTER});
        etiqueta.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        caja.add_child(etiqueta);
        const boton = new St.Button({
            style_class: 'isla-app-boton',
            child: caja,
            x_expand: true,
            can_focus: true,
            accessible_name: nombre,
        });
        boton.connect('clicked', protegido('apps: abrir', () => this._acciones.abrir(id)));
        return boton;
    }
});
