// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PanelAjustes (capa 1: presentación) — la ventana de Ajustes de Windows (equivale a
 * `prefs.js` de Ubuntu). Lee y guarda con logica/ajustes.js; la isla se entera sola
 * (servicios/ajustesCompartidos.js). Lo que necesita de la red llega en `acciones`.
 *
 *   Clima: dónde mostrarlo · ciudad (buscador) · °C / °F
 *   Música: letras de las canciones (LRCLIB) · widget de música
 *   Aspecto: estilo · tema (Sólido) · forma · movimiento · velocidad
 *   Isla:  atajos de teclado · cierre automático · texto de los mensajes · quitar notificaciones ·
 *          bandeja de archivos · celular · historial del portapapeles · páginas Sistema, Apps y notas
 *   Avisos: volumen y brillo · cargador · copiado · descargas · terminal · USB · internet ·
 *          impresora · Bloq Mayús · pantallas · lluvia · descanso de la vista
 *   Responder WhatsApp desde la isla (experimental): interruptor y cómo cargar el complemento
 */

import {crear, ponerTexto} from '../dom.js';
import {AJUSTES, ESTILOS_ISLA, FORMAS_ISLA, TEMAS_ISLA, ajuste, alCambiarAjuste, guardarAjuste} from '../../logica/ajustes.js';
import {nombreCompletoLugar} from '../../nucleo/dominio/clima.js';
import {atajoDeTecla, textoDeAtajo} from '../../logica/atajo.js';
import {
    CADUCIDADES_NOTIFICACIONES_MIN, CLIMA, MODOS_CLIMA, MOVIMIENTOS, TIEMPOS_CIERRE_MS, UNIDADES_TEMPERATURA, VELOCIDAD_MOVIMIENTO,
} from '../../logica/constantes.js';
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

/**
 * Un atajo de teclado: un botón con la combinación actual. Al pulsarlo espera las teclas;
 * Esc cancela y Retroceso lo quita. Si otra app ya usa la combinación, se queda la anterior.
 */
class CampoAtajo {
    /**
     * @param {Function} establecerAtajo - (texto, cual) → Promise<boolean> (¿Windows lo aceptó?).
     * @param {string} clave - AJUSTES.ATAJO_ABRIR o AJUSTES.ATAJO_BANDEJA.
     * @param {'abrir'|'bandeja'} cual
     */
    constructor(establecerAtajo, clave, cual) {
        this._establecerAtajo = establecerAtajo;
        this._clave = clave;
        this._cual = cual;
        this._escuchando = false;
        this._boton = crear('button', 'ajustes-opcion ajustes-atajo');
        this._boton.type = 'button';
        this._estado = crear('span', 'ajustes-buscador-estado');
        this.elemento = crear('div', 'ajustes-buscador', [this._boton, this._estado]);
        this._boton.addEventListener('click', protegido('ajustes: escuchar atajo', () => this._escuchar(!this._escuchando)));
        this._boton.addEventListener('blur', protegido('ajustes: dejar el atajo', () => this._escuchar(false)));
        this._boton.addEventListener('keydown', protegido('ajustes: tecla del atajo', evento => this._alPulsar(evento)));
        this.pintar();
    }

    pintar() {
        if (!this._escuchando)
            ponerTexto(this._boton, textoDeAtajo(ajuste(this._clave)));
    }

    _escuchar(escuchando) {
        this._escuchando = escuchando;
        this._boton.classList.toggle('ajustes-activo', escuchando);
        if (escuchando) {
            ponerTexto(this._boton, 'Pulsa las teclas…');
            ponerTexto(this._estado, 'Esc cancela · Retroceso lo quita');
        } else {
            ponerTexto(this._estado, '');
        }
        this.pintar();
    }

    async _alPulsar(evento) {
        if (!this._escuchando)
            return;
        // Que el atajo no haga nada más (F5 recargaría, Alt iría al menú…).
        evento.preventDefault();
        if (evento.key === 'Escape') {
            this._escuchar(false);
            return;
        }
        const texto = evento.key === 'Backspace' ? '' : atajoDeTecla(evento);
        if (texto === null)
            return;
        this._escuchar(false);
        if (await this._establecerAtajo(texto, this._cual))
            guardarAjuste(this._clave, texto);
        else
            ponerTexto(this._estado, `Otra app ya usa ${textoDeAtajo(texto)}.`);
    }
}

export class PanelAjustes {
    /** @param {{buscarLugares: Function, abrirCarpetaComplemento: Function, establecerAtajo: Function}} acciones */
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
            {valor: ESTILOS_ISLA.SOLIDO, texto: 'Sólido'},
            {valor: ESTILOS_ISLA.CRISTAL, texto: 'Liquid Glass'},
            {valor: ESTILOS_ISLA.AGUA, texto: 'Agua'},
        ], 'Estilo de la isla');
        const tema = grupoOpciones(AJUSTES.TEMA_ISLA, [
            {valor: TEMAS_ISLA.OBSIDIANA, texto: 'Obsidiana'},
            {valor: TEMAS_ISLA.GRAFITO, texto: 'Grafito'},
            {valor: TEMAS_ISLA.PIZARRA, texto: 'Pizarra'},
            {valor: TEMAS_ISLA.NORD, texto: 'Nord'},
            {valor: TEMAS_ISLA.BOSQUE, texto: 'Bosque'},
            {valor: TEMAS_ISLA.ESPRESSO, texto: 'Espresso'},
            {valor: TEMAS_ISLA.CIRUELA, texto: 'Ciruela'},
        ], 'Tema de color');
        const forma = grupoOpciones(AJUSTES.FORMA_ISLA, [
            {valor: FORMAS_ISLA.CAPSULA, texto: 'Cápsula'},
            {valor: FORMAS_ISLA.REDONDEADA, texto: 'Redondeada'},
            {valor: FORMAS_ISLA.CUADRADA, texto: 'Casi cuadrada'},
        ], 'Forma de la isla');
        const movimiento = grupoOpciones(AJUSTES.MOVIMIENTO_ISLA, [
            {valor: MOVIMIENTOS.SUAVE, texto: 'Suave'},
            {valor: MOVIMIENTOS.EQUILIBRADO, texto: 'Equilibrado'},
            {valor: MOVIMIENTOS.REBOTE, texto: 'Con rebote'},
            {valor: MOVIMIENTOS.RAPIDO, texto: 'Rápido'},
        ], 'Movimiento');
        const velocidad = grupoOpciones(AJUSTES.VELOCIDAD_MOVIMIENTO,
            [VELOCIDAD_MOVIMIENTO.MINIMA, 75, VELOCIDAD_MOVIMIENTO.NORMAL, 150, VELOCIDAD_MOVIMIENTO.MAXIMA]
                .map(valor => ({valor, texto: `${valor} %`})),
            'Velocidad de las animaciones');
        this._atajo = new CampoAtajo(acciones.establecerAtajo, AJUSTES.ATAJO_ABRIR, 'abrir');
        this._atajoBandeja = new CampoAtajo(acciones.establecerAtajo, AJUSTES.ATAJO_BANDEJA, 'bandeja');
        const cierre = grupoOpciones(AJUSTES.TIEMPO_CIERRE_MS,
            TIEMPOS_CIERRE_MS.map(milisegundos => ({valor: milisegundos, texto: `${milisegundos / 1000} s`})),
            'Cierre automático');
        const textoMensajes = interruptor(AJUSTES.NOTIFICACIONES_PRIVADAS, true);
        const caducidad = grupoOpciones(AJUSTES.CADUCIDAD_NOTIFICACIONES_MIN,
            CADUCIDADES_NOTIFICACIONES_MIN.map(minutos => ({valor: minutos, texto: textoCaducidad(minutos)})),
            'Quitar las notificaciones después de');
        const soloEnLaIsla = interruptor(AJUSTES.SOLO_EN_LA_ISLA);
        const volumen = interruptor(AJUSTES.MOSTRAR_VOLUMEN_BRILLO);
        const cargador = interruptor(AJUSTES.AVISAR_CARGADOR);
        const copiado = interruptor(AJUSTES.AVISAR_COPIADO);
        const historialCopias = interruptor(AJUSTES.HISTORIAL_PORTAPAPELES);
        const bandeja = interruptor(AJUSTES.BANDEJA_ARCHIVOS);
        const descargas = interruptor(AJUSTES.DESCARGAS);
        const sistema = interruptor(AJUSTES.PAGINA_SISTEMA);
        const notas = interruptor(AJUSTES.NOTAS_RAPIDAS);
        const apps = interruptor(AJUSTES.PAGINA_APPS);
        const widgetMusica = interruptor(AJUSTES.WIDGET_MUSICA);
        const celular = interruptor(AJUSTES.CELULAR);
        const terminal = interruptor(AJUSTES.AVISAR_TERMINAL);
        const usb = interruptor(AJUSTES.AVISAR_USB);
        const red = interruptor(AJUSTES.AVISAR_RED);
        const impresora = interruptor(AJUSTES.AVISAR_IMPRESION);
        const mayusculas = interruptor(AJUSTES.AVISAR_MAYUSCULAS);
        const pantallas = interruptor(AJUSTES.AVISAR_PANTALLAS);
        const lluvia = interruptor(AJUSTES.AVISAR_LLUVIA);
        const descanso = interruptor(AJUSTES.DESCANSO_VISTA);
        const letras = interruptor(AJUSTES.LETRAS_CANCIONES);
        const responder = interruptor(AJUSTES.RESPONDER_DESDE_LA_ISLA);
        const estadoCarpeta = crear('span', 'ajustes-buscador-estado');
        const abrirCarpeta = crear('button', 'ajustes-opcion', ['Abrir la carpeta del complemento']);
        abrirCarpeta.type = 'button';
        abrirCarpeta.addEventListener('click', protegido('ajustes: abrir carpeta del complemento', async () => {
            const abierta = await acciones.abrirCarpetaComplemento();
            ponerTexto(estadoCarpeta, abierta ? '' : 'No está la carpeta "Complemento WhatsApp" junto a la isla.');
        }));

        this.elemento = crear('main', 'ajustes', [
            crear('h1', 'ajustes-titulo', ['Ajustes']),
            crear('h2', 'ajustes-seccion', ['Clima']),
            crear('section', 'ajustes-tarjeta', [
                fila('Mostrar el clima', null, modoClima.elemento, {debajo: true}),
                fila('Ciudad', null, this._buscador.elemento, {debajo: true}),
                fila('Unidad', null, unidad.elemento),
                crear('p', 'ajustes-nota', [
                    'Datos de Open-Meteo o MET Norway. Solo se envía la ciudad elegida.',
                ]),
            ]),
            crear('h2', 'ajustes-seccion', ['Música']),
            crear('section', 'ajustes-tarjeta', [
                fila('Letras de las canciones', 'Encima de la barra de la canción.', letras.elemento),
                fila('Widget de música', 'La música en un recuadro que arrastras a donde quieras. Tócalo para ver los botones.',
                    widgetMusica.elemento),
                crear('p', 'ajustes-nota', [
                    'Vienen de LRCLIB. Solo se envían el título, el artista, el álbum y la duración.',
                ]),
            ]),
            crear('h2', 'ajustes-seccion', ['Aspecto']),
            crear('section', 'ajustes-tarjeta', [
                fila('Estilo', null, estilo.elemento, {debajo: true}),
                fila('Tema', 'Solo en Sólido.', tema.elemento, {debajo: true}),
                fila('Forma', 'Solo en Negro clásico y Sólido.', forma.elemento, {debajo: true}),
                fila('Movimiento', null, movimiento.elemento, {debajo: true}),
                fila('Velocidad de las animaciones', null, velocidad.elemento, {debajo: true}),
            ]),
            crear('h2', 'ajustes-seccion', ['Isla']),
            crear('section', 'ajustes-tarjeta', [
                fila('Atajo de teclado', 'Abre y cierra la isla. Con ella abierta: ← → cambian de página y Esc la cierra.',
                    this._atajo.elemento, {debajo: true}),
                fila('Guardar lo copiado', 'Lo que tengas copiado va a la bandeja.', this._atajoBandeja.elemento, {debajo: true}),
                fila('Cierre automático', 'Lo que sigue abierta al sacar el puntero.', cierre.elemento, {debajo: true}),
                fila('Mostrar el texto de los mensajes', 'Apagado, solo dice quién escribió.', textoMensajes.elemento),
                fila('Quitar las notificaciones después de', 'También se van al abrir la app.', caducidad.elemento, {debajo: true}),
                fila('Avisos solo en la isla', 'Windows no repite los avisos que ya salen aquí.', soloEnLaIsla.elemento),
                fila('Bandeja de archivos', 'Arrastra archivos a la isla para tenerlos a mano una hora.', bandeja.elemento),
                fila('Celular', 'Enviarle archivos desde la bandeja. Necesita KDE Connect.', celular.elemento),
                fila('Historial del portapapeles',
                    'Las últimas 10 copias. Las imágenes duran 30 min. Solo en memoria; no guarda contraseñas.', historialCopias.elemento),
                fila('Página Sistema', 'Procesador, memoria, disco y red.', sistema.elemento),
                fila('Página Apps', 'Las que más usas, para abrirlas desde la isla.', apps.elemento),
                fila('Notas rápidas', 'Una página para apuntar algo sin abrir ninguna app.', notas.elemento),
            ]),
            crear('h2', 'ajustes-seccion', ['Avisos']),
            crear('section', 'ajustes-tarjeta', [
                fila('Volumen y brillo', 'Muestra el nivel al cambiarlo.', volumen.elemento),
                fila('Cargador', 'Avisa al conectarlo o quitarlo.', cargador.elemento),
                fila('Copiado', 'Avisa al copiar algo.', copiado.elemento),
                fila('Descargas', 'Su avance en el círculo y, al terminar, el archivo a la bandeja.', descargas.elemento),
                fila('Terminal', 'Cuando termina un comando, si la terminal lo avisa.', terminal.elemento),
                fila('Memorias USB', 'Al conectarlas, con un botón para expulsarlas.', usb.elemento),
                fila('Internet y VPN', 'Si se cae internet, cuando vuelve y la VPN.', red.elemento),
                fila('Impresora', 'Mientras imprime y al terminar.', impresora.elemento),
                fila('Bloq Mayús', 'Al activarlo o desactivarlo.', mayusculas.elemento),
                fila('Pantallas', 'Al conectar un monitor o un proyector, para extender o duplicar.', pantallas.elemento),
                fila('Va a llover', 'Con el clima encendido, si empieza a llover en la próxima hora.', lluvia.elemento),
                fila('Descanso de la vista', 'Cada 20 minutos, mirar algo lejos 20 segundos.', descanso.elemento),
            ]),
            crear('h2', 'ajustes-seccion', ['Responder WhatsApp (experimental)']),
            crear('section', 'ajustes-tarjeta', [
                fila('Responder desde la isla', 'Botón ↩ en los mensajes de WhatsApp.', responder.elemento),
                fila('Complemento del navegador', null, crear('div', 'ajustes-buscador', [abrirCarpeta, estadoCarpeta]), {debajo: true}),
                crear('p', 'ajustes-nota', [
                    'Una vez: en Chrome, Brave o Edge abre las extensiones (chrome://extensions), enciende "Modo de desarrollador", ',
                    'pulsa "Cargar descomprimida" y elige "Complemento WhatsApp". Luego deja WhatsApp Web abierto.',
                ]),
            ]),
            crear('p', 'ajustes-pie', ['"Iniciar con Windows" y el registro de errores están en el icono junto al reloj.']),
        ]);

        // Si la isla (u otra ventana) cambia algo, aquí se ve al momento.
        this._limpiezas = [
            [AJUSTES.CLIMA_MODO, modoClima.pintar], [AJUSTES.CLIMA_UNIDAD, unidad.pintar],
            [AJUSTES.CLIMA_LUGAR, () => this._buscador.pintar()], [AJUSTES.ESTILO_ISLA, estilo.pintar],
            [AJUSTES.TEMA_ISLA, tema.pintar], [AJUSTES.FORMA_ISLA, forma.pintar],
            [AJUSTES.MOVIMIENTO_ISLA, movimiento.pintar], [AJUSTES.VELOCIDAD_MOVIMIENTO, velocidad.pintar],
            [AJUSTES.NOTIFICACIONES_PRIVADAS, textoMensajes.pintar], [AJUSTES.CADUCIDAD_NOTIFICACIONES_MIN, caducidad.pintar],
            [AJUSTES.SOLO_EN_LA_ISLA, soloEnLaIsla.pintar], [AJUSTES.MOSTRAR_VOLUMEN_BRILLO, volumen.pintar],
            [AJUSTES.AVISAR_CARGADOR, cargador.pintar], [AJUSTES.AVISAR_COPIADO, copiado.pintar],
            [AJUSTES.HISTORIAL_PORTAPAPELES, historialCopias.pintar], [AJUSTES.BANDEJA_ARCHIVOS, bandeja.pintar], [AJUSTES.DESCARGAS, descargas.pintar],
            [AJUSTES.RESPONDER_DESDE_LA_ISLA, responder.pintar], [AJUSTES.PAGINA_SISTEMA, sistema.pintar], [AJUSTES.NOTAS_RAPIDAS, notas.pintar],
            [AJUSTES.LETRAS_CANCIONES, letras.pintar], [AJUSTES.TIEMPO_CIERRE_MS, cierre.pintar],
            [AJUSTES.ATAJO_ABRIR, () => this._atajo.pintar()], [AJUSTES.ATAJO_BANDEJA, () => this._atajoBandeja.pintar()],
            [AJUSTES.PAGINA_APPS, apps.pintar], [AJUSTES.WIDGET_MUSICA, widgetMusica.pintar], [AJUSTES.CELULAR, celular.pintar], [AJUSTES.AVISAR_TERMINAL, terminal.pintar], [AJUSTES.AVISAR_USB, usb.pintar],
            [AJUSTES.AVISAR_RED, red.pintar], [AJUSTES.AVISAR_IMPRESION, impresora.pintar],
            [AJUSTES.AVISAR_MAYUSCULAS, mayusculas.pintar], [AJUSTES.AVISAR_PANTALLAS, pantallas.pintar],
            [AJUSTES.AVISAR_LLUVIA, lluvia.pintar], [AJUSTES.DESCANSO_VISTA, descanso.pintar],
        ].map(([clave, pintar]) => alCambiarAjuste(clave, protegido(`ajustes: pintar ${clave}`, pintar)));
    }

    destruir() {
        this._buscador.destruir();
        this._limpiezas.forEach(limpiar => limpiar());
    }
}
