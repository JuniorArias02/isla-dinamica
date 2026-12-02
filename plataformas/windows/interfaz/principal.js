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
    TIEMPO_ALERTA_ENERGIA_MS, TIEMPO_ALERTA_INDICADOR_MS, TIEMPO_ALERTA_PORTAPAPELES_MS,
    TIEMPO_ALERTA_TEMPORIZADOR_MS, TIEMPO_ALERTA_RECORDATORIO_MS, TIPOS_ALERTA, ESTADOS_TEMPORIZADOR,
    MODOS_CLIMA, MENSAJES_EN_ALERTA,
} from './logica/constantes.js';
import {textoAviso} from './nucleo/dominio/eventos.js';
import {lugarValido} from './nucleo/ajustes.js';
import {fijarDestinoRegistro, protegido, intentar, registrarError, registrarInfo} from './nucleo/registro.js';
import {Temporizador} from './nucleo/dominio/temporizador.js';
import {AjustesCompartidos} from './servicios/ajustesCompartidos.js';
import {ServicioClima} from './servicios/clima.js';
import {MonitorEnergia, EVENTOS_ENERGIA} from './servicios/energia.js';
import {MonitorMultimedia} from './servicios/musica.js';
import {MonitorNotificaciones} from './servicios/notificaciones.js';
import {MonitorPortapapeles} from './servicios/portapapeles.js';
import {programador, crearDestinoRegistro, sonarAlarma} from './servicios/plataforma.js';
import {ServicioRecordatorios} from './servicios/recordatorios.js';
import {ServicioRespuestas} from './servicios/respuestas.js';
import {hayNativo} from './servicios/puente.js';
import {MonitorReloj} from './servicios/reloj.js';
import {ServicioVentana} from './servicios/ventana.js';
import {CapturadorVolumen} from './servicios/volumen.js';
import {IslaUI} from './ui/isla.js';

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
        this._limpiezas.push(alCambiarAjuste(AJUSTES.NOTIFICACIONES_PRIVADAS, protegido('ajuste: privacidad', () => this._controlador.refrescar())));
        this._controlador.establecerCaducidadNotificaciones(ajuste(AJUSTES.CADUCIDAD_NOTIFICACIONES_MIN));
        this._limpiezas.push(alCambiarAjuste(AJUSTES.CADUCIDAD_NOTIFICACIONES_MIN, protegido('ajuste: caducidad',
            minutos => this._controlador.establecerCaducidadNotificaciones(minutos))));
        for (const clave of [AJUSTES.CLIMA_MODO, AJUSTES.CLIMA_LUGAR, AJUSTES.CLIMA_UNIDAD])
            this._limpiezas.push(alCambiarAjuste(clave, protegido('ajuste: clima', () => this._configurarClima())));

        // Capa 3: servicios.
        this._reloj = new MonitorReloj(protegido('reloj → controlador', reloj => {
            this._controlador.actualizarReloj(reloj);
            // Los avisos de eventos caen en minutos exactos: se revisan con cada minuto del reloj.
            this._recordatorios?.revisar();
        }));
        this._multimedia = new MonitorMultimedia(
            protegido('multimedia → controlador', pista => this._controlador.actualizarPista(pista)),
            protegido('audio → controlador', audio => this._controlador.actualizarAudio(audio)));
        this._temporizador = new Temporizador(protegido('temporizador → controlador', resumen => this._alCambiarTemporizador(resumen)), {
            programador, sonar: sonarAlarma,
        });
        this._energia = new MonitorEnergia(protegido('energía → controlador', (evento, datos) => this._alCambiarEnergia(evento, datos)));
        this._volumen = new CapturadorVolumen(protegido('volumen → controlador', datos => this._alCambiarIndicador(datos)));
        this._portapapeles = new MonitorPortapapeles(protegido('portapapeles → controlador', datos => this._alCopiar(datos)));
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

        this._controlador.actualizarPista(null);
        this._reloj.iniciar();
        // Cada servicio por separado: si uno falla en este Windows, los demás siguen.
        for (const [nombre, servicio] of [
            ['ventana', this._ventana], ['multimedia', this._multimedia], ['energía', this._energia],
            ['volumen', this._volumen], ['portapapeles', this._portapapeles], ['notificaciones', this._notificaciones],
            ['ajustes compartidos', this._ajustesCompartidos], ['clima', this._clima],
            ['recordatorios', this._recordatorios], ['respuestas', this._respuestas],
        ])
            servicio.iniciar().catch(error => registrarError(`inicio: ${nombre}`, error));
        this._configurarClima();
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
            ['temporizador', () => this._temporizador.destruir()],
            ['energía', () => this._energia.destruir()],
            ['volumen', () => this._volumen.destruir()],
            ['portapapeles', () => this._portapapeles.destruir()],
            ['notificaciones', () => this._notificaciones.destruir()],
            ['clima', () => this._clima.destruir()],
            ['recordatorios', () => this._recordatorios.destruir()],
            ['respuestas', () => this._respuestas.destruir()],
            ['ajustes compartidos', () => this._ajustesCompartidos.destruir()],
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
                pausar: () => this._temporizador.pausar(),
                reanudar: () => this._temporizador.reanudar(),
                sumar: ms => this._temporizador.sumar(ms),
                cancelar: () => this._temporizador.cancelar(),
                repetir: () => {
                    controlador().descartarAlerta('temporizador');
                    this._temporizador.iniciar(ajuste(AJUSTES.ULTIMA_DURACION_TEMPORIZADOR_S) * 1000);
                },
            },
            calendario: {
                nuevoEvento: dia => {
                    controlador().establecerExpandido(false);
                    this._ventana.abrirEvento(dia);
                },
            },
            clima: {
                elegirCiudad: () => this._ventana.abrirAjustes(),
                actualizar: () => this._clima.actualizar(),
            },
            zonaCambiada: zona => this._ventana.fijarZona(zona),
            cambiarEstilo: estilo => guardarAjuste(AJUSTES.ESTILO_ISLA, estilo),
            abrirAjustes: () => this._ventana.abrirAjustes(),
            ocultar: () => this._ventana.ocultar(),
            abrirRegistro: () => this._ventana.abrirRegistro(),
            salir: () => {
                this.destruir();
                this._ventana.salir();
            },
        };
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
        this._controlador.actualizarClima({...estado, enReposo: modo === MODOS_CLIMA.REPOSO});
    }

    /**
     * Llega una notificación: se guarda en recientes y se muestra como alerta (como en Ubuntu).
     * Los mensajes del mismo chat se agrupan en una sola alerta ("3 mensajes nuevos").
     * @param {object} datos - Datos normalizados (logica/notificaciones.js).
     */
    _alRecibirNotificacion(datos) {
        this._controlador.registrarNotificacion(datos);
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
