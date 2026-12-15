// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * ReceptorArchivos — recibe los archivos que se arrastran y sueltan sobre la isla (bandeja).
 *
 * En Wayland, el Shell solo sabe que algo se está arrastrando y por dónde va el puntero
 * (Meta.Dnd); lo que se suelta solo le llega a la ventana de una app. Por eso se lanza un
 * programa aparte (ayudantes/receptorArchivos.js), una ventana GTK vacía que:
 *   · es un "dock" (sin foco, fuera de Alt+Tab y del resumen) y está en todos los escritorios;
 *   · es invisible (opacidad 0) y, fuera de un arrastre, no recibe el puntero (los clics pasan);
 *   · durante un arrastre, cuando el puntero pasa sobre la isla, se coloca debajo de ella y la
 *     isla y el panel dejan de tapar el puntero: lo soltado le llega a esa ventana.
 * El receptor solo avisa con archivos (un texto o una pestaña no cuentan).
 *
 * Sacar archivos de la bandeja arrastrándolos usa la misma ventana: cuando el puntero pasa por
 * una fila de la bandeja, la ventana se pone debajo de esa fila (la isla deja de tapar el
 * puntero) y es ella la que empieza el arrastre hacia la otra app. Un clic sin arrastrar
 * cuenta como tocar la fila. Al salir de la fila, la isla vuelve a recibir el puntero.
 *
 * Privacidad (CONTRIBUIR.md): los nombres y rutas nunca van al registro. Los archivos no se
 * abren: solo se pregunta su nombre, si es carpeta y su icono o miniatura.
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {
    BANDEJA, ESPERA_FUERA_BANDEJA_MS, INTENTOS_RECEPTOR_BANDEJA, MARGEN_ZONA_BANDEJA_PX, PESO_MAXIMO_MINIATURA_BANDEJA,
} from '../constantes.js';
import {intentar, protegido, registrarAviso, registrarDepuracion, registrarError, registrarInfo} from '../registro.js';

/** Datos que se piden de cada archivo (sin abrirlo). */
const ATRIBUTOS = 'standard::display-name,standard::type,standard::icon,standard::content-type,standard::size,thumbnail::path';

export class ReceptorArchivos {
    /**
     * @param {object} opciones
     * @param {string} opciones.rutaPrograma - Ruta de ayudantes/receptorArchivos.js.
     * @param {() => ({x: number, y: number, ancho: number, alto: number}|null)} opciones.zona -
     *   Dónde está la isla ahora (coordenadas de pantalla), o null si no se ve.
     * @param {() => Clutter.Actor[]} opciones.actores - Lo de la isla que tapa el puntero.
     * @param {(encima: boolean) => void} opciones.alCambiar - Hay (o ya no hay) archivos encima.
     * @param {(archivos: object[]) => void} opciones.alSoltar - [{ruta (uri), nombre, carpeta, icono (GIcon)}].
     * @param {(prestado: boolean) => void} opciones.alPrestar - El puntero está (o ya no) sobre
     *   una fila ofrecida: para la isla sigue encima.
     * @param {() => void} opciones.alTocar - Clic en la fila ofrecida.
     * @param {(empezo: boolean, ok?: boolean) => void} opciones.alSacar - Empezó (o terminó) un
     *   arrastre desde la bandeja; `ok`: otra app lo recibió.
     * @param {(x: number|null, y?: number) => void} [opciones.alSeguir] - El puntero de un
     *   arrastre va por la isla (null: salió de ella), para dibujar su icono encima.
     * @param {() => void} [opciones.alAcabarEncima] - El arrastre terminó sobre la isla (soltó o
     *   canceló; lo soltado llega después por `alSoltar`).
     */
    constructor({rutaPrograma, zona, actores, alCambiar, alSoltar, alPrestar, alTocar, alSacar, alSeguir, alAcabarEncima}) {
        this._rutaPrograma = rutaPrograma;
        this._zona = zona;
        this._actores = actores;
        this._alCambiar = alCambiar;
        this._alSoltar = alSoltar;
        this._alPrestar = alPrestar;
        this._alTocar = alTocar;
        this._alSacar = alSacar;
        this._alSeguir = alSeguir;
        this._alAcabarEncima = alAcabarEncima;
        this._cliente = null;
        this._entrada = null;
        this._pendientes = [];
        this._escribiendo = false;
        this._ofreciendo = false;
        this._sacando = false;
        this._proceso = null;
        this._cancelable = null;
        this._ventana = null;
        this._intentos = 0;
        this._recibiendo = false;
        this._ocultos = [];
        this._encima = false;
        this._idFuera = 0;
        this._ultimoLugar = '';
    }

    iniciar() {
        // Meta.Dnd · señales dnd-enter / dnd-position-change / dnd-leave (arrastres de Wayland).
        global.backend.get_dnd().connectObject(
            'dnd-enter', protegido('bandeja: empieza un arrastre', () => this._alEmpezar()),
            'dnd-position-change', protegido('bandeja: arrastre', (_dnd, x, y) => this._alMover(x, y)),
            'dnd-leave', protegido('bandeja: termina un arrastre', () => this._alTerminar()),
            this);
        // Meta.Display · señal window-created: la ventana del receptor.
        global.display.connectObject('window-created',
            protegido('bandeja: ventana nueva', (_pantalla, ventana) => this._alCrearVentana(ventana)), this);
        this._lanzar();
    }

    /**
     * Muestra los archivos en su carpeta (Archivos los selecciona).
     * @param {string[]} uris
     */
    mostrarEnCarpeta(uris) {
        // Servicio org.freedesktop.FileManager1 · método ShowItems.
        Gio.DBus.session.call('org.freedesktop.FileManager1', '/org/freedesktop/FileManager1',
            'org.freedesktop.FileManager1', 'ShowItems', new GLib.Variant('(ass)', [uris, '']),
            null, Gio.DBusCallFlags.NONE, -1, null, protegido('bandeja: mostrar en la carpeta', (conexion, resultado) => {
                try {
                    conexion.call_finish(resultado);
                } catch {
                    // Sin el mensaje del error: puede llevar la ruta.
                    registrarDepuracion('Bandeja: Archivos no respondió; se abre la carpeta.');
                    const carpeta = Gio.File.new_for_uri(uris[0]).get_parent();
                    if (carpeta)
                        Gio.AppInfo.launch_default_for_uri(carpeta.get_uri(), global.create_app_launch_context(0, -1));
                }
            }));
    }

    /**
     * El puntero pasa por una fila de la bandeja: si se arrastra desde ahí, salen sus archivos.
     * @param {string[]} uris
     * @param {Gio.Icon|null} icono - El que acompaña al puntero.
     * @param {{x: number, y: number, ancho: number, alto: number}} zona - La fila, en la pantalla.
     */
    ofrecer(uris, icono, zona) {
        if (!this._ventana || this._recibiendo || this._sacando || uris.length === 0)
            return;
        this._enviar({orden: 'ofrecer', uris, icono: icono?.to_string() ?? null});
        this._ofreciendo = true;
        this._ultimoLugar = '';
        this._colocarEn([zona.x, zona.y, zona.ancho, zona.alto].map(Math.round));
        this._alPrestar?.(true);
        this._tapar(true);
    }

    /** La fila ya no se ofrece (el puntero salió, la isla se cerró...). */
    retirar() {
        if (!this._ofreciendo || this._sacando)
            return;
        this._ofreciendo = false;
        this._tapar(false);
        this._alPrestar?.(false);
        this._enviar({orden: 'retirar'});
    }

    destruir() {
        global.backend.get_dnd().disconnectObject(this);
        global.display.disconnectObject(this);
        intentar('bandeja: dejar de recibir', () => this._recibir(false));
        intentar('bandeja: dejar de ofrecer', () => this._tapar(false));
        this._ofreciendo = false;
        this._sacando = false;
        this._pendientes = [];
        this._quitarEsperaFuera();
        this._cancelable?.cancel();
        this._cancelable = null;
        if (this._ventana) {
            this._ventana.get_compositor_private()?.disconnectObject(this);
            this._ventana.disconnectObject(this);
            this._ventana = null;
        }
        intentar('bandeja: cerrar la entrada del receptor', () => this._entrada?.close(null));
        this._entrada = null;
        intentar('bandeja: cerrar el receptor', () => this._proceso?.force_exit());
        this._proceso = null;
        this._cliente = null;
        this._alCambiar = null;
        this._alSoltar = null;
        this._alPrestar = null;
        this._alTocar = null;
        this._alSacar = null;
    }

    // ───────────────────────── El receptor ─────────────────────────

    _lanzar() {
        if (this._cliente || this._intentos >= INTENTOS_RECEPTOR_BANDEJA)
            return;
        this._intentos++;
        try {
            const lanzador = new Gio.SubprocessLauncher({
                flags: Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE,
            });
            // Meta.WaylandClient · new_subprocess: Mutter reconoce las ventanas de este programa.
            this._cliente = Meta.WaylandClient.new_subprocess(global.context, lanzador, ['gjs', '-m', this._rutaPrograma]);
            this._proceso = this._cliente.get_subprocess();
        } catch (error) {
            registrarError('bandeja: lanzar el receptor', error);
            this._cliente = null;
            this._proceso = null;
            return;
        }
        this._cancelable = new Gio.Cancellable();
        this._entrada = this._proceso.get_stdin_pipe();
        this._pendientes = [];
        this._escribiendo = false;
        const lector = new Gio.DataInputStream({base_stream: this._proceso.get_stdout_pipe()});
        this._leer(lector, this._cancelable);
        this._proceso.wait_async(this._cancelable, protegido('bandeja: el receptor terminó', (proceso, resultado) => {
            try {
                proceso.wait_finish(resultado);
            } catch {
                return; // Cancelado: la isla se desactivó.
            }
            registrarAviso('Bandeja: el receptor se cerró; se relanza en el próximo arrastre.');
            this._tapar(false);
            if (this._ofreciendo || this._sacando)
                this._alPrestar?.(false);
            this._ofreciendo = false;
            this._sacando = false;
            this._cliente = null;
            this._proceso = null;
            this._entrada = null;
            this._ventana = null;
        }));
        registrarInfo('Bandeja: receptor de archivos en marcha.');
    }

    /**
     * Manda una orden al receptor (asíncrono: el Shell nunca espera a otro programa).
     * @param {object} orden
     */
    _enviar(orden) {
        if (!this._entrada)
            return;
        this._pendientes.push(new TextEncoder().encode(`${JSON.stringify(orden)}\n`));
        this._escribirPendiente();
    }

    _escribirPendiente() {
        if (this._escribiendo || this._pendientes.length === 0 || !this._entrada)
            return;
        this._escribiendo = true;
        const datos = this._pendientes[0];
        const entrada = this._entrada;
        entrada.write_bytes_async(new GLib.Bytes(datos), GLib.PRIORITY_DEFAULT, this._cancelable,
            protegido('bandeja: orden al receptor', (_entrada, resultado) => {
                this._escribiendo = false;
                let escritos = 0;
                try {
                    escritos = entrada.write_bytes_finish(resultado);
                } catch {
                    registrarDepuracion('Bandeja: el receptor no recibió una orden.');
                    this._pendientes = [];
                    return;
                }
                // Si no cupo entera, el resto va en la siguiente escritura.
                if (escritos < datos.length)
                    this._pendientes[0] = datos.slice(escritos);
                else
                    this._pendientes.shift();
                this._escribirPendiente();
            }));
    }

    _leer(lector, cancelable) {
        lector.read_line_async(GLib.PRIORITY_DEFAULT, cancelable, protegido('bandeja: aviso del receptor', (_lector, resultado) => {
            let linea;
            try {
                [linea] = lector.read_line_finish_utf8(resultado);
            } catch {
                return; // Cancelado.
            }
            if (linea === null)
                return;
            try {
                this._alAvisar(JSON.parse(linea));
            } catch (error) {
                registrarError('bandeja: aviso del receptor', error);
            }
            this._leer(lector, cancelable);
        }));
    }

    _alCrearVentana(ventana) {
        if (!this._cliente?.owns_window(ventana))
            return;
        this._ventana = ventana;
        // Un "dock" no toma el foco ni sale en el resumen ni en Alt+Tab.
        ventana.set_type(Meta.WindowType.DOCK);
        ventana.connectObject(
            'shown', protegido('bandeja: preparar el receptor', () => this._prepararVentana(ventana)),
            'unmanaged', () => {
                if (this._ventana === ventana)
                    this._ventana = null;
            },
            this);
    }

    _prepararVentana(ventana) {
        ventana.hide_from_window_list();
        ventana.make_above();
        ventana.stick();
        const actor = ventana.get_compositor_private();
        if (!actor)
            return;
        actor.opacity = 0;
        actor.connectObject('notify::opacity', () => {
            if (actor.opacity !== 0)
                actor.opacity = 0;
        }, this);
        // Shell · util_set_hidden_from_pick: fuera de un arrastre, los clics pasan de largo.
        Shell.util_set_hidden_from_pick(actor, !this._recibiendo && !this._ofreciendo);
        this._ultimoLugar = '';
    }

    // ───────────────────────── El arrastre ─────────────────────────

    _alEmpezar() {
        if (!this._cliente)
            this._lanzar();
    }

    _alMover(x, y) {
        // El arrastre empezó en la bandeja (o está por empezar): no se recibe a sí mismo.
        if (this._ofreciendo || this._sacando)
            return;
        const zona = this._zona();
        if (!zona || !this._ventana) {
            this._recibir(false);
            return;
        }
        const margen = MARGEN_ZONA_BANDEJA_PX;
        const dentro = x >= zona.x - margen && x <= zona.x + zona.ancho + margen &&
            y >= zona.y - margen && y <= zona.y + zona.alto + margen;
        if (dentro)
            this._colocar(zona);
        if (dentro)
            this._alSeguir?.(x, y);
        else if (this._recibiendo)
            this._alSeguir?.(null);
        this._recibir(dentro);
    }

    _alTerminar() {
        if (this._recibiendo)
            this._alAcabarEncima?.();
        this._recibir(false);
        if (this._encima)
            this._esperarFuera();
    }

    /** La ventana del receptor, debajo de la isla (y un poco más grande). */
    _colocar(zona) {
        const margen = MARGEN_ZONA_BANDEJA_PX;
        const lugar = [zona.x - margen, Math.max(0, zona.y - margen), zona.ancho + 2 * margen, zona.alto + 2 * margen]
            .map(Math.round);
        this._colocarEn(lugar);
    }

    /** @param {number[]} lugar - [x, y, ancho, alto] */
    _colocarEn(lugar) {
        if (lugar.join() === this._ultimoLugar)
            return;
        this._ultimoLugar = lugar.join();
        // Meta.Window · move_resize_frame.
        this._ventana.move_resize_frame(false, ...lugar);
    }

    /**
     * Con el puntero sobre la isla, el receptor recibe y la isla y el panel no tapan el puntero.
     * @param {boolean} recibir
     */
    _recibir(recibir) {
        if (recibir === this._recibiendo)
            return;
        this._recibiendo = recibir;
        this._tapar(recibir);
    }

    /**
     * La ventana del receptor recibe el puntero y la isla y el panel dejan de taparlo (o al revés).
     * @param {boolean} tapar
     */
    _tapar(tapar) {
        const actor = this._ventana?.get_compositor_private();
        if (actor)
            Shell.util_set_hidden_from_pick(actor, !tapar);
        this._ocultos.forEach(oculto => Shell.util_set_hidden_from_pick(oculto, false));
        this._ocultos = [];
        if (tapar) {
            this._ocultos = [Main.layoutManager.panelBox, ...this._actores()].filter(Boolean);
            this._ocultos.forEach(oculto => Shell.util_set_hidden_from_pick(oculto, true));
        }
    }

    // ───────────────────────── Avisos del receptor ─────────────────────────

    _alAvisar(aviso) {
        switch (aviso?.evento) {
        case 'encima':
            this._quitarEsperaFuera();
            if (!this._encima) {
                this._encima = true;
                this._alCambiar?.(true);
            }
            break;
        case 'fuera':
            this._esperarFuera();
            break;
        case 'salio':
            this.retirar();
            break;
        case 'tocado':
            if (this._ofreciendo) {
                this.retirar();
                this._alTocar?.();
            }
            break;
        case 'sacando':
            if (!this._ofreciendo)
                break;
            this._sacando = true;
            this._ofreciendo = false;
            // Durante el arrastre, la isla vuelve a ser la isla (y esta ventana no se recibe a sí misma).
            this._tapar(false);
            this._alSacar?.(true);
            break;
        case 'sacado':
            if (!this._sacando)
                break;
            this._sacando = false;
            this._alPrestar?.(false);
            this._enviar({orden: 'retirar'});
            this._alSacar?.(false, Boolean(aviso.ok));
            break;
        case 'soltado':
            this._quitarEsperaFuera();
            this._encima = false;
            this._describir((aviso.uris ?? []).slice(0, BANDEJA.MAXIMO_ARCHIVOS));
            break;
        default:
            break;
        }
    }

    _esperarFuera() {
        this._quitarEsperaFuera();
        // Una sola vez: GTK avisa "fuera" justo antes de "soltado".
        this._idFuera = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ESPERA_FUERA_BANDEJA_MS, () => {
            this._idFuera = 0;
            if (this._encima) {
                this._encima = false;
                this._alCambiar?.(false);
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _quitarEsperaFuera() {
        if (this._idFuera) {
            GLib.source_remove(this._idFuera);
            this._idFuera = 0;
        }
    }

    /** Nombre, si es carpeta e icono de cada archivo; luego, a la bandeja. */
    async _describir(uris) {
        if (uris.length === 0) {
            this._alCambiar?.(false);
            return;
        }
        const archivos = await describirArchivos(uris, this._cancelable);
        this._alSoltar?.(archivos);
    }
}

/**
 * Nombre, si es carpeta e icono (o miniatura) de cada archivo, sin abrirlos.
 * @param {string[]} uris
 * @param {Gio.Cancellable|null} [cancelable]
 * @returns {Promise<{ruta: string, nombre: string, carpeta: boolean, icono: Gio.Icon|null}[]>}
 */
export function describirArchivos(uris, cancelable = null) {
    return Promise.all(uris.map(uri => describirUno(uri, cancelable)));
}

function describirUno(uri, cancelable) {
    const archivo = Gio.File.new_for_uri(uri);
    const respaldo = {ruta: uri, nombre: archivo.get_basename() ?? uri, carpeta: false, icono: null};
    return new Promise(listo => {
        // Gio.File · query_info_async (solo datos del archivo, sin abrirlo).
        archivo.query_info_async(ATRIBUTOS, Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, cancelable,
            (_archivo, resultado) => {
                try {
                    const info = archivo.query_info_finish(resultado);
                    const miniatura = info.get_attribute_byte_string('thumbnail::path');
                    const esImagen = (info.get_content_type() ?? '').startsWith('image/') &&
                        info.get_size() <= PESO_MAXIMO_MINIATURA_BANDEJA;
                    let icono = info.get_icon();
                    if (miniatura)
                        icono = new Gio.FileIcon({file: Gio.File.new_for_path(miniatura)});
                    else if (esImagen)
                        icono = new Gio.FileIcon({file: archivo});
                    listo({
                        ruta: uri,
                        nombre: info.get_display_name() || respaldo.nombre,
                        carpeta: info.get_file_type() === Gio.FileType.DIRECTORY,
                        icono,
                    });
                } catch {
                    // Sin el mensaje del error: lleva la ruta.
                    registrarDepuracion('Bandeja: sin datos de un archivo.');
                    listo(respaldo);
                }
            });
    });
}
