// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * IslaUI — fachada de la capa de presentación.
 *
 * Es lo único que conocen extension.js y el controlador. Por dentro reúne:
 *   BotonPanel        → cápsula + burbuja en el panel superior
 *   TarjetaFlotante   → la isla grande que crece desde la cápsula
 *   Vistas            → alertas (Bluetooth, notificación, volumen/brillo, energía,
 *                       copiado, temporizador) y la vista expandida
 *   GestorInteraccion → puntero, clics y deslizamientos
 *
 * Recibe la "vista" del controlador (mostrarVista) y le devuelve las
 * intenciones del usuario mediante las acciones que le pasa extension.js.
 */

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import * as GrabHelper from 'resource:///org/gnome/shell/ui/grabHelper.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {
    ESTADOS,
    TIPOS_ALERTA,
    FASES_BANDEJA,
    ANCHO_ALERTA_PX,
    ANCHO_ALERTA_COMPACTA_PX,
    ANCHO_EXPANDIDO_PX,
    ACTIVIDADES,
} from '../constantes.js';
import {registrarInfo, protegido} from '../registro.js';
import {aplastar, aterrizar} from './animaciones.js';
import {
    sentidoDeArrastre,
    direccionDeSentido,
    progresoDeArrastre,
    debeConfirmarAsomo,
    direccionCambioDirecto,
} from '../../nucleo/estado/logicaAsomo.js';
import {
    ajuste, alCambiarAjuste, dejarDeEscucharAjustes, objetoAjustes, AJUSTES, ARRASTRE_CAPSULA, MODOS_RESPUESTA,
} from '../ajustes.js';
import {GestorEstilos} from './estilos/gestorEstilos.js';
import {relojDelPanel} from '../compat/internosGnome.js';
import {DialogoEvento} from './dialogoEvento.js';
import {DialogoRespuesta} from './dialogoRespuesta.js';
import {BotonPanel} from './botonPanel.js';
import {FASES_ASOMO} from './componentes/asomo.js';
import {TarjetaFlotante} from './tarjetaFlotante.js';
import {WidgetMusica} from './widgetMusica.js';
import {GestorInteraccion} from './interaccion.js';
import {AlertaBluetooth} from './vistas/alertaBluetooth.js';
import {AlertaTelefono} from './vistas/alertaTelefono.js';
import {AlertaTerminal} from './vistas/alertaTerminal.js';
import {AlertaAviso} from './vistas/alertaAviso.js';
import {AlertaNotificacion} from './vistas/alertaNotificacion.js';
import {AlertaIndicador} from './vistas/alertaIndicador.js';
import {AlertaEnergia} from './vistas/alertaEnergia.js';
import {AlertaPortapapeles} from './vistas/alertaPortapapeles.js';
import {AlertaTemporizador} from './vistas/alertaTemporizador.js';
import {AlertaModo} from './vistas/alertaModo.js';
import {AlertaCaptura} from './vistas/alertaCaptura.js';
import {AlertaBandeja} from './vistas/alertaBandeja.js';
import {IconoArrastre} from './componentes/iconoArrastre.js';
import {AlertaGrabacion} from './vistas/alertaGrabacion.js';
import {AlertaLlamada} from './vistas/alertaLlamada.js';
import {VistaRespuesta} from './vistas/vistaRespuesta.js';
import {MenuContextual} from './menuContextual.js';
import {VistaExpandida, PAGINAS} from './vistas/vistaExpandida.js';

/** Posición dentro de la zona central del panel (0 = primera, donde estaba el reloj). */
const POSICION_EN_PANEL = 0;

/** Página de la isla abierta que corresponde a cada actividad. */
const PAGINA_DE_ACTIVIDAD = Object.freeze({
    [ACTIVIDADES.LLAMADA]: PAGINAS.LLAMADA,
    [ACTIVIDADES.GRABACION]: PAGINAS.GRABACION,
    [ACTIVIDADES.HORA]: PAGINAS.CALENDARIO,
    [ACTIVIDADES.MUSICA]: PAGINAS.MUSICA,
    [ACTIVIDADES.AUDIO]: PAGINAS.AUDIO,
    [ACTIVIDADES.TEMPORIZADOR]: PAGINAS.TEMPORIZADOR,
    [ACTIVIDADES.AURICULARES]: PAGINAS.DISPOSITIVOS,
    // Lo que se descargó va a la bandeja.
    [ACTIVIDADES.DESCARGA]: PAGINAS.BANDEJA,
});

/** Indicadores del panel que reemplaza la página Controles (roles de Main.panel.statusArea). */
const INDICADORES_PANEL_DERECHO = Object.freeze(['quickSettings', 'keyboard']);

/** Actividad que corresponde a cada página (solo las que pueden ir en la cápsula). */
const ACTIVIDAD_DE_PAGINA = Object.freeze({
    [PAGINAS.CALENDARIO]: ACTIVIDADES.HORA,
    [PAGINAS.MUSICA]: ACTIVIDADES.MUSICA,
    [PAGINAS.AUDIO]: ACTIVIDADES.AUDIO,
    [PAGINAS.TEMPORIZADOR]: ACTIVIDADES.TEMPORIZADOR,
});

export class IslaUI {
    /**
     * @param {object} acciones
     * @param {Function} acciones.abrirTarjeta
     * @param {Function} acciones.cerrarTarjeta
     * @param {Function} acciones.descartarAlerta - Recibe la clave de la alerta.
     * @param {Function} acciones.mantenerAlerta - Recibe true/false.
     * @param {Function} acciones.abrirCalendario - Cierra la isla y abre el calendario de GNOME.
     * @param {Function} acciones.establecerModoRuido - Recibe (ruta, modo) para unos AirPods.
     * @param {Function} acciones.establecerNoMolestar - Recibe true/false (menú del clic derecho).
     * @param {Function} acciones.abrirAjustes - Abre la ventana de ajustes.
     * @param {Function} acciones.abrirRegistro - Abre el registro de errores.
     * @param {object} acciones.calendario - {abrir(), actualizar(), nuevoEvento(dia), quitarCuentaRegresiva(linea)}
     *   de la página Calendario.
     * @param {object} acciones.capturas - {abrirCaptura(), abrirGrabacion(), detenerGrabacion()}.
     * @param {object} acciones.llamada - {mostrar(), alternarSilencio()} de la llamada en curso.
     * @param {object} acciones.controles - Acciones del centro de control (ver PaginaControles).
     * @param {object} acciones.sistema - {leer(), reiniciar()} del monitor del sistema.
     * @param {object} acciones.portapapeles - {copiar(id), quitar(id), limpiar()} del historial del portapapeles.
     * @param {object} acciones.bandeja - {copiar(id), mostrarEnCarpeta(id), quitar(id), limpiar()} de la bandeja.
     * @param {object} acciones.notificaciones - {activar(id), descartar(id), limpiar(), responder(notificacion)}
     *   de la página de notificaciones y de las alertas.
     * @param {object} acciones.multimedia - alternar, siguiente, anterior, mostrarReproductor, obtenerPosicion.
     * @param {object} acciones.audio - Las mismas, sobre el reproductor del audio de chat (nota de voz).
     * @param {Function} acciones.mostrarLlamadaEntrante - Vuelve a mostrar el aviso de la llamada que suena.
     * @param {object} acciones.temporizador - iniciar(ms), sumar(ms), pausar(), reanudar(), cancelar().
     * @param {Function} acciones.establecerActividadPreferida - Recibe la actividad a ver en la cápsula.
     * @param {Function} acciones.cambiarVistaCompacta - Recibe +1/-1; devuelve false si ya estaba en el extremo.
     * @param {Function} acciones.vistaVecina - Recibe +1/-1; devuelve la actividad de al lado o null.
     */
    constructor(acciones, {rutaExtension}) {
        this._rutaExtension = rutaExtension;
        /** @type {GestorEstilos|null} Se crea al montar (carga las hojas de estilos). */
        this._estilos = null;
        /** @type {DialogoEvento|DialogoRespuesta|null} La ventanita abierta ("Nuevo evento" o responder). */
        this._dialogo = null;
        this._acciones = acciones;
        this._vista = {estado: ESTADOS.REPOSO, alerta: null, pista: null, dispositivos: []};
        this._ordenAlertaMostrada = -1;
        // Notificaciones llegadas después de este momento cuentan como "sin ver".
        this._vistasHastaMs = Date.now();
        this._claveAlertaMostrada = null;
        this._paginaSolicitada = null;
        this._idRecolocar = 0;
        this._indicadorGrabacionOculto = false;
        /** Arrastre de la cápsula en curso: {sentido, objetivo, principal, inerte, directo}. */
        this._arrastre = null;

        this._boton = new BotonPanel();
        // Si GNOME destruye la cápsula por su cuenta (ej. al cerrar sesión), la isla deja de dibujar:
        // así no se tocan actores ya destruidos aunque sigan llegando datos (ej. Brave cambiando de canción).
        this._destruida = false;
        this._boton.connect('destroy', () => {
            this._destruida = true;
        });
        /** Lo que se arrastra sobre la isla se ve encima y vuela a la bandeja al soltarlo. */
        this._iconoArrastre = new IconoArrastre();
        this._tarjeta = new TarjetaFlotante({
            obtenerAncla: () => this._boton.pildora.obtenerRectangulo(),
            // La cápsula "recibe" a la isla que se cierra con un pequeño rebote.
            alCerrarse: () => aterrizar(this._boton.pildora),
        });
        // La música en un widget que se pone en cualquier parte (ajuste "Widget de música").
        this._widgetMusica = new WidgetMusica(acciones.multimedia);

        // Cada tipo de alerta tiene su vista y su ancho.
        this._alertas = {
            [TIPOS_ALERTA.BLUETOOTH]: {vista: new AlertaBluetooth(), ancho: ANCHO_ALERTA_PX},
            [TIPOS_ALERTA.TELEFONO]: {vista: new AlertaTelefono(), ancho: ANCHO_ALERTA_PX},
            [TIPOS_ALERTA.TERMINAL]: {vista: new AlertaTerminal(), ancho: ANCHO_ALERTA_PX},
            [TIPOS_ALERTA.USB]: {
                vista: new AlertaAviso({alPulsarBoton: datos => this._expulsarUsb(datos)}),
                ancho: ANCHO_ALERTA_PX,
            },
            [TIPOS_ALERTA.PANTALLA]: {
                vista: new AlertaAviso({alPulsarBoton: (_datos, modo) => this._acciones.pantallas.cambiarModo(modo)}),
                ancho: ANCHO_ALERTA_PX,
            },
            [TIPOS_ALERTA.RED]: {vista: new AlertaAviso(), ancho: ANCHO_ALERTA_PX},
            [TIPOS_ALERTA.LLUVIA]: {vista: new AlertaAviso(), ancho: ANCHO_ALERTA_PX},
            [TIPOS_ALERTA.DESCANSO]: {vista: new AlertaAviso(), ancho: ANCHO_ALERTA_PX},
            [TIPOS_ALERTA.IMPRESION]: {vista: new AlertaAviso(), ancho: ANCHO_ALERTA_PX},
            [TIPOS_ALERTA.NOTIFICACION]: {
                vista: new AlertaNotificacion({alResponder: datos => this._acciones.notificaciones.responder(datos)}),
                ancho: ANCHO_ALERTA_PX,
            },
            [TIPOS_ALERTA.INDICADOR]: {vista: new AlertaIndicador(), ancho: ANCHO_ALERTA_COMPACTA_PX},
            [TIPOS_ALERTA.ENERGIA]: {vista: new AlertaEnergia(), ancho: ANCHO_ALERTA_PX},
            [TIPOS_ALERTA.PORTAPAPELES]: {vista: new AlertaPortapapeles(), ancho: ANCHO_ALERTA_COMPACTA_PX},
            [TIPOS_ALERTA.TEMPORIZADOR]: {vista: new AlertaTemporizador(), ancho: ANCHO_ALERTA_PX},
            [TIPOS_ALERTA.MODO]: {vista: new AlertaModo(), ancho: ANCHO_ALERTA_COMPACTA_PX},
            [TIPOS_ALERTA.CAPTURA]: {vista: new AlertaCaptura(), ancho: ANCHO_ALERTA_PX},
            [TIPOS_ALERTA.BANDEJA]: {vista: new AlertaBandeja(), ancho: ANCHO_ALERTA_PX},
            [TIPOS_ALERTA.GRABACION]: {vista: new AlertaGrabacion(), ancho: ANCHO_ALERTA_PX},
            [TIPOS_ALERTA.LLAMADA]: {
                vista: new AlertaLlamada({
                    alContestar: datos => this._contestarLlamada(datos),
                    alRechazar: datos => this._rechazarLlamada(datos),
                }),
                ancho: ANCHO_ALERTA_PX,
            },
        };
        // Responder un chat dentro de la isla (ajuste "Responder en" → "La isla"). Mientras se
        // escribe, la isla no cambia a otra cosa; los avisos que lleguen esperan.
        this._respondiendo = false;
        this._vistaRespuesta = new VistaRespuesta({
            alCambiarAltura: () => {
                if (this._respondiendo)
                    this._tarjeta.mostrar(this._vistaRespuesta, ANCHO_ALERTA_PX);
            },
        });
        // GNOME · GrabHelper (el de los menús del panel): el teclado va al campo; Esc o un clic
        // fuera de la isla cancelan.
        this._agarreRespuesta = new GrabHelper.GrabHelper(this._tarjeta, {actionMode: Shell.ActionMode.POPUP});
        // Lo mismo al escribir una nota rápida (Esc o un clic fuera sueltan el teclado).
        this._agarreNotas = new GrabHelper.GrabHelper(this._tarjeta, {actionMode: Shell.ActionMode.POPUP});
        this._escribiendoNota = false;
        // Abierta con el atajo, la isla toma el teclado: ← → cambian de página; Esc o un clic
        // fuera la cierran.
        this._agarreTeclado = new GrabHelper.GrabHelper(this._tarjeta, {actionMode: Shell.ActionMode.POPUP});
        this._conTeclado = false;
        this._pedirTeclado = false;

        this._expandida = new VistaExpandida({
            multimedia: acciones.multimedia,
            audio: acciones.audio,
            alPulsarFecha: () => this._acciones.abrirCalendario(),
            alCambiarModoRuido: (ruta, modo) => this._acciones.establecerModoRuido(ruta, modo),
            notificaciones: acciones.notificaciones,
            temporizador: acciones.temporizador,
            alAbrirCalendario: () => this._acciones.calendario.abrir(),
            alNuevoEvento: dia => this._acciones.calendario.nuevoEvento(dia),
            alQuitarCuentaRegresiva: linea => this._acciones.calendario.quitarCuentaRegresiva(linea),
            clima: {
                elegirCiudad: () => this._acciones.clima.elegirCiudad(),
                actualizar: () => this._acciones.clima.actualizar(),
            },
            alDetenerGrabacion: () => this._acciones.capturas.detenerGrabacion(),
            llamada: acciones.llamada,
            controles: acciones.controles,
            sistema: acciones.sistema,
            portapapeles: acciones.portapapeles,
            bandeja: acciones.bandeja,
            telefono: {
                ...acciones.telefono,
                escribir: escribir => this._alEscribirNota(escribir, this._expandida.focoTelefono),
            },
            apps: acciones.apps,
            notas: {
                agregar: texto => this._acciones.notas.agregar(texto),
                copiar: texto => this._acciones.notas.copiar(texto),
                quitar: texto => this._acciones.notas.quitar(texto),
                escribir: escribir => this._alEscribirNota(escribir),
            },
            // Ver la página de notificaciones las marca como vistas.
            alVerPagina: id => {
                if (id === PAGINAS.NOTIFICACIONES)
                    this._marcarNotificacionesVistas();
                // Por si el calendario del panel quedó en otro mes: se vuelve a pedir el actual.
                if (id === PAGINAS.CALENDARIO)
                    Promise.resolve().then(() => this._acciones?.calendario.actualizar());
                // Como en el móvil: la actividad que el usuario mira es la que queda en la cápsula.
                // (Las notificaciones son temporales: no se quedan.) Se avisa después del dibujado
                // en curso para no volver a entrar en el controlador mientras emite la vista.
                const actividad = ACTIVIDAD_DE_PAGINA[id];
                if (actividad)
                    Promise.resolve().then(() => this._acciones?.establecerActividadPreferida(actividad));
                this._actualizarTinteTarjeta();
            },
            // La página visible cambió de alto: la isla se reajusta con rebote.
            alCambiarAltura: () => {
                if (this._vista.estado === ESTADOS.EXPANDIDO)
                    this._tarjeta.mostrar(this._expandida, ANCHO_EXPANDIDO_PX);
            },
        });
        this._expandida.connect('key-press-event', protegido('isla: flechas del teclado',
            (_actor, evento) => this._alPulsarTecla(evento), Clutter.EVENT_PROPAGATE));

        // Clic derecho en la cápsula: No molestar, ajustes y registro de errores.
        this._menu = new MenuContextual({
            fuente: this._boton.pildora,
            dueno: this._boton,
            acciones: {
                establecerNoMolestar: activo => this._acciones.establecerNoMolestar(activo),
                abrirAjustes: () => this._acciones.abrirAjustes(),
                abrirRegistro: () => this._acciones.abrirRegistro(),
                capturarPantalla: () => this._acciones.capturas.abrirCaptura(),
                grabarPantalla: () => this._acciones.capturas.abrirGrabacion(),
                detenerGrabacion: () => this._acciones.capturas.detenerGrabacion(),
            },
            obtenerModos: () => this._vista.modos ?? {noMolestar: false, avion: false},
        });

        this._interaccion = new GestorInteraccion({
            boton: this._boton,
            tarjeta: this._tarjeta,
            intenciones: {
                abrir: () => this._abrir(),
                cerrar: () => this._acciones.cerrarTarjeta(),
                pulsar: () => this._alPulsar(),
                mantenerAlerta: mantener => this._acciones.mantenerAlerta(mantener),
                cambiarVista: direccion => this._cambiarVista(direccion),
                seguirArrastreCapsula: dx => this._seguirArrastreCapsula(dx),
                soltarArrastreCapsula: final => this._soltarArrastreCapsula(final),
                descartarDeslizando: () => this._descartarDeslizando(),
                abrirMenu: () => this._abrirMenu(),
            },
        });
    }

    /**
     * Inserta la isla en el panel y en la capa superior de la pantalla.
     * @param {string} rol - Identificador único en el panel (el uuid de la extensión).
     */
    montar(rol) {
        Main.panel.addToStatusArea(rol, this._boton, POSICION_EN_PANEL, 'center');
        // La cápsula no usa menú de GNOME (el suyo va con clic derecho), pero GNOME le registra
        // uno vacío en el gestor de menús del panel. Ese gestor abre el menú del botón vecino
        // (el del reloj) cuando el puntero pasa por encima mientras se arrastra la cápsula,
        // y corta el arrastre: se quita de ahí.
        if (this._boton.menu)
            Main.panel.menuManager.removeMenu(this._boton.menu);
        // Sin trackFullscreen: GNOME volvería a hacer visible la tarjeta oculta en cada
        // cambio de ventanas. La visibilidad la controla solo la TarjetaFlotante.
        Main.layoutManager.addTopChrome(this._tarjeta);
        // Sobre las ventanas, debajo de la isla. Sin trackFullscreen (GNOME lo volvería a
        // mostrar sin música): la pantalla completa la mira mostrarVista().
        Main.layoutManager.addChrome(this._widgetMusica);
        this._widgetMusica.establecerActivado(ajuste(AJUSTES.WIDGET_MUSICA));
        alCambiarAjuste(AJUSTES.WIDGET_MUSICA, activado => this._widgetMusica.establecerActivado(activado), this);

        // Estilo (Liquid Glass, negro clásico o Sólido con su tema): una clase en las raíces;
        // cambia al instante.
        this._estilos = new GestorEstilos({
            rutaExtension: this._rutaExtension,
            raices: [this._boton, this._tarjeta, this._expandida, this._widgetMusica],
        });
        const aplicarEstilo = () => this._estilos?.aplicar(ajuste(AJUSTES.ESTILO_ISLA), ajuste(AJUSTES.TEMA_ISLA),
            ajuste(AJUSTES.FORMA_ISLA));
        aplicarEstilo();
        // Después de aplicarlo, extension.js pide redibujar la vista (cualquier ajuste lo hace):
        // así lo que el estilo no usa (ej. el color de la portada) se quita o se pone.
        alCambiarAjuste(AJUSTES.ESTILO_ISLA, aplicarEstilo, this);
        alCambiarAjuste(AJUSTES.TEMA_ISLA, aplicarEstilo, this);
        alCambiarAjuste(AJUSTES.FORMA_ISLA, aplicarEstilo, this);

        // El reloj de Ubuntu se oculta (la isla muestra la hora) según el ajuste, y reacciona al instante.
        this._relojGnome = relojDelPanel();
        this._aplicarRelojDeGnome(ajuste(AJUSTES.OCULTAR_RELOJ_GNOME));
        alCambiarAjuste(AJUSTES.OCULTAR_RELOJ_GNOME, ocultar => this._aplicarRelojDeGnome(ocultar), this);

        // El panel derecho (menú del sistema y teclado) se oculta si el usuario lo pidió. GNOME
        // vuelve a mostrar los indicadores cuando cambia el modo de sesión: se reaplica.
        this._panelDerechoOculto = false;
        this._aplicarPanelDerecho(ajuste(AJUSTES.OCULTAR_PANEL_DERECHO));
        alCambiarAjuste(AJUSTES.OCULTAR_PANEL_DERECHO, ocultar => this._aplicarPanelDerecho(ocultar), this);
        Main.sessionMode.connectObject('updated', protegido('isla: cambio de modo de sesión',
            () => this._aplicarPanelDerecho(this._panelDerechoOculto, true)), this);

        // Atajo de teclado (ajuste "Atajo para abrir la isla"): abre o cierra la isla.
        this._conAtajo = false;
        const configuracion = objetoAjustes();
        if (configuracion) {
            // También con la isla tomando el teclado (POPUP), para cerrarla con el mismo atajo.
            Main.wm.addKeybinding(AJUSTES.ATAJO_ABRIR, configuracion, Meta.KeyBindingFlags.NONE,
                Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP,
                protegido('isla: atajo de teclado', () => this._alternarConAtajo()));
            this._conAtajo = true;
            // Atajo "Guardar lo copiado en la bandeja".
            Main.wm.addKeybinding(AJUSTES.ATAJO_BANDEJA, configuracion, Meta.KeyBindingFlags.NONE,
                Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW,
                protegido('isla: atajo de la bandeja', () => this._acciones.bandeja.guardarCopiado()));
        }

        // Una ventana entra o sale de pantalla completa: los avisos se ocultan o vuelven.
        global.display.connectObject('in-fullscreen-changed', protegido('isla: pantalla completa', () => {
            if (this._vistaCompleta)
                this.mostrarVista(this._vistaCompleta);
        }), this);

        // Se conectó o desconectó una pantalla: la isla sigue a la cápsula a su nuevo sitio.
        Main.layoutManager.connectObject('monitors-changed',
            protegido('isla: cambio de pantallas', () => this._alCambiarPantallas()), this);
    }

    /**
     * GNOME ya movió el panel, pero las posiciones definitivas existen después del
     * siguiente cálculo de tamaños: la tarjeta se recoloca cuando el Shell queda libre.
     */
    _alCambiarPantallas() {
        registrarInfo(`Pantallas cambiadas: ${Main.layoutManager.monitors.length} monitor(es), ` +
            `principal en x=${Main.layoutManager.primaryMonitor?.x ?? '?'}.`);
        const laters = global.compositor.get_laters();
        if (this._idRecolocar)
            laters.remove(this._idRecolocar);
        this._idRecolocar = laters.add(Meta.LaterType.IDLE, protegido('isla: recolocar tras cambio de pantallas', () => {
            this._idRecolocar = 0;
            if (!this._destruida)
                this._tarjeta.recolocar();
            return GLib.SOURCE_REMOVE;
        }));
    }

    /**
     * La isla abierta se tiñe con el color de la canción mientras muestra la página Música.
     */
    _actualizarTinteTarjeta() {
        const conMusica = this._vista.estado === ESTADOS.EXPANDIDO && this._expandida.paginaVisible === PAGINAS.MUSICA;
        this._tarjeta.establecerTinte(conMusica ? this._vista.pista?.colorPortada ?? null : null);
    }

    /**
     * La isla muestra la hora, así que se puede ocultar el TEXTO del reloj de Ubuntu.
     * El botón sigue ahí (con el punto de notificaciones sin leer) y al pulsarlo
     * sigue abriendo el calendario y el historial de notificaciones.
     * @param {boolean} ocultar
     */
    _aplicarRelojDeGnome(ocultar) {
        if (ocultar)
            this._relojGnome?.hide();
        else
            this._relojGnome?.show();
    }

    /** El atajo de teclado: abre la isla, o la cierra si ya está abierta. */
    _alternarConAtajo() {
        // Con un menú de GNOME abierto (también POPUP), el atajo no hace nada.
        if (Main.actionMode === Shell.ActionMode.POPUP && !this._conTeclado && !this._escribiendoNota)
            return;
        if (this._vista?.estado === ESTADOS.EXPANDIDO) {
            this._acciones.cerrarTarjeta();
        } else {
            this._pedirTeclado = true;
            this._abrir();
        }
    }

    /** La isla abierta con el atajo toma el teclado hasta Esc, un clic fuera o cerrarse. */
    _tomarTeclado() {
        if (this._conTeclado || this._escribiendoNota || this._respondiendo || this._destruida)
            return;
        const agarrada = this._agarreTeclado.grab({
            actor: this._tarjeta,
            focus: this._expandida,
            onUngrab: protegido('isla: soltar el teclado', delUsuario => this._alSoltarTeclado(delUsuario)),
        });
        if (!agarrada)
            return;
        this._conTeclado = true;
        // Con el puntero lejos, no se cierra sola a los 3 s.
        this._interaccion.establecerEscribiendo(true);
    }

    /** Suelta el teclado sin cerrar la isla (si lo tenía). */
    _soltarTeclado() {
        if (this._conTeclado)
            this._agarreTeclado.ungrab({actor: this._tarjeta});
    }

    /** @param {boolean} delUsuario - Esc o un clic fuera: también se cierra la isla. */
    _alSoltarTeclado(delUsuario) {
        if (!this._conTeclado)
            return;
        this._conTeclado = false;
        this._interaccion.establecerEscribiendo(false);
        if (delUsuario && this._vista?.estado === ESTADOS.EXPANDIDO)
            this._acciones.cerrarTarjeta();
    }

    /** ← → cambian de página mientras la isla tiene el teclado. */
    _alPulsarTecla(evento) {
        if (!this._conTeclado)
            return Clutter.EVENT_PROPAGATE;
        const tecla = evento.get_key_symbol();
        if (tecla === Clutter.KEY_Left || tecla === Clutter.KEY_KP_Left) {
            this._expandida.pasarPagina(-1);
            return Clutter.EVENT_STOP;
        }
        if (tecla === Clutter.KEY_Right || tecla === Clutter.KEY_KP_Right) {
            this._expandida.pasarPagina(1);
            return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    }

    /**
     * ¿El aviso taparía una ventana en pantalla completa (película, juego)? Las llamadas
     * siempre se muestran. El aviso sigue contando su tiempo aunque no se vea.
     * @param {object|null} alerta
     * @returns {boolean}
     */
    _tapaPantallaCompleta(alerta) {
        if (!alerta || alerta.tipo === TIPOS_ALERTA.LLAMADA || !ajuste(AJUSTES.OCULTAR_EN_PANTALLA_COMPLETA))
            return false;
        return global.display.get_monitor_in_fullscreen(Main.layoutManager.primaryIndex);
    }

    /**
     * Oculta o muestra el menú del sistema y el de teclado del panel (Main.panel.statusArea).
     * Se ocultan sus contenedores: los indicadores se muestran y ocultan solos por dentro.
     * @param {boolean} ocultar
     * @param {boolean} [forzar=false] - Reaplicar aunque no haya cambiado (GNOME los volvió a mostrar).
     */
    _aplicarPanelDerecho(ocultar, forzar = false) {
        if (ocultar === this._panelDerechoOculto && !forzar)
            return;
        this._panelDerechoOculto = ocultar;
        for (const rol of INDICADORES_PANEL_DERECHO) {
            const contenedor = Main.panel.statusArea[rol]?.container;
            if (contenedor)
                contenedor.visible = !ocultar;
        }
    }

    /**
     * Mientras se graba, la isla muestra el contador y el botón para detener: el
     * indicador rojo de GNOME sobra. Se oculta su contenedor del panel (el indicador
     * se vuelve a mostrar solo en cada grabación, el contenedor no).
     * @param {boolean} grabando
     */
    _aplicarIndicadorGrabacion(grabando) {
        const contenedor = Main.panel.statusArea.screenRecording?.container ?? null;
        if (!contenedor)
            return;
        const ocultar = grabando && ajuste(AJUSTES.OCULTAR_INDICADOR_GRABACION) && ajuste(AJUSTES.AVISAR_CAPTURAS);
        if (ocultar === this._indicadorGrabacionOculto)
            return;
        this._indicadorGrabacionOculto = ocultar;
        contenedor.visible = !ocultar;
    }

    _restaurarRelojDeGnome() {
        dejarDeEscucharAjustes(this);
        this._relojGnome?.show();
        this._relojGnome = null;
    }

    /** Abre el calendario y las notificaciones de GNOME (menú del reloj original). */
    abrirCalendarioGnome() {
        Main.panel.toggleCalendar();
    }

    /**
     * Abre la ventanita "Nuevo evento" (con el estilo de la isla). Si ya está abierta, nada.
     * @param {object} opciones - Las de DialogoEvento: {dia, obtenerCalendarios, alGuardar, alAbrirCalendario}.
     * @returns {boolean} true si quedó abierta.
     */
    abrirNuevoEvento(opciones) {
        return this._abrirDialogo(() => new DialogoEvento(opciones));
    }

    /**
     * Responder un chat sin abrir la app: en una ventanita o dentro de la isla, según el ajuste
     * "Responder en". Si ya se está respondiendo, nada.
     * @param {object} opciones - {titulo, nombreApp, imagen, iconoApp, mensajes, alEnviar}.
     * @returns {boolean} true si quedó abierta.
     */
    abrirRespuesta(opciones) {
        if (ajuste(AJUSTES.MODO_RESPUESTA) === MODOS_RESPUESTA.ISLA)
            return this._responderEnIsla(opciones);
        return this._abrirDialogo(() => new DialogoRespuesta(opciones));
    }

    /** La isla se abre con el campo para escribir y se queda hasta enviar o cancelar. */
    _responderEnIsla(opciones) {
        if (this._respondiendo || this._dialogo)
            return true;
        this._soltarTeclado();
        this._vistaRespuesta.preparar({...opciones, alTerminar: () => this._terminarRespuesta()});
        this._respondiendo = true;
        this._claveAlertaMostrada = null;
        this._tarjeta.mostrar(this._vistaRespuesta, ANCHO_ALERTA_PX);
        this._vistaRespuesta.animarEntrada();
        const agarrada = this._agarreRespuesta.grab({
            actor: this._tarjeta,
            focus: this._vistaRespuesta.foco,
            onUngrab: protegido('responder en la isla: Esc o clic fuera', () => this._vistaRespuesta.cancelar()),
        });
        if (!agarrada) {
            this._vistaRespuesta.cancelar();
            return false;
        }
        return true;
    }

    /** Se envió o se canceló: la isla vuelve a lo que le toca. */
    _terminarRespuesta() {
        if (!this._respondiendo)
            return;
        this._respondiendo = false;
        this._agarreRespuesta.ungrab({actor: this._tarjeta});
        if (this._vistaCompleta)
            this.mostrarVista(this._vistaCompleta);
        else
            this._tarjeta.ocultar();
    }

    /**
     * Se tocó el campo de las notas (o el de responder un SMS del celular): la isla toma el
     * teclado (y no se cierra sola) hasta Esc, un clic fuera o cerrarse.
     * @param {boolean} escribir
     * @param {Clutter.Text} [foco] - El campo que recibe el teclado.
     */
    _alEscribirNota(escribir, foco = this._expandida.focoNotas) {
        if (!escribir) {
            this._soltarTecladoNotas();
            return;
        }
        if (this._escribiendoNota || this._respondiendo || this._destruida)
            return;
        // Las notas toman el teclado en lugar de las flechas.
        this._soltarTeclado();
        // Antes de agarrar: el agarre vuelve a dar el foco al campo (y avisa otra vez). Sin foco
        // previo, al soltar (Esc) GNOME no se lo devuelve al campo (que volvería a agarrar).
        this._escribiendoNota = true;
        global.stage.set_key_focus(null);
        const agarrada = this._agarreNotas.grab({
            actor: this._tarjeta,
            focus: foco,
            onUngrab: protegido('notas: Esc o clic fuera', () => this._soltarTecladoNotas()),
        });
        if (!agarrada) {
            this._escribiendoNota = false;
            this._expandida.soltarFocoNotas();
            return;
        }
        this._interaccion.establecerEscribiendo(true);
    }

    /** Suelta el teclado de las notas (si lo tenía). */
    _soltarTecladoNotas() {
        if (!this._escribiendoNota)
            return;
        this._escribiendoNota = false;
        this._agarreNotas.ungrab({actor: this._tarjeta});
        this._expandida.soltarFocoNotas();
        this._interaccion.establecerEscribiendo(false);
    }

    /** Una ventanita a la vez, con el estilo de la isla (raíz de GestorEstilos mientras vive). */
    _abrirDialogo(crear) {
        if (this._dialogo)
            return true;
        const dialogo = crear();
        this._dialogo = dialogo;
        this._estilos?.agregarRaiz(dialogo);
        dialogo.connect('destroy', () => {
            this._estilos?.quitarRaiz(dialogo);
            this._dialogo = null;
        });
        if (dialogo.open())
            return true;
        dialogo.destroy();
        return false;
    }

    /**
     * Dónde se ve la isla ahora (la isla grande si está abierta; si no, la cápsula), en
     * coordenadas de pantalla. La bandeja de archivos recibe lo que se suelta ahí.
     * @returns {{x: number, y: number, ancho: number, alto: number}|null}
     */
    zonaArrastre() {
        if (this._destruida)
            return null;
        if (this._tarjeta.abierta) {
            const [x, y] = this._tarjeta.get_transformed_position();
            const [ancho, alto] = this._tarjeta.get_transformed_size();
            return {x, y, ancho, alto};
        }
        return this._boton.pildora.obtenerRectangulo();
    }

    /**
     * El puntero está sobre la ventana invisible de la bandeja (una fila que se puede
     * arrastrar): la isla no se cierra sola.
     * @param {boolean} prestado
     */
    establecerPunteroPrestado(prestado) {
        if (!this._destruida)
            this._interaccion.establecerPunteroPrestado(prestado);
    }

    /**
     * Un arrastre (de archivos) pasa sobre la isla: su icono se ve encima, atraído hacia ella.
     * @param {number|null} x - Puntero en pantalla; null si salió de la isla.
     * @param {number} [y]
     */
    seguirArrastre(x, y) {
        if (this._destruida)
            return;
        if (x === null) {
            this._iconoArrastre.retirar();
            return;
        }
        const alerta = this._alertas[TIPOS_ALERTA.BANDEJA].vista;
        // Con el celular cerca hay dos destinos: se marca el que está bajo el puntero.
        if (alerta.mapped)
            alerta.elegirDestino(x);
        let centro = alerta.mapped ? alerta.centroDeAtraccion() : null;
        if (!centro) {
            const zona = this.zonaArrastre();
            centro = zona ? [zona.x + zona.ancho / 2, zona.y + zona.alto / 2] : null;
        }
        this._iconoArrastre.seguir(x, y, centro);
    }

    /**
     * Adónde va lo que se acaba de soltar: 'celular' si se soltó sobre ese destino; si no, 'bandeja'.
     * @returns {'bandeja'|'celular'}
     */
    destinoArrastre() {
        if (this._destruida)
            return 'bandeja';
        const alerta = this._alertas[TIPOS_ALERTA.BANDEJA].vista;
        return alerta.mapped ? alerta.destino : 'bandeja';
    }

    /** Se soltó sobre la isla: el icono espera a "En la bandeja" para volar hasta ella. */
    soltarArrastre() {
        if (!this._destruida)
            this._iconoArrastre.soltar();
    }

    /** @returns {Clutter.Actor[]} Lo que tapa el puntero sobre la isla (se aparta al soltar archivos). */
    actoresArrastre() {
        return this._destruida ? [] : [this._boton, this._tarjeta];
    }

    /**
     * Dibuja la vista calculada por el ControladorIsla.
     * @param {import('../../nucleo/estado/controlador.js').Vista} vistaCompleta
     */
    mostrarVista(vistaCompleta) {
        if (this._destruida)
            return;
        this._vistaCompleta = vistaCompleta;
        // Lo que el estilo elegido no usa no llega a dibujarse (ej. el color de la portada).
        const vista = this._estilos?.adaptarVista(vistaCompleta) ?? vistaCompleta;
        this._vista = vista;
        const {estado, alerta, pista, dispositivos} = vista;

        this._comprobarAsomo(vista);
        this._boton.actualizar(vista);
        this._menu.actualizarModos(vista.modos);
        if (this._expandida.paginaVisible === PAGINAS.NOTIFICACIONES)
            this._vistasHastaMs = Date.now();
        this._boton.pildora.establecerNoLeidas(this._hayNoLeidas());
        this._expandida.actualizar(pista, dispositivos, vista.reloj, vista.notificaciones ?? [], vista.temporizador,
            vista.calendario ?? null, vista.grabacion ?? null, vista.llamada ?? null, vista.audio ?? null, vista.clima ?? null,
            Boolean(vista.respuestasListas), vista.controles ?? null, vista.modos ?? null, vista.portapapeles ?? [], vista.bandeja ?? [],
            vista.notas ?? null, vista.descargas ?? [], vista.telefono ?? null);
        this._menu.actualizarGrabacion(Boolean(vista.grabacion?.grabando));
        this._aplicarIndicadorGrabacion(Boolean(vista.grabacion?.grabando));
        this._widgetMusica.actualizar(pista, ajuste(AJUSTES.OCULTAR_EN_PANTALLA_COMPLETA) &&
            global.display.get_monitor_in_fullscreen(this._widgetMusica.indiceMonitor));

        // Mientras se responde en la isla, la tarjeta y los gestos quedan como están.
        if (this._respondiendo) {
            this._expandida.establecerActiva(false, null);
            return;
        }

        switch (estado) {
        case ESTADOS.ALERTA:
            if (this._tapaPantallaCompleta(alerta))
                this._tarjeta.ocultar();
            else
                this._mostrarAlerta(alerta);
            break;
        case ESTADOS.EXPANDIDO:
            this._tarjeta.mostrar(this._expandida, ANCHO_EXPANDIDO_PX);
            break;
        default:
            this._tarjeta.ocultar();
        }

        this._expandida.establecerActiva(estado === ESTADOS.EXPANDIDO, this._paginaSolicitada);
        if (estado === ESTADOS.EXPANDIDO) {
            this._paginaSolicitada = null;
            if (this._pedirTeclado)
                this._tomarTeclado();
        }
        this._pedirTeclado = false;

        // Con la isla cerrada, ninguna fila de la bandeja se puede arrastrar ni se escribe una nota.
        if (estado !== ESTADOS.EXPANDIDO) {
            this._acciones.bandeja?.retirar();
            this._soltarTecladoNotas();
            this._soltarTeclado();
        }
        this._interaccion.alCambiarEstado(estado);
        this._actualizarTinteTarjeta();
    }

    /** Destruye todo en orden inverso. Se llama desde disable(). */
    destruir() {
        this._destruida = true;
        // El indicador de grabación de GNOME vuelve a verse.
        if (this._indicadorGrabacionOculto) {
            const contenedor = Main.panel.statusArea.screenRecording?.container;
            if (contenedor)
                contenedor.visible = true;
            this._indicadorGrabacionOculto = false;
        }
        Main.layoutManager.disconnectObject(this);
        if (this._idRecolocar) {
            global.compositor.get_laters().remove(this._idRecolocar);
            this._idRecolocar = 0;
        }
        this._restaurarRelojDeGnome();
        Main.sessionMode.disconnectObject(this);
        global.display.disconnectObject(this);
        if (this._conAtajo) {
            Main.wm.removeKeybinding(AJUSTES.ATAJO_ABRIR);
            Main.wm.removeKeybinding(AJUSTES.ATAJO_BANDEJA);
        }
        this._conAtajo = false;
        this._vistaCompleta = null;
        if (this._panelDerechoOculto)
            this._aplicarPanelDerecho(false);
        this._dialogo?.destroy();
        this._respondiendo = false;
        this._agarreRespuesta.ungrab({actor: this._tarjeta});
        this._soltarTecladoNotas();
        this._soltarTeclado();
        this._estilos?.destruir();
        this._estilos = null;
        this._interaccion.destruir();

        Main.layoutManager.removeChrome(this._tarjeta);
        this._tarjeta.destruir();
        Main.layoutManager.removeChrome(this._widgetMusica);
        this._widgetMusica.destroy();

        this._menu.destruir();
        this._iconoArrastre.destruir();
        Object.values(this._alertas).forEach(({vista}) => vista.destroy());
        this._vistaRespuesta.destroy();
        this._expandida.destroy();

        this._boton.destroy();
        this._acciones = null;
    }

    // ───────────────────────── Intenciones del usuario ─────────────────────────

    _abrir() {
        // Sobre el círculo → la página de lo que muestra el círculo.
        // En llamada → la llamada (es lo urgente). Con mensajes sin ver → notificaciones.
        // Si no → la actividad de la cápsula (o el calendario).
        const {principal, secundaria} = this._vista.actividades ?? {};
        // El círculo del celular → su página.
        if (this._boton.burbujaTelefono.hover && this._vista.telefono) {
            this._paginaSolicitada = PAGINAS.TELEFONO;
            this._acciones.abrirTarjeta();
            return;
        }
        // El círculo de una llamada que suena no tiene página: vuelve su aviso.
        if (this._boton.burbuja.hover && secundaria === ACTIVIDADES.LLAMADA_ENTRANTE) {
            this._acciones.mostrarLlamadaEntrante();
            return;
        }
        if (this._boton.burbuja.hover && secundaria)
            this._paginaSolicitada = PAGINA_DE_ACTIVIDAD[secundaria];
        else if (principal === ACTIVIDADES.LLAMADA)
            this._paginaSolicitada = PAGINAS.LLAMADA;
        else if (this._hayNoLeidas())
            this._paginaSolicitada = PAGINAS.NOTIFICACIONES;
        else
            this._paginaSolicitada = PAGINA_DE_ACTIVIDAD[principal] ?? PAGINAS.CALENDARIO;
        this._acciones.abrirTarjeta();
    }

    /** @returns {boolean} true si hay notificaciones recientes que el usuario aún no vio. */
    _hayNoLeidas() {
        return (this._vista.notificaciones ?? []).some(n => n.marcaTiempoMs > this._vistasHastaMs);
    }

    _marcarNotificacionesVistas() {
        this._vistasHastaMs = Date.now();
        this._boton.pildora.establecerNoLeidas(false);
    }

    _alPulsar() {
        const {estado, alerta} = this._vista;
        // Se "aplasta" lo que se tocó: el círculo, la cápsula o la isla grande.
        let tocado = this._tarjeta;
        if (estado === ESTADOS.REPOSO || estado === ESTADOS.MULTIMEDIA) {
            tocado = this._boton.pildora;
            if (this._boton.burbuja.hover)
                tocado = this._boton.burbuja;
            else if (this._boton.burbujaTelefono.hover)
                tocado = this._boton.burbujaTelefono;
        }
        aplastar(tocado);

        if (estado === ESTADOS.ALERTA) {
            this._acciones.descartarAlerta(alerta.clave);
            switch (alerta.tipo) {
            case TIPOS_ALERTA.NOTIFICACION:
            case TIPOS_ALERTA.TERMINAL:
            case TIPOS_ALERTA.CAPTURA:
            case TIPOS_ALERTA.GRABACION:
            case TIPOS_ALERTA.LLAMADA:
                // Abre la app/chat (o la captura / el vídeo), como el aviso nativo de GNOME.
                alerta.datos.activar?.();
                break;
            case TIPOS_ALERTA.BLUETOOTH:
                this._paginaSolicitada = PAGINAS.DISPOSITIVOS;
                this._acciones.abrirTarjeta();
                break;
            case TIPOS_ALERTA.BANDEJA:
                // "En la bandeja": abre su página ("Enviado al celular", la del celular).
                this._paginaSolicitada = alerta.datos?.fase === FASES_BANDEJA.ENVIADO && this._vista.telefono
                    ? PAGINAS.TELEFONO : PAGINAS.BANDEJA;
                this._acciones.abrirTarjeta();
                break;
            case TIPOS_ALERTA.TELEFONO:
                if (this._vista.telefono) {
                    this._paginaSolicitada = PAGINAS.TELEFONO;
                    this._acciones.abrirTarjeta();
                }
                break;
            case TIPOS_ALERTA.USB:
                // La memoria recién conectada: se abre en Archivos.
                if (alerta.datos?.botones?.length)
                    this._acciones.usb.abrir(alerta.datos.id);
                break;
            case TIPOS_ALERTA.TEMPORIZADOR:
                // "Listo": apaga el aviso de tiempo cumplido.
                this._acciones.temporizador.cancelar();
                break;
            default:
                // Volumen, brillo, energía, copiado: tocar solo los quita.
                break;
            }
            return;
        }

        if (estado === ESTADOS.EXPANDIDO) {
            this._acciones.cerrarTarjeta();
            return;
        }

        // Tocar el círculo intercambia las actividades (la del círculo pasa a la cápsula).
        // Si es una llamada que suena (aviso oculto), vuelve el aviso con sus botones.
        // El del celular no tiene actividad que intercambiar: abre su página (_abrir).
        const secundaria = this._vista.actividades?.secundaria;
        if (this._boton.burbuja.hover && secundaria === ACTIVIDADES.LLAMADA_ENTRANTE) {
            this._acciones.mostrarLlamadaEntrante();
            return;
        }
        if (this._boton.burbuja.hover && ACTIVIDAD_DE_PAGINA[PAGINA_DE_ACTIVIDAD[secundaria]]) {
            this._acciones.establecerActividadPreferida(secundaria);
            return;
        }
        this._abrir();
    }

    /** "Expulsar" en el aviso de la memoria USB: el aviso se va y vuelve con "Ya puedes sacarla". */
    _expulsarUsb(datos) {
        this._acciones.descartarAlerta(`usb-${datos.id}`);
        this._acciones.usb.expulsar(datos.id);
    }

    /** Clic derecho en la cápsula: si la isla estaba abierta se cierra y aparece el menú. */
    _abrirMenu() {
        if (this._vista.estado === ESTADOS.EXPANDIDO)
            this._acciones.cerrarTarjeta();
        this._menu.alternar();
    }

    // ───────────────────────── Llamada que suena ─────────────────────────

    /**
     * Botón verde: contesta con el botón del aviso si la app lo ofrece; si no, abre la
     * app (ahí se contesta).
     * @param {object} datos - Datos de la alerta de llamada.
     */
    _contestarLlamada(datos) {
        if (!datos)
            return;
        this._acciones.descartarAlerta(`llamada-${datos.id}`);
        if (datos.llamada?.contestar)
            datos.llamada.contestar();
        else
            datos.activar?.();
    }

    /**
     * Botón rojo: rechaza con el botón del aviso si existe; si no, solo quita la alerta.
     * @param {object} datos - Datos de la alerta de llamada.
     */
    _rechazarLlamada(datos) {
        if (!datos)
            return;
        this._acciones.descartarAlerta(`llamada-${datos.id}`);
        // Del celular: el rojo calla el timbre (la llamada se contesta o se cuelga en el celular).
        if (datos.llamada?.delCelular)
            datos.llamada.silenciar?.();
        else
            datos.llamada?.rechazar?.();
    }

    /** Gesto de deslizar sobre la isla grande: cierra la tarjeta o quita la alerta. */
    _descartarDeslizando() {
        const {estado, alerta} = this._vista;
        if (estado === ESTADOS.ALERTA && alerta) {
            this._acciones.descartarAlerta(alerta.clave);
            if (alerta.tipo === TIPOS_ALERTA.TEMPORIZADOR)
                this._acciones.temporizador.cancelar();
        } else if (estado === ESTADOS.EXPANDIDO)
            this._acciones.cerrarTarjeta();
    }

    // ───────────────────────── Arrastrar la cápsula ─────────────────────────
    // Según el ajuste "Al arrastrar la cápsula":
    //   asomar  → la vista de al lado se asoma siguiendo al puntero (Asomo);
    //   cambiar → la cápsula se estira un poco y, al soltar, cambia de vista (_cambiarVista).

    /**
     * El puntero se mueve con la cápsula presionada. La primera vez que pasa el umbral
     * se elige la vista de al lado (según el sentido) y desde ahí la sigue el asomo.
     * @param {number} desplazamiento - Píxeles en horizontal desde que se presionó.
     */
    _seguirArrastreCapsula(desplazamiento) {
        if (!this._arrastre) {
            const sentido = sentidoDeArrastre(desplazamiento);
            if (!sentido)
                return;
            this._arrastre = this._empezarArrastre(sentido);
        }
        const arrastre = this._arrastre;
        if (arrastre.inerte)
            return;
        // "Cambiar al instante", o sin otra vista a la que ir: la cápsula se estira un poco.
        if (!arrastre.objetivo) {
            this._boton.pildora.seguirArrastre(desplazamiento);
            return;
        }
        this._boton.moverAsomo(progresoDeArrastre(desplazamiento, arrastre.sentido));
    }

    /**
     * @param {number} sentido - +1 o -1.
     * @returns {{sentido: number, objetivo: string|null, principal: string|null, inerte: boolean, directo: boolean}}
     */
    _empezarArrastre(sentido) {
        const {estado, actividades} = this._vista;
        const principal = actividades?.principal ?? null;
        const inerte = {sentido, objetivo: null, principal, inerte: true, directo: false};
        if (estado !== ESTADOS.REPOSO && estado !== ESTADOS.MULTIMEDIA)
            return inerte;
        if (ajuste(AJUSTES.ARRASTRE_CAPSULA) === ARRASTRE_CAPSULA.CAMBIAR)
            return {sentido, objetivo: null, principal, inerte: false, directo: true};
        const objetivo = this._acciones.vistaVecina(direccionDeSentido(sentido));
        if (!objetivo)
            return {sentido, objetivo: null, principal, inerte: false, directo: false};
        if (!this._boton.empezarAsomo(objetivo))
            return inerte;
        return {sentido, objetivo, principal, inerte: false, directo: false};
    }

    /**
     * Soltó la cápsula (o el gesto se canceló): se confirma o vuelve a su sitio.
     * @param {{desplazamiento: number, velocidad: number}|null} final - null si se canceló.
     */
    _soltarArrastreCapsula(final) {
        const arrastre = this._arrastre;
        this._arrastre = null;
        if (arrastre?.directo) {
            const {estado} = this._vista;
            const direccion = final && (estado === ESTADOS.REPOSO || estado === ESTADOS.MULTIMEDIA)
                ? direccionCambioDirecto(final.desplazamiento, final.velocidad)
                : 0;
            if (direccion)
                this._cambiarVista(direccion);
            else
                this._boton.pildora.soltarArrastre();
            return;
        }
        if (!arrastre || !arrastre.objetivo) {
            if (!arrastre?.inerte)
                this._boton.pildora.soltarArrastre();
            return;
        }
        if (arrastre.inerte || this._boton.faseAsomo !== FASES_ASOMO.SIGUIENDO)
            return;

        const progreso = progresoDeArrastre(final?.desplazamiento ?? 0, arrastre.sentido);
        if (final && debeConfirmarAsomo(progreso, final.velocidad * arrastre.sentido)) {
            // Primero el asomo pasa a "confirmando" (deja de copiar datos), luego cambia la vista.
            this._boton.confirmarAsomo();
            this._acciones.establecerActividadPreferida(arrastre.objetivo);
        } else {
            this._boton.cancelarAsomo();
        }
    }

    /**
     * Si mientras se asoma llega una alerta, se abre la isla o la vista de al lado deja de
     * existir (ej. la música se detuvo), el asomo se corta al instante.
     * @param {import('../../nucleo/estado/controlador.js').Vista} vista
     */
    _comprobarAsomo(vista) {
        if (!this._boton.asomoActivo || this._boton.faseAsomo === FASES_ASOMO.CONFIRMANDO)
            return;
        const {estado, actividades} = vista;
        const objetivo = this._arrastre?.objetivo ?? this._boton.objetivoAsomo;
        const principal = this._arrastre?.principal ?? actividades?.principal;
        const sigue = (estado === ESTADOS.REPOSO || estado === ESTADOS.MULTIMEDIA) &&
            actividades?.principal === principal &&
            Boolean(actividades?.vistas?.includes(objetivo));
        if (sigue)
            return;
        this._boton.abortarAsomo();
        if (this._arrastre)
            this._arrastre.inerte = true;
    }

    /**
     * Deslizar sobre la cápsula: hora ↔ música ↔ temporizador.
     * @param {number} direccion - +1 (de derecha a izquierda) o -1 (de izquierda a derecha).
     */
    _cambiarVista(direccion) {
        const cambio = this._acciones.cambiarVistaCompacta(direccion);
        this._boton.pildora.animarCambio(direccion, cambio);
    }

    // ───────────────────────── Alertas ─────────────────────────

    _mostrarAlerta(alerta) {
        const {vista: vistaAlerta, ancho} = this._alertas[alerta.tipo] ?? this._alertas[TIPOS_ALERTA.NOTIFICACION];

        // Alerta nueva → animación de entrada completa.
        // Misma clave pero otro envío (otro mensaje del mismo chat) → pequeño rebote.
        // Mismo envío (ej. llegó la batería) → solo se actualizan los datos.
        const mismaClave = alerta.clave === this._claveAlertaMostrada;
        const otroEnvio = alerta.orden !== this._ordenAlertaMostrada;
        this._ordenAlertaMostrada = alerta.orden;
        this._claveAlertaMostrada = alerta.clave;

        const yaVisible = this._tarjeta.abierta;

        vistaAlerta.actualizar(alerta.datos, this._vista);
        // Lo que se acaba de soltar vuela hasta la miniatura de "En la bandeja" (o "Enviado al celular").
        const conVuelo = alerta.tipo === TIPOS_ALERTA.BANDEJA && this._iconoArrastre.esperando &&
            [FASES_BANDEJA.GUARDADO, FASES_BANDEJA.ENVIADO].includes(alerta.datos?.fase);
        if (conVuelo)
            vistaAlerta.esperarVuelo();
        this._tarjeta.mostrar(vistaAlerta, ancho);
        if (otroEnvio && mismaClave && yaVisible)
            vistaAlerta.animarActualizacion?.();
        else if (otroEnvio)
            vistaAlerta.animarEntrada();
        if (conVuelo)
            this._iconoArrastre.aterrizar(vistaAlerta.miniatura, () => vistaAlerta.recibirVuelo());
    }
}
