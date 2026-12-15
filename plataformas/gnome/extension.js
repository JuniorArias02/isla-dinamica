// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Isla Dinámica para GNOME Shell 50.x (ESM).
 * Autor: JuniorArias02 · uuid: isla-dinamica@juniorarias02
 *
 * Punto de entrada de la extensión.
 *
 * Es la "raíz de composición": crea las piezas y las conecta entre sí.
 *
 *   Servicios (Bluetooth, MPRIS, notificaciones)  ──datos──▶  ControladorIsla
 *   ControladorIsla  ──vista──▶  IslaUI
 *   IslaUI  ──intenciones del usuario──▶  ControladorIsla / servicios
 *
 * enable()  crea todo y lo conecta. Si algo falla, deshace todo (nunca queda a medias).
 * disable() lo destruye en orden inverso; un paso que falle no impide los siguientes.
 *
 * Todos los cruces entre capas pasan por `protegido()`: cualquier excepción
 * queda en el registro con su contexto (ver modulos/registro.js).
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {
    ESTADOS,
    TIPOS_ALERTA,
    TIEMPO_ALERTA_BLUETOOTH_MS,
    TIEMPO_ALERTA_INDICADOR_MS,
    TIEMPO_ALERTA_ENERGIA_MS,
    TIEMPO_ALERTA_PORTAPAPELES_MS,
    TIEMPO_ALERTA_TERMINAL_MS,
    TIEMPO_ALERTA_DESCANSO_MS,
    TIEMPO_ALERTA_TEMPORIZADOR_MS,
    TIEMPO_ALERTA_MODO_MS,
    TIEMPO_ALERTA_CAPTURA_MS,
    TIEMPO_ALERTA_GRABACION_MS,
    TIEMPO_ALERTA_CRITICA_MS,
    ESTADOS_TEMPORIZADOR,
    FASES_ENFOQUE,
    MENSAJES_EN_ALERTA,
    MODOS_CLIMA,
    BANDEJA,
    DESCARGAS,
    FASES_BANDEJA,
    TIPOS_COPIA,
    MODOS,
} from './modulos/constantes.js';
import {
    iniciarRegistro,
    detenerRegistro,
    registrarInfo,
    registrarAviso,
    registrarDepuracion,
    registrarError,
    protegido,
    intentar,
    rutaRegistro,
} from './modulos/registro.js';
import {ControladorIsla} from './nucleo/estado/controlador.js';
import {ContadorConversaciones, DetectorChatAlFrente} from './nucleo/dominio/conversaciones.js';
import {programador, sonarAlarma} from './modulos/plataforma.js';
import {MonitorBluetooth, EVENTOS_BLUETOOTH} from './modulos/servicios/bluetooth.js';
import {MonitorMultimedia} from './modulos/servicios/mpris.js';
import {cargarIconoDeApp} from './modulos/servicios/iconoApp.js';
import {CapturadorNotificaciones} from './modulos/servicios/notificaciones/capturador.js';
import {MonitorReloj} from './modulos/servicios/reloj.js';
import {ServicioClima} from './modulos/servicios/clima.js';
import {MonitorAirPods} from './modulos/servicios/airpods/monitor.js';
import {CapturadorOsd} from './modulos/servicios/osd.js';
import {MonitorEnergia, EVENTOS_ENERGIA} from './modulos/servicios/energia.js';
import {Temporizador} from './nucleo/dominio/temporizador.js';
import {HistorialPortapapeles} from './nucleo/dominio/portapapeles.js';
import {MonitorPortapapeles} from './modulos/servicios/portapapeles.js';
import {BandejaArchivos} from './nucleo/dominio/bandeja.js';
import {agregarNota, notasValidas, quitarNota} from './nucleo/dominio/notas.js';
import {agregarCuentaRegresiva, quitarCuentaRegresiva} from './nucleo/dominio/cuentaRegresiva.js';
import {SeguidorDescargas} from './nucleo/dominio/descargas.js';
import {MonitorDescargas} from './modulos/servicios/descargas.js';
import {MonitorTelefono} from './modulos/servicios/kdeConnect.js';
import {MonitorUsb} from './modulos/servicios/usb.js';
import {MonitorRed} from './modulos/servicios/red.js';
import {MonitorImpresion} from './modulos/servicios/impresion.js';
import {GuardadorCopiado} from './modulos/servicios/guardarCopiado.js';
import {MonitorMayusculas} from './modulos/servicios/mayusculas.js';
import {MonitorPantallas} from './modulos/servicios/pantallas.js';
import {ServicioDescanso} from './modulos/servicios/descansoVista.js';
import {ServicioApps} from './modulos/servicios/apps.js';
import {DATOS_AVISO_DESCANSO} from './nucleo/dominio/descanso.js';
import {elegirTelefono} from './nucleo/dominio/telefono.js';
import {ReceptorArchivos, describirArchivos} from './modulos/servicios/bandeja.js';
import {MonitorPrivacidad} from './modulos/servicios/privacidad.js';
import {MonitorModos} from './modulos/servicios/modos.js';
import {ServicioControles} from './modulos/servicios/controles.js';
import {MonitoresDdc} from './modulos/servicios/ddc.js';
import {ServicioLetras} from './modulos/servicios/letras.js';
import {LectorSistema} from './modulos/servicios/sistema.js';
import {MonitorCalendario} from './modulos/servicios/calendario.js';
import {guardarEvento, listarCalendarios, mensajeDeError} from './modulos/servicios/escritorCalendario.js';
import {MonitorGrabacion} from './modulos/servicios/grabacion.js';
import {MonitorLlamada} from './modulos/servicios/llamadas/monitorLlamada.js';
import {activarVentanaDeProceso} from './modulos/servicios/ventanas.js';
import {MonitorVentanaActiva} from './modulos/servicios/ventanaActiva.js';
import {ServicioRespuestas} from './modulos/servicios/respuestas.js';
import {IslaUI} from './modulos/ui/isla.js';
import {configurarIconos, liberarIconos} from './modulos/ui/iconos.js';
import {
    configurarAjustes,
    liberarAjustes,
    alCambiarCualquierAjuste,
    dejarDeEscucharAjustes,
    ajuste,
    guardarAjuste,
    AJUSTES,
    lugarDelClima,
} from './modulos/ajustes.js';

export default class ExtensionIslaDinamica extends Extension {
    /** Se ejecuta cuando la extensión se activa (al iniciar sesión o al desbloquear). */
    enable() {
        iniciarRegistro();
        registrarInfo(`Activando extensión (registro de errores en ${rutaRegistro()})`, true);
        try {
            this._crearYConectar();
        } catch (error) {
            // Nunca dejar la isla a medio montar: se deshace todo y GNOME marca el error.
            registrarError('activación (enable)', error);
            this.disable();
            throw error;
        }
    }

    /**
     * Se ejecuta al desactivar la extensión o al bloquear la pantalla.
     * Libera todo en orden inverso a su creación.
     */
    disable() {
        registrarInfo('Desactivando extensión y liberando memoria...', true);

        intentar('desactivar llamadas', () => this._llamada?.destruir());
        this._llamada = null;

        intentar('desactivar grabación', () => this._grabacion?.destruir());
        this._grabacion = null;

        intentar('desactivar calendario', () => this._calendario?.destruir());
        this._calendario = null;

        intentar('desactivar clima', () => this._clima?.destruir());
        this._clima = null;

        intentar('quitar el No molestar del modo enfoque', () => this._sincronizarNoMolestarEnfoque(null));
        this._resumenTemporizador = null;

        intentar('desactivar controles', () => this._controles?.destruir());
        this._controles = null;
        intentar('desactivar el brillo de los monitores', () => this._monitoresDdc?.destruir());
        this._monitoresDdc = null;

        intentar('desactivar modos', () => this._modos?.destruir());
        this._modos = null;

        intentar('desactivar privacidad', () => this._privacidad?.destruir());
        this._privacidad = null;

        intentar('desactivar portapapeles', () => this._portapapeles?.destruir());
        this._portapapeles = null;
        intentar('borrar el historial del portapapeles', () => this._historialPortapapeles?.destruir());
        this._historialPortapapeles = null;

        intentar('dejar de mirar las descargas', () => this._detenerDescargas());
        intentar('dejar de mirar el celular', () => this._detenerTelefono());
        for (const {campo} of this._opcionales ?? [])
            intentar(`apagar ${campo}`, () => this._apagarOpcional(campo));
        this._opcionales = null;
        intentar('borrar lo copiado a la bandeja', () => this._guardadorCopiado?.destruir());
        this._apps = null;
        this._guardadorCopiado = null;
        intentar('desactivar el receptor de archivos', () => this._detenerReceptor());
        intentar('vaciar la bandeja', () => this._bandeja?.destruir());
        this._bandeja = null;

        intentar('desactivar temporizador', () => this._temporizador?.destruir());
        this._temporizador = null;

        intentar('desactivar energía', () => this._energia?.destruir());
        this._energia = null;

        intentar('desactivar volumen/brillo', () => this._osd?.destruir());
        this._osd = null;

        intentar('desactivar reloj', () => this._reloj?.destruir());
        this._reloj = null;

        intentar('desactivar respuestas', () => this._respuestas?.destruir());
        this._respuestas = null;

        intentar('desactivar ventana activa', () => this._ventanaActiva?.destruir());
        this._ventanaActiva = null;
        this._chatAlFrente = null;

        intentar('desactivar notificaciones', () => this._notificaciones?.destruir());
        this._notificaciones = null;
        this._conversaciones?.olvidarTodo();

        intentar('desactivar airpods', () => {
            // Retirar el perfil de BlueZ es asíncrono; sus fallos también quedan registrados.
            this._airpods?.destruir().catch(error => registrarError('desactivar airpods', error));
        });
        this._airpods = null;

        intentar('desactivar bluetooth', () => this._bluetooth?.destruir());
        this._bluetooth = null;

        intentar('desactivar monitor del sistema', () => this._sistema?.destruir());
        this._sistema = null;

        intentar('desactivar letras', () => this._letras?.destruir());
        this._letras = null;

        intentar('desactivar multimedia', () => this._multimedia?.destruir());
        this._multimedia = null;

        intentar('desactivar controlador', () => this._controlador?.destruir());
        this._controlador = null;

        intentar('desactivar interfaz', () => this._isla?.destruir());
        this._isla = null;

        intentar('liberar iconos', () => liberarIconos());
        intentar('liberar ajustes', () => {
            dejarDeEscucharAjustes(this);
            liberarAjustes();
        });
        detenerRegistro();
    }

    // ───────────────────────── Construcción ─────────────────────────

    _crearYConectar() {
        configurarIconos(this.path);
        // Opciones del usuario (ventana de ajustes). Se leen en el momento de usarlas.
        configurarAjustes(this.getSettings());

        // Capa 1: interfaz. Cada acción del usuario queda protegida y registrada si falla.
        this._isla = new IslaUI({
            abrirTarjeta: protegido('acción: abrir tarjeta', () => {
                this._controlador?.establecerExpandido(true);
                // Tras suspender el PC, el clima puede ser de hace horas.
                this._clima?.refrescarSiViejo();
            }),
            cerrarTarjeta: protegido('acción: cerrar tarjeta', () => this._controlador?.establecerExpandido(false)),
            descartarAlerta: protegido('acción: descartar alerta', clave => this._controlador?.descartarAlerta(clave)),
            mantenerAlerta: protegido('acción: mantener alerta', mantener => this._controlador?.mantenerAlerta(mantener)),
            abrirCalendario: protegido('acción: abrir calendario', () => {
                this._controlador?.establecerExpandido(false);
                this._isla?.abrirCalendarioGnome();
            }),
            capturas: {
                abrirCaptura: protegido('capturas: abrir la herramienta', () => this._grabacion?.abrirCaptura()),
                abrirGrabacion: protegido('capturas: grabar la pantalla', () => this._grabacion?.abrirGrabacion()),
                detenerGrabacion: protegido('capturas: detener la grabación', () => {
                    this._grabacion?.detener();
                    this._controlador?.establecerExpandido(false);
                }),
            },
            llamada: {
                mostrar: protegido('llamada: ir a la llamada', () => {
                    this._controlador?.establecerExpandido(false);
                    this._llamada?.mostrar();
                }),
                alternarSilencio: protegido('llamada: silenciar micrófono', () => this._llamada?.alternarSilencio()),
            },
            clima: {
                elegirCiudad: protegido('clima: elegir ciudad', () => {
                    this._controlador?.establecerExpandido(false);
                    this.openPreferences();
                }),
                actualizar: protegido('clima: reintentar', () => this._clima?.actualizar()),
            },
            calendario: {
                abrir: protegido('calendario: abrir la app', () => this._abrirAppCalendario()),
                actualizar: protegido('calendario: pedir el mes actual', () => this._calendario?.pedirMesActual()),
                nuevoEvento: protegido('calendario: nuevo evento', dia => this._abrirNuevoEvento(dia)),
                quitarCuentaRegresiva: protegido('calendario: quitar la cuenta regresiva', linea => guardarAjuste(
                    AJUSTES.CUENTAS_REGRESIVAS, quitarCuentaRegresiva(ajuste(AJUSTES.CUENTAS_REGRESIVAS), linea, new Date()))),
            },
            multimedia: {
                alternar: protegido('multimedia: reproducir/pausa', () => this._multimedia?.activo?.alternarReproduccion()),
                siguiente: protegido('multimedia: siguiente', () => this._multimedia?.activo?.siguiente()),
                anterior: protegido('multimedia: anterior', () => this._multimedia?.activo?.anterior()),
                mostrarReproductor: protegido('multimedia: mostrar reproductor', () => {
                    this._controlador?.establecerExpandido(false);
                    this._mostrarReproductor(this._multimedia?.activo)
                        .catch(error => registrarError('multimedia: mostrar reproductor', error));
                }),
                obtenerPosicion: () => this._multimedia?.activo?.obtenerPosicion() ?? Promise.resolve(null),
                irAPosicion: protegido('multimedia: ir a posición', posicionUs => this._multimedia?.activo?.irAPosicion(posicionUs)),
                elegirFuente: protegido('multimedia: elegir reproductor', nombreBus => this._multimedia?.elegirFuente(nombreBus)),
                // Solo con el ajuste encendido; si no, nada sale a internet.
                obtenerLetras: pista => (ajuste(AJUSTES.LETRAS_CANCIONES) && this._letras
                    ? this._letras.obtener(pista) : Promise.resolve(null)),
            },
            // Audio de un chat (nota de voz): mismas acciones, sobre su propio reproductor. Sin anterior ni siguiente.
            audio: {
                alternar: protegido('audio: reproducir/pausa', () => this._multimedia?.activoAudio?.alternarReproduccion()),
                siguiente: () => {},
                anterior: () => {},
                mostrarReproductor: protegido('audio: ir al chat', () => {
                    this._controlador?.establecerExpandido(false);
                    this._mostrarReproductor(this._multimedia?.activoAudio)
                        .catch(error => registrarError('audio: ir al chat', error));
                }),
                obtenerPosicion: () => this._multimedia?.activoAudio?.obtenerPosicion() ?? Promise.resolve(null),
                irAPosicion: protegido('audio: ir a posición', posicionUs => this._multimedia?.activoAudio?.irAPosicion(posicionUs)),
                elegirFuente: () => {},
                obtenerLetras: () => Promise.resolve(null),
            },
            mostrarLlamadaEntrante: protegido('llamada: volver a mostrar la que suena',
                () => this._controlador?.mostrarLlamadaEntrante()),
            // Monitor del sistema: la página pide cada lectura mientras se ve.
            sistema: {
                leer: () => this._sistema?.leer() ?? Promise.reject(new Error('extensión desactivada')),
                reiniciar: protegido('sistema: reiniciar', () => this._sistema?.reiniciar()),
            },
            // Centro de control (página Controles).
            controles: {
                alternarWifi: protegido('controles: Wi-Fi', () => this._controles?.alternarWifi()),
                alternarBluetooth: protegido('controles: Bluetooth', () => this._controles?.alternarBluetooth()),
                establecerAvion: protegido('controles: modo avión', activo => this._modos?.establecerAvion(activo)),
                establecerNoMolestar: protegido('controles: No molestar', activo => this._modos?.establecerNoMolestar(activo)),
                establecerVolumen: protegido('controles: volumen', fraccion => this._controles?.establecerVolumen(fraccion)),
                alternarSilencio: protegido('controles: silenciar', () => this._controles?.alternarSilencio()),
                establecerBrillo: protegido('controles: brillo', (id, fraccion) => this._controles?.establecerBrillo(id, fraccion)),
                refrescarBrillo: protegido('controles: leer el brillo de los monitores', () => {
                    this._controles?.refrescarMonitores().catch(error => registrarError('controles: brillo de los monitores', error));
                }),
                siguienteTeclado: protegido('controles: teclado', () => this._controles?.siguienteTeclado()),
                bloquear: protegido('controles: bloquear', () => {
                    this._controlador?.establecerExpandido(false);
                    this._controles?.bloquear();
                }),
                suspender: protegido('controles: suspender', () => {
                    this._controlador?.establecerExpandido(false);
                    this._controles?.suspender();
                }),
                reiniciar: protegido('controles: reiniciar', () => {
                    this._controlador?.establecerExpandido(false);
                    this._controles?.reiniciar();
                }),
                apagar: protegido('controles: apagar', () => {
                    this._controlador?.establecerExpandido(false);
                    this._controles?.apagar();
                }),
                abrirConfiguracion: protegido('controles: abrir Configuración', () => {
                    this._controlador?.establecerExpandido(false);
                    this._controles?.abrirConfiguracion();
                }),
                // Listas de redes y de dispositivos Bluetooth (solo mientras se ven).
                vigilarRedes: protegido('controles: ver las redes', alCambiar => this._controles?.vigilarRedes(alCambiar)),
                vigilarApps: protegido('controles: ver las apps que suenan', alCambiar => this._controles?.vigilarApps(alCambiar)),
                dejarDeVigilarApps: protegido('controles: cerrar las apps', () => this._controles?.dejarDeVigilarApps()),
                establecerVolumenApp: protegido('controles: volumen de una app',
                    (id, fraccion) => this._controles?.establecerVolumenApp(id, fraccion)),
                alternarSilencioApp: protegido('controles: silenciar una app', id => this._controles?.alternarSilencioApp(id)),
                dejarDeVigilarRedes: protegido('controles: cerrar las redes', () => this._controles?.dejarDeVigilarRedes()),
                conectarRed: protegido('controles: conectar a una red', nombre => this._controles?.conectarRed(nombre)),
                vigilarDispositivos: protegido('controles: ver el Bluetooth',
                    alCambiar => this._controles?.vigilarDispositivos(alCambiar)),
                dejarDeVigilarDispositivos: protegido('controles: cerrar el Bluetooth',
                    () => this._controles?.dejarDeVigilarDispositivos()),
                alternarDispositivo: ruta => this._controles?.alternarDispositivo(ruta) ?? Promise.resolve(false),
                abrirAjustesWifi: protegido('controles: ajustes de Wi-Fi', () => {
                    this._controlador?.establecerExpandido(false);
                    this._controles?.abrirAjustesWifi();
                }),
                abrirAjustesBluetooth: protegido('controles: ajustes de Bluetooth', () => {
                    this._controlador?.establecerExpandido(false);
                    this._controles?.abrirAjustesBluetooth();
                }),
                abrirAjustesSonido: protegido('controles: ajustes de sonido', () => {
                    this._controlador?.establecerExpandido(false);
                    this._controles?.abrirAjustesSonido();
                }),
            },
            establecerModoRuido: protegido('airpods: cambiar modo de ruido',
                (ruta, modo) => this._airpods?.establecerModoRuido(ruta, modo)),
            // Menú del clic derecho en la cápsula.
            establecerNoMolestar: protegido('menú: No molestar', activo => this._modos?.establecerNoMolestar(activo)),
            abrirAjustes: protegido('menú: abrir ajustes', () => this.openPreferences()),
            abrirRegistro: protegido('menú: abrir registro de errores', () => this._abrirRegistro()),
            // Historial del portapapeles: tocar una copia la vuelve a poner para pegarla.
            portapapeles: {
                copiar: protegido('portapapeles: volver a copiar', id => {
                    const entrada = this._historialPortapapeles?.usar(id);
                    if (!entrada)
                        return;
                    this._portapapeles?.escribir(entrada);
                    this._controlador?.establecerExpandido(false);
                    this._alCopiar({tipo: entrada.tipo, aplicacion: null});
                }),
                quitar: protegido('portapapeles: borrar una', id => this._historialPortapapeles?.quitar(id)),
                limpiar: protegido('portapapeles: borrar todo', () => this._historialPortapapeles?.limpiar()),
            },
            // Bandeja de archivos: tocar un grupo lo copia para pegarlo con Ctrl+V.
            bandeja: {
                copiar: protegido('bandeja: copiar', id => this._copiarDeBandeja(id)),
                mostrarEnCarpeta: protegido('bandeja: mostrar en la carpeta', id => {
                    const entrada = this._bandeja?.obtener(id);
                    if (!entrada)
                        return;
                    this._receptor?.mostrarEnCarpeta(entrada.archivos.map(archivo => archivo.ruta));
                    this._controlador?.establecerExpandido(false);
                }),
                // El puntero pasa por una fila: se puede arrastrar hacia otra app.
                ofrecer: protegido('bandeja: ofrecer una fila', (id, zona) => {
                    const entrada = this._bandeja?.obtener(id);
                    if (!entrada)
                        return;
                    this._filaOfrecida = id;
                    this._receptor?.ofrecer(entrada.archivos.map(archivo => archivo.ruta), entrada.archivos[0]?.icono ?? null, zona);
                }),
                retirar: protegido('bandeja: retirar la fila', () => this._receptor?.retirar()),
                quitar: protegido('bandeja: quitar', id => this._bandeja?.quitar(id)),
                limpiar: protegido('bandeja: borrar todo', () => this._bandeja?.limpiar()),
                guardarCopiado: protegido('bandeja: guardar lo copiado', () => this._guardarCopiadoEnBandeja()),
                enviarAlCelular: protegido('bandeja: enviar al celular', id => {
                    const entrada = this._bandeja?.obtener(id);
                    if (!entrada)
                        return;
                    this._controlador?.establecerExpandido(false);
                    this._enviarAlCelular(entrada.archivos);
                }),
            },
            // La página Apps: las más usadas; abrir una cierra la isla.
            apps: {
                leer: () => this._apps?.leer() ?? [],
                abrir: protegido('apps: abrir', id => {
                    this._apps?.abrir(id);
                    this._controlador?.establecerExpandido(false);
                }),
            },
            // "Pantalla conectada": extender o duplicar.
            pantallas: {
                cambiarModo: protegido('pantallas: cambiar el modo', modo => this._pantallas?.cambiarModo(modo)),
            },
            // La memoria USB del aviso: abrirla o expulsarla.
            usb: {
                abrir: protegido('usb: abrir', id => this._usb?.abrir(id)),
                expulsar: protegido('usb: expulsar', id => this._usb?.expulsar(id)),
            },
            // El celular (KDE Connect): hacerlo sonar, su música y responder sus SMS.
            telefono: {
                hacerSonar: protegido('celular: hacer sonar', id => this._monitorTelefono?.hacerSonar(id)),
                controlarMusica: protegido('celular: música', (id, accion) => this._monitorTelefono?.controlarMusica(id, accion)),
                responder: protegido('celular: responder SMS', (id, conversacion, texto) => this._responderSms(id, conversacion, texto)),
            },
            // Notas rápidas: se guardan en los ajustes (en el equipo).
            notas: {
                agregar: protegido('notas: guardar', texto => {
                    const notas = agregarNota(ajuste(AJUSTES.NOTAS), texto);
                    if (notas)
                        guardarAjuste(AJUSTES.NOTAS, notas);
                }),
                quitar: protegido('notas: borrar', texto => guardarAjuste(AJUSTES.NOTAS, quitarNota(ajuste(AJUSTES.NOTAS), texto))),
                copiar: protegido('notas: copiar', texto => {
                    this._portapapeles?.escribir({tipo: TIPOS_COPIA.TEXTO, texto});
                    this._controlador?.establecerExpandido(false);
                    this._alCopiar({tipo: TIPOS_COPIA.TEXTO, aplicacion: null});
                }),
            },
            notificaciones: {
                activar: protegido('notificaciones: abrir', id => {
                    this._buscarNotificacion(id)?.activar();
                    this._controlador?.quitarNotificacion(id);
                    this._controlador?.establecerExpandido(false);
                }),
                descartar: protegido('notificaciones: descartar', id => {
                    this._buscarNotificacion(id)?.descartar();
                    this._controlador?.quitarNotificacion(id);
                }),
                responder: protegido('notificaciones: responder', datos => this._abrirRespuesta(datos)),
                limpiar: protegido('notificaciones: borrar todas', () => {
                    for (const notificacion of [...(this._controlador?.notificacionesRecientes ?? [])])
                        notificacion.descartar();
                    this._controlador?.limpiarNotificaciones();
                }),
            },
            establecerActividadPreferida: protegido('acción: elegir actividad de la cápsula',
                actividad => this._controlador?.establecerActividadPreferida(actividad)),
            cambiarVistaCompacta: protegido('acción: cambiar vista de la cápsula',
                direccion => this._controlador?.cambiarVistaCompacta(direccion) ?? false, false),
            vistaVecina: protegido('acción: vista de al lado de la cápsula',
                direccion => this._controlador?.vistaVecina(direccion) ?? null, null),
            temporizador: {
                iniciar: protegido('temporizador: iniciar', ms => {
                    this._temporizador?.iniciar(ms);
                    // Las ruedas recordarán esta duración la próxima vez.
                    guardarAjuste(AJUSTES.ULTIMA_DURACION_TEMPORIZADOR_S, Math.round(ms / 1000));
                }),
                iniciarEnfoque: protegido('temporizador: modo enfoque', () => this._temporizador?.iniciarEnfoque()),
                sumar: protegido('temporizador: sumar', ms => this._temporizador?.sumar(ms)),
                pausar: protegido('temporizador: pausar', () => this._temporizador?.pausar()),
                reanudar: protegido('temporizador: reanudar', () => this._temporizador?.reanudar()),
                cancelar: protegido('temporizador: cancelar', () => this._temporizador?.cancelar()),
            },
        }, {rutaExtension: this.path});

        // Capa 2: controlador (máquina de estados).
        this._controlador = new ControladorIsla(this._isla, {programador});

        // Capa 3: servicios.
        this._multimedia = new MonitorMultimedia(
            protegido('multimedia → controlador', pista => this._controlador?.actualizarPista(pista)),
            protegido('audio → controlador', audio => this._controlador?.actualizarAudio(audio)),
            {cargarIcono: cargarIconoDeApp});
        this._letras = new ServicioLetras();
        this._sistema = new LectorSistema();
        this._bluetooth = new MonitorBluetooth(
            protegido('bluetooth → controlador', (tipo, dispositivo) => this._alEventoBluetooth(tipo, dispositivo)));
        /** Mensajes recientes de cada chat ("3 mensajes nuevos"). */
        this._conversaciones = new ContadorConversaciones();
        this._notificaciones = new CapturadorNotificaciones({
            alRecibir: protegido('notificación → controlador', (_id, datos) => this._alRecibirNotificacion(datos)),
            // Cerrada desde GNOME o por la app: sale de la lista de recientes. Si era una
            // llamada sonando, dejó de sonar (se contestó, se rechazó o colgó quien llamaba).
            alCerrar: protegido('notificación cerrada', id => {
                this._controlador?.quitarNotificacion(id);
                this._controlador?.quitarLlamadaEntrante(`llamada-${id}`);
            }),
        });
        /** Al abrir una app de chat, sus mensajes salen de la isla (ya se vieron allí). */
        this._chatAlFrente = new DetectorChatAlFrente();
        this._ventanaActiva = new MonitorVentanaActiva(
            protegido('ventana activa → notificaciones', ventana => this._alCambiarVentanaActiva(ventana)));
        /** Responder un chat desde la isla (con el complemento del navegador). */
        this._respuestas = new ServicioRespuestas(
            protegido('respuestas → controlador', listas => this._controlador?.establecerRespuestasListas(listas)));
        this._reloj = new MonitorReloj(
            protegido('reloj → controlador', reloj => this._controlador?.actualizarReloj(reloj)));
        this._airpods = new MonitorAirPods(
            protegido('airpods → controlador', (ruta, estado) => this._alCambiarAirPods(ruta, estado)));
        this._osd = new CapturadorOsd(
            protegido('volumen/brillo → controlador', datos => this._alCambiarIndicador(datos)));
        this._energia = new MonitorEnergia(
            protegido('energía → controlador', (evento, datos) => this._alCambiarEnergia(evento, datos)),
            protegido('batería → controles', bateria => this._controlador?.actualizarControles({bateria})));
        this._temporizador = new Temporizador(
            protegido('temporizador → controlador', resumen => this._alCambiarTemporizador(resumen)),
            {programador, sonar: sonarAlarma});
        // Lo copiado solo se guarda en memoria, y solo con el ajuste encendido.
        this._historialPortapapeles = new HistorialPortapapeles({
            programador,
            alCambiar: protegido('historial del portapapeles → controlador',
                entradas => this._controlador?.actualizarPortapapeles(entradas)),
        });
        this._portapapeles = new MonitorPortapapeles(
            protegido('portapapeles → controlador', datos => this._alCopiar(datos)), {
                activo: () => Boolean(ajuste(AJUSTES.HISTORIAL_PORTAPAPELES)),
                alLeer: protegido('portapapeles → historial', copia => this._historialPortapapeles?.agregar(copia)),
            });
        // Bandeja de archivos: solo dónde está cada archivo, en memoria.
        this._bandeja = new BandejaArchivos({
            programador,
            alCambiar: protegido('bandeja → controlador', entradas => {
                this._controlador?.actualizarBandeja(entradas);
                // Lo que la isla guardó de lo copiado se borra cuando sale de la bandeja.
                this._guardadorCopiado?.olvidarSalvo(new Set(entradas.flatMap(entrada => entrada.archivos.map(archivo => archivo.ruta))));
            }),
        });
        this._guardadorCopiado = new GuardadorCopiado();
        this._apps = new ServicioApps();
        // Avisos del equipo que se encienden y apagan con su ajuste.
        this._opcionales = [
            {
                ajuste: AJUSTES.AVISAR_USB, campo: '_usb', crear: () => new MonitorUsb({
                    alAvisar: protegido('usb → controlador', evento => this._controlador?.avisarUsb(evento)),
                    alQuitar: protegido('usb: memoria quitada', id => this._controlador?.descartarAlerta(`usb-${id}`)),
                }),
            },
            {
                ajuste: AJUSTES.AVISAR_RED, campo: '_red',
                crear: () => new MonitorRed(protegido('red → controlador', estado => this._controlador?.actualizarRed(estado))),
            },
            {
                ajuste: AJUSTES.AVISAR_MAYUSCULAS, campo: '_mayusculas',
                crear: () => new MonitorMayusculas(protegido('mayúsculas → controlador',
                    activas => this._avisarModo(MODOS.MAYUSCULAS, activas))),
            },
            {
                ajuste: AJUSTES.AVISAR_PANTALLAS, campo: '_pantallas',
                crear: () => new MonitorPantallas(protegido('pantallas → controlador',
                    estado => this._controlador?.actualizarPantallas(estado))),
            },
            {
                ajuste: AJUSTES.DESCANSO_VISTA, campo: '_descanso',
                crear: () => new ServicioDescanso({
                    programador,
                    alAvisar: protegido('descanso → controlador', () => this._controlador?.agregarAlerta({
                        tipo: TIPOS_ALERTA.DESCANSO, clave: 'descanso', duracionMs: TIEMPO_ALERTA_DESCANSO_MS,
                        sinCola: true, datos: DATOS_AVISO_DESCANSO,
                    })),
                }),
            },
            {
                ajuste: AJUSTES.AVISAR_IMPRESION, campo: '_impresion',
                crear: () => new MonitorImpresion(protegido('impresora → controlador',
                    trabajo => this._controlador?.actualizarImpresion(trabajo))),
            },
        ];
        this._privacidad = new MonitorPrivacidad(
            protegido('privacidad → controlador', estado => this._controlador?.actualizarPrivacidad(estado)));
        this._grabacion = new MonitorGrabacion(
            protegido('grabación → controlador', estado => this._alCambiarGrabacion(estado)));
        this._llamada = new MonitorLlamada(
            protegido('llamada → controlador', estado => this._alCambiarLlamada(estado)));
        this._calendario = new MonitorCalendario(
            protegido('calendario → controlador', datos => this._controlador?.actualizarCalendario(datos)));
        this._clima = new ServicioClima(
            protegido('clima → controlador', estado => this._alCambiarClima(estado)));
        this._modos = new MonitorModos(
            protegido('modos → controlador', (modo, activo, estado) => this._alCambiarModo(modo, activo, estado)));
        /** Brillo de los monitores externos por DDC/CI (con ddcutil, si está instalado). */
        this._monitoresDdc = new MonitoresDdc();
        this._controles = new ServicioControles(
            protegido('controles → controlador', parte => this._controlador?.actualizarControles(parte)),
            {monitoresDdc: this._monitoresDdc});

        // Primero lo que puede fallar por API de GNOME, luego los servicios.
        this._isla.montar(this.uuid);
        this._controlador.actualizarPista(null);
        this._controlador.establecerCaducidadNotificaciones(ajuste(AJUSTES.CADUCIDAD_NOTIFICACIONES_MIN));
        this._notificaciones.iniciar();
        intentar('iniciar ventana activa', () => this._ventanaActiva.iniciar());
        intentar('iniciar respuestas', () => this._respuestas.iniciar());
        this._reloj.iniciar();
        this._osd.iniciar();
        this._portapapeles.iniciar();
        intentar('iniciar la bandeja de archivos', () => this._iniciarReceptor());
        intentar('leer las notas rápidas', () => this._informarNotas());
        intentar('mirar las descargas', () => this._iniciarDescargas());
        intentar('mirar el celular', () => this._iniciarTelefono());
        intentar('limpiar lo copiado a la bandeja de antes', () => this._guardadorCopiado.iniciar());
        for (const {campo} of this._opcionales)
            intentar(`encender ${campo}`, () => this._sincronizarOpcional(campo));
        this._privacidad.iniciar();
        this._calendario.iniciar();
        intentar('iniciar clima', () => {
            this._clima.iniciar();
            this._configurarClima();
        });
        this._grabacion.iniciar();
        intentar('iniciar llamadas', () => this._llamada.iniciar());
        this._modos.iniciar()
            .then(() => this._controlador?.actualizarModos(this._modos.estado))
            .catch(error => registrarError('iniciar modos (No molestar, modo avión)', error));
        this._energia.iniciar().catch(error => registrarError('iniciar energía (UPower)', error));
        this._controles.iniciar().catch(error => registrarError('iniciar controles', error));

        this._multimedia.iniciar().catch(error => registrarError('iniciar multimedia', error));
        // AirPods necesita a Bluetooth (para saber qué audífonos ya están conectados).
        const airpodsListo = this._airpods.iniciar()
            .catch(error => registrarError('iniciar airpods (perfil AAP)', error));
        this._bluetooth.iniciar()
            .then(() => this._refrescarDispositivos())
            .then(() => airpodsListo)
            .then(() => this._bluetooth?.dispositivosConectados.forEach(d => this._airpods?.vincular(d)))
            .catch(error => registrarError('iniciar bluetooth', error));

        // Cualquier cambio en la ventana de ajustes se ve al instante (sin cerrar sesión).
        alCambiarCualquierAjuste(protegido('ajustes: cambio', clave => {
            // La ciudad y las notas son datos personales: no van al registro.
            let valor = ajuste(clave);
            if (clave === AJUSTES.CLIMA_LUGAR)
                valor = '(ciudad elegida)';
            else if (clave === AJUSTES.NOTAS)
                valor = `(${Array.isArray(valor) ? valor.length : 0} notas)`;
            registrarInfo(`Ajuste cambiado: ${clave} = ${valor}`);
            if ([AJUSTES.CLIMA_MODO, AJUSTES.CLIMA_LUGAR, AJUSTES.CLIMA_UNIDAD].includes(clave))
                this._configurarClima();
            if (clave === AJUSTES.LETRAS_CANCIONES && !ajuste(clave))
                this._letras?.olvidar();
            // Apagar el historial borra todo lo guardado.
            if (clave === AJUSTES.HISTORIAL_PORTAPAPELES && !ajuste(clave))
                this._historialPortapapeles?.limpiar();
            // Apagar la bandeja cierra su receptor y la vacía.
            if (clave === AJUSTES.BANDEJA_ARCHIVOS) {
                if (ajuste(clave)) {
                    this._iniciarReceptor();
                } else {
                    this._detenerReceptor();
                    this._bandeja?.limpiar();
                }
            }
            if (clave === AJUSTES.CADUCIDAD_NOTIFICACIONES_MIN)
                this._controlador?.establecerCaducidadNotificaciones(ajuste(clave));
            if (clave === AJUSTES.NOTAS || clave === AJUSTES.NOTAS_RAPIDAS)
                this._informarNotas();
            if (clave === AJUSTES.DESCARGAS) {
                if (ajuste(clave))
                    this._iniciarDescargas();
                else
                    this._detenerDescargas();
            }
            if (clave === AJUSTES.CELULAR) {
                if (ajuste(clave))
                    this._iniciarTelefono();
                else
                    this._detenerTelefono();
            }
            const opcional = this._opcionales?.find(servicio => servicio.ajuste === clave);
            if (opcional)
                this._sincronizarOpcional(opcional.campo);
            this._controlador?.refrescar();
        }), this);

        registrarInfo('Extensión activa.', true);
    }

    // ───────────────────────── Eventos de los servicios ─────────────────────────

    /**
     * Cambió la ventana con el foco. Si acaba de pasar al frente una app de chat, sus
     * mensajes salen de la lista y de la alerta.
     * @param {{titulo: string, idApp: string}} ventana
     */
    _alCambiarVentanaActiva(ventana) {
        const idApp = this._chatAlFrente?.alCambiarVentana(ventana);
        if (!idApp)
            return;
        const quitadas = this._controlador?.quitarNotificacionesDeApp(idApp) ?? [];
        for (const clave of new Set(quitadas.map(notificacion => notificacion.claveConversacion))) {
            this._conversaciones?.olvidar(clave);
            this._controlador?.descartarAlerta(`chat-${clave}`);
        }
    }

    /** Lee los ajustes del clima y le dice al servicio qué pedir. */
    _configurarClima() {
        const modo = ajuste(AJUSTES.CLIMA_MODO);
        const activo = modo === MODOS_CLIMA.ABIERTA || modo === MODOS_CLIMA.REPOSO;
        this._clima?.configurar({activo, lugar: lugarDelClima(), unidad: ajuste(AJUSTES.CLIMA_UNIDAD)});
        if (!activo)
            this._controlador?.actualizarClima(null);
    }

    /** @param {object} estado - Del ServicioClima. */
    _alCambiarClima(estado) {
        const modo = ajuste(AJUSTES.CLIMA_MODO);
        if (modo !== MODOS_CLIMA.ABIERTA && modo !== MODOS_CLIMA.REPOSO)
            return;
        this._controlador?.actualizarClima({
            ...estado,
            enReposo: modo === MODOS_CLIMA.REPOSO,
            avisarLluvia: Boolean(ajuste(AJUSTES.AVISAR_LLUVIA)),
        });
    }

    /**
     * @param {string} tipo - Uno de EVENTOS_BLUETOOTH.
     * @param {object} dispositivo - {ruta, nombre, icono, bateria}
     */
    _alEventoBluetooth(tipo, dispositivo) {
        // Unos AirPods recién conectados: se abre su canal para leer batería y estuche.
        if (tipo === EVENTOS_BLUETOOTH.CONECTADO)
            this._airpods?.vincular(dispositivo);
        else if (tipo === EVENTOS_BLUETOOTH.DESCONECTADO)
            this._airpods?.desvincular(dispositivo.ruta);

        this._refrescarDispositivos();

        const clave = `bluetooth-${dispositivo.ruta}`;

        if (tipo === EVENTOS_BLUETOOTH.BATERIA) {
            // La batería suele llegar un instante después de conectar: se actualiza la alerta si sigue visible.
            this._controlador?.actualizarAlerta(clave, {bateria: dispositivo.bateria});
            return;
        }

        const conectado = tipo === EVENTOS_BLUETOOTH.CONECTADO;
        this._controlador?.agregarAlerta({
            tipo: TIPOS_ALERTA.BLUETOOTH,
            clave,
            duracionMs: TIEMPO_ALERTA_BLUETOOTH_MS,
            datos: {
                titulo: dispositivo.nombre,
                detalle: conectado ? 'Conectados' : 'Desconectados',
                bateria: dispositivo.bateria,
                airpods: this._airpods?.estado(dispositivo.ruta) ?? null,
                modelo: dispositivo.modelo ?? null,
                conectado,
            },
        });
    }

    /**
     * Llegaron datos de unos AirPods (batería por pieza, estuche, modo de ruido...).
     * @param {string} ruta
     * @param {object|null} estado
     */
    _alCambiarAirPods(ruta, estado) {
        this._refrescarDispositivos();
        // Si la alerta de conexión sigue a la vista, se completa con los tres anillos.
        this._controlador?.actualizarAlerta(`bluetooth-${ruta}`, {airpods: estado});
    }

    /**
     * Llega una notificación: se guarda en recientes y se muestra como alerta.
     * Los mensajes del mismo chat se agrupan en una sola alerta ("3 mensajes nuevos").
     * @param {object} datos - Datos del capturador.
     */
    _alRecibirNotificacion(datos) {
        // Avisos de la herramienta de captura de GNOME: tienen sus propias alertas.
        if (datos.deCapturas && ajuste(AJUSTES.AVISAR_CAPTURAS)) {
            this._alAvisarCaptura(datos);
            return;
        }

        // Una llamada sonando: alerta propia, con sus botones. No entra en las recientes.
        if (datos.llamada && ajuste(AJUSTES.AVISAR_LLAMADAS)) {
            this._alSonarLlamada(datos);
            return;
        }

        // GNOME avisa de la memoria USB o de la impresora: la isla ya lo dice a su manera.
        if ((datos.avisoRepetido === 'usb' && this._usb) || (datos.avisoRepetido === 'impresion' && this._impresion))
            return;

        this._controlador?.registrarNotificacion(datos);

        // La terminal terminó un comando: "Terminó", con su propio aviso.
        if (datos.terminal && ajuste(AJUSTES.AVISAR_TERMINAL)) {
            this._controlador?.agregarAlerta({tipo: TIPOS_ALERTA.TERMINAL, clave: datos.id, duracionMs: TIEMPO_ALERTA_TERMINAL_MS, datos});
            return;
        }

        const esChat = datos.aplicacion.esChat;
        const {cantidad, mensajes} = esChat
            ? this._conversaciones.contar(datos.claveConversacion, datos.detalle)
            : {cantidad: 1, mensajes: [datos.detalle]};
        this._controlador?.agregarAlerta({
            tipo: TIPOS_ALERTA.NOTIFICACION,
            // Misma clave = la alerta del chat se actualiza en lugar de crear otra.
            clave: esChat ? `chat-${datos.claveConversacion}` : datos.id,
            // Las críticas (batería agotándose...) se quedan más tiempo.
            duracionMs: datos.critica
                ? Math.max(TIEMPO_ALERTA_CRITICA_MS, ajuste(AJUSTES.DURACION_NOTIFICACIONES_MS))
                : ajuste(AJUSTES.DURACION_NOTIFICACIONES_MS),
            datos: {...datos, cantidad, mensajes},
        });
    }

    /**
     * Suena una llamada (WhatsApp, Meet, Telegram...). Se ve mientras el aviso exista (al
     * contestar o colgar, la app lo quita y alCerrar la quita): en la alerta o, si se
     * oculta, en el círculo.
     * El monitor de llamadas lo recuerda: si enseguida el navegador usa el micrófono,
     * es esta llamada.
     * @param {object} datos - Datos del capturador (con `llamada`).
     */
    _alSonarLlamada(datos) {
        const {id, nombre} = datos.aplicacion;
        if (datos.llamada.delCelular) {
            // Suena en el celular: el micrófono del PC no tiene que ver. Si el aviso no trae el
            // botón de silenciar, se le pide a KDE Connect directamente.
            const telefono = this._telefono;
            if (!datos.llamada.silenciar && telefono && this._monitorTelefono)
                datos.llamada.silenciar = () => this._monitorTelefono?.silenciarLlamada(telefono.id);
        } else {
            this._llamada?.registrarLlamadaEntrante({id: id ?? nombre ?? 'llamada', nombre: nombre || 'Llamada'});
        }
        // Si su alerta se oculta mientras suena, la llamada queda en el círculo.
        this._controlador?.registrarLlamadaEntrante({clave: `llamada-${datos.id}`, datos});
    }

    /**
     * Empieza, avanza un segundo, se silencia o termina una llamada.
     * @param {{enLlamada: boolean, id: string|null, nombre: string, transcurridoMs: number, silenciado: boolean}} estado
     */
    _alCambiarLlamada(estado) {
        const mostrar = ajuste(AJUSTES.AVISAR_LLAMADAS);
        this._controlador?.actualizarLlamada(mostrar ? estado : {...estado, enLlamada: false});
    }

    // ───────────────────────── Volumen, energía, temporizador, copiado ─────────────────────────

    /**
     * Volumen o brillo cambió: indicador compacto. Cada pulsación reinicia su tiempo
     * (misma clave) y, si no puede mostrarse ya, se descarta (sin cola).
     * @param {object} datos - {tipo, gicon, nivel, maximo}
     * @returns {boolean} false si la isla no puede mostrarlo (se usa el recuadro de GNOME).
     */
    _alCambiarIndicador(datos) {
        // Desactivado en ajustes, o con la isla abierta (no hay sitio): recuadro de GNOME de siempre.
        if (!ajuste(AJUSTES.MOSTRAR_VOLUMEN_BRILLO) || !this._controlador ||
            this._controlador.estado === ESTADOS.EXPANDIDO)
            return false;
        this._controlador.agregarAlerta({
            tipo: TIPOS_ALERTA.INDICADOR,
            clave: `indicador-${datos.tipo}`,
            duracionMs: TIEMPO_ALERTA_INDICADOR_MS,
            sinCola: true,
            datos,
        });
        return true;
    }

    /**
     * @param {string} evento - Uno de EVENTOS_ENERGIA.
     * @param {object} datos - {porcentaje, cargando, llena, minutosRestantes}
     */
    _alCambiarEnergia(evento, datos) {
        if (!ajuste(AJUSTES.AVISAR_CARGADOR))
            return;
        this._controlador?.agregarAlerta({
            tipo: TIPOS_ALERTA.ENERGIA,
            clave: 'energia',
            duracionMs: TIEMPO_ALERTA_ENERGIA_MS,
            datos: {...datos, enchufado: evento === EVENTOS_ENERGIA.ENCHUFADO},
        });
    }

    /**
     * El temporizador cambió (cada segundo mientras corre).
     * Al terminar se muestra "¡Tiempo cumplido!"; al cancelarlo, ese aviso se quita.
     * @param {{estado: string, totalMs: number, restanteMs: number}} resumen
     */
    _alCambiarTemporizador(resumen) {
        this._controlador?.actualizarTemporizador(resumen);
        const anterior = this._resumenTemporizador;
        this._resumenTemporizador = resumen;
        this._sincronizarNoMolestarEnfoque(resumen);

        const terminoAhora = resumen.estado === ESTADOS_TEMPORIZADOR.TERMINADO &&
            anterior?.estado !== ESTADOS_TEMPORIZADOR.TERMINADO;
        // Modo enfoque: acabó la ronda y empezó solo el descanso.
        const empiezaDescanso = anterior?.fase === FASES_ENFOQUE.ENFOQUE && resumen.fase === FASES_ENFOQUE.DESCANSO;
        if (terminoAhora || empiezaDescanso) {
            this._controlador?.agregarAlerta({
                tipo: TIPOS_ALERTA.TEMPORIZADOR,
                clave: 'temporizador',
                duracionMs: TIEMPO_ALERTA_TEMPORIZADOR_MS,
                datos: resumen,
            });
        } else if (resumen.estado !== anterior?.estado || resumen.fase !== anterior?.fase) {
            // Otro cambio de verdad (no un segundo más de cuenta atrás): el aviso sobra.
            this._controlador?.descartarAlerta('temporizador');
        }
    }

    /**
     * Mientras se trabaja en el modo enfoque, "No molestar" (si el usuario no lo tenía ya).
     * Al descansar, cancelar o desactivar la extensión, se quita solo si lo puso la isla.
     * @param {object|null} resumen - null al desactivar.
     */
    _sincronizarNoMolestarEnfoque(resumen) {
        const trabajando = resumen?.fase === FASES_ENFOQUE.ENFOQUE &&
            [ESTADOS_TEMPORIZADOR.CORRIENDO, ESTADOS_TEMPORIZADOR.PAUSADO].includes(resumen.estado);
        if (trabajando && !this._noMolestarPorEnfoque && !this._modos?.estado.noMolestar) {
            this._noMolestarPorEnfoque = true;
            this._modos?.establecerNoMolestar(true);
        } else if (!trabajando && this._noMolestarPorEnfoque) {
            this._noMolestarPorEnfoque = false;
            this._modos?.establecerNoMolestar(false);
        }
    }

    // ───────────────────────── Bandeja de archivos ─────────────────────────

    _iniciarReceptor() {
        if (this._receptor || !ajuste(AJUSTES.BANDEJA_ARCHIVOS))
            return;
        this._receptor = new ReceptorArchivos({
            rutaPrograma: GLib.build_filenamev([this.path, 'modulos', 'ayudantes', 'receptorArchivos.js']),
            zona: () => this._isla?.zonaArrastre() ?? null,
            actores: () => this._isla?.actoresArrastre() ?? [],
            alCambiar: protegido('bandeja: archivos encima', encima => this._alArrastrarArchivos(encima)),
            alSoltar: protegido('bandeja: archivos soltados', archivos => this._alSoltarArchivos(archivos)),
            alSeguir: protegido('bandeja: icono del arrastre', (x, y) => this._isla?.seguirArrastre(x, y)),
            alAcabarEncima: protegido('bandeja: soltado sobre la isla', () => this._isla?.soltarArrastre()),
            alPrestar: protegido('bandeja: puntero en una fila', prestado => this._isla?.establecerPunteroPrestado(prestado)),
            // Clic en la fila (sin arrastrar): como tocarla, la copia.
            alTocar: protegido('bandeja: tocar la fila', () => this._copiarDeBandeja(this._filaOfrecida)),
            // Al empezar a sacarla, la isla se cierra (los archivos "salen" de ella).
            alSacar: protegido('bandeja: sacar archivos', empezo => {
                if (empezo)
                    this._controlador?.establecerExpandido(false);
            }),
        });
        this._receptor.iniciar();
    }

    /**
     * Copia los archivos de un grupo de la bandeja (para pegarlos con Ctrl+V) y cierra la isla.
     * @param {number} id
     */
    _copiarDeBandeja(id) {
        const entrada = this._bandeja?.obtener(id);
        if (!entrada)
            return;
        this._portapapeles?.escribirArchivos(entrada.archivos.map(archivo => archivo.ruta));
        this._controlador?.establecerExpandido(false);
        this._alCopiar({tipo: TIPOS_COPIA.ARCHIVOS, aplicacion: null});
    }

    // ───────────────────────── Descargas ─────────────────────────

    _iniciarDescargas() {
        if (this._monitorDescargas || !ajuste(AJUSTES.DESCARGAS))
            return;
        this._seguidorDescargas = new SeguidorDescargas({
            programador,
            alCambiar: protegido('descargas → controlador', activas => this._controlador?.actualizarDescargas(activas)),
            alTerminar: protegido('descargas: terminó una', nombre => this._alTerminarDescarga(nombre)),
        });
        this._monitorDescargas = new MonitorDescargas({
            alCambiar: (tipo, nombre, nuevo) => {
                const seguidor = this._seguidorDescargas;
                if (tipo === 'renombrado')
                    seguidor?.renombrado(nombre, nuevo);
                else
                    seguidor?.[tipo]?.(nombre);
            },
            alProgreso: fraccion => this._seguidorDescargas?.establecerProgreso(fraccion),
            alTamano: (nombre, bytes) => this._seguidorDescargas?.tamano(nombre, bytes),
        });
        this._monitorDescargas.iniciar();
    }

    // ───────────────────────── Avisos del equipo (USB, red, impresora) ─────────────────────────

    /** Enciende o apaga un servicio de this._opcionales según su ajuste. */
    _sincronizarOpcional(campo) {
        const opcional = this._opcionales?.find(servicio => servicio.campo === campo);
        if (!opcional)
            return;
        if (!ajuste(opcional.ajuste)) {
            this._apagarOpcional(campo);
            return;
        }
        if (this[campo])
            return;
        this[campo] = opcional.crear();
        // iniciar() puede ser asíncrono (la red): sus errores también van al registro.
        Promise.resolve(this[campo].iniciar()).catch(error => registrarError(`encender ${campo}`, error));
    }

    _apagarOpcional(campo) {
        this[campo]?.destruir();
        this[campo] = null;
    }

    // ───────────────────────── Celular (KDE Connect) ─────────────────────────

    _iniciarTelefono() {
        if (this._monitorTelefono || !ajuste(AJUSTES.CELULAR))
            return;
        this._monitorTelefono = new MonitorTelefono(protegido('celular → controlador', dispositivos => {
            this._telefono = elegirTelefono(dispositivos);
            this._controlador?.actualizarTelefono(this._telefono);
        }));
        this._monitorTelefono.iniciar();
    }

    _detenerTelefono() {
        this._monitorTelefono?.destruir();
        this._monitorTelefono = null;
        this._telefono = null;
        this._controlador?.actualizarTelefono(null);
    }

    /**
     * Envía archivos al celular; la isla dice "Enviado al celular" (y el icono soltado vuela hasta ahí).
     * @param {object[]} archivos - [{ruta (uri), nombre, icono}]
     */
    _enviarAlCelular(archivos) {
        const telefono = this._telefono;
        if (!telefono || !this._monitorTelefono || archivos.length === 0)
            return;
        this._faseBandeja = FASES_BANDEJA.ENVIADO;
        this._controlador?.agregarAlerta({
            tipo: TIPOS_ALERTA.BANDEJA,
            clave: 'bandeja',
            duracionMs: BANDEJA.TIEMPO_ALERTA_GUARDADO_MS,
            datos: {fase: FASES_BANDEJA.ENVIADO, archivos},
        });
        this._monitorTelefono.enviarArchivos(telefono.id, archivos.map(archivo => archivo.ruta)).then(protegido('celular: enviado', enviado => {
            if (!enviado)
                this._controlador?.avisarTelefono({titulo: telefono.nombre, detalle: 'No se pudo enviar'});
        }));
    }

    /**
     * Responde un SMS desde el celular.
     * @returns {Promise<boolean>} Si KDE Connect lo aceptó.
     */
    async _responderSms(id, conversacion, texto) {
        const enviado = await this._monitorTelefono?.responderMensaje(id, conversacion, texto) ?? false;
        if (!enviado && this._telefono)
            this._controlador?.avisarTelefono({titulo: this._telefono.nombre, detalle: 'No se pudo enviar el mensaje'});
        return enviado;
    }

    _detenerDescargas() {
        this._monitorDescargas?.destruir();
        this._monitorDescargas = null;
        this._seguidorDescargas?.destruir();
        this._seguidorDescargas = null;
        this._controlador?.actualizarDescargas([]);
    }

    /**
     * Una descarga terminó: "Descarga lista" y, con la bandeja encendida, el archivo a ella
     * (desde ahí se arrastra a otra app).
     * @param {string} nombre - En la carpeta Descargas.
     */
    async _alTerminarDescarga(nombre) {
        const uri = this._monitorDescargas?.uriDe(nombre);
        if (!uri)
            return;
        const archivos = await describirArchivos([uri]);
        if (!this._controlador)
            return;
        const entrada = ajuste(AJUSTES.BANDEJA_ARCHIVOS) ? this._bandeja?.agregar(archivos) : null;
        this._controlador.agregarAlerta({
            tipo: TIPOS_ALERTA.BANDEJA,
            clave: 'descarga',
            duracionMs: DESCARGAS.TIEMPO_ALERTA_MS,
            datos: {fase: FASES_BANDEJA.DESCARGADO, archivos: entrada?.archivos ?? archivos},
        });
    }

    /** Las notas rápidas (de los ajustes) al controlador. */
    _informarNotas() {
        this._controlador?.actualizarNotas({
            activas: Boolean(ajuste(AJUSTES.NOTAS_RAPIDAS)),
            lista: notasValidas(ajuste(AJUSTES.NOTAS)),
        });
    }

    _detenerReceptor() {
        this._receptor?.destruir();
        this._receptor = null;
        if (this._faseBandeja === FASES_BANDEJA.SOLTAR)
            this._controlador?.descartarAlerta('bandeja');
        this._faseBandeja = null;
    }

    /**
     * Hay (o ya no hay) archivos encima de la isla: crece para recibirlos.
     * @param {boolean} encima
     */
    _alArrastrarArchivos(encima) {
        if (encima) {
            this._faseBandeja = FASES_BANDEJA.SOLTAR;
            this._controlador?.establecerExpandido(false);
            this._controlador?.agregarAlerta({
                tipo: TIPOS_ALERTA.BANDEJA,
                clave: 'bandeja',
                duracionMs: BANDEJA.TIEMPO_MAXIMO_SOLTAR_MS,
                sinCola: true,
                // Con el celular cerca, también se puede soltar sobre él.
                datos: {fase: FASES_BANDEJA.SOLTAR, celular: Boolean(this._telefono && this._monitorTelefono)},
            });
        } else if (this._faseBandeja === FASES_BANDEJA.SOLTAR) {
            this._faseBandeja = null;
            this._controlador?.descartarAlerta('bandeja');
        }
    }

    /**
     * Se soltaron archivos en la isla: a la bandeja, y la isla los "traga".
     * @param {object[]} archivos - [{ruta, nombre, carpeta, icono}]
     */
    _alSoltarArchivos(archivos) {
        if (this._isla?.destinoArrastre() === 'celular' && this._telefono) {
            this._enviarAlCelular(archivos);
            return;
        }
        const entrada = this._bandeja?.agregar(archivos);
        if (!entrada) {
            this._alArrastrarArchivos(false);
            return;
        }
        this._mostrarGuardado(entrada);
    }

    /**
     * Atajo de teclado: lo copiado (archivos, una imagen o un texto) a la bandeja.
     */
    async _guardarCopiadoEnBandeja() {
        if (!ajuste(AJUSTES.BANDEJA_ARCHIVOS) || !this._guardadorCopiado)
            return;
        const copiado = await this._guardadorCopiado.guardar();
        if (!copiado || !this._bandeja) {
            registrarDepuracion('Bandeja: no había nada copiado que guardar.');
            return;
        }
        const archivos = await describirArchivos(copiado.uris);
        const entrada = this._bandeja?.agregar(archivos);
        if (entrada)
            this._mostrarGuardado(entrada);
    }

    /** "En la bandeja", con lo que acaba de entrar. */
    _mostrarGuardado(entrada) {
        this._faseBandeja = FASES_BANDEJA.GUARDADO;
        this._controlador?.agregarAlerta({
            tipo: TIPOS_ALERTA.BANDEJA,
            clave: 'bandeja',
            duracionMs: BANDEJA.TIEMPO_ALERTA_GUARDADO_MS,
            datos: {fase: FASES_BANDEJA.GUARDADO, archivos: entrada.archivos},
        });
    }

    /** @param {object} datos - {tipo, aplicacion} */
    _alCopiar(datos) {
        if (!ajuste(AJUSTES.AVISAR_COPIADO))
            return;
        this._controlador?.agregarAlerta({
            tipo: TIPOS_ALERTA.PORTAPAPELES,
            clave: 'portapapeles',
            duracionMs: TIEMPO_ALERTA_PORTAPAPELES_MS,
            sinCola: true,
            datos,
        });
    }

    /**
     * Se activó o desactivó "No molestar" o el modo avión.
     * @param {string} modo - Uno de MODOS.
     * @param {boolean} activo
     * @param {{noMolestar: boolean, avion: boolean}} estado
     */
    _alCambiarModo(modo, activo, estado) {
        this._controlador?.actualizarModos(estado);
        if (ajuste(AJUSTES.AVISAR_MODOS))
            this._avisarModo(modo, activo);
    }

    /** El aviso pequeño de un modo (No molestar, avión) o de Bloq Mayús. */
    _avisarModo(modo, activo) {
        this._controlador?.agregarAlerta({
            tipo: TIPOS_ALERTA.MODO,
            clave: 'modo',
            duracionMs: TIEMPO_ALERTA_MODO_MS,
            sinCola: true,
            datos: {modo, activo},
        });
    }

    /**
     * La grabación empezó, avanzó un segundo o terminó. Con el ajuste desactivado,
     * la isla no la muestra (y GNOME sigue con su indicador de siempre).
     * @param {{grabando: boolean, transcurridoMs: number}} estado
     */
    _alCambiarGrabacion(estado) {
        const mostrar = ajuste(AJUSTES.AVISAR_CAPTURAS);
        this._controlador?.actualizarGrabacion(mostrar ? estado : {grabando: false, transcurridoMs: 0});
    }

    /**
     * Aviso de la herramienta de captura: con imagen = captura hecha; sin imagen =
     * grabación terminada (o fallida: el título lo dice GNOME). Al tocarlo se abre
     * el archivo, como en la notificación de GNOME. No entra en las recientes.
     * @param {object} datos - Datos de la notificación (deCapturas: true).
     */
    _alAvisarCaptura(datos) {
        if (datos.miniatura) {
            this._controlador?.agregarAlerta({
                tipo: TIPOS_ALERTA.CAPTURA,
                clave: 'captura',
                duracionMs: TIEMPO_ALERTA_CAPTURA_MS,
                datos: {miniatura: datos.miniatura, activar: datos.activar},
            });
            return;
        }
        this._controlador?.agregarAlerta({
            tipo: TIPOS_ALERTA.GRABACION,
            clave: 'grabacion',
            duracionMs: TIEMPO_ALERTA_GRABACION_MS,
            datos: {
                titulo: datos.titulo,
                detalle: datos.detalle,
                duracionMs: this._grabacion?.ultimaDuracionMs ?? 0,
                activar: datos.activar,
            },
        });
    }

    /**
     * Lleva a donde suena la música (o el audio). Si el reproductor acepta Raise (Spotify,
     * VLC...), se lo pide; si no (Brave), se busca su ventana por el proceso dueño del
     * reproductor, prefiriendo la que muestra la canción (o la de la app del audio).
     * @param {object|null} reproductor - El de la música o el del audio.
     */
    async _mostrarReproductor(reproductor) {
        if (!reproductor)
            return;
        if (reproductor.puedeTraer) {
            reproductor.mostrarVentana();
            return;
        }
        const pid = await reproductor.obtenerPid();
        // Con un audio de chat, el título es la web ("web.whatsapp.com"): se busca la ventana
        // por el nombre de la app ("WhatsApp"), que es el título de su ventana.
        const {titulo, aplicacion, appAudio} = reproductor.obtenerPista();
        if (!pid || !activarVentanaDeProceso({pid, titulo: appAudio?.nombre ?? titulo}))
            registrarAviso(`Multimedia: no se encontró la ventana de ${aplicacion}.`);
    }

    /**
     * Abre la ventanita "Nuevo evento" con ese día. El evento se guarda en el calendario de
     * GNOME, que también se encarga del aviso.
     * @param {Date} dia
     */
    _abrirNuevoEvento(dia) {
        this._controlador?.establecerExpandido(false);
        const abierta = this._isla?.abrirNuevoEvento({
            dia: dia instanceof Date ? dia : new Date(),
            obtenerCalendarios: listarCalendarios,
            alGuardar: async (evento, uidCalendario, {cuentaRegresiva = false} = {}) => {
                try {
                    await guardarEvento(evento, uidCalendario ?? undefined);
                } catch (error) {
                    registrarAviso(`Nuevo evento: no se pudo guardar (${error?.message ?? error})`);
                    throw new Error(mensajeDeError(error));
                }
                if (cuentaRegresiva) {
                    guardarAjuste(AJUSTES.CUENTAS_REGRESIVAS,
                        agregarCuentaRegresiva(ajuste(AJUSTES.CUENTAS_REGRESIVAS), evento, new Date()));
                }
                registrarInfo(`Evento creado${evento.avisoMs === null ? '' : ' con aviso'}${cuentaRegresiva ? ' y cuenta regresiva' : ''}.`);
            },
            alAbrirCalendario: () => this._abrirAppCalendario(),
        });
        if (abierta === false)
            registrarAviso('Nuevo evento: GNOME no dejó abrir la ventana (¿otra ventana modal abierta?).');
    }

    /**
     * Abre la ventanita para responder un chat sin abrir la app (desde la lista o desde la
     * alerta). Si se envía, el chat sale de la lista (ya se contestó).
     * @param {object} datos - Una notificación del chat.
     */
    _abrirRespuesta(datos) {
        const clave = datos.claveConversacion;
        // Todo el chat: la lista lo agrupa igual (la más nueva primero).
        const delChat = (this._controlador?.notificacionesRecientes ?? [])
            .filter(notificacion => notificacion.claveConversacion === clave);
        const grupo = {ids: delChat.length > 0 ? delChat.map(notificacion => notificacion.id) : [datos.id]};
        this._controlador?.establecerExpandido(false);
        this._controlador?.descartarAlerta(`chat-${clave}`);
        // Los últimos mensajes del chat, del más viejo al más nuevo (no en modo privado).
        const mensajes = ajuste(AJUSTES.NOTIFICACIONES_PRIVADAS) ? [] : delChat
            .map(notificacion => notificacion.detalle)
            .filter(Boolean)
            .slice(0, MENSAJES_EN_ALERTA)
            .reverse();
        const abierta = this._isla?.abrirRespuesta({
            titulo: datos.titulo,
            nombreApp: datos.aplicacion?.nombre ?? '',
            imagen: datos.imagen ?? null,
            iconoApp: datos.iconoApp ?? null,
            mensajes,
            alEnviar: async texto => {
                await this._respuestas.responder(datos.titulo, texto);
                registrarInfo('Respuesta enviada desde la isla.');
                for (const id of grupo.ids) {
                    this._buscarNotificacion(id)?.descartar();
                    this._controlador?.quitarNotificacion(id);
                }
                this._conversaciones?.olvidar(clave);
            },
        });
        if (abierta === false)
            registrarAviso('Responder: GNOME no dejó abrir la ventana (¿otra ventana modal abierta?).');
    }

    /** Abre la app Calendario de GNOME; si no está instalada, el calendario del panel. */
    _abrirAppCalendario() {
        this._controlador?.establecerExpandido(false);
        const app = Shell.AppSystem.get_default().lookup_app('org.gnome.Calendar.desktop');
        if (app)
            app.activate();
        else
            this._isla?.abrirCalendarioGnome();
    }

    /** Abre el registro de errores con el editor de texto predeterminado. */
    _abrirRegistro() {
        const ruta = rutaRegistro();
        if (!GLib.file_test(ruta, GLib.FileTest.EXISTS)) {
            registrarAviso('El registro de errores todavía no existe: no hay nada que mostrar.');
            return;
        }
        Gio.AppInfo.launch_default_for_uri(GLib.filename_to_uri(ruta, null), null);
    }

    _buscarNotificacion(id) {
        return this._controlador?.notificacionesRecientes.find(n => n.id === id) ?? null;
    }

    /** Envía al controlador los audífonos conectados, con el detalle AirPods si lo hay. */
    _refrescarDispositivos() {
        if (!this._bluetooth)
            return;
        const dispositivos = this._bluetooth.dispositivosConectados.map(dispositivo => ({
            ...dispositivo,
            airpods: this._airpods?.estado(dispositivo.ruta) ?? null,
        }));
        this._controlador?.actualizarDispositivos(dispositivos);
    }
}
