// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PanelAjustes (capa 1: presentación) — la ventana de Ajustes de Windows (equivale a
 * `prefs.js` de Ubuntu). Lee y guarda con logica/ajustes.js; la isla se entera sola
 * (servicios/ajustesCompartidos.js). Lo que necesita de la red llega en `acciones`.
 *
 *   Clima: dónde mostrarlo · ciudad (buscador) · °C / °F
 *   Isla:  estilo · texto de los mensajes · quitar notificaciones · volumen y brillo · cargador · copiado
 *   Responder WhatsApp desde la isla (experimental): interruptor y cómo cargar el complemento
 */

import {crear, ponerTexto} from '../dom.js';
import {AJUSTES, ESTILOS_ISLA, ajuste, alCambiarAjuste, guardarAjuste} from '../../logica/ajustes.js';
import {nombreCompletoLugar} from '../../nucleo/dominio/clima.js';
import {CADUCIDADES_NOTIFICACIONES_MIN, CLIMA, MODOS_CLIMA, UNIDADES_TEMPERATURA} from '../../logica/constantes.js';
import {textoCaducidad} from '../../nucleo/presentacion/formato.js';
import {protegido, registrarAviso} from '../../nucleo/registro.js';

/**
 * Botones de opción única ("No · Solo abierta · Junto a la hora").
 * @param {string} clave - Una de AJUSTES.
 * @param {{valor: string, texto: string}[]} opciones
 * @param {string} etiqueta - Nombre accesible del grupo.
 */
function grupoOpciones(clave, opciones, etiqueta) {
    const botones = opciones.map(({valor, texto}) => {
        const boton = crear('button', 'ajustes-opcion', [texto]);
        boton.type = 'button';
        boton.setAttribute('role', 'radio');
        boton.addEventListener('click', protegido(`ajustes: ${clave}`, () => guardarAjuste(clave, valor)));
        return {boton, valor};
    });
    const elemento = crear('div', 'ajustes-grupo-opciones', botones.map(({boton}) => boton));
    elemento.setAttribute('role', 'radiogroup');
    elemento.setAttribute('aria-label', etiqueta);
    const pintar = () => {
        const actual = ajuste(clave);
        for (const {boton, valor} of botones) {
            boton.classList.toggle('ajustes-activo', valor === actual);
            boton.setAttribute('aria-checked', String(valor === actual));
        }
    };
    pintar();
    return {elemento, pintar};
}

/**
 * Interruptor de sí / no.
 * @param {string} clave - Una de AJUSTES (booleano).
 * @param {boolean} [invertido] - true si el interruptor encendido guarda `false`.
 */
function interruptor(clave, invertido = false) {
    const elemento = crear('button', 'ajustes-interruptor', [crear('span', 'ajustes-interruptor-bolita')]);
    elemento.type = 'button';
    elemento.setAttribute('role', 'switch');
    const encendido = () => Boolean(ajuste(clave)) !== invertido;
    elemento.addEventListener('click', protegido(`ajustes: ${clave}`, () => guardarAjuste(clave, encendido() === invertido)));
    const pintar = () => {
        elemento.classList.toggle('ajustes-activo', encendido());
        elemento.setAttribute('aria-checked', String(encendido()));
    };
    pintar();
    return {elemento, pintar};
}

/** Una fila: título y explicación a la izquierda, control a la derecha (o debajo). */
function fila(titulo, explicacion, control, {debajo = false} = {}) {
    const textos = crear('div', 'ajustes-fila-textos', [
        crear('span', 'ajustes-fila-titulo', [titulo]),
        explicacion ? crear('span', 'ajustes-fila-explicacion', [explicacion]) : null,
    ]);
    if (control.getAttribute('role') === 'switch')
        control.setAttribute('aria-label', titulo);
    return crear('div', `ajustes-fila${debajo ? ' ajustes-fila-debajo' : ''}`, [textos, control]);
}

/** Buscador de ciudad: escribe → espera ESPERA_ESCRIBIR_MS → lista de resultados. */
class BuscadorCiudad {
    /** @param {Function} buscarLugares - (texto, señal) → Promise<lugares[]>. */
    constructor(buscarLugares) {
        this._buscarLugares = buscarLugares;
        this._actual = crear('span', 'ajustes-ciudad-actual');
        this._entrada = crear('input', 'ajustes-entrada');
        this._entrada.type = 'search';
        this._entrada.placeholder = 'Escribe tu ciudad (p. ej. Medellín)';
        this._entrada.setAttribute('aria-label', 'Buscar ciudad');
        this._entrada.autocomplete = 'off';
        this._estado = crear('span', 'ajustes-buscador-estado');
        this._resultados = crear('div', 'ajustes-resultados');
        this._resultados.setAttribute('role', 'listbox');
        this.elemento = crear('div', 'ajustes-buscador', [this._actual, this._entrada, this._estado, this._resultados]);

        this._idEspera = 0;
        this._cancelador = null;
        this._entrada.addEventListener('input', protegido('ajustes: escribir ciudad', () => this._alEscribir()));
        this._entrada.addEventListener('keydown', protegido('ajustes: tecla en ciudad', evento => {
            if (evento.key === 'Enter')
                this._resultados.querySelector('button')?.click();
        }));
        this.pintar();
    }

    pintar() {
        const lugar = ajuste(AJUSTES.CLIMA_LUGAR);
        ponerTexto(this._actual, lugar ? nombreCompletoLugar(lugar) : 'Todavía no has elegido una ciudad.');
    }

    destruir() {
        clearTimeout(this._idEspera);
        this._cancelador?.abort();
    }

    _alEscribir() {
        clearTimeout(this._idEspera);
        this._cancelador?.abort();
        const texto = this._entrada.value.trim();
        if (texto.length < CLIMA.MINIMO_LETRAS_BUSQUEDA) {
            this._mostrarResultados([]);
            ponerTexto(this._estado, '');
            return;
        }
        // Temporizador de una sola vez: se busca cuando el usuario deja de escribir.
        this._idEspera = setTimeout(protegido('ajustes: buscar ciudad', () => this._buscar(texto)), CLIMA.ESPERA_ESCRIBIR_MS);
    }

    async _buscar(texto) {
        const cancelador = new AbortController();
        this._cancelador = cancelador;
        ponerTexto(this._estado, 'Buscando…');
        try {
            const lugares = await this._buscarLugares(texto, cancelador.signal);
            if (cancelador.signal.aborted)
                return;
            ponerTexto(this._estado, lugares.length ? '' : 'No se encontró ninguna ciudad con ese nombre.');
            this._mostrarResultados(lugares);
        } catch (error) {
            if (cancelador.signal.aborted)
                return;
            registrarAviso(`ajustes: búsqueda de ciudad falló (${error?.message ?? error})`);
            ponerTexto(this._estado, 'No se pudo buscar. Revisa tu conexión a internet.');
            this._mostrarResultados([]);
        }
    }

    _mostrarResultados(lugares) {
        const botones = lugares.map(lugar => {
            const boton = crear('button', 'ajustes-resultado', [
                crear('span', 'ajustes-resultado-nombre', [lugar.nombre]),
                crear('span', 'ajustes-resultado-region', [[lugar.region, lugar.pais].filter(Boolean).join(', ')]),
            ]);
            boton.type = 'button';
            boton.setAttribute('role', 'option');
            boton.addEventListener('click', protegido('ajustes: elegir ciudad', () => this._elegir(lugar)));
            return boton;
        });
        this._resultados.replaceChildren(...botones);
    }

    _elegir(lugar) {
        guardarAjuste(AJUSTES.CLIMA_LUGAR, lugar);
        // Quien elige ciudad quiere ver el clima: si estaba apagado, se enciende.
        if (ajuste(AJUSTES.CLIMA_MODO) === MODOS_CLIMA.APAGADO)
            guardarAjuste(AJUSTES.CLIMA_MODO, MODOS_CLIMA.ABIERTA);
        this._entrada.value = '';
        ponerTexto(this._estado, '');
        this._mostrarResultados([]);
    }
}

export class PanelAjustes {
    /** @param {{buscarLugares: Function, abrirCarpetaComplemento: Function}} acciones */
    constructor(acciones) {
        const modoClima = grupoOpciones(AJUSTES.CLIMA_MODO, [
            {valor: MODOS_CLIMA.APAGADO, texto: 'No'},
            {valor: MODOS_CLIMA.ABIERTA, texto: 'Al abrir la isla'},
            {valor: MODOS_CLIMA.REPOSO, texto: 'También junto a la hora'},
        ], 'Mostrar el clima');
        const unidad = grupoOpciones(AJUSTES.CLIMA_UNIDAD, [
            {valor: UNIDADES_TEMPERATURA.CELSIUS, texto: '°C'},
            {valor: UNIDADES_TEMPERATURA.FAHRENHEIT, texto: '°F'},
        ], 'Unidad de temperatura');
        this._buscador = new BuscadorCiudad(acciones.buscarLugares);

        const estilo = grupoOpciones(AJUSTES.ESTILO_ISLA, [
            {valor: ESTILOS_ISLA.CLASICO, texto: 'Negro clásico'},
            {valor: ESTILOS_ISLA.CRISTAL, texto: 'Vidrio'},
        ], 'Estilo de la isla');
        const textoMensajes = interruptor(AJUSTES.NOTIFICACIONES_PRIVADAS, true);
        const caducidad = grupoOpciones(AJUSTES.CADUCIDAD_NOTIFICACIONES_MIN,
            CADUCIDADES_NOTIFICACIONES_MIN.map(minutos => ({valor: minutos, texto: textoCaducidad(minutos)})),
            'Quitar las notificaciones después de');
        const soloEnLaIsla = interruptor(AJUSTES.SOLO_EN_LA_ISLA);
        const volumen = interruptor(AJUSTES.MOSTRAR_VOLUMEN_BRILLO);
        const cargador = interruptor(AJUSTES.AVISAR_CARGADOR);
        const copiado = interruptor(AJUSTES.AVISAR_COPIADO);
        const responder = interruptor(AJUSTES.RESPONDER_DESDE_LA_ISLA);
        const estadoCarpeta = crear('span', 'ajustes-buscador-estado');
        const abrirCarpeta = crear('button', 'ajustes-opcion', ['Abrir la carpeta del complemento']);
        abrirCarpeta.type = 'button';
        abrirCarpeta.addEventListener('click', protegido('ajustes: abrir carpeta del complemento', async () => {
            const abierta = await acciones.abrirCarpetaComplemento();
            ponerTexto(estadoCarpeta, abierta ? '' : 'No encontré la carpeta "Complemento WhatsApp" junto a la isla.');
        }));

        this.elemento = crear('main', 'ajustes', [
            crear('h1', 'ajustes-titulo', ['Ajustes']),
            crear('h2', 'ajustes-seccion', ['Clima']),
            crear('section', 'ajustes-tarjeta', [
                fila('Mostrar el clima', 'Una página "Clima" en la isla abierta, y si quieres, la temperatura junto a la hora.', modoClima.elemento, {debajo: true}),
                fila('Ciudad', null, this._buscador.elemento, {debajo: true}),
                fila('Unidad', null, unidad.elemento),
                crear('p', 'ajustes-nota', [
                    'El clima viene de Open-Meteo y, si no responde, de MET Norway (gratis, sin cuenta). Solo se envía la ubicación de la ciudad elegida; nada tuyo.',
                ]),
            ]),
            crear('h2', 'ajustes-seccion', ['Isla']),
            crear('section', 'ajustes-tarjeta', [
                fila('Estilo', null, estilo.elemento),
                fila('Mostrar el texto de los mensajes', 'Si lo apagas, la isla solo dice quién escribió.', textoMensajes.elemento),
                fila('Quitar las notificaciones después de', 'Los mensajes de WhatsApp, Telegram… también salen al abrir esa app.', caducidad.elemento, {debajo: true}),
                fila('Avisos solo en la isla', 'Windows no repite el aviso de las apps que ya salen en la isla. Al salir de la isla vuelve como estaba.', soloEnLaIsla.elemento),
                fila('Volumen y brillo', 'La isla muestra el nivel al cambiarlo.', volumen.elemento),
                fila('Cargador', 'Aviso al conectar o desconectar el cargador.', cargador.elemento),
                fila('Copiado', 'Aviso al copiar algo.', copiado.elemento),
            ]),
            crear('h2', 'ajustes-seccion', ['Responder WhatsApp (experimental)']),
            crear('section', 'ajustes-tarjeta', [
                fila('Responder desde la isla', 'Un botón ↩ en los mensajes de WhatsApp para contestar sin abrir el chat.', responder.elemento),
                fila('Complemento del navegador', null, crear('div', 'ajustes-buscador', [abrirCarpeta, estadoCarpeta]), {debajo: true}),
                crear('p', 'ajustes-nota', [
                    'Una sola vez: en Chrome, Brave o Edge abre la página de extensiones (chrome://extensions, brave://extensions o edge://extensions), ',
                    'enciende "Modo de desarrollador", pulsa "Cargar descomprimida" y elige la carpeta "Complemento WhatsApp". ',
                    'Después deja WhatsApp Web abierto (puede estar en segundo plano). El mensaje lo escribe y envía tu propio WhatsApp Web.',
                ]),
            ]),
            crear('p', 'ajustes-pie', ['"Iniciar con Windows" y "Ocultar la isla" están en el icono de la isla, junto al reloj.']),
        ]);

        // Si la isla (u otra ventana) cambia algo, aquí se ve al momento.
        this._limpiezas = [
            [AJUSTES.CLIMA_MODO, modoClima.pintar], [AJUSTES.CLIMA_UNIDAD, unidad.pintar],
            [AJUSTES.CLIMA_LUGAR, () => this._buscador.pintar()], [AJUSTES.ESTILO_ISLA, estilo.pintar],
            [AJUSTES.NOTIFICACIONES_PRIVADAS, textoMensajes.pintar], [AJUSTES.CADUCIDAD_NOTIFICACIONES_MIN, caducidad.pintar],
            [AJUSTES.SOLO_EN_LA_ISLA, soloEnLaIsla.pintar], [AJUSTES.MOSTRAR_VOLUMEN_BRILLO, volumen.pintar],
            [AJUSTES.AVISAR_CARGADOR, cargador.pintar], [AJUSTES.AVISAR_COPIADO, copiado.pintar],
            [AJUSTES.RESPONDER_DESDE_LA_ISLA, responder.pintar],
        ].map(([clave, pintar]) => alCambiarAjuste(clave, protegido(`ajustes: pintar ${clave}`, pintar)));
    }

    destruir() {
        this._buscador.destruir();
        this._limpiezas.forEach(limpiar => limpiar());
    }
}
