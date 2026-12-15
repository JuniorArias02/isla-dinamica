// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Raíz de composición de la interfaz (equivale a `extension.js` de GNOME): crea las
 * piezas y las conecta. No tiene lógica propia.
 *
 *   servicios/  ──datos──▶  ControladorIsla  ──vista──▶  IslaUI
 *        ▲                                                  │
 *        └──────────── acciones (creadas aquí) ◀────────────┘
 *
 * Sin la app de Windows (abriendo index.html en un navegador) arranca el modo
 * demostración: `servicios/demo.js` simula lo que mandaría Windows.
 */

import {ControladorIsla} from './nucleo/estado/controlador.js';
import {AJUSTES, ajuste, alCambiarAjuste, guardarAjuste} from './logica/ajustes.js';
import {ContadorConversaciones, DetectorChatAlFrente} from './nucleo/dominio/conversaciones.js';
import {
    TIEMPO_ALERTA_BLUETOOTH_MS, TIEMPO_ALERTA_ENERGIA_MS, TIEMPO_ALERTA_INDICADOR_MS, TIEMPO_ALERTA_PORTAPAPELES_MS,
    TIEMPO_ALERTA_TEMPORIZADOR_MS, TIEMPO_ALERTA_RECORDATORIO_MS, TIPOS_ALERTA, ESTADOS_TEMPORIZADOR,
    MODOS_CLIMA, MENSAJES_EN_ALERTA, BANDEJA, DESCARGAS, FASES_BANDEJA, TIPOS_COPIA, TIEMPO_ALERTA_TERMINAL_MS,
    TIEMPO_ALERTA_DESCANSO_MS, TIEMPO_ALERTA_MODO_MS, MODOS,
} from './logica/constantes.js';
import {textoAviso} from './nucleo/dominio/eventos.js';
import {lugarValido} from './nucleo/ajustes.js';
import {fijarDestinoRegistro, protegido, intentar, registrarError, registrarInfo} from './nucleo/registro.js';
import {Temporizador} from './nucleo/dominio/temporizador.js';
import {HistorialPortapapeles} from './nucleo/dominio/portapapeles.js';
import {BandejaArchivos} from './nucleo/dominio/bandeja.js';
import {agregarNota, notasValidas, quitarNota} from './nucleo/dominio/notas.js';
import {quitarCuentaRegresiva} from './nucleo/dominio/cuentaRegresiva.js';
import {SeguidorDescargas} from './nucleo/dominio/descargas.js';
import {AjustesCompartidos} from './servicios/ajustesCompartidos.js';
import {ServicioClima} from './servicios/clima.js';
import {MonitorEnergia, EVENTOS_ENERGIA} from './servicios/energia.js';
import {MonitorMultimedia} from './servicios/musica.js';
import {ServicioLetras} from './servicios/letras.js';
import {MonitorNotificaciones} from './servicios/notificaciones.js';
import {MonitorPortapapeles} from './servicios/portapapeles.js';
import {ReceptorArchivos} from './servicios/bandeja.js';
import {GuardadorCopiado} from './servicios/guardarCopiado.js';
import {ServicioTelefono} from './servicios/telefono.js';
import {MonitorDescargas} from './servicios/descargas.js';
import {programador, crearDestinoRegistro, sonarAlarma} from './servicios/plataforma.js';
import {ServicioRecordatorios} from './servicios/recordatorios.js';
import {ServicioRespuestas} from './servicios/respuestas.js';
import {hayNativo} from './servicios/puente.js';
import {MonitorReloj} from './servicios/reloj.js';
import {LectorSistema} from './servicios/sistema.js';
import {ServicioApps} from './servicios/apps.js';
import {ServicioControles} from './servicios/controles.js';
import {ServicioAtajo} from './servicios/atajo.js';
import {ServicioAudifonos} from './servicios/audifonos.js';
import {ServicioVentana} from './servicios/ventana.js';
import {CapturadorVolumen} from './servicios/volumen.js';
import {MonitorUsb} from './servicios/usb.js';
import {MonitorRed} from './servicios/red.js';
import {MonitorImpresion} from './servicios/impresion.js';
import {MonitorMayusculas} from './servicios/mayusculas.js';
import {MonitorPantallas} from './servicios/pantallas.js';
import {ServicioDescanso} from './servicios/descansoVista.js';
import {EnlaceWidgetMusica} from './servicios/enlaceWidgetMusica.js';
import {DATOS_AVISO_DESCANSO} from './nucleo/dominio/descanso.js';
import {IslaUI} from './ui/isla.js';

/** Lo que el widget de música puede pedirle a la música (sus botones, su barra y su portada). */
const ACCIONES_WIDGET_MUSICA = new Set(['alternar', 'anterior', 'siguiente', 'irAPosicion', 'mostrarReproductor', 'elegirFuente']);

class AplicacionIsla {
    constructor() {
        this._limpiezas = [];
    }

    async iniciar() {
        // Ventana primero: así el registro ya llega al archivo de la parte nativa.
        /** Al abrir una app de chat, sus mensajes salen de la isla (ya se vieron allí). */
        this._chatAlFrente = new DetectorChatAlFrente();
        this._ventana = new ServicioVentana(
            protegido('ventana → isla', () => this._isla?.alClicFuera()),
            protegido('ventana al frente → notificaciones', ventana => this._alCambiarVentanaAlFrente(ventana)));
        fijarDestinoRegistro(crearDestinoRegistro((nivel, texto) => this._ventana.registrar(nivel, texto)));
        registrarInfo(`Isla Dinámica iniciada${hayNativo ? '' : ' (modo demostración)'}.`);

        // Capa 2: controlador. Capa 1: interfaz.
        this._controlador = new ControladorIsla({mostrarVista: vista => this._isla?.mostrarVista(vista)}, {programador});
        this._isla = new IslaUI(document.getElementById('raiz'), this._crearAcciones());
        this._limpiezas.push(alCambiarAjuste(AJUSTES.ESTILO_ISLA, protegido('ajuste: estilo', estilo => this._isla.aplicarEstilo(estilo))));
        for (const clave of [AJUSTES.PAGINA_SISTEMA, AJUSTES.PAGINA_APPS])
            this._limpiezas.push(alCambiarAjuste(clave, protegido(`ajuste: ${clave}`, () => this._controlador.refrescar())));
        this._limpiezas.push(alCambiarAjuste(AJUSTES.LETRAS_CANCIONES, protegido('ajuste: letras', activas => {
            if (!activas)
                this._letras?.olvidar();
            this._controlador.refrescar();
        })));
        for (const clave of [AJUSTES.TEMA_ISLA, AJUSTES.FORMA_ISLA])
            this._limpiezas.push(alCambiarAjuste(clave, protegido(`ajuste: ${clave}`, () => this._isla.aplicarEstilo())));
        this._limpiezas.push(alCambiarAjuste(AJUSTES.NOTIFICACIONES_PRIVADAS, protegido('ajuste: privacidad', () => this._controlador.refrescar())));
        this._controlador.establecerCaducidadNotificaciones(ajuste(AJUSTES.CADUCIDAD_NOTIFICACIONES_MIN));
        this._limpiezas.push(alCambiarAjuste(AJUSTES.CADUCIDAD_NOTIFICACIONES_MIN, protegido('ajuste: caducidad',
            minutos => this._controlador.establecerCaducidadNotificaciones(minutos))));
        for (const clave of [AJUSTES.CLIMA_MODO, AJUSTES.CLIMA_LUGAR, AJUSTES.CLIMA_UNIDAD])
            this._limpiezas.push(alCambiarAjuste(clave, protegido('ajuste: clima', () => this._configurarClima())));
        // Las notas rápidas (y su página) siguen a sus ajustes.
        for (const clave of [AJUSTES.NOTAS, AJUSTES.NOTAS_RAPIDAS])
            this._limpiezas.push(alCambiarAjuste(clave, protegido('ajuste: notas rápidas', () => this._informarNotas())));
        // Apagar "Descargas" quita la del círculo.
        this._limpiezas.push(alCambiarAjuste(AJUSTES.DESCARGAS, protegido('ajuste: descargas', activas => {
            if (!activas)
                this._seguidorDescargas?.limpiar();
        })));
        // Apagar la bandeja de archivos la vacía.
        this._limpiezas.push(alCambiarAjuste(AJUSTES.BANDEJA_ARCHIVOS, protegido('ajuste: bandeja de archivos', activa => {
            if (!activa) {
                this._bandeja?.limpiar();
                this._alArrastrarArchivos(false);
            }
        })));
        // Apagar el historial del portapapeles borra todo lo guardado.
        this._limpiezas.push(alCambiarAjuste(AJUSTES.HISTORIAL_PORTAPAPELES, protegido('ajuste: historial del portapapeles',
            activo => {
                if (!activo)
                    this._historialPortapapeles?.limpiar();
            })));

        // Capa 3: servicios.
        this._reloj = new MonitorReloj(protegido('reloj → controlador', reloj => {
            this._controlador.actualizarReloj(reloj);
            // Los avisos de eventos caen en minutos exactos: se revisan con cada minuto del reloj.
            this._recordatorios?.revisar();
        }));
        this._multimedia = new MonitorMultimedia(
            protegido('multimedia → controlador', pista => {
                this._controlador.actualizarPista(pista);
                this._ultimaPista = pista;
                this._widgetMusica.actualizar(pista, Boolean(ajuste(AJUSTES.WIDGET_MUSICA)));
            }),
            protegido('audio → controlador', audio => this._controlador.actualizarAudio(audio)));
        /** Widget de música (ventana aparte): sus botones mandan a la música. */
        this._widgetMusica = new EnlaceWidgetMusica(protegido('widget → música', (accion, valor) => {
            if (ACCIONES_WIDGET_MUSICA.has(accion))
                this._multimedia[accion](valor);
        }), pista => this._obtenerLetras(pista));
        /** Letras de LRCLIB: solo con el ajuste encendido y mirando la música. */
        this._letras = new ServicioLetras();
        this._sistema = new LectorSistema();
        this._apps = new ServicioApps();
        this._temporizador = new Temporizador(protegido('temporizador → controlador', resumen => this._alCambiarTemporizador(resumen)), {
            programador, sonar: sonarAlarma,
        });
        this._energia = new MonitorEnergia(protegido('energía → controlador', (evento, datos) => this._alCambiarEnergia(evento, datos)),
            protegido('batería → controles', bateria => this._controlador.actualizarControles({bateria})));
        this._audifonos = new ServicioAudifonos({
            alConectar: protegido('audífonos → alerta', (dispositivo, conectado) => this._alConectarAudifonos(dispositivo, conectado)),
            alCambiar: protegido('audífonos → controlador', lista => this._controlador.actualizarDispositivos(lista)),
            // Si la alerta de conexión sigue a la vista, se completa con los anillos de cada pieza.
            alCambiarAirpods: protegido('airpods → alerta', ({ruta, modelo, airpods}) =>
                this._controlador.actualizarAlerta(`bluetooth-${ruta}`, {modelo, airpods})),
        });
        this._controles = new ServicioControles(protegido('controles → controlador', parte => this._controlador.actualizarControles(parte)));
        /** Atajos de teclado: abrir o cerrar la isla y guardar lo copiado. Al cambiarlos, los registra la ventana de Ajustes. */
        this._atajo = new ServicioAtajo(protegido('atajo → isla', cual => {
            if (cual === 'bandeja')
                this._guardarCopiadoEnBandeja().catch(error => registrarError('bandeja: guardar lo copiado', error));
            else
                this._isla.alternarConAtajo();
        }));
        this._volumen = new CapturadorVolumen(protegido('volumen → controlador', datos => this._alCambiarIndicador(datos)));
        this._guardadorCopiado = new GuardadorCopiado();
        /** El celular de KDE Connect (en Windows, solo para enviarle archivos de la bandeja). */
        this._telefono = new ServicioTelefono();
        // Bandeja de archivos: solo dónde está cada archivo, en memoria.
        this._bandeja = new BandejaArchivos({
            programador,
            alCambiar: protegido('bandeja → controlador', entradas => {
                this._controlador.actualizarBandeja(entradas);
                // Lo copiado que escribió la isla se borra al salir de la bandeja.
                this._guardadorCopiado.olvidarSalvo(entradas.flatMap(entrada => entrada.archivos.map(archivo => archivo.ruta)));
            }),
        });
        /** Fase de la alerta de la bandeja y adónde fue lo último soltado ('bandeja' o 'celular'). */
        this._faseBandeja = null;
        this._destinoSoltado = 'bandeja';
        /** Cuenta los arrastres (la imagen de uno que ya salió no se usa). */
        this._vecesArrastre = 0;
        this._receptorArchivos = new ReceptorArchivos({
            activo: () => Boolean(ajuste(AJUSTES.BANDEJA_ARCHIVOS)),
            alCambiar: protegido('bandeja: archivos encima', encima => this._alArrastrarArchivos(encima)),
            alSoltar: protegido('bandeja: archivos soltados', archivos => this._alSoltarArchivos(archivos)),
            alEntrar: protegido('bandeja: imagen de lo arrastrado', rutas => this._mostrarArrastre(rutas)),
            alMover: protegido('bandeja: archivos encima de un destino', (x, y) => this._isla.seguirArrastre(x, y)),
            alSoltarEn: protegido('bandeja: dónde se soltó', (x, y) => {
                this._destinoSoltado = this._isla.destinoArrastre();
                this._isla.soltarArrastre(x, y);
            }),
        });
        // Descargas del navegador: la parte nativa mira la carpeta; el núcleo sabe qué es una descarga.
        this._seguidorDescargas = new SeguidorDescargas({
            programador,
            alCambiar: protegido('descargas → controlador', activas => this._controlador.actualizarDescargas(activas)),
            alTerminar: protegido('descargas: terminó una', nombre => this._alTerminarDescarga(nombre)),
        });
        this._descargas = new MonitorDescargas({
            activo: () => Boolean(ajuste(AJUSTES.DESCARGAS)),
            alCambiar: (tipo, nombre, nuevo) => {
                if (tipo === 'renombrado')
                    this._seguidorDescargas.renombrado(nombre, nuevo);
                else
                    this._seguidorDescargas[tipo]?.(nombre);
            },
            alTamano: (nombre, bytes) => this._seguidorDescargas.tamano(nombre, bytes),
        });
        // Lo copiado solo se guarda en memoria, y solo con el ajuste encendido.
        this._historialPortapapeles = new HistorialPortapapeles({
            programador,
            alCambiar: protegido('historial del portapapeles → controlador', entradas => this._controlador.actualizarPortapapeles(entradas)),
        });
        this._portapapeles = new MonitorPortapapeles(protegido('portapapeles → controlador', datos => this._alCopiar(datos)), {
            activo: () => Boolean(ajuste(AJUSTES.HISTORIAL_PORTAPAPELES)),
            alLeer: protegido('portapapeles → historial', copia => this._historialPortapapeles.agregar(copia)),
        });
        this._ajustesCompartidos = new AjustesCompartidos();
        this._clima = new ServicioClima(protegido('clima → controlador', estado => this._alCambiarClima(estado)));
        this._recordatorios = new ServicioRecordatorios({
            alCambiarEventos: protegido('eventos → controlador',
                eventos => this._controlador.actualizarCalendario({hayCalendarios: true, inicioSemana: 1, eventos})),
            alAvisar: protegido('recordatorio → controlador', evento => this._alAvisarEvento(evento)),
        });
        this._conversaciones = new ContadorConversaciones();
        this._notificaciones = new MonitorNotificaciones(
            protegido('notificaciones → controlador', datos => this._alRecibirNotificacion(datos)),
            protegido('notificación quitada → controlador', id => this._alQuitarNotificacion(id)));
        /** Responder un chat desde la isla (con el complemento del navegador). */
        this._respuestas = new ServicioRespuestas({
            alCambiar: protegido('respuestas → controlador', listas => this._controlador.establecerRespuestasListas(listas)),
            alEnviar: protegido('respuesta enviada → notificaciones', datos => this._alEnviarRespuesta(datos)),
        });

        // Avisos del equipo que se encienden y apagan con su ajuste (como en Ubuntu).
        this._opcionales = [
            {
                ajuste: AJUSTES.AVISAR_USB, campo: '_usb', crear: () => new MonitorUsb({
                    alAvisar: protegido('usb → controlador', evento => this._controlador.avisarUsb(evento)),
                    alQuitar: protegido('usb: memoria quitada', id => this._controlador.descartarAlerta(`usb-${id}`)),
                }),
            },
            {
                ajuste: AJUSTES.AVISAR_RED, campo: '_red',
                crear: () => new MonitorRed(protegido('red → controlador', estado => this._controlador.actualizarRed(estado))),
            },
            {
                ajuste: AJUSTES.AVISAR_MAYUSCULAS, campo: '_mayusculas',
                crear: () => new MonitorMayusculas(protegido('mayúsculas → controlador', activas => this._controlador.agregarAlerta({
                    tipo: TIPOS_ALERTA.MODO, clave: 'modo', duracionMs: TIEMPO_ALERTA_MODO_MS, sinCola: true,
                    datos: {modo: MODOS.MAYUSCULAS, activo: activas},
                }))),
            },
            {
                ajuste: AJUSTES.AVISAR_PANTALLAS, campo: '_pantallas',
                crear: () => new MonitorPantallas(protegido('pantallas → controlador', estado => this._controlador.actualizarPantallas(estado))),
            },
            {
                ajuste: AJUSTES.DESCANSO_VISTA, campo: '_descanso',
                crear: () => new ServicioDescanso({
                    programador,
                    alAvisar: protegido('descanso → controlador', () => this._controlador.agregarAlerta({
                        tipo: TIPOS_ALERTA.DESCANSO, clave: 'descanso', duracionMs: TIEMPO_ALERTA_DESCANSO_MS,
                        sinCola: true, datos: DATOS_AVISO_DESCANSO,
                    })),
                }),
            },
            {
                ajuste: AJUSTES.AVISAR_IMPRESION, campo: '_impresion',
                crear: () => new MonitorImpresion(protegido('impresora → controlador', trabajo => this._controlador.actualizarImpresion(trabajo))),
            },
        ];
        this._limpiezas.push(alCambiarAjuste(AJUSTES.WIDGET_MUSICA, protegido('ajuste: widget de música',
            activo => this._widgetMusica.actualizar(this._ultimaPista ?? null, Boolean(activo)))));
        for (const {ajuste: clave, campo} of this._opcionales)
            this._limpiezas.push(alCambiarAjuste(clave, protegido(`ajuste: ${clave}`, () => this._sincronizarOpcional(campo))));

        this._controlador.actualizarPista(null);
        this._informarNotas();
        this._reloj.iniciar();
        // Cada servicio por separado: si uno falla en este Windows, los demás siguen.
        for (const [nombre, servicio] of [
            ['ventana', this._ventana], ['multimedia', this._multimedia], ['energía', this._energia],
            ['volumen', this._volumen], ['portapapeles', this._portapapeles], ['notificaciones', this._notificaciones],
            ['bandeja de archivos', this._receptorArchivos], ['descargas', this._descargas],
            ['ajustes compartidos', this._ajustesCompartidos], ['clima', this._clima],
            ['recordatorios', this._recordatorios], ['respuestas', this._respuestas], ['controles', this._controles],
            ['audífonos', this._audifonos], ['atajo', this._atajo], ['widget de música', this._widgetMusica],
        ])
            servicio.iniciar().catch(error => registrarError(`inicio: ${nombre}`, error));
        for (const {campo} of this._opcionales)
            intentar(`encender ${campo}`, () => this._sincronizarOpcional(campo));
        this._configurarClima();
        this._atajo.establecer(ajuste(AJUSTES.ATAJO_ABRIR))
            .then(() => this._atajo.establecer(ajuste(AJUSTES.ATAJO_BANDEJA), 'bandeja'))
            .catch(error => registrarError('atajo: registrar', error));
        this._notificaciones.soloEnLaIsla(ajuste(AJUSTES.SOLO_EN_LA_ISLA));
        this._limpiezas.push(alCambiarAjuste(AJUSTES.SOLO_EN_LA_ISLA, protegido('ajuste: avisos solo en la isla',
            activo => this._notificaciones.soloEnLaIsla(activo))));
        this._respuestas.activar(ajuste(AJUSTES.RESPONDER_DESDE_LA_ISLA))
            .catch(error => registrarError('respuestas: registrar el puente', error));
        this._limpiezas.push(alCambiarAjuste(AJUSTES.RESPONDER_DESDE_LA_ISLA, protegido('ajuste: responder desde la isla',
            activo => this._respuestas.activar(activo).catch(error => registrarError('respuestas: ajuste', error)))));

        if (!hayNativo) {
            const {iniciarDemostracion} = await import('./servicios/demo.js');
            iniciarDemostracion();
        }
    }

    destruir() {
        for (const [contexto, paso] of [
            ['reloj', () => this._reloj.destruir()],
            ['multimedia', () => this._multimedia.destruir()],
            ['letras', () => this._letras.destruir()],
            ['temporizador', () => this._temporizador.destruir()],
            ['energía', () => this._energia.destruir()],
            ['controles', () => this._controles.destruir()],
            ['audífonos', () => this._audifonos.destruir()],
            ['atajo', () => this._atajo.destruir()],
            ['widget de música', () => this._widgetMusica.destruir()],
            ['volumen', () => this._volumen.destruir()],
            ['portapapeles', () => this._portapapeles.destruir()],
            ['historial del portapapeles', () => this._historialPortapapeles.destruir()],
            ['bandeja de archivos', () => this._receptorArchivos.destruir()],
            ['descargas', () => this._descargas.destruir()],
            ['seguir descargas', () => this._seguidorDescargas.destruir()],
            ['vaciar la bandeja', () => this._bandeja.destruir()],
            ['notificaciones', () => this._notificaciones.destruir()],
            ['clima', () => this._clima.destruir()],
            ['recordatorios', () => this._recordatorios.destruir()],
            ['respuestas', () => this._respuestas.destruir()],
            ['ajustes compartidos', () => this._ajustesCompartidos.destruir()],
            ...(this._opcionales ?? []).map(({campo}) => [campo, () => this._apagarOpcional(campo)]),
            ['ventana', () => this._ventana.destruir()],
            ['controlador', () => this._controlador.destruir()],
            ['interfaz', () => this._isla.destruir()],
        ])
            intentar(`destruir: ${contexto}`, paso);
        this._limpiezas.forEach(limpiar => intentar('destruir: ajustes', limpiar));
    }

    /** Lo que la interfaz puede pedir (nunca llama a servicios ni al controlador directamente). */
    _crearAcciones() {
        const controlador = () => this._controlador;
        return {
            abrirTarjeta: () => {
                controlador().establecerExpandido(true);
                // Tras suspender el PC, el clima puede ser de hace horas.
                this._clima.refrescarSiViejo();
            },
            cerrarTarjeta: () => controlador().establecerExpandido(false),
            descartarAlerta: clave => controlador().descartarAlerta(clave),
            mantenerAlerta: mantener => controlador().mantenerAlerta(mantener),
            cambiarVistaCompacta: direccion => controlador().cambiarVistaCompacta(direccion),
            establecerActividadPreferida: actividad => controlador().establecerActividadPreferida(actividad),
            multimedia: {
                alternar: () => this._multimedia.alternar(),
                anterior: () => this._multimedia.anterior(),
                siguiente: () => this._multimedia.siguiente(),
                irAPosicion: posicionMs => this._multimedia.irAPosicion(posicionMs),
                mostrarReproductor: () => this._multimedia.mostrarReproductor(),
                elegirFuente: id => this._multimedia.elegirFuente(id),
                letrasActivas: () => Boolean(ajuste(AJUSTES.LETRAS_CANCIONES)),
                obtenerLetras: pista => this._obtenerLetras(pista),
            },
            // Historial del portapapeles: tocar una copia la vuelve a poner para pegarla.
            portapapeles: {
                copiar: id => {
                    const entrada = this._historialPortapapeles.usar(id);
                    if (!entrada)
                        return;
                    this._portapapeles.escribir(entrada)
                        .catch(error => registrarError('portapapeles: volver a copiar', error));
                    controlador().establecerExpandido(false);
                },
                quitar: id => this._historialPortapapeles.quitar(id),
                limpiar: () => this._historialPortapapeles.limpiar(),
            },
            // Bandeja de archivos: tocar un grupo lo copia para pegarlo con Ctrl+V.
            bandeja: {
                copiar: id => {
                    const entrada = this._bandeja.obtener(id);
                    if (!entrada)
                        return;
                    this._portapapeles.escribirArchivos(entrada.archivos.map(archivo => archivo.ruta))
                        .catch(error => registrarError('bandeja: copiar', error));
                    controlador().establecerExpandido(false);
                    this._alCopiar({tipo: TIPOS_COPIA.ARCHIVOS, aplicacion: null});
                },
                // Arrastrar una fila: sus archivos salen hacia otra app y la isla se cierra.
                sacar: id => {
                    const entrada = this._bandeja.obtener(id);
                    if (!entrada)
                        return;
                    controlador().establecerExpandido(false);
                    this._receptorArchivos.sacar(entrada.archivos.map(archivo => archivo.ruta))
                        .catch(error => registrarError('bandeja: sacar', error));
                },
                mostrarEnCarpeta: id => {
                    const entrada = this._bandeja.obtener(id);
                    if (!entrada)
                        return;
                    this._receptorArchivos.mostrarEnCarpeta(entrada.archivos[0].ruta);
                    controlador().establecerExpandido(false);
                },
                quitar: id => this._bandeja.quitar(id),
                limpiar: () => this._bandeja.limpiar(),
                buscarCelular: async () => Boolean(ajuste(AJUSTES.CELULAR) && await this._telefono.buscar()),
                enviarAlCelular: id => {
                    const entrada = this._bandeja.obtener(id);
                    if (entrada)
                        this._enviarAlCelular(entrada.archivos).catch(error => registrarError('celular: enviar', error));
                },
            },
            // Notas rápidas: se guardan en los ajustes (en el equipo).
            notas: {
                agregar: texto => {
                    const notas = agregarNota(ajuste(AJUSTES.NOTAS), texto);
                    if (notas)
                        guardarAjuste(AJUSTES.NOTAS, notas);
                },
                quitar: texto => guardarAjuste(AJUSTES.NOTAS, quitarNota(ajuste(AJUSTES.NOTAS), texto)),
                copiar: texto => {
                    this._portapapeles.escribir({tipo: TIPOS_COPIA.TEXTO, texto})
                        .catch(error => registrarError('notas: copiar', error));
                    controlador().establecerExpandido(false);
                    this._alCopiar({tipo: TIPOS_COPIA.TEXTO, aplicacion: null});
                },
                escribir: () => this._ventana.tomarTeclado(),
            },
            notificaciones: {
                // Tocar una notificación (o su fila): se abre la app y deja de estar pendiente.
                activar: (datos, ids) => {
                    this._notificaciones.abrir(datos);
                    this._quitarNotificaciones(ids, datos);
                    controlador().establecerExpandido(false);
                },
                descartar: (ids, datos) => this._quitarNotificaciones(ids, datos),
                // ↩: la ventana "Responder" (la isla no puede tomar el teclado).
                responder: datos => this._abrirRespuesta(datos),
                limpiar: () => {
                    this._conversaciones.olvidarTodo();
                    controlador().limpiarNotificaciones();
                },
            },
            temporizador: {
                iniciar: duracionMs => {
                    guardarAjuste(AJUSTES.ULTIMA_DURACION_TEMPORIZADOR_S, Math.round(duracionMs / 1000));
                    this._temporizador.iniciar(duracionMs);
                },
                iniciarEnfoque: () => this._temporizador.iniciarEnfoque(),
                pausar: () => this._temporizador.pausar(),
                reanudar: () => this._temporizador.reanudar(),
                sumar: ms => this._temporizador.sumar(ms),
                cancelar: () => this._temporizador.cancelar(),
                repetir: () => {
                    controlador().descartarAlerta('temporizador');
                    this._temporizador.iniciar(ajuste(AJUSTES.ULTIMA_DURACION_TEMPORIZADOR_S) * 1000);
                },
            },
            // Centro de control. Lo que abre otra ventana (o bloquea) cierra antes la isla.
            controles: this._accionesControles(),
            // Monitor del sistema: la página pide cada lectura mientras se ve.
            sistema: {
                leer: () => this._sistema.leer(),
                reiniciar: () => this._sistema.reiniciar(),
            },
            // "USB conectada": abrirla o expulsarla.
            usb: {
                abrir: id => this._usb?.abrir(id),
                expulsar: id => this._usb?.expulsar(id).catch(error => registrarError('usb: expulsar', error)),
            },
            // "Pantalla conectada": extender o duplicar.
            pantallas: {
                cambiarModo: modo => this._pantallas?.cambiarModo(modo),
            },
            // La página Apps: las más usadas; abrir una cierra la isla.
            apps: {
                leer: () => this._apps.leer(),
                abrir: id => {
                    controlador().establecerExpandido(false);
                    this._apps.abrir(id).catch(error => registrarError('apps: abrir', error));
                },
            },
            calendario: {
                nuevoEvento: dia => {
                    controlador().establecerExpandido(false);
                    this._ventana.abrirEvento(dia);
                },
                quitarCuentaRegresiva: linea => guardarAjuste(AJUSTES.CUENTAS_REGRESIVAS,
                    quitarCuentaRegresiva(ajuste(AJUSTES.CUENTAS_REGRESIVAS), linea, new Date())),
            },
            clima: {
                elegirCiudad: () => this._ventana.abrirAjustes(),
                actualizar: () => this._clima.actualizar(),
            },
            zonaCambiada: zona => this._ventana.fijarZona(zona),
            // Abierta con el atajo: las flechas y Esc llegan a la isla.
            tomarTeclado: () => this._ventana.tomarTeclado(),
            abrirAjustes: () => this._ventana.abrirAjustes(),
            ocultar: () => this._ventana.ocultar(),
            salir: () => {
                this.destruir();
                this._ventana.salir();
            },
        };
    }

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
        this[campo].iniciar().catch(error => registrarError(`encender ${campo}`, error));
    }

    _apagarOpcional(campo) {
        this[campo]?.destruir();
        this[campo] = null;
    }

    /** Lee los ajustes del clima y le dice al servicio qué pedir. */
    _configurarClima() {
        const modo = ajuste(AJUSTES.CLIMA_MODO);
        const activo = modo === MODOS_CLIMA.ABIERTA || modo === MODOS_CLIMA.REPOSO;
        this._clima.configurar({activo, lugar: lugarValido(ajuste(AJUSTES.CLIMA_LUGAR)), unidad: ajuste(AJUSTES.CLIMA_UNIDAD)});
        if (!activo)
            this._controlador.actualizarClima(null);
    }

    /** @param {object} estado - Del ServicioClima. */
    _alCambiarClima(estado) {
        const modo = ajuste(AJUSTES.CLIMA_MODO);
        if (modo !== MODOS_CLIMA.ABIERTA && modo !== MODOS_CLIMA.REPOSO)
            return;
        this._controlador.actualizarClima({
            ...estado,
            enReposo: modo === MODOS_CLIMA.REPOSO,
            avisarLluvia: Boolean(ajuste(AJUSTES.AVISAR_LLUVIA)),
        });
    }

    /**
     * Llega una notificación: se guarda en recientes y se muestra como alerta (como en Ubuntu).
     * Los mensajes del mismo chat se agrupan en una sola alerta ("3 mensajes nuevos").
     * @param {object} datos - Datos normalizados (logica/notificaciones.js).
     */
    _alRecibirNotificacion(datos) {
        this._controlador.registrarNotificacion(datos);
        // La terminal terminó un comando: "Terminó", con su propio aviso.
        if (datos.terminal && ajuste(AJUSTES.AVISAR_TERMINAL)) {
            this._controlador.agregarAlerta({tipo: TIPOS_ALERTA.TERMINAL, clave: datos.id, duracionMs: TIEMPO_ALERTA_TERMINAL_MS, datos});
            return;
        }
        const esChat = datos.aplicacion.esChat;
        const {cantidad, mensajes} = esChat
            ? this._conversaciones.contar(datos.claveConversacion, datos.detalle)
            : {cantidad: 1, mensajes: [datos.detalle]};
        this._controlador.agregarAlerta({
            tipo: TIPOS_ALERTA.NOTIFICACION,
            // Misma clave = la alerta del chat se actualiza en lugar de crear otra.
            clave: esChat ? `chat-${datos.claveConversacion}` : datos.id,
            duracionMs: ajuste(AJUSTES.DURACION_NOTIFICACIONES_MS),
            datos: {...datos, cantidad, mensajes},
        });
    }

    /**
     * Cambió la ventana en primer plano. Si acaba de pasar al frente una app de chat, sus
     * mensajes salen de la lista y de la alerta.
     * @param {{titulo: string, idApp: string}} ventana
     */
    _alCambiarVentanaAlFrente(ventana) {
        const idApp = this._chatAlFrente.alCambiarVentana(ventana);
        if (!idApp)
            return;
        const quitadas = this._controlador.quitarNotificacionesDeApp(idApp);
        for (const clave of new Set(quitadas.map(notificacion => notificacion.claveConversacion))) {
            this._conversaciones.olvidar(clave);
            this._controlador.descartarAlerta(`chat-${clave}`);
        }
    }

    /** Windows quitó una notificación (se leyó o se cerró): fuera de recientes y de la alerta. */
    _alQuitarNotificacion(id) {
        this._controlador.quitarNotificacion(id);
        this._controlador.descartarAlerta(id);
    }

    /**
     * El usuario abrió o quitó notificaciones desde la isla.
     * @param {string[]} ids
     * @param {object} [datos] - Si era de un chat, ese chat empieza de cero.
     */
    _quitarNotificaciones(ids, datos = null) {
        for (const id of ids)
            this._controlador.quitarNotificacion(id);
        if (datos?.aplicacion?.esChat) {
            this._conversaciones.olvidar(datos.claveConversacion);
            this._controlador.descartarAlerta(`chat-${datos.claveConversacion}`);
        }
    }

    /**
     * Abre la ventana "Responder" con ese chat y sus últimos mensajes (no en modo privado).
     * @param {object} datos - La notificación más nueva del chat.
     */
    _abrirRespuesta(datos) {
        const clave = datos.claveConversacion;
        // Todo el chat: la lista lo agrupa igual (la más nueva primero).
        const delChat = this._controlador.notificacionesRecientes
            .filter(notificacion => notificacion.claveConversacion === clave);
        const ids = delChat.length > 0 ? delChat.map(notificacion => notificacion.id) : [datos.id];
        const mensajes = ajuste(AJUSTES.NOTIFICACIONES_PRIVADAS) ? [] : delChat
            .map(notificacion => notificacion.detalle)
            .filter(Boolean)
            .slice(0, MENSAJES_EN_ALERTA)
            .reverse();
        this._controlador.establecerExpandido(false);
        this._controlador.descartarAlerta(`chat-${clave}`);
        this._respuestas.abrir({
            titulo: datos.titulo,
            nombreApp: datos.aplicacion?.nombre ?? '',
            aplicacion: datos.aplicacion ?? null,
            imagen: datos.imagen ?? null,
            iconoApp: datos.iconoApp ?? null,
            mensajes,
            claveConversacion: clave,
            ids,
        });
    }

    /**
     * La ventana "Responder" envió: ese chat sale de las notificaciones (ya se contestó).
     * @param {{claveConversacion?: string, ids?: string[]}} datos
     */
    _alEnviarRespuesta({claveConversacion, ids = []}) {
        registrarInfo('Respuesta enviada desde la isla.');
        if (!claveConversacion)
            return;
        this._quitarNotificaciones(ids, {aplicacion: {esChat: true}, claveConversacion});
    }

    _alCambiarTemporizador(resumen) {
        this._controlador.actualizarTemporizador(resumen);
        if (resumen.estado === ESTADOS_TEMPORIZADOR.TERMINADO) {
            this._controlador.agregarAlerta({
                tipo: TIPOS_ALERTA.TEMPORIZADOR, clave: 'temporizador', duracionMs: TIEMPO_ALERTA_TEMPORIZADOR_MS, datos: resumen,
            });
        } else {
            this._controlador.descartarAlerta('temporizador');
        }
    }

    /**
     * Toca el aviso de un evento: alerta en la isla con los pitidos del temporizador. Con
     * "Mostrar el texto de los mensajes" apagado, no se ve el título (como en los mensajes).
     * @param {object} evento - De nucleo/dominio/eventos.js.
     */
    _alAvisarEvento(evento) {
        const privado = ajuste(AJUSTES.NOTIFICACIONES_PRIVADAS);
        this._controlador.agregarAlerta({
            tipo: TIPOS_ALERTA.RECORDATORIO, clave: `recordatorio-${evento.id}`, duracionMs: TIEMPO_ALERTA_RECORDATORIO_MS,
            datos: {titulo: privado ? 'Recordatorio' : evento.titulo, detalle: textoAviso(evento, Date.now())},
        });
        intentar('recordatorio: sonido', sonarAlarma);
    }

    _accionesControles() {
        // Las acciones se arman antes que los servicios: se busca el servicio al usarlas.
        const servicio = new Proxy({}, {get: (_, nombre) => (...argumentos) => this._controles[nombre](...argumentos)});
        const cerrandoLaIsla = accion => () => {
            this._controlador.establecerExpandido(false);
            accion();
        };
        return {
            alternarWifi: () => servicio.alternarWifi(),
            alternarBluetooth: () => servicio.alternarBluetooth(),
            establecerVolumen: nivel => servicio.establecerVolumen(nivel),
            alternarSilencio: () => servicio.alternarSilencio(),
            establecerBrillo: (id, nivel) => servicio.establecerBrillo(id, nivel),
            bloquear: cerrandoLaIsla(() => servicio.bloquear()),
            suspender: cerrandoLaIsla(() => servicio.suspender()),
            apagar: cerrandoLaIsla(() => servicio.apagar()),
            abrirConfiguracion: cerrandoLaIsla(() => servicio.abrirConfiguracion()),
            abrirAjustesWifi: cerrandoLaIsla(() => servicio.abrirAjustesWifi()),
            abrirAjustesBluetooth: cerrandoLaIsla(() => servicio.abrirAjustesBluetooth()),
            vigilarRedes: alCambiar => servicio.vigilarRedes(alCambiar),
            dejarDeVigilarRedes: () => servicio.dejarDeVigilarRedes(),
            conectarRed: nombre => servicio.conectarRed(nombre),
            vigilarDispositivos: alCambiar => servicio.vigilarDispositivos(alCambiar),
            dejarDeVigilarDispositivos: () => servicio.dejarDeVigilarDispositivos(),
            alternarDispositivo: cerrandoLaIsla(() => servicio.alternarDispositivo()),
            vigilarApps: alCambiar => servicio.vigilarApps(alCambiar),
            dejarDeVigilarApps: () => servicio.dejarDeVigilarApps(),
            establecerVolumenApp: (id, nivel) => servicio.establecerVolumenApp(id, nivel),
            alternarSilencioApp: id => servicio.alternarSilencioApp(id),
            abrirAjustesSonido: cerrandoLaIsla(() => servicio.abrirAjustesSonido()),
            refrescar: () => servicio.refrescar(),
        };
    }

    _alConectarAudifonos(dispositivo, conectado) {
        this._controlador.agregarAlerta({
            tipo: TIPOS_ALERTA.BLUETOOTH,
            clave: `bluetooth-${dispositivo.ruta}`,
            duracionMs: TIEMPO_ALERTA_BLUETOOTH_MS,
            datos: {
                titulo: dispositivo.nombre,
                detalle: conectado ? 'Conectados' : 'Desconectados',
                bateria: dispositivo.bateria,
                airpods: conectado ? dispositivo.airpods : null,
                modelo: dispositivo.modelo,
                conectado,
            },
        });
    }

    _alCambiarEnergia(evento, datos) {
        if (!ajuste(AJUSTES.AVISAR_CARGADOR))
            return;
        this._controlador.agregarAlerta({
            tipo: TIPOS_ALERTA.ENERGIA, clave: 'energia', duracionMs: TIEMPO_ALERTA_ENERGIA_MS,
            datos: {...datos, enchufado: evento === EVENTOS_ENERGIA.ENCHUFADO},
        });
    }

    _alCambiarIndicador(datos) {
        if (!ajuste(AJUSTES.MOSTRAR_VOLUMEN_BRILLO))
            return;
        this._controlador.agregarAlerta({
            tipo: TIPOS_ALERTA.INDICADOR, clave: `indicador-${datos.tipo}`, duracionMs: TIEMPO_ALERTA_INDICADOR_MS, sinCola: true, datos,
        });
    }

    /**
     * Una descarga terminó: "Descarga lista" y, con la bandeja encendida, el archivo a ella
     * (desde ahí se arrastra a otra app).
     * @param {string} nombre - En la carpeta Descargas.
     */
    async _alTerminarDescarga(nombre) {
        const ruta = this._descargas.rutaDe(nombre);
        if (!ruta)
            return;
        const descritos = await this._receptorArchivos.describir([ruta]);
        const archivos = descritos.length > 0 ? descritos : [{ruta, nombre, carpeta: false, icono: null}];
        const entrada = ajuste(AJUSTES.BANDEJA_ARCHIVOS) ? this._bandeja.agregar(archivos) : null;
        this._controlador.agregarAlerta({
            tipo: TIPOS_ALERTA.BANDEJA, clave: 'descarga', duracionMs: DESCARGAS.TIEMPO_ALERTA_MS,
            datos: {fase: FASES_BANDEJA.DESCARGADO, archivos: entrada?.archivos ?? archivos},
        });
    }

    /** Las notas rápidas (de los ajustes) al controlador. */
    _informarNotas() {
        this._controlador.actualizarNotas({
            activas: Boolean(ajuste(AJUSTES.NOTAS_RAPIDAS)),
            lista: notasValidas(ajuste(AJUSTES.NOTAS)),
        });
    }

    /**
     * Hay (o ya no hay) archivos encima de la isla: crece para recibirlos.
     * @param {boolean} encima
     */
    _alArrastrarArchivos(encima) {
        if (encima) {
            this._faseBandeja = FASES_BANDEJA.SOLTAR;
            this._destinoSoltado = 'bandeja';
            this._controlador.establecerExpandido(false);
            this._mostrarSoltar();
            // Con el celular al alcance, también se puede soltar sobre él. Se mira otra vez (KDE
            // Connect tarda un poco): si llegó o se fue, la isla lo muestra.
            if (ajuste(AJUSTES.CELULAR)) {
                const antes = Boolean(this._telefono.celular);
                this._telefono.buscar().then(protegido('bandeja: celular al alcance', celular => {
                    if (this._faseBandeja === FASES_BANDEJA.SOLTAR && Boolean(celular) !== antes)
                        this._mostrarSoltar();
                })).catch(error => registrarError('bandeja: buscar el celular', error));
            }
        } else {
            this._vecesArrastre++;
            this._isla.retirarArrastre();
            if (this._faseBandeja === FASES_BANDEJA.SOLTAR) {
                this._faseBandeja = null;
                this._controlador.descartarAlerta('bandeja');
            }
        }
    }

    /**
     * La miniatura de lo que se arrastra, para su copia encima de la isla (la del primero).
     * @param {string[]} rutas
     */
    async _mostrarArrastre(rutas) {
        const vez = ++this._vecesArrastre;
        const [archivo] = await this._receptorArchivos.describir(rutas.slice(0, 1));
        // Si ya salió (o empezó otro arrastre), esta imagen no sirve.
        if (vez === this._vecesArrastre)
            this._isla.mostrarArrastre(archivo?.icono ?? null);
    }

    /** "Suéltalo aquí", con el destino Celular si está al alcance. */
    _mostrarSoltar() {
        this._controlador.agregarAlerta({
            tipo: TIPOS_ALERTA.BANDEJA, clave: 'bandeja', duracionMs: BANDEJA.TIEMPO_MAXIMO_SOLTAR_MS, sinCola: true,
            datos: {fase: FASES_BANDEJA.SOLTAR, celular: Boolean(ajuste(AJUSTES.CELULAR) && this._telefono.celular)},
        });
    }

    /**
     * Se soltaron archivos en la isla: a la bandeja (y la isla los "traga") o, si se soltaron
     * sobre "Celular", al celular.
     * @param {object[]} archivos - [{ruta, nombre, carpeta, icono}]
     */
    _alSoltarArchivos(archivos) {
        if (this._destinoSoltado === 'celular' && this._telefono.celular) {
            this._destinoSoltado = 'bandeja';
            this._enviarAlCelular(archivos).catch(error => registrarError('celular: enviar', error));
            return;
        }
        const entrada = this._bandeja.agregar(archivos);
        if (!entrada) {
            this._alArrastrarArchivos(false);
            return;
        }
        this._faseBandeja = FASES_BANDEJA.GUARDADO;
        this._controlador.agregarAlerta({
            tipo: TIPOS_ALERTA.BANDEJA, clave: 'bandeja', duracionMs: BANDEJA.TIEMPO_ALERTA_GUARDADO_MS,
            datos: {fase: FASES_BANDEJA.GUARDADO, archivos: entrada.archivos},
        });
    }

    /**
     * El atajo de la bandeja: lo copiado, a la bandeja. Archivos copiados tal cual; un texto o
     * una imagen, en un archivo de la isla (así se pueden arrastrar a otra app).
     */
    /** La letra de LRCLIB, solo con el ajuste encendido (para la página Música y el widget). */
    _obtenerLetras(pista) {
        return ajuste(AJUSTES.LETRAS_CANCIONES) && this._letras ? this._letras.obtener(pista) : Promise.resolve(null);
    }

    async _guardarCopiadoEnBandeja() {
        if (!ajuste(AJUSTES.BANDEJA_ARCHIVOS))
            return;
        const rutas = await this._guardadorCopiado.guardar();
        if (!rutas.length) {
            registrarInfo('Bandeja: no había nada copiado que guardar.');
            return;
        }
        const archivos = await this._receptorArchivos.describir(rutas.slice(0, BANDEJA.MAXIMO_ARCHIVOS));
        const entrada = this._bandeja.agregar(archivos);
        if (!entrada)
            return;
        this._faseBandeja = FASES_BANDEJA.GUARDADO;
        this._controlador.agregarAlerta({
            tipo: TIPOS_ALERTA.BANDEJA, clave: 'bandeja', duracionMs: BANDEJA.TIEMPO_ALERTA_GUARDADO_MS,
            datos: {fase: FASES_BANDEJA.GUARDADO, archivos: entrada.archivos},
        });
    }

    /** Archivos de la bandeja al celular (KDE Connect): "Enviado al celular" o el fallo. */
    async _enviarAlCelular(archivos) {
        this._controlador.establecerExpandido(false);
        this._faseBandeja = FASES_BANDEJA.ENVIADO;
        this._controlador.agregarAlerta({
            tipo: TIPOS_ALERTA.BANDEJA, clave: 'bandeja', duracionMs: BANDEJA.TIEMPO_ALERTA_GUARDADO_MS,
            datos: {fase: FASES_BANDEJA.ENVIADO, archivos},
        });
        if (!await this._telefono.enviar(archivos.map(archivo => archivo.ruta)))
            this._controlador.avisarTelefono({titulo: 'Celular', detalle: 'No se pudo enviar'});
    }

    _alCopiar(datos) {
        if (!ajuste(AJUSTES.AVISAR_COPIADO))
            return;
        this._controlador.agregarAlerta({
            tipo: TIPOS_ALERTA.PORTAPAPELES, clave: 'portapapeles', duracionMs: TIEMPO_ALERTA_PORTAPAPELES_MS, sinCola: true, datos,
        });
    }
}

const aplicacion = new AplicacionIsla();
aplicacion.iniciar().catch(error => registrarError('inicio de la isla', error));
