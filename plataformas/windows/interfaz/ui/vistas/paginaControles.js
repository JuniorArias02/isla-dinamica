// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaControles — el centro de control (como en Ubuntu, con lo que Windows deja hacer):
 *
 *    (📶)        (ᛒ)
 *   Casa ›    Bluetooth ›
 *   ╭ 🔊 ██████████████──────────────╮
 *   │ ☀  ████████████████████─── Portátil │   ← una barra de brillo por pantalla; con
 *   ╰ ☀  ██████─────────────── DELL U2419H╯     varias, su nombre va dentro
 *   🔋 80 %                 (🔒) (⏾) (⏻) (⚙)
 *      Llena en 1 h 20 min
 *
 * Los botones redondos se encienden en azul. Lo que el equipo no tiene (Wi-Fi, Bluetooth,
 * brillo, batería) no aparece. El brillo: la pantalla del portátil y cada monitor con DDC/CI
 * (uno sin DDC/CI no tiene barra). Windows no deja a otras apps cambiar el modo avión ni "No
 * molestar", así que esos no están. ⏻ abre el cuadro "Apagar Windows" (apagar o reiniciar).
 *
 * Tocar el nombre de debajo del Wi-Fi o del Bluetooth (o mantener pulsado su botón) abre
 * su lista en la misma página:
 *
 *   ‹  Wi-Fi                                  (●  )   ← volver · encender/apagar
 *   ╭ 📶 Casa                       Conectada ✓ ╮
 *   │ 📶 Vecinos                              🔒 │   ← tocar = conectar (si pide
 *   ╰ 📶 Cafetería                              ╯     contraseña, la pide Windows)
 *   (Más ajustes)                            Buscando…
 *
 * La flecha › junto al volumen abre "Sonido": una barra por cada app que suena, con su icono
 * (tocar el altavoz la silencia), como el mezclador de Windows.
 *
 * La lista solo se vigila mientras se ve (al cerrar la isla o cambiar de página, se cierra).
 */

import {crear, crearBoton, mostrar, ponerTexto} from '../dom.js';
import {ICONOS, cambiarIcono, icono} from '../iconos.js';
import {Deslizador} from '../componentes/deslizador.js';
import {formatearDuracionMin} from '../../nucleo/presentacion/formato.js';
import {protegido} from '../../nucleo/registro.js';

const LISTAS = Object.freeze({WIFI: 'wifi', BLUETOOTH: 'bluetooth', SONIDO: 'sonido'});
const TITULOS_LISTA = Object.freeze({[LISTAS.WIFI]: 'Wi-Fi', [LISTAS.BLUETOOTH]: 'Bluetooth', [LISTAS.SONIDO]: 'Sonido'});

/** Mantener pulsado un interruptor este tiempo abre su lista. */
const PULSACION_LARGA_MS = 450;

/** Señal (0–100) → clase de intensidad del icono (las débiles se ven más tenues). */
function claseSenal(senal) {
    return senal > 55 ? 'isla-senal-fuerte' : senal > 30 ? 'isla-senal-media' : 'isla-senal-debil';
}

/** Lo que dice a la derecha de una red. */
function estadoRed({conectada, guardada}, conectando) {
    if (conectada)
        return 'Conectada';
    if (conectando)
        return 'Conectando…';
    return guardada ? 'Guardada' : '';
}

/**
 * La línea de debajo del porcentaje: cuánto falta para llenarse o vaciarse.
 * @param {{cargando: boolean, llena: boolean, minutosRestantes: number|null}} bateria
 */
function textoTiempoBateria({cargando, llena, minutosRestantes}) {
    if (llena)
        return 'Cargada';
    if (!minutosRestantes)
        return cargando ? 'Cargando' : 'Con batería';
    return cargando ? `Llena en ${formatearDuracionMin(minutosRestantes)}` : `Quedan ${formatearDuracionMin(minutosRestantes)}`;
}

/** Un interruptor redondo con su nombre (que abre su lista) debajo. */
function crearInterruptorConLista(nombreIcono, nombre, alPulsar, alAbrirLista) {
    const boton = crearBoton('isla-control-interruptor', [icono(nombreIcono, 'isla-control-interruptor-icono')], () => alPulsar(), nombre);
    const etiqueta = crear('span', 'isla-control-etiqueta', [nombre]);
    const botonEtiqueta = crearBoton('isla-control-boton-etiqueta', [etiqueta, crear('span', 'isla-control-etiqueta-flecha', ['›'])],
        () => alAbrirLista(), `Ver ${nombre}`);

    // Mantener pulsado el botón también abre la lista (y entonces no cambia el interruptor).
    let espera = 0;
    let abierta = false;
    boton.addEventListener('pointerdown', protegido(`controles: mantener ${nombre}`, () => {
        abierta = false;
        espera = setTimeout(protegido(`controles: lista de ${nombre}`, () => {
            abierta = true;
            alAbrirLista();
        }), PULSACION_LARGA_MS);
    }));
    const cancelar = () => clearTimeout(espera);
    boton.addEventListener('pointerup', cancelar);
    boton.addEventListener('pointerleave', cancelar);
    boton.addEventListener('click', evento => {
        if (abierta)
            evento.stopImmediatePropagation();
    }, {capture: true});

    return {caja: crear('div', 'isla-control-caja', [boton, botonEtiqueta]), boton, etiqueta};
}

/** Un botón redondo pequeño de la fila de abajo (bloquear, suspender…). */
function crearAccion(nombreIcono, nombre, alPulsar) {
    return crearBoton('isla-control-accion', [icono(nombreIcono, 'isla-control-accion-icono')], () => alPulsar(), nombre);
}

export class PaginaControles {
    /**
     * @param {object} acciones - {alternarWifi, alternarBluetooth, establecerVolumen(f), alternarSilencio,
     *   establecerBrillo(id, f), bloquear, suspender, apagar, abrirConfiguracion, abrirAjustesWifi,
     *   abrirAjustesBluetooth, vigilarRedes(cb), dejarDeVigilarRedes, conectarRed(nombre),
     *   vigilarDispositivos(cb), dejarDeVigilarDispositivos, alternarDispositivo(ruta), vigilarApps(cb),
     *   dejarDeVigilarApps, establecerVolumenApp(id, f), alternarSilencioApp(id), abrirAjustesSonido, refrescar}
     */
    constructor(acciones) {
        this._acciones = acciones;
        this._controles = null;
        /** Lista abierta (LISTAS) o null. */
        this._lista = null;
        /** Red a la que se está conectando (hasta que salga conectada). */
        this._conectando = null;

        // ── Interruptores ──
        this._wifi = crearInterruptorConLista(ICONOS.WIFI, 'Wi-Fi', () => acciones.alternarWifi(), () => this._abrirLista(LISTAS.WIFI));
        this._bluetooth = crearInterruptorConLista(ICONOS.BLUETOOTH, 'Bluetooth', () => acciones.alternarBluetooth(),
            () => this._abrirLista(LISTAS.BLUETOOTH));

        // ── Volumen y brillo ──
        this._volumen = new Deslizador({
            icono: ICONOS.VOLUMEN, nombre: 'Volumen',
            alCambiar: fraccion => acciones.establecerVolumen(fraccion),
            alPulsarIcono: () => acciones.alternarSilencio(),
        });
        this._botonApps = crearBoton('isla-control-sonido-apps', [crear('span', 'isla-control-etiqueta-flecha', ['›'])],
            () => this._abrirLista(LISTAS.SONIDO), 'Volumen de cada app');
        this._filaVolumen = crear('div', 'isla-control-fila-volumen', [this._volumen.elemento, this._botonApps]);
        /** La barra de cada app de la lista "Sonido": id → Deslizador. */
        this._barrasApps = new Map();
        this._claveApps = '';
        /** Una barra de brillo por pantalla: id → Deslizador (se rehacen si cambian las pantallas). */
        this._brillos = new Map();
        this._clavePantallas = '';
        this._barrasBrillo = crear('div', 'isla-control-barras');

        // ── Batería y acciones ──
        this._iconoBateria = icono(ICONOS.BATERIA, 'isla-control-dato-icono');
        this._textoBateria = crear('span', 'isla-control-dato-texto');
        this._tiempoBateria = crear('span', 'isla-control-dato-detalle');
        this._bateria = crear('div', 'isla-control-dato', [
            this._iconoBateria, crear('div', 'isla-control-dato-textos', [this._textoBateria, this._tiempoBateria]),
        ]);
        this._bloquear = crearAccion(ICONOS.CANDADO, 'Bloquear', () => acciones.bloquear());
        this._suspender = crearAccion(ICONOS.SUSPENDER, 'Suspender', () => acciones.suspender());
        this._apagar = crearAccion(ICONOS.ENCENDIDO, 'Apagar o reiniciar…', () => acciones.apagar());

        this._principal = crear('div', 'isla-control-principal', [
            crear('div', 'isla-control-interruptores', [this._wifi.caja, this._bluetooth.caja]),
            crear('div', 'isla-control-barras', [this._filaVolumen, this._barrasBrillo]),
            crear('div', 'isla-control-pie', [
                this._bateria, crear('span', 'isla-relleno'),
                this._bloquear, this._suspender, this._apagar,
                crearAccion(ICONOS.ENGRANAJE, 'Configuración', () => acciones.abrirConfiguracion()),
            ]),
        ]);
        this._detalle = this._construirDetalle();
        this.elemento = crear('div', 'isla-pagina isla-pagina-controles', [this._principal, this._detalle]);
        mostrar(this._detalle, false);
    }

    /** @param {object} vista */
    actualizar(vista) {
        const {wifi, bluetooth, volumen, brillo, bateria, sistema} = vista.controles ?? {};
        mostrar(this._wifi.caja, Boolean(wifi));
        if (wifi) {
            this._wifi.boton.classList.toggle('isla-activo', Boolean(wifi.activo));
            ponerTexto(this._wifi.etiqueta, wifi.activo && wifi.red ? wifi.red : 'Wi-Fi');
        }
        mostrar(this._bluetooth.caja, Boolean(bluetooth));
        if (bluetooth)
            this._bluetooth.boton.classList.toggle('isla-activo', Boolean(bluetooth.activo));

        mostrar(this._filaVolumen, Boolean(volumen));
        if (volumen) {
            this._volumen.establecer(volumen.silenciado ? 0 : volumen.nivel);
            this._volumen.establecerIcono(volumen.silenciado ? ICONOS.VOLUMEN_SILENCIADO : ICONOS.VOLUMEN);
        }
        this._mostrarBrillos(brillo?.pantallas ?? []);

        mostrar(this._bateria, Boolean(bateria));
        if (bateria) {
            ponerTexto(this._textoBateria, `${bateria.porcentaje} %`);
            ponerTexto(this._tiempoBateria, textoTiempoBateria(bateria));
            cambiarIcono(this._iconoBateria, bateria.cargando ? ICONOS.RAYO : ICONOS.BATERIA);
        }
        mostrar(this._bloquear, Boolean(sistema?.bloquear));
        mostrar(this._suspender, Boolean(sistema?.suspender));
        mostrar(this._apagar, Boolean(sistema?.apagar));

        this._controles = vista.controles ?? null;
        this._sincronizarDetalle();
    }

    /**
     * Una barra por pantalla. Solo se rehacen si cambian las pantallas; si no, se mueven.
     * @param {Array<{id: string, nombre: string, nivel: number}>} pantallas
     */
    _mostrarBrillos(pantallas) {
        const clave = JSON.stringify(pantallas.map(({id, nombre}) => [id, nombre]));
        if (clave !== this._clavePantallas) {
            this._clavePantallas = clave;
            const varias = pantallas.length > 1;
            this._brillos = new Map(pantallas.map(({id, nombre}) => [id, new Deslizador({
                icono: ICONOS.BRILLO,
                nombre: varias ? `Brillo de ${nombre}` : 'Brillo',
                etiqueta: varias ? nombre : null,
                alCambiar: fraccion => this._acciones.establecerBrillo(id, fraccion),
            })]));
            this._barrasBrillo.replaceChildren(...[...this._brillos.values()].map(barra => barra.elemento));
            // Con más o menos barras, la página cambia de alto.
            this.elemento?.dispatchEvent(new CustomEvent('isla-cambio-alto', {bubbles: true}));
        }
        mostrar(this._barrasBrillo, pantallas.length > 0);
        for (const {id, nivel} of pantallas)
            this._brillos.get(id)?.establecer(nivel);
    }

    /** @param {boolean} visible - Al verse relee (el brillo no avisa); al dejar de verse, cierra la lista. */
    establecerVisible(visible) {
        if (visible)
            this._acciones.refrescar();
        else if (this._lista)
            this._cerrarLista({avisar: false});
    }

    destruir() {
        this._cerrarLista({avisar: false});
    }

    // ───────────────────────── Listas de Wi-Fi, Bluetooth y sonido ─────────────────────────

    _construirDetalle() {
        this._tituloDetalle = crear('span', 'isla-control-detalle-titulo');
        this._masAjustes = crearBoton('isla-control-mas-ajustes', ['Más ajustes'], () => {
            if (this._lista === LISTAS.WIFI)
                this._acciones.abrirAjustesWifi();
            else if (this._lista === LISTAS.BLUETOOTH)
                this._acciones.abrirAjustesBluetooth();
            else
                this._acciones.abrirAjustesSonido();
        });
        this._conmutador = crearBoton('isla-control-conmutador', [crear('span', 'isla-control-conmutador-bola')], () => {
            if (this._lista === LISTAS.WIFI)
                this._acciones.alternarWifi();
            else
                this._acciones.alternarBluetooth();
        }, 'Encender o apagar');
        this._filas = crear('div', 'isla-control-lista');
        this._vacia = crear('span', 'isla-control-lista-vacia');
        this._aviso = crear('span', 'isla-control-lista-aviso');
        return crear('div', 'isla-control-detalle', [
            crear('div', 'isla-control-detalle-cabecera', [
                crearBoton('isla-control-volver', [icono(ICONOS.ATRAS)], () => this._cerrarLista(), 'Volver'),
                this._tituloDetalle,
                crear('span', 'isla-relleno'),
                this._conmutador,
            ]),
            crear('div', 'isla-control-lista-cuerpo', [this._filas, this._vacia]),
            crear('div', 'isla-control-detalle-pie', [
                this._masAjustes,
                crear('span', 'isla-relleno'),
                this._aviso,
            ]),
        ]);
    }

    _abrirLista(lista) {
        this._lista = lista;
        this._conectando = null;
        const esSonido = lista === LISTAS.SONIDO;
        ponerTexto(this._tituloDetalle, TITULOS_LISTA[lista]);
        ponerTexto(this._masAjustes, esSonido ? 'Mezclador de Windows' : 'Más ajustes');
        mostrar(this._conmutador, !esSonido);
        this._filas.replaceChildren();
        this._barrasApps.clear();
        this._claveApps = '';
        mostrar(this._vacia, false);
        ponerTexto(this._aviso, esSonido ? '' : 'Buscando…');
        mostrar(this._principal, false);
        mostrar(this._detalle, true);
        if (esSonido)
            this._acciones.vigilarApps(protegido('controles: apps que suenan', apps => this._mostrarApps(apps)));
        else if (lista === LISTAS.WIFI)
            this._acciones.vigilarRedes(protegido('controles: redes', datos => this._mostrarRedes(datos)));
        else
            this._acciones.vigilarDispositivos(protegido('controles: dispositivos', dispositivos => this._mostrarDispositivos(dispositivos)));
        this._sincronizarDetalle();
        this._avisarAlto();
    }

    _cerrarLista({avisar = true} = {}) {
        if (this._lista === LISTAS.WIFI)
            this._acciones.dejarDeVigilarRedes();
        else if (this._lista === LISTAS.BLUETOOTH)
            this._acciones.dejarDeVigilarDispositivos();
        else if (this._lista === LISTAS.SONIDO)
            this._acciones.dejarDeVigilarApps();
        this._lista = null;
        this._barrasApps.clear();
        mostrar(this._detalle, false);
        mostrar(this._principal, true);
        if (avisar)
            this._avisarAlto();
    }

    /** El interruptor de arriba sigue al de la radio; apagada, la lista se vacía. */
    _sincronizarDetalle() {
        if (!this._lista || this._lista === LISTAS.SONIDO)
            return;
        const radio = this._lista === LISTAS.WIFI ? this._controles?.wifi : this._controles?.bluetooth;
        const activo = Boolean(radio?.activo);
        this._conmutador.classList.toggle('isla-activo', activo);
        if (!activo) {
            this._filas.replaceChildren();
            ponerTexto(this._vacia, this._lista === LISTAS.WIFI ? 'El Wi-Fi está apagado.' : 'El Bluetooth está apagado.');
            mostrar(this._vacia, true);
            ponerTexto(this._aviso, '');
        }
    }

    /** @param {{redes: object[], bloqueado: boolean}} datos */
    _mostrarRedes({redes = [], bloqueado = false} = {}) {
        if (this._lista !== LISTAS.WIFI)
            return;
        if (redes.some(red => red.conectada && red.nombre === this._conectando))
            this._conectando = null;
        this._filas.replaceChildren(...redes.map(red => this._crearFilaRed(red)));
        const vacia = redes.length === 0;
        ponerTexto(this._vacia, bloqueado
            ? 'Windows pide permiso de ubicación para ver las redes. Actívalo en Más ajustes.'
            : 'No se ve ninguna red.');
        mostrar(this._vacia, vacia);
        ponerTexto(this._aviso, '');
        this._sincronizarDetalle();
    }

    _crearFilaRed(red) {
        const estado = estadoRed(red, this._conectando === red.nombre);
        const fila = crearBoton(`isla-control-fila${red.conectada ? ' isla-activa' : ''}`, [
            icono(ICONOS.WIFI, `isla-control-fila-icono ${claseSenal(red.senal)}`),
            crear('span', 'isla-control-fila-nombre', [red.nombre]),
            crear('span', 'isla-relleno'),
            estado ? crear('span', 'isla-control-fila-estado', [estado]) : null,
            red.conectada ? icono(ICONOS.CHECK, 'isla-control-fila-marca') : null,
            !red.conectada && red.segura && !red.guardada ? icono(ICONOS.CANDADO, 'isla-control-fila-candado') : null,
        ], () => {
            if (red.conectada)
                return;
            this._conectando = red.nombre;
            this._acciones.conectarRed(red.nombre);
        }, red.nombre);
        return fila;
    }

    /** @param {object[]} dispositivos - [{ruta, nombre, conectado}] */
    _mostrarDispositivos(dispositivos) {
        if (this._lista !== LISTAS.BLUETOOTH)
            return;
        this._filas.replaceChildren(...dispositivos.map(dispositivo => crearBoton(
            `isla-control-fila${dispositivo.conectado ? ' isla-activa' : ''}`, [
                icono(ICONOS.BLUETOOTH, 'isla-control-fila-icono'),
                crear('span', 'isla-control-fila-nombre', [dispositivo.nombre || 'Dispositivo']),
                crear('span', 'isla-relleno'),
                dispositivo.conectado ? crear('span', 'isla-control-fila-estado', ['Conectado']) : null,
            ], () => this._acciones.alternarDispositivo(dispositivo.ruta), dispositivo.nombre)));
        ponerTexto(this._vacia, 'No hay dispositivos emparejados.');
        mostrar(this._vacia, dispositivos.length === 0);
        ponerTexto(this._aviso, 'Tocar uno abre los ajustes');
        this._sincronizarDetalle();
    }

    /**
     * Una barra por app. Solo se rehacen si cambian las apps; si no, se mueven (así no se
     * pierde la barra que se está arrastrando).
     * @param {Array<{id: number, nombre: string, icono: string|null, nivel: number, silenciado: boolean}>} apps
     */
    _mostrarApps(apps) {
        if (this._lista !== LISTAS.SONIDO)
            return;
        const clave = JSON.stringify(apps.map(({id, nombre, icono: imagen}) => [id, nombre, Boolean(imagen)]));
        if (clave !== this._claveApps) {
            this._claveApps = clave;
            this._barrasApps.clear();
            this._filas.replaceChildren(...apps.map(({id, nombre, icono: imagen}) => {
                const barra = new Deslizador({
                    icono: ICONOS.VOLUMEN, nombre: `Volumen de ${nombre}`, etiqueta: nombre,
                    alCambiar: fraccion => this._acciones.establecerVolumenApp(id, fraccion),
                    alPulsarIcono: () => this._acciones.alternarSilencioApp(id),
                });
                this._barrasApps.set(id, barra);
                const logo = imagen ? crear('img', 'isla-control-app-icono') : icono(ICONOS.PANTALLA, 'isla-control-app-icono');
                if (imagen) {
                    logo.src = imagen;
                    logo.alt = '';
                }
                return crear('div', 'isla-control-app', [logo, barra.elemento]);
            }));
            ponerTexto(this._vacia, 'Ninguna app está sonando.');
            mostrar(this._vacia, apps.length === 0);
        }
        for (const {id, nivel, silenciado} of apps) {
            const barra = this._barrasApps.get(id);
            barra?.establecer(silenciado ? 0 : nivel);
            barra?.establecerIcono(silenciado ? ICONOS.VOLUMEN_SILENCIADO : ICONOS.VOLUMEN);
        }
    }

    /** La página cambió de alto: la isla se ajusta. */
    _avisarAlto() {
        this.elemento.dispatchEvent(new CustomEvent('isla-cambio-alto', {bubbles: true}));
    }
}
