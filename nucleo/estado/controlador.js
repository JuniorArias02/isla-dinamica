// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * ControladorIsla — Capa 2 de la arquitectura.
 *
 * Es la máquina de estados de la isla. Recibe datos de los servicios
 * (Bluetooth, multimedia, notificaciones) y órdenes del usuario (abrir,
 * cerrar, mantener una alerta), decide qué debe mostrarse según las
 * prioridades y le entrega a la interfaz una "vista" (objeto plano).
 *
 * Estados:
 *   REPOSO      → no hay nada que mostrar.
 *   MULTIMEDIA  → hay un reproductor sonando (estado base con música).
 *   ALERTA      → alerta temporal (notificación o Bluetooth) durante unos segundos.
 *   EXPANDIDO   → el usuario abrió la tarjeta; las alertas esperan en cola.
 *
 * Es parte del núcleo: no sabe en qué plataforma corre (ni GNOME, ni Windows). Los
 * temporizadores le llegan con el contrato Programador (ver contratos.js).
 */

import {
    ACTIVIDADES,
    ORDEN_ACTIVIDADES,
    VISTAS_COMPACTAS,
    ESTADOS_TEMPORIZADOR,
    ESTADOS,
    PRIORIDADES,
    MAXIMO_ALERTAS_EN_COLA,
    MAXIMO_NOTIFICACIONES_RECIENTES,
    TIEMPO_EXTRA_ALERTA_TRAS_HOVER_MS,
    TIPOS_ALERTA,
    TIEMPO_ALERTA_LLAMADA_MS,
    TIEMPO_MAXIMO_LLAMADA_SONANDO_MS,
} from '../constantes.js';
import {registrarDepuracion, registrarError} from '../registro.js';

const MS_POR_MINUTO = 60 * 1000;

/**
 * @typedef {object} Vista
 * @property {string} estado - Uno de ESTADOS.
 * @property {object|null} alerta - Alerta visible ({tipo, clave, orden, datos}).
 * @property {object|null} pista - Pista activa del servicio multimedia.
 * @property {object|null} audio - Audio de un chat sonando (nota de voz), aparte de la música.
 * @property {object[]} dispositivos - Dispositivos de audio Bluetooth conectados.
 * @property {{hora: string, fecha: string}|null} reloj - Hora y fecha actuales.
 * @property {{estado: string, lugar: object|null, datos: object|null, actualizadoMs: number, enReposo: boolean}|null} clima
 *   Clima de la ciudad elegida (null si el usuario no lo quiere ver).
 * @property {object[]} notificaciones - Recientes, la más nueva primero.
 * @property {boolean} respuestasListas - Se pueden responder chats desde la isla (el complemento
 *   del navegador está conectado; ver nucleo/dominio/respuestas.js).
 * @property {{estado: string, totalMs: number, restanteMs: number}|null} temporizador
 * @property {{microfono: boolean, camara: boolean, pantalla: boolean}} privacidad - Qué se está usando.
 * @property {{noMolestar: boolean, avion: boolean}} modos - "No molestar" y modo avión.
 * @property {{hayCalendarios: boolean, inicioSemana: number, eventos: object[]}} calendario - Eventos del mes.
 * @property {{grabando: boolean, transcurridoMs: number}} grabacion - Grabación de pantalla en curso.
 * @property {{enLlamada: boolean, id: string|null, nombre: string, transcurridoMs: number, silenciado: boolean}} llamada
 *   Llamada o videollamada en curso.
 * @property {{principal: string, secundaria: string|null, vistas: string[]}} actividades -
 *   Qué va en la cápsula, qué en el círculo y entre qué vistas se puede deslizar (valores de ACTIVIDADES).
 */

export class ControladorIsla {
    /**
     * @param {import('../contratos.js').Interfaz} interfaz - Objeto con el método `mostrarVista(vista)`.
     * @param {object} plataforma
     * @param {import('../contratos.js').Programador} plataforma.programador - Temporizadores de una sola vez.
     */
    constructor(interfaz, {programador}) {
        this._interfaz = interfaz;
        this._programador = programador;

        this._estado = ESTADOS.REPOSO;
        this._expandido = false;

        /** @type {object|null} Pista activa (o null si no hay reproductor). */
        this._pista = null;
        /** Audio de un chat que suena (nota de voz): va aparte de la música. */
        this._audio = null;
        /** Llamada que suena: {clave, datos}. Si su alerta no se ve, queda en el círculo. */
        this._llamadaEntrante = null;
        this._idFinLlamadaEntrante = null;

        /** @type {object[]} Dispositivos de audio conectados. */
        this._dispositivos = [];

        /** @type {{hora: string, fecha: string}|null} Hora y fecha actuales. */
        this._reloj = null;

        /** Clima (null si está apagado). */
        this._clima = null;

        /** @type {object[]} Notificaciones recientes (la más nueva primero). */
        this._notificaciones = [];
        /** Minutos que una notificación sigue en la lista (0 = nunca caduca). */
        this._caducidadMin = 0;
        /** Temporizador de una sola vez hasta que caduque la más vieja. */
        this._idCaducidad = null;
        /** El complemento del navegador está conectado (responder desde la isla). */
        this._respuestasListas = false;

        /** @type {{estado: string, totalMs: number, restanteMs: number}|null} */
        this._temporizador = null;

        /** @type {{microfono: boolean, camara: boolean, pantalla: boolean}} */
        this._privacidad = {microfono: false, camara: false, pantalla: false};
        this._modos = {noMolestar: false, avion: false};
        this._calendario = {hayCalendarios: false, inicioSemana: 1, eventos: []};
        this._grabacion = {grabando: false, transcurridoMs: 0};
        this._llamada = {enLlamada: false, id: null, nombre: '', transcurridoMs: 0, silenciado: false};

        /** @type {string|null} Actividad que el usuario eligió ver en la cápsula (ACTIVIDADES). */
        this._actividadPreferida = null;

        /** @type {object|null} Alerta que se está mostrando ahora mismo. */
        this._alertaActual = null;

        /** @type {object[]} Alertas en espera, ordenadas por prioridad. */
        this._colaAlertas = [];

        this._idTemporizadorAlerta = null;
        this._contadorAlertas = 0;
    }

    /** @returns {string} Estado visual actual (uno de ESTADOS). */
    get estado() {
        return this._estado;
    }

    /** @returns {object[]} Notificaciones recientes (la más nueva primero). */
    get notificacionesRecientes() {
        return this._notificaciones;
    }

    /** @returns {object|null} Alerta visible en este momento. */
    get alertaActual() {
        return this._alertaActual;
    }

    // ───────────────────────── Datos de los servicios ─────────────────────────

    /**
     * Agrega una alerta temporal. Si la isla está libre se muestra al instante;
     * si hay otra alerta o la tarjeta está abierta, queda en cola por prioridad.
     *
     * @param {object} alerta
     * @param {string} alerta.tipo - Uno de TIPOS_ALERTA.
     * @param {string} [alerta.clave] - Identificador para actualizar o descartar la alerta luego.
     * @param {number} alerta.duracionMs - Tiempo en pantalla.
     * @param {object} alerta.datos - Contenido a mostrar (icono, título, detalle...).
     * @param {boolean} [alerta.sinCola=false] - Si no se puede mostrar YA, se descarta
     *   (ej. volumen o "Copiado": mostrarlos más tarde no tendría sentido).
     */
    agregarAlerta(alerta) {
        const nueva = {
            ...alerta,
            prioridad: PRIORIDADES[alerta.tipo] ?? 0,
            orden: this._contadorAlertas++,
        };

        // Una alerta con la misma clave reemplaza a la anterior (ej. conectar/desconectar rápido).
        if (nueva.clave) {
            this._colaAlertas = this._colaAlertas.filter(a => a.clave !== nueva.clave);
            if (this._alertaActual?.clave === nueva.clave) {
                this._mostrarAlerta(nueva);
                return;
            }
        }

        // Una alerta más prioritaria interrumpe a la actual; la interrumpida vuelve a la cola
        // (salvo las "sin cola", que solo tienen sentido en el momento).
        if (this._alertaActual && !this._expandido &&
            nueva.prioridad > this._alertaActual.prioridad) {
            if (!this._alertaActual.sinCola)
                this._encolar(this._alertaActual);
            this._mostrarAlerta(nueva);
            return;
        }

        if (!this._alertaActual && !this._expandido) {
            this._mostrarAlerta(nueva);
            return;
        }

        if (nueva.sinCola)
            return;
        this._encolar(nueva);
    }

    /**
     * Actualiza el contenido de una alerta (visible o en cola) sin reiniciar su tiempo.
     * Útil cuando la batería de los AirPods llega un instante después de conectar.
     *
     * @param {string} clave - Clave de la alerta.
     * @param {object} datosNuevos - Campos a reemplazar en `datos`.
     */
    actualizarAlerta(clave, datosNuevos) {
        const enCola = this._colaAlertas.find(a => a.clave === clave);
        if (enCola)
            enCola.datos = {...enCola.datos, ...datosNuevos};

        if (this._alertaActual?.clave === clave) {
            this._alertaActual.datos = {...this._alertaActual.datos, ...datosNuevos};
            this._emitirVista();
        }
    }

    /**
     * Elimina una alerta (por ejemplo, una notificación que el usuario ya cerró o pulsó).
     * @param {string} clave - Clave de la alerta.
     */
    descartarAlerta(clave) {
        this._colaAlertas = this._colaAlertas.filter(a => a.clave !== clave);
        if (this._alertaActual?.clave === clave)
            this._finalizarAlerta();
    }

    /**
     * Informa la pista activa. `null` significa que no hay reproductor.
     * @param {object|null} pista - Datos normalizados del servicio multimedia.
     */
    actualizarPista(pista) {
        this._pista = pista;
        this._emitirVista();
    }

    /**
     * Audio de un chat que suena (nota de voz de WhatsApp). `null` si no hay.
     * @param {object|null} audio - Misma forma que una pista (con tipo AUDIO).
     */
    actualizarAudio(audio) {
        this._audio = audio;
        this._emitirVista();
    }

    /**
     * Empieza a sonar una llamada: su alerta se muestra y, mientras suene, si la alerta
     * se oculta, la llamada queda en el círculo.
     * @param {{clave: string, datos: object}} llamada - Clave y datos de su alerta.
     */
    registrarLlamadaEntrante({clave, datos}) {
        this._cancelarFinLlamadaEntrante();
        this._llamadaEntrante = {clave, datos};
        // Por si la app nunca quita su aviso: el círculo no se queda para siempre.
        this._idFinLlamadaEntrante = this._programador.programar(TIEMPO_MAXIMO_LLAMADA_SONANDO_MS, () => {
            this._idFinLlamadaEntrante = null;
            try {
                this.quitarLlamadaEntrante(clave);
            } catch (error) {
                registrarError('controlador: fin de la llamada que suena', error);
            }
        });
        this.agregarAlerta({tipo: TIPOS_ALERTA.LLAMADA, clave, duracionMs: TIEMPO_ALERTA_LLAMADA_MS, datos});
    }

    /**
     * La llamada dejó de sonar (se contestó, se rechazó o colgó quien llamaba).
     * @param {string} clave
     */
    quitarLlamadaEntrante(clave) {
        this.descartarAlerta(clave);
        if (this._llamadaEntrante?.clave !== clave)
            return;
        this._cancelarFinLlamadaEntrante();
        this._llamadaEntrante = null;
        this._emitirVista();
    }

    /** Tocar el círculo de la llamada que suena: vuelve su alerta con los botones. */
    mostrarLlamadaEntrante() {
        const llamada = this._llamadaEntrante;
        if (!llamada)
            return;
        this.agregarAlerta({
            tipo: TIPOS_ALERTA.LLAMADA, clave: llamada.clave, duracionMs: TIEMPO_ALERTA_LLAMADA_MS, datos: llamada.datos,
        });
    }

    _cancelarFinLlamadaEntrante() {
        if (this._idFinLlamadaEntrante) {
            this._programador.cancelar(this._idFinLlamadaEntrante);
            this._idFinLlamadaEntrante = null;
        }
    }

    /**
     * Informa los dispositivos de audio Bluetooth conectados.
     * @param {object[]} dispositivos
     */
    actualizarDispositivos(dispositivos) {
        this._dispositivos = dispositivos;
        this._emitirVista();
    }

    /**
     * Informa la hora y la fecha (cada minuto).
     * @param {{hora: string, fecha: string}} reloj
     */
    actualizarReloj(reloj) {
        this._reloj = reloj;
        this._emitirVista();
    }

    /**
     * Informa el clima (o null si el usuario lo apagó).
     * @param {object|null} clima
     */
    actualizarClima(clima) {
        this._clima = clima;
        this._emitirVista();
    }

    /**
     * Guarda una notificación en la lista de recientes (página "Notificaciones").
     * @param {object} notificacion - Datos del capturador (con `id`).
     */
    registrarNotificacion(notificacion) {
        this._notificaciones = [notificacion, ...this._notificaciones.filter(n => n.id !== notificacion.id)]
            .slice(0, MAXIMO_NOTIFICACIONES_RECIENTES);
        this._programarCaducidad();
        this._emitirVista();
    }

    /**
     * Cuánto tiempo sigue una notificación en la lista (ajuste del usuario). Las que ya
     * pasaron ese tiempo salen al momento.
     * @param {number} minutos - 0 = nunca caducan.
     */
    establecerCaducidadNotificaciones(minutos) {
        this._caducidadMin = Math.max(0, Number(minutos) || 0);
        this._quitarCaducadas();
    }

    /**
     * El complemento del navegador se conectó o se fue: con él se puede responder desde la isla.
     * @param {boolean} listas
     */
    establecerRespuestasListas(listas) {
        if (this._respuestasListas === Boolean(listas))
            return;
        this._respuestasListas = Boolean(listas);
        this._emitirVista();
    }

    /**
     * El usuario abrió una app de chat (pasó al frente): sus mensajes ya se vieron allí y
     * salen de la lista.
     * @param {string} idApp - `aplicacion.id` de las notificaciones (ej. "whatsapp").
     * @returns {object[]} Las notificaciones quitadas (para olvidar sus chats y alertas).
     */
    quitarNotificacionesDeApp(idApp) {
        const quitadas = this._notificaciones.filter(n => n.aplicacion?.id === idApp);
        if (quitadas.length === 0)
            return [];
        this._notificaciones = this._notificaciones.filter(n => n.aplicacion?.id !== idApp);
        this._programarCaducidad();
        this._emitirVista();
        return quitadas;
    }

    /**
     * Quita una notificación de la lista (se cerró, se abrió o se descartó).
     * @param {string} id
     */
    quitarNotificacion(id) {
        const antes = this._notificaciones.length;
        this._notificaciones = this._notificaciones.filter(n => n.id !== id);
        if (this._notificaciones.length !== antes) {
            this._programarCaducidad();
            this._emitirVista();
        }
    }

    /**
     * Estado del temporizador de la isla (cada segundo mientras corre).
     * @param {{estado: string, totalMs: number, restanteMs: number}} temporizador
     */
    actualizarTemporizador(temporizador) {
        this._temporizador = temporizador;
        this._emitirVista();
    }

    /**
     * El usuario eligió qué actividad ver en la cápsula (la última página que miró,
     * o tocó el círculo). Se recuerda mientras esa actividad siga activa.
     * @param {string} actividad - ACTIVIDADES.HORA, ACTIVIDADES.MUSICA o ACTIVIDADES.TEMPORIZADOR.
     */
    establecerActividadPreferida(actividad) {
        if (!VISTAS_COMPACTAS.includes(actividad) || actividad === this._actividadPreferida)
            return;
        this._actividadPreferida = actividad;
        registrarDepuracion(`Actividad preferida: ${actividad}`);
        this._emitirVista();
    }

    /**
     * El usuario deslizó sobre la cápsula: pasa a la vista siguiente (+1) o anterior (-1)
     * en el orden de VISTAS_COMPACTAS (hora → música → temporizador).
     * @param {number} direccion - +1 o -1.
     * @returns {boolean} false si ya estaba en el extremo (la UI hace un rebote).
     */
    cambiarVistaCompacta(direccion) {
        // La llamada y la grabación no se pueden quitar de la cápsula: la cápsula rebota.
        if (this._grabacion.grabando || this._llamada.enLlamada)
            return false;
        const {principal, vistas} = this._calcularActividades();
        const siguiente = vistas[vistas.indexOf(principal) + direccion];
        if (!siguiente)
            return false;
        this._actividadPreferida = siguiente;
        registrarDepuracion(`Vista de la cápsula: ${siguiente}`);
        this._emitirVista();
        return true;
    }

    /**
     * Vista que está "al lado" de la actual en la cápsula, para asomarse a ella
     * arrastrando. La lista es circular: con dos vistas, las dos direcciones llevan
     * a la otra; con tres, cada dirección a una distinta.
     * @param {number} direccion - +1 (siguiente) o -1 (anterior) en VISTAS_COMPACTAS.
     * @returns {string|null} La actividad vecina, o null si no hay a dónde ir (o se está grabando).
     */
    vistaVecina(direccion) {
        if (this._grabacion.grabando || this._llamada.enLlamada)
            return null;
        const {principal, vistas} = this._calcularActividades();
        if (vistas.length < 2)
            return null;
        const indice = vistas.indexOf(principal);
        return vistas[(indice + direccion + vistas.length) % vistas.length];
    }

    /**
     * Decide qué va en la cápsula (principal) y qué en el círculo (secundaria).
     *   1. Actividades disponibles: audio de chat sonando, temporizador en marcha/pausa, música sonando.
     *   2. Vistas de la cápsula: la hora (siempre) + las disponibles, en orden VISTAS_COMPACTAS.
     *   3. Principal: la vista preferida del usuario si sigue disponible; si no, la primera
     *      actividad por ORDEN_ACTIVIDADES; si no hay ninguna, la hora.
     *   4. Secundaria: otra actividad (con la hora delante, la primera activa); si no hay,
     *      los auriculares conectados.
     *   5. En llamada o grabando, eso manda en la cápsula. Una llamada que suena con su
     *      alerta oculta ocupa el círculo.
     * @returns {{principal: string, secundaria: string|null, vistas: string[]}}
     */
    _calcularActividades() {
        const estadoTemporizador = this._temporizador?.estado;
        const disponibles = ORDEN_ACTIVIDADES.filter(actividad => {
            if (actividad === ACTIVIDADES.TEMPORIZADOR)
                return estadoTemporizador === ESTADOS_TEMPORIZADOR.CORRIENDO || estadoTemporizador === ESTADOS_TEMPORIZADOR.PAUSADO;
            if (actividad === ACTIVIDADES.MUSICA)
                return Boolean(this._pista?.reproduciendo);
            if (actividad === ACTIVIDADES.AUDIO)
                return Boolean(this._audio?.reproduciendo);
            return false;
        });

        const vistas = VISTAS_COMPACTAS.filter(vista => vista === ACTIVIDADES.HORA || disponibles.includes(vista));
        const principal = vistas.includes(this._actividadPreferida)
            ? this._actividadPreferida
            : disponibles[0] ?? ACTIVIDADES.HORA;
        let secundaria = disponibles.find(actividad => actividad !== principal) ?? null;
        if (!secundaria && this._dispositivos.length > 0)
            secundaria = ACTIVIDADES.AURICULARES;

        // En llamada (o grabando la pantalla): la llamada (o la grabación) manda en la cápsula;
        // lo que iba en ella (si era una actividad) pasa al círculo.
        let resultado = {principal, secundaria, vistas};
        if (this._llamada.enLlamada) {
            const desplazada = principal !== ACTIVIDADES.HORA ? principal : secundaria;
            resultado = {principal: ACTIVIDADES.LLAMADA, secundaria: desplazada, vistas};
        } else if (this._grabacion.grabando) {
            const desplazada = principal !== ACTIVIDADES.HORA ? principal : secundaria;
            resultado = {principal: ACTIVIDADES.GRABACION, secundaria: desplazada, vistas};
        }

        // Una llamada que suena con su alerta oculta va al círculo, por delante de todo.
        const llamadaOculta = this._llamadaEntrante && this._alertaActual?.clave !== this._llamadaEntrante.clave;
        if (llamadaOculta)
            resultado.secundaria = ACTIVIDADES.LLAMADA_ENTRANTE;
        return resultado;
    }

    /**
     * Micrófono, cámara o pantalla en uso (puntitos de privacidad).
     * @param {{microfono: boolean, camara: boolean, pantalla: boolean}} privacidad
     */
    actualizarPrivacidad(privacidad) {
        this._privacidad = privacidad;
        this._emitirVista();
    }

    /**
     * Estado de "No molestar" y del modo avión (el menú del clic derecho lo refleja).
     * @param {{noMolestar: boolean, avion: boolean}} modos
     */
    actualizarModos(modos) {
        this._modos = modos;
        this._emitirVista();
    }

    /**
     * Grabación de pantalla (al empezar, cada segundo y al terminar).
     * @param {{grabando: boolean, transcurridoMs: number}} grabacion
     */
    actualizarGrabacion(grabacion) {
        this._grabacion = grabacion;
        this._emitirVista();
    }

    /**
     * Llamada o videollamada en curso (al empezar, cada segundo, al silenciar y al terminar).
     * @param {{enLlamada: boolean, id: string|null, nombre: string, transcurridoMs: number, silenciado: boolean}} llamada
     */
    actualizarLlamada(llamada) {
        this._llamada = llamada;
        this._emitirVista();
    }

    /**
     * Eventos del calendario de GNOME (página Calendario).
     * @param {{hayCalendarios: boolean, inicioSemana: number, eventos: object[]}} calendario
     */
    actualizarCalendario(calendario) {
        this._calendario = calendario;
        this._emitirVista();
    }

    /** Vacía la lista de recientes. */
    limpiarNotificaciones() {
        if (this._notificaciones.length === 0)
            return;
        this._notificaciones = [];
        this._cancelarCaducidad();
        this._emitirVista();
    }

    // ───────────────────────── Órdenes del usuario ─────────────────────────

    /**
     * Abre o cierra la tarjeta expandida. Mientras está abierta, las alertas
     * nuevas esperan en la cola para no interrumpir al usuario.
     * @param {boolean} abierta
     */
    establecerExpandido(abierta) {
        if (this._expandido === abierta)
            return;

        this._expandido = abierta;

        if (abierta) {
            // La alerta visible vuelve a la cola: se terminará de mostrar al cerrar
            // (las "sin cola" se descartan).
            if (this._alertaActual) {
                this._cancelarTemporizador();
                if (!this._alertaActual.sinCola)
                    this._colaAlertas.unshift(this._alertaActual);
                this._alertaActual = null;
            }
            this._emitirVista();
        } else {
            this._siguienteAlerta();
        }
    }

    /**
     * Congela la alerta visible mientras el puntero está encima y le da un
     * margen extra al salir, para que el usuario alcance a leerla.
     * @param {boolean} mantener
     */
    mantenerAlerta(mantener) {
        if (!this._alertaActual)
            return;

        if (mantener)
            this._cancelarTemporizador();
        else if (!this._idTemporizadorAlerta)
            this._programarFinAlerta(TIEMPO_EXTRA_ALERTA_TRAS_HOVER_MS);
    }

    /** Vuelve a dibujar la isla con los datos actuales (ej. tras cambiar un ajuste). */
    refrescar() {
        this._emitirVista();
    }

    /** Libera temporizadores. Debe llamarse desde disable(). */
    destruir() {
        this._cancelarTemporizador();
        this._cancelarCaducidad();
        this._cancelarFinLlamadaEntrante();
        this._llamadaEntrante = null;
        this._colaAlertas = [];
        this._alertaActual = null;
        this._interfaz = null;
    }

    // ───────────────────────── Métodos privados ─────────────────────────

    /** Quita las notificaciones que pasaron el tiempo del ajuste y programa la siguiente. */
    _quitarCaducadas() {
        if (this._caducidadMin > 0) {
            const limiteMs = Date.now() - this._caducidadMin * MS_POR_MINUTO;
            const vigentes = this._notificaciones.filter(n => (n.marcaTiempoMs ?? Date.now()) > limiteMs);
            if (vigentes.length !== this._notificaciones.length) {
                this._notificaciones = vigentes;
                this._emitirVista();
            }
        }
        this._programarCaducidad();
    }

    /**
     * Temporizador de una sola vez hasta que caduque la notificación más vieja (sin sondeo:
     * si no hay ninguna o no caducan, no hay temporizador).
     */
    _programarCaducidad() {
        this._cancelarCaducidad();
        if (this._caducidadMin <= 0 || this._notificaciones.length === 0)
            return;
        const masVieja = Math.min(...this._notificaciones.map(n => n.marcaTiempoMs ?? Date.now()));
        const esperaMs = Math.max(0, masVieja + this._caducidadMin * MS_POR_MINUTO - Date.now());
        this._idCaducidad = this._programador.programar(esperaMs, () => {
            this._idCaducidad = null;
            this._quitarCaducadas();
        });
    }

    _cancelarCaducidad() {
        if (this._idCaducidad !== null)
            this._programador.cancelar(this._idCaducidad);
        this._idCaducidad = null;
    }

    _encolar(alerta) {
        this._colaAlertas.push(alerta);
        this._colaAlertas.sort((a, b) => b.prioridad - a.prioridad || a.orden - b.orden);

        // Evita que se acumulen alertas viejas si el usuario deja la tarjeta abierta mucho tiempo.
        while (this._colaAlertas.length > MAXIMO_ALERTAS_EN_COLA)
            this._colaAlertas.pop();
    }

    _mostrarAlerta(alerta) {
        this._alertaActual = alerta;
        this._programarFinAlerta(alerta.duracionMs);
        this._emitirVista();
    }

    _programarFinAlerta(milisegundos) {
        this._cancelarTemporizador();
        this._idTemporizadorAlerta = this._programador.programar(milisegundos, () => {
            this._idTemporizadorAlerta = null;
            try {
                this._finalizarAlerta();
            } catch (error) {
                registrarError('controlador: fin de alerta', error);
            }
        });
    }

    _finalizarAlerta() {
        this._cancelarTemporizador();
        this._alertaActual = null;
        this._siguienteAlerta();
    }

    _siguienteAlerta() {
        if (this._expandido)
            return;

        const siguiente = this._colaAlertas.shift();
        if (siguiente)
            this._mostrarAlerta(siguiente);
        else
            this._emitirVista();
    }

    _cancelarTemporizador() {
        if (this._idTemporizadorAlerta) {
            this._programador.cancelar(this._idTemporizadorAlerta);
            this._idTemporizadorAlerta = null;
        }
    }

    /** Calcula el estado según las prioridades y envía la vista a la interfaz. */
    _emitirVista() {
        if (!this._interfaz)
            return;

        let estado;
        if (this._expandido)
            estado = ESTADOS.EXPANDIDO;
        else if (this._alertaActual)
            estado = ESTADOS.ALERTA;
        else if (this._pista?.reproduciendo || this._audio?.reproduciendo)
            estado = ESTADOS.MULTIMEDIA;
        else
            estado = ESTADOS.REPOSO;

        if (estado !== this._estado)
            registrarDepuracion(`Estado: ${this._estado} → ${estado}`);
        this._estado = estado;

        /** @type {Vista} */
        const vista = {
            estado,
            alerta: this._alertaActual,
            pista: this._pista,
            audio: this._audio,
            dispositivos: this._dispositivos,
            reloj: this._reloj,
            clima: this._clima,
            notificaciones: this._notificaciones,
            respuestasListas: this._respuestasListas,
            temporizador: this._temporizador,
            privacidad: this._privacidad,
            modos: this._modos,
            calendario: this._calendario,
            grabacion: this._grabacion,
            llamada: this._llamada,
            actividades: this._calcularActividades(),
        };
        // Un fallo al dibujar no debe romper la máquina de estados.
        try {
            this._interfaz.mostrarVista(vista);
        } catch (error) {
            registrarError(`interfaz: mostrarVista(${estado})`, error);
        }
    }
}
