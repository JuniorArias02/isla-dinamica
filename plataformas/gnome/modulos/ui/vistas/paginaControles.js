// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaControles — el centro de control: lo del menú de la esquina de GNOME, en la isla.
 *
 *    (📶)      (ᛒ)       (✈)      (☾)
 *   Casa     Bluetooth   Avión   No molestar
 *   ╭ 🔊 ██████████████──────────────╮
 *   │ Pantalla del portátil            │   ← una barra de brillo por pantalla; con
 *   │ ☀  ████████████████████────────  │     varias, su nombre encima
 *   │ LED MONITOR                      │
 *   ╰ ☀  ██████──────────────────────  ╯
 *   🔋 80 %              ⌨ EN  (🔒) (⏾) (⟳) (⏻) (⚙)
 *      Lleno en 1 h 20 min
 *
 * Los botones redondos se encienden en azul. Lo que el equipo no tiene (Wi-Fi, Bluetooth,
 * brillo, batería) no aparece. Debajo del Wi-Fi va el nombre de la red conectada. El brillo:
 * la pantalla del portátil (GNOME) y cada monitor externo con DDC/CI (ddcutil); al verse la
 * página, se vuelven a leer los externos (no avisan sus cambios).
 *
 * Tocar el nombre de debajo del Wi-Fi o del Bluetooth (o mantener pulsado su botón) abre
 * su lista en la misma página:
 *
 *   ‹  Wi-Fi                                  (●  )   ← volver · encender/apagar
 *   ╭ ▂▄▆ Casa                        Conectada ✓ ╮
 *   │ ▂▄  Vecinos                              🔒 │   ← tocar = conectar (si pide
 *   ╰ ▂   Cafetería                               ╯     contraseña, la pide Ubuntu)
 *   (Más ajustes)                            Buscando…
 *
 * La flechita junto al volumen abre "Sonido": una barra por cada app que suena (Brave,
 * Spotify…), con su nombre; tocar su icono la silencia.
 *
 *   ‹  Sonido
 *   │ Brave                             │
 *   │ 🔊 ██████████████────────         │
 *   (Ajustes de sonido)          Ninguna app suena
 *
 * La lista solo se vigila mientras se ve (al cerrar la isla o cambiar de página, se cierra).
 */

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {protegido} from '../../registro.js';
import {agregarEfectoPulsacion, deslizarEntrada} from '../animaciones.js';
import {Deslizador} from '../componentes/deslizador.js';
import {ICONOS, icono} from '../iconos.js';
import {formatearDuracionMin} from '../../../nucleo/presentacion/formato.js';

const LISTAS = Object.freeze({WIFI: 'wifi', BLUETOOTH: 'bluetooth', SONIDO: 'sonido'});

/** Título de cada lista. */
const TITULOS_LISTA = Object.freeze({[LISTAS.WIFI]: 'Wi-Fi', [LISTAS.BLUETOOTH]: 'Bluetooth', [LISTAS.SONIDO]: 'Sonido'});

/** Mantener pulsado un interruptor este tiempo abre su lista. */
const PULSACION_LARGA_MS = 450;

/** Nivel de la señal (0–100) → icono de GNOME, con los mismos cortes que los Ajustes rápidos. */
function iconoSenal(senal) {
    const nivel = senal > 80 ? 'excellent' : senal > 55 ? 'good' : senal > 30 ? 'ok' : senal > 5 ? 'weak' : 'none';
    return `network-wireless-signal-${nivel}-symbolic`;
}

/** Lo que dice a la derecha de una red. */
function estadoRed({conectada, conectando, guardada}) {
    if (conectada)
        return 'Conectada';
    if (conectando)
        return 'Conectando…';
    return guardada ? 'Guardada' : '';
}

/** Lo que dice a la derecha de un dispositivo Bluetooth. */
function estadoDispositivo({conectado, emparejado, bateria}, ocupado) {
    if (ocupado)
        return conectado ? 'Desconectando…' : 'Conectando…';
    if (conectado)
        return bateria ? `Conectado · ${bateria} %` : 'Conectado';
    return emparejado ? '' : 'Nuevo';
}

/**
 * La línea de debajo del porcentaje: cuánto falta para llenarse o vaciarse.
 * @param {{cargando: boolean, llena: boolean, minutosRestantes: number|null}} bateria
 * @returns {string}
 */
function textoTiempoBateria({cargando, llena, minutosRestantes}) {
    if (llena)
        return 'Cargada';
    if (!minutosRestantes)
        return cargando ? 'Cargando' : 'Con batería';
    return cargando ? `Llena en ${formatearDuracionMin(minutosRestantes)}`
        : `Quedan ${formatearDuracionMin(minutosRestantes)}`;
}

/**
 * Un interruptor redondo con su nombre debajo.
 * @returns {{caja: St.BoxLayout, boton: St.Button, etiqueta: St.Label}}
 */
function crearInterruptor(nombreIcono, nombre, alPulsar) {
    const boton = new St.Button({
        style_class: 'isla-control-interruptor',
        child: new St.Icon({gicon: icono(nombreIcono), style_class: 'isla-control-interruptor-icono'}),
        x_align: Clutter.ActorAlign.CENTER,
        can_focus: true,
        toggle_mode: false,
        accessible_name: nombre,
    });
    boton.connect('clicked', protegido(`controles: ${nombre}`, () => alPulsar()));
    agregarEfectoPulsacion(boton);
    const etiqueta = new St.Label({text: nombre, style_class: 'isla-control-etiqueta', x_align: Clutter.ActorAlign.CENTER});
    const caja = new St.BoxLayout({
        style_class: 'isla-control-caja',
        orientation: Clutter.Orientation.VERTICAL,
        x_expand: true,
    });
    caja.add_child(boton);
    caja.add_child(etiqueta);
    return {caja, boton, etiqueta};
}

/**
 * Un interruptor que además tiene lista (Wi-Fi, Bluetooth): su nombre lleva una flechita y
 * abre la lista al tocarlo; mantener pulsado el botón también la abre.
 */
function crearInterruptorConLista(nombreIcono, nombre, alPulsar, alAbrirLista) {
    const interruptor = crearInterruptor(nombreIcono, nombre, alPulsar);
    interruptor.caja.remove_child(interruptor.etiqueta);
    const fila = new St.BoxLayout({style_class: 'isla-control-etiqueta-fila'});
    fila.add_child(interruptor.etiqueta);
    fila.add_child(new St.Icon({icon_name: 'pan-end-symbolic', style_class: 'isla-control-etiqueta-flecha'}));
    const botonEtiqueta = new St.Button({
        style_class: 'isla-control-boton-etiqueta',
        child: fila,
        x_align: Clutter.ActorAlign.CENTER,
        can_focus: true,
        accessible_name: `Ver ${nombre}`,
    });
    botonEtiqueta.connect('clicked', protegido(`controles: lista de ${nombre}`, () => alAbrirLista()));
    interruptor.caja.add_child(botonEtiqueta);

    const larga = new Clutter.LongPressGesture({long_press_duration_ms: PULSACION_LARGA_MS});
    larga.connect('recognize', protegido(`controles: mantener ${nombre}`, () => alAbrirLista()));
    interruptor.boton.add_action(larga);
    return interruptor;
}

/** Un botón redondo pequeño de la fila de abajo (bloquear, suspender…). */
function crearAccion(nombreIcono, nombre, alPulsar) {
    const boton = new St.Button({
        style_class: 'isla-control-accion',
        child: new St.Icon({gicon: icono(nombreIcono), style_class: 'isla-control-accion-icono'}),
        y_align: Clutter.ActorAlign.CENTER,
        can_focus: true,
        accessible_name: nombre,
    });
    boton.connect('clicked', protegido(`controles: ${nombre}`, () => alPulsar()));
    agregarEfectoPulsacion(boton);
    return boton;
}

/** Enciende o apaga la clase "activo" de un interruptor. */
function marcar(boton, activo) {
    if (activo)
        boton.add_style_class_name('activo');
    else
        boton.remove_style_class_name('activo');
}

export const PaginaControles = GObject.registerClass(
class PaginaControles extends St.BoxLayout {
    /**
     * @param {object} acciones - {alternarWifi, alternarBluetooth, establecerAvion(activo),
     *   establecerNoMolestar(activo), establecerVolumen(f), alternarSilencio, establecerBrillo(id, f), refrescarBrillo,
     *   vigilarApps(alCambiar), dejarDeVigilarApps, establecerVolumenApp(id, f), alternarSilencioApp(id), abrirAjustesSonido,
     *   siguienteTeclado, bloquear, suspender, reiniciar, apagar, abrirConfiguracion}
     */
    _init(acciones, alCambiarTamano = null) {
        super._init({
            style_class: 'isla-pagina isla-pagina-controles',
            orientation: Clutter.Orientation.VERTICAL,
        });
        this._acciones = acciones;
        this._alCambiarTamano = alCambiarTamano;
        this._modos = {noMolestar: false, avion: false};
        this._controles = null;
        /** Lista abierta (LISTAS) o null. */
        this._lista = null;
        /** Dispositivos Bluetooth que se están conectando o desconectando (por ruta). */
        this._ocupados = new Set();
        this._ultimosDispositivos = [];
        /** Barras de la lista Sonido: id de la app → Deslizador (se rehacen si cambian las apps). */
        this._barrasApps = new Map();
        this._claveApps = '';

        this._principal = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true,
            style_class: 'isla-control-principal'});
        this.add_child(this._principal);
        this._detalle = this._construirDetalle();
        this.add_child(this._detalle);

        // ── Interruptores ──
        const fila = new St.BoxLayout({style_class: 'isla-control-interruptores', x_expand: true});
        this._wifi = crearInterruptorConLista(ICONOS.WIFI, 'Wi-Fi', () => acciones.alternarWifi(),
            () => this._abrirLista(LISTAS.WIFI));
        this._bluetooth = crearInterruptorConLista(ICONOS.BLUETOOTH, 'Bluetooth', () => acciones.alternarBluetooth(),
            () => this._abrirLista(LISTAS.BLUETOOTH));
        this._avion = crearInterruptor(ICONOS.AVION, 'Avión', () => acciones.establecerAvion(!this._modos.avion));
        this._noMolestar = crearInterruptor(ICONOS.LUNA, 'No molestar',
            () => acciones.establecerNoMolestar(!this._modos.noMolestar));
        for (const interruptor of [this._wifi, this._bluetooth, this._avion, this._noMolestar])
            fila.add_child(interruptor.caja);
        this._principal.add_child(fila);

        // ── Volumen y brillo ──
        this._volumen = new Deslizador({
            gicon: icono(ICONOS.VOLUMEN),
            nombre: 'Volumen',
            alCambiar: fraccion => acciones.establecerVolumen(fraccion),
            alPulsarIcono: () => acciones.alternarSilencio(),
        });
        /** Una barra de brillo por pantalla: id → {caja, nombre, deslizador} (se rehacen si cambian). */
        this._brillos = new Map();
        this._clavePantallas = '';
        this._barrasBrillo = new St.BoxLayout({
            style_class: 'isla-control-barras',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });
        const barras = new St.BoxLayout({
            style_class: 'isla-control-barras',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });
        // El volumen y, a su derecha, la flechita de la lista "Sonido" (el de cada app).
        const filaVolumen = new St.BoxLayout({style_class: 'isla-control-fila-volumen', x_expand: true});
        this._volumen.x_expand = true;
        filaVolumen.add_child(this._volumen);
        const botonApps = new St.Button({
            style_class: 'isla-control-sonido-apps',
            child: new St.Icon({icon_name: 'pan-end-symbolic', style_class: 'isla-control-etiqueta-flecha'}),
            y_align: Clutter.ActorAlign.CENTER,
            can_focus: true,
            accessible_name: 'Volumen de cada app',
        });
        botonApps.connect('clicked', protegido('controles: lista de sonido', () => this._abrirLista(LISTAS.SONIDO)));
        agregarEfectoPulsacion(botonApps);
        filaVolumen.add_child(botonApps);
        this._filaVolumen = filaVolumen;
        barras.add_child(filaVolumen);
        barras.add_child(this._barrasBrillo);
        this._principal.add_child(barras);

        // ── Batería, teclado y acciones ──
        const pie = new St.BoxLayout({style_class: 'isla-control-pie', x_expand: true});

        this._bateria = new St.BoxLayout({style_class: 'isla-control-dato', y_align: Clutter.ActorAlign.CENTER});
        this._iconoBateria = new St.Icon({gicon: icono(ICONOS.BATERIA), style_class: 'isla-control-dato-icono'});
        this._iconoBateria.y_align = Clutter.ActorAlign.CENTER;
        const textosBateria = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, y_align: Clutter.ActorAlign.CENTER});
        this._textoBateria = new St.Label({style_class: 'isla-control-dato-texto'});
        this._tiempoBateria = new St.Label({style_class: 'isla-control-dato-detalle'});
        textosBateria.add_child(this._textoBateria);
        textosBateria.add_child(this._tiempoBateria);
        this._bateria.add_child(this._iconoBateria);
        this._bateria.add_child(textosBateria);

        this._teclado = new St.Button({
            style_class: 'isla-control-teclado',
            y_align: Clutter.ActorAlign.CENTER,
            can_focus: true,
            accessible_name: 'Cambiar la distribución del teclado',
        });
        this._teclado.connect('clicked', protegido('controles: distribución del teclado', () => acciones.siguienteTeclado()));

        const relleno = new St.Widget({x_expand: true});

        this._bloquear = crearAccion(ICONOS.CANDADO, 'Bloquear', () => acciones.bloquear());
        this._suspender = crearAccion(ICONOS.SUSPENDER, 'Suspender', () => acciones.suspender());
        this._reiniciar = crearAccion(ICONOS.REINICIAR, 'Reiniciar…', () => acciones.reiniciar());
        this._apagar = crearAccion(ICONOS.ENCENDIDO, 'Apagar…', () => acciones.apagar());
        const configuracion = crearAccion(ICONOS.ENGRANAJE, 'Configuración', () => acciones.abrirConfiguracion());

        for (const hijo of [this._bateria, relleno, this._teclado, this._bloquear, this._suspender, this._reiniciar, this._apagar,
            configuracion])
            pie.add_child(hijo);
        this._principal.add_child(pie);
    }

    /**
     * @param {object|null} controles - Vista.controles.
     * @param {{noMolestar: boolean, avion: boolean}} modos
     */
    actualizar(controles, modos) {
        this._modos = modos ?? {noMolestar: false, avion: false};
        const {wifi, bluetooth, volumen, brillo, bateria, teclado, sistema} = controles ?? {};

        this._wifi.caja.visible = Boolean(wifi);
        if (wifi) {
            marcar(this._wifi.boton, wifi.activo);
            this._wifi.etiqueta.text = wifi.activo && wifi.red ? wifi.red : 'Wi-Fi';
        }
        this._bluetooth.caja.visible = Boolean(bluetooth);
        if (bluetooth)
            marcar(this._bluetooth.boton, bluetooth.activo);
        marcar(this._avion.boton, this._modos.avion);
        marcar(this._noMolestar.boton, this._modos.noMolestar);

        this._filaVolumen.visible = Boolean(volumen);
        if (volumen) {
            this._volumen.establecer(volumen.nivel);
            this._volumen.establecerIcono(icono(volumen.silenciado ? ICONOS.VOLUMEN_SILENCIADO : ICONOS.VOLUMEN));
        }
        this._mostrarBrillos(brillo?.pantallas ?? []);

        this._bateria.visible = Boolean(bateria);
        if (bateria) {
            this._textoBateria.text = `${bateria.porcentaje} %`;
            this._tiempoBateria.text = textoTiempoBateria(bateria);
            this._iconoBateria.gicon = icono(bateria.cargando ? ICONOS.RAYO : ICONOS.BATERIA);
        }

        this._teclado.visible = Boolean(teclado?.varios);
        if (teclado)
            this._teclado.label = teclado.nombre.toUpperCase();

        this._bloquear.visible = Boolean(sistema?.bloquear);
        this._suspender.visible = Boolean(sistema?.suspender);
        this._reiniciar.visible = Boolean(sistema?.reiniciar);
        this._apagar.visible = Boolean(sistema?.apagar);

        this._controles = controles;
        this._sincronizarDetalle();
    }

    // ───────────────────────── Listas de Wi-Fi y Bluetooth ─────────────────────────

    /**
     * La página está (o deja de estar) a la vista: al dejar de verse, la lista se cierra
     * (y se deja de vigilar).
     * @param {boolean} activa
     */
    establecerActiva(activa) {
        if (activa)
            this._acciones.refrescarBrillo?.();
        else
            this._cerrarLista();
    }

    /**
     * Una barra por pantalla. Solo se rehacen si cambian las pantallas; si no, se mueven.
     * @param {Array<{id: string, nombre: string, nivel: number}>} pantallas
     */
    _mostrarBrillos(pantallas) {
        const clave = JSON.stringify(pantallas.map(({id, nombre}) => [id, nombre]));
        if (clave !== this._clavePantallas) {
            this._clavePantallas = clave;
            this._barrasBrillo.destroy_all_children();
            this._brillos.clear();
            const varias = pantallas.length > 1;
            for (const {id, nombre} of pantallas) {
                const caja = new St.BoxLayout({
                    style_class: 'isla-control-pantalla',
                    orientation: Clutter.Orientation.VERTICAL,
                    x_expand: true,
                });
                const etiqueta = new St.Label({style_class: 'isla-control-pantalla-nombre', text: nombre, visible: varias});
                const deslizador = new Deslizador({
                    gicon: icono(ICONOS.BRILLO),
                    nombre: varias ? `Brillo de ${nombre}` : 'Brillo',
                    alCambiar: fraccion => this._acciones.establecerBrillo(id, fraccion),
                });
                caja.add_child(etiqueta);
                caja.add_child(deslizador);
                this._barrasBrillo.add_child(caja);
                this._brillos.set(id, deslizador);
            }
            // Con más o menos barras, la página cambia de alto.
            this._alCambiarTamano?.();
        }
        this._barrasBrillo.visible = pantallas.length > 0;
        for (const {id, nivel} of pantallas)
            this._brillos.get(id)?.establecer(nivel);
    }

    _construirDetalle() {
        const detalle = new St.BoxLayout({
            style_class: 'isla-control-detalle',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            visible: false,
        });

        const cabecera = new St.BoxLayout({style_class: 'isla-control-detalle-cabecera'});
        const volver = new St.Button({
            style_class: 'isla-control-volver',
            child: new St.Icon({icon_name: 'go-previous-symbolic', style_class: 'isla-control-volver-icono'}),
            y_align: Clutter.ActorAlign.CENTER,
            can_focus: true,
            accessible_name: 'Volver',
        });
        volver.connect('clicked', protegido('controles: volver de la lista', () => this._cerrarLista()));
        agregarEfectoPulsacion(volver);
        this._tituloDetalle = new St.Label({style_class: 'isla-control-detalle-titulo', x_expand: true,
            y_align: Clutter.ActorAlign.CENTER});
        // Interruptor deslizante: la bola va a la derecha si está encendido.
        this._bolaConmutador = new St.Widget({style_class: 'isla-control-conmutador-bola',
            y_align: Clutter.ActorAlign.CENTER});
        this._conmutador = new St.Button({
            style_class: 'isla-control-conmutador',
            child: this._bolaConmutador,
            y_align: Clutter.ActorAlign.CENTER,
            can_focus: true,
        });
        this._conmutador.connect('clicked', protegido('controles: encender o apagar desde la lista', () => {
            if (this._lista === LISTAS.WIFI)
                this._acciones.alternarWifi();
            else if (this._lista === LISTAS.BLUETOOTH)
                this._acciones.alternarBluetooth();
        }));
        cabecera.add_child(volver);
        cabecera.add_child(this._tituloDetalle);
        cabecera.add_child(this._conmutador);
        detalle.add_child(cabecera);

        this._filas = new St.BoxLayout({style_class: 'isla-control-lista', orientation: Clutter.Orientation.VERTICAL});
        this._desplazable = new St.ScrollView({
            style_class: 'isla-control-lista-desplazable',
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
            overlay_scrollbars: true,
            x_expand: true,
            y_expand: true,
        });
        this._desplazable.set_child(this._filas);
        this._vacia = new St.Label({style_class: 'isla-control-lista-vacia', x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER, y_expand: true});
        const cuerpo = new St.Widget({layout_manager: new Clutter.BinLayout(), style_class: 'isla-control-lista-cuerpo',
            x_expand: true});
        cuerpo.add_child(this._desplazable);
        cuerpo.add_child(this._vacia);
        detalle.add_child(cuerpo);

        const pie = new St.BoxLayout({style_class: 'isla-control-detalle-pie'});
        this._masAjustes = new St.Button({style_class: 'isla-control-mas-ajustes', can_focus: true});
        this._masAjustes.connect('clicked', protegido('controles: más ajustes', () => {
            if (this._lista === LISTAS.WIFI)
                this._acciones.abrirAjustesWifi();
            else if (this._lista === LISTAS.BLUETOOTH)
                this._acciones.abrirAjustesBluetooth();
            else
                this._acciones.abrirAjustesSonido();
        }));
        agregarEfectoPulsacion(this._masAjustes);
        this._avisoLista = new St.Label({style_class: 'isla-control-lista-aviso', x_expand: true,
            x_align: Clutter.ActorAlign.END, y_align: Clutter.ActorAlign.CENTER});
        pie.add_child(this._masAjustes);
        pie.add_child(this._avisoLista);
        detalle.add_child(pie);
        return detalle;
    }

    /** @param {string} lista - Una de LISTAS. */
    _abrirLista(lista) {
        if (this._lista === lista)
            return;
        this._cerrarLista();
        this._lista = lista;
        const esWifi = lista === LISTAS.WIFI;
        const esSonido = lista === LISTAS.SONIDO;
        this._tituloDetalle.text = TITULOS_LISTA[lista];
        this._masAjustes.label = esSonido ? 'Ajustes de sonido' : 'Más ajustes';
        this._masAjustes.accessible_name = esSonido ? 'Ajustes de sonido' : `Más ajustes de ${TITULOS_LISTA[lista]}`;
        this._conmutador.visible = !esSonido;
        this._avisoLista.text = esSonido ? '' : 'Buscando…';
        this._filas.destroy_all_children();
        this._principal.visible = false;
        this._detalle.visible = true;
        deslizarEntrada(this._detalle, {desde: 18});
        this._sincronizarDetalle();
        if (esSonido)
            this._acciones.vigilarApps(protegido('controles: mostrar las apps', apps => this._mostrarApps(apps)));
        else if (esWifi)
            this._acciones.vigilarRedes(protegido('controles: mostrar redes', redes => this._mostrarRedes(redes)));
        else
            this._acciones.vigilarDispositivos(protegido('controles: mostrar dispositivos',
                dispositivos => this._mostrarDispositivos(dispositivos)));
        this._alCambiarTamano?.();
    }

    _cerrarLista() {
        if (!this._lista)
            return;
        if (this._lista === LISTAS.WIFI)
            this._acciones.dejarDeVigilarRedes();
        else if (this._lista === LISTAS.BLUETOOTH)
            this._acciones.dejarDeVigilarDispositivos();
        else
            this._acciones.dejarDeVigilarApps();
        this._lista = null;
        this._barrasApps.clear();
        this._claveApps = '';
        this._ocupados.clear();
        this._filas.destroy_all_children();
        this._detalle.visible = false;
        this._principal.visible = true;
        deslizarEntrada(this._principal, {desde: -18});
        this._alCambiarTamano?.();
    }

    /** El interruptor de la cabecera y el texto de "apagado", según el estado actual. */
    _sincronizarDetalle() {
        if (!this._lista)
            return;
        if (this._lista === LISTAS.SONIDO) {
            // Sin salida de sonido no hay nada que mostrar.
            if (!this._controles?.volumen) {
                this._cerrarLista();
                return;
            }
            const vacia = this._filas.get_n_children() === 0;
            this._desplazable.visible = !vacia;
            this._vacia.visible = vacia;
            this._vacia.text = 'Ninguna app suena';
            return;
        }
        const parte = this._lista === LISTAS.WIFI ? this._controles?.wifi : this._controles?.bluetooth;
        // Si el Wi-Fi o el Bluetooth desaparecen (ej. se quita el adaptador), la lista se cierra.
        if (!parte) {
            this._cerrarLista();
            return;
        }
        const activo = Boolean(parte.activo);
        marcar(this._conmutador, activo);
        this._bolaConmutador.x_align = activo ? Clutter.ActorAlign.END : Clutter.ActorAlign.START;
        this._conmutador.accessible_name = `${activo ? 'Apagar' : 'Encender'} ${this._tituloDetalle.text}`;
        this._desplazable.visible = activo;
        this._vacia.visible = !activo || this._filas.get_n_children() === 0;
        if (!activo) {
            this._vacia.text = this._lista === LISTAS.WIFI ? 'El Wi-Fi está apagado' : 'El Bluetooth está apagado';
            this._avisoLista.text = '';
        } else if (this._filas.get_n_children() === 0) {
            this._vacia.text = this._lista === LISTAS.WIFI ? 'Buscando redes…' : 'Buscando dispositivos…';
        }
    }

    /** @param {Array<object>} redes - De ServicioControles.vigilarRedes. */
    _mostrarRedes(redes) {
        if (this._lista !== LISTAS.WIFI)
            return;
        this._filas.destroy_all_children();
        for (const red of redes)
            this._filas.add_child(this._crearFilaRed(red));
        this._avisoLista.text = redes.length ? '' : 'Buscando…';
        this._sincronizarDetalle();
    }

    _crearFilaRed(red) {
        const caja = new St.BoxLayout({style_class: 'isla-control-fila-contenido', x_expand: true});
        caja.add_child(new St.Icon({icon_name: iconoSenal(red.senal), style_class: 'isla-control-fila-icono'}));
        caja.add_child(new St.Label({text: red.nombre, style_class: 'isla-control-fila-nombre', x_expand: true,
            y_align: Clutter.ActorAlign.CENTER}));
        const estado = estadoRed(red);
        if (estado)
            caja.add_child(new St.Label({text: estado, style_class: 'isla-control-fila-estado', y_align: Clutter.ActorAlign.CENTER}));
        if (red.conectada)
            caja.add_child(new St.Icon({icon_name: 'object-select-symbolic', style_class: 'isla-control-fila-marca'}));
        else if (red.segura)
            caja.add_child(new St.Icon({gicon: icono(ICONOS.CANDADO), style_class: 'isla-control-fila-candado'}));

        const ocupada = red.conectada || red.conectando;
        const fila = new St.Button({
            style_class: `isla-control-fila${ocupada ? ' activa' : ''}`,
            child: caja,
            x_expand: true,
            can_focus: !ocupada,
            reactive: !ocupada,
            accessible_name: red.nombre,
        });
        fila.connect('clicked', protegido('controles: conectar a una red de la lista', () => {
            this._avisoLista.text = red.segura && !red.guardada ? 'Ubuntu te pedirá la contraseña' : 'Conectando…';
            this._acciones.conectarRed(red.nombre);
        }));
        return fila;
    }

    /** @param {Array<object>} dispositivos - De ServicioControles.vigilarDispositivos. */
    /**
     * Una barra por app. Solo se rehacen si cambian las apps; si no, se mueven (así no se
     * pierde la barra que se está arrastrando).
     * @param {Array<{id: number, nombre: string, icono: string|null, nivel: number, silenciado: boolean}>} apps
     */
    _mostrarApps(apps) {
        if (this._lista !== LISTAS.SONIDO)
            return;
        const clave = JSON.stringify(apps.map(({id, nombre, icono: nombreIcono}) => [id, nombre, nombreIcono]));
        if (clave !== this._claveApps) {
            this._claveApps = clave;
            this._filas.destroy_all_children();
            this._barrasApps.clear();
            for (const {id, nombre} of apps) {
                const caja = new St.BoxLayout({
                    style_class: 'isla-control-pantalla isla-control-app',
                    orientation: Clutter.Orientation.VERTICAL,
                    x_expand: true,
                    y_expand: false,
                });
                caja.add_child(new St.Label({style_class: 'isla-control-pantalla-nombre', text: nombre}));
                const deslizador = new Deslizador({
                    gicon: icono(ICONOS.VOLUMEN),
                    nombre: `Volumen de ${nombre}`,
                    alCambiar: fraccion => this._acciones.establecerVolumenApp(id, fraccion),
                    alPulsarIcono: () => this._acciones.alternarSilencioApp(id),
                });
                // Sin esto, con una sola app la barra se estira a todo lo alto de la lista.
                deslizador.y_expand = false;
                caja.add_child(deslizador);
                this._filas.add_child(caja);
                this._barrasApps.set(id, deslizador);
            }
            this._alCambiarTamano?.();
        }
        for (const {id, icono: nombreIcono, nivel, silenciado} of apps) {
            const deslizador = this._barrasApps.get(id);
            if (!deslizador)
                continue;
            deslizador.establecer(nivel);
            // El icono de la app; silenciada, el del altavoz tachado.
            deslizador.establecerIcono(silenciado ? icono(ICONOS.VOLUMEN_SILENCIADO)
                : nombreIcono ? Gio.ThemedIcon.new_with_default_fallbacks(nombreIcono) : icono(ICONOS.VOLUMEN));
        }
        this._sincronizarDetalle();
    }

    _mostrarDispositivos(dispositivos) {
        if (this._lista !== LISTAS.BLUETOOTH)
            return;
        this._ultimosDispositivos = dispositivos;
        this._filas.destroy_all_children();
        for (const dispositivo of dispositivos)
            this._filas.add_child(this._crearFilaDispositivo(dispositivo));
        if (!this._avisoLista.text.startsWith('No se pudo'))
            this._avisoLista.text = 'Buscando…';
        this._sincronizarDetalle();
    }

    _crearFilaDispositivo(dispositivo) {
        const ocupado = this._ocupados.has(dispositivo.ruta);
        const caja = new St.BoxLayout({style_class: 'isla-control-fila-contenido', x_expand: true});
        caja.add_child(new St.Icon({
            icon_name: dispositivo.icono ? `${dispositivo.icono}-symbolic` : 'bluetooth-active-symbolic',
            fallback_icon_name: 'bluetooth-active-symbolic',
            style_class: 'isla-control-fila-icono',
        }));
        caja.add_child(new St.Label({text: dispositivo.nombre, style_class: 'isla-control-fila-nombre', x_expand: true,
            y_align: Clutter.ActorAlign.CENTER}));
        const estado = estadoDispositivo(dispositivo, ocupado);
        if (estado)
            caja.add_child(new St.Label({text: estado, style_class: 'isla-control-fila-estado', y_align: Clutter.ActorAlign.CENTER}));

        const fila = new St.Button({
            style_class: `isla-control-fila${dispositivo.conectado ? ' activa' : ''}`,
            child: caja,
            x_expand: true,
            can_focus: !ocupado,
            reactive: !ocupado,
            accessible_name: dispositivo.nombre,
        });
        fila.connect('clicked', protegido('controles: conectar un dispositivo', () => this._alternarDispositivo(dispositivo)));
        return fila;
    }

    async _alternarDispositivo({ruta, conectado}) {
        this._ocupados.add(ruta);
        this._avisoLista.text = '';
        this._mostrarDispositivos(this._ultimosDispositivos);
        const bien = await this._acciones.alternarDispositivo(ruta);
        if (this._lista !== LISTAS.BLUETOOTH)
            return;
        this._ocupados.delete(ruta);
        if (!bien)
            this._avisoLista.text = conectado ? 'No se pudo desconectar' : 'No se pudo conectar';
        this._mostrarDispositivos(this._ultimosDispositivos);
    }
});
