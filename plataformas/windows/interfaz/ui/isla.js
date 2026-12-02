// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * IslaUI (capa 1: presentación) — fachada de la interfaz. Lo único que ve `principal.js`.
 *
 * Dibuja SOLO con la `vista` que le entrega el controlador (CONTRIBUIR.md, capas) y comunica lo que
 * hace el usuario mediante `acciones`. Nunca decide prioridades. `mostrarVista()` es
 * idempotente: con la misma vista no repite animaciones.
 *
 * En Windows la isla vive en una ventana transparente más grande que ella; cada vez que
 * cambia de tamaño avisa con `acciones.zonaCambiada(rect)` para que la parte nativa deje
 * pasar los clics fuera de la isla.
 */

import {crear} from './dom.js';
import {FormaIsla} from './forma.js';
import {GestorInteraccion} from './interaccion.js';
import {MenuContextual} from './menuContextual.js';
import {animar, animarConResorte} from './movimiento.js';
import {Burbuja} from './componentes/burbuja.js';
import {LuzVidrio} from './componentes/luzVidrio.js';
import {Pildora} from './componentes/pildora.js';
import {coloresDeEstilo, definicionDe, DEFINICIONES_ESTILOS} from './estilos/estilos.js';
import {AlertaBluetooth} from './vistas/alertaBluetooth.js';
import {AlertaEnergia} from './vistas/alertaEnergia.js';
import {AlertaGenerica} from './vistas/alertaGenerica.js';
import {AlertaIndicador} from './vistas/alertaIndicador.js';
import {AlertaNotificacion} from './vistas/alertaNotificacion.js';
import {AlertaPortapapeles} from './vistas/alertaPortapapeles.js';
import {AlertaRecordatorio} from './vistas/alertaRecordatorio.js';
import {AlertaTemporizador} from './vistas/alertaTemporizador.js';
import {PAGINAS, VistaExpandida} from './vistas/vistaExpandida.js';
import {AJUSTES, ajuste} from '../logica/ajustes.js';
import {
    ACTIVIDADES, ALTO_CAPSULA_PX, ANCHO_ALERTA_COMPACTA_PX, ANCHO_ALERTA_PX, ANCHO_EXPANDIDO_PX,
    ANCHO_VENTANA_PX, DURACION_CAMBIO_COLOR_MS, ESTADOS, LADO_BURBUJA_PX, MARGEN_PANTALLA_PX,
    MARGEN_ZONA_CLIC_PX, RADIO_ALERTA_PX, RADIO_TARJETA_PX, RESORTES, SEPARACION_BURBUJA_PX, SEPARACION_MENU_PX,
    TIEMPO_CIERRE_AL_SALIR_MS, TIPOS_ALERTA,
} from '../logica/constantes.js';
import {protegido, registrarDepuracion} from '../nucleo/registro.js';

/** Alertas que caben en la isla estrecha. */
const ALERTAS_COMPACTAS = new Set([TIPOS_ALERTA.INDICADOR, TIPOS_ALERTA.PORTAPAPELES]);

/** Tinte apagado (transparente). */
const SIN_TINTE = 'rgba(0, 0, 0, 0)';

/** Qué hace la isla con la forma en cada momento (para no repetir animaciones). */
const MODOS_FORMA = Object.freeze({CAPSULA: 'capsula', ALERTA: 'alerta', EXPANDIDA: 'expandida'});

export class IslaUI {
    /**
     * @param {HTMLElement} raiz - Donde se monta la isla.
     * @param {object} acciones - Ver principal.js (`_crearAcciones`).
     */
    constructor(raiz, acciones) {
        this._acciones = acciones;
        this._vista = null;
        this._modo = null;
        this._ordenAlertaMostrada = -1;
        this._idCierre = 0;
        this._zonaInformada = null;

        this._medidor = crear('div', 'isla-medidor');
        this._forma = new FormaIsla(this._medidor);
        this._burbuja = new Burbuja();
        this._contenedorBurbuja = crear('div', 'isla-burbuja isla-oculto', [this._burbuja.elemento]);
        this._zona = crear('div', 'isla-zona', [this._forma.elemento, this._contenedorBurbuja]);
        this._menu = new MenuContextual({
            cambiarEstilo: estilo => acciones.cambiarEstilo(estilo),
            abrirAjustes: () => acciones.abrirAjustes(),
            ocultar: () => acciones.ocultar(),
            abrirRegistro: () => acciones.abrirRegistro(),
            salir: () => acciones.salir(),
        }, () => this._informarZona());
        this._raiz = raiz;
        raiz.append(this._zona, this._menu.elemento, this._medidor);

        this._pildora = new Pildora();
        this._expandida = new VistaExpandida({
            clima: acciones.clima,
            multimedia: acciones.multimedia,
            notificaciones: acciones.notificaciones,
            temporizador: acciones.temporizador,
            calendario: acciones.calendario,
        }, () => {
            this._ajustarExpandida();
            this._actualizarTinte();
        });
        /** Página a la que abrir la próxima vez (null = la de la actividad de la cápsula). */
        this._paginaPedida = null;

        /** Una vista por tipo de alerta; se crean al usarse por primera vez. */
        this._alertas = new Map();
        this._fabricasAlerta = {
            [TIPOS_ALERTA.INDICADOR]: () => new AlertaIndicador(),
            [TIPOS_ALERTA.ENERGIA]: () => new AlertaEnergia(),
            [TIPOS_ALERTA.PORTAPAPELES]: () => new AlertaPortapapeles(),
            [TIPOS_ALERTA.BLUETOOTH]: () => new AlertaBluetooth(),
            [TIPOS_ALERTA.NOTIFICACION]: () => new AlertaNotificacion({alResponder: datos => acciones.notificaciones.responder(datos)}),
            [TIPOS_ALERTA.TEMPORIZADOR]: () => new AlertaTemporizador({
                repetir: () => acciones.temporizador.repetir(),
                detener: () => acciones.descartarAlerta('temporizador'),
            }),
            [TIPOS_ALERTA.RECORDATORIO]: () => new AlertaRecordatorio({
                listo: () => acciones.descartarAlerta(this._vista?.alerta?.clave),
            }),
        };

        this._interaccion = new GestorInteraccion({
            zona: this._zona, forma: this._forma.elemento, burbuja: this._contenedorBurbuja,
        }, {
            tocar: () => this._alTocar(),
            tocarBurbuja: () => this._alTocarBurbuja(),
            deslizar: direccion => this._alDeslizar(direccion),
            arrastrarArriba: () => this._cerrarSiAbierta(),
            menu: () => this._menu.abrir(MARGEN_PANTALLA_PX + this._forma.tamanoDestino.alto + SEPARACION_MENU_PX),
            entrar: () => this._alEntrar(),
            salir: () => this._alSalir(),
            escape: () => {
                this._menu.cerrar();
                this._cerrarSiAbierta();
            },
        });

        /** Brillo del canto del vidrio cerca del puntero (solo en el estilo vidrio). */
        this._luz = new LuzVidrio(this._zona, [this._forma.elemento, this._contenedorBurbuja]);

        this.aplicarEstilo(ajuste(AJUSTES.ESTILO_ISLA));
    }

    /**
     * Dibuja la vista del controlador. Idempotente.
     * @param {object} vista
     */
    mostrarVista(vista) {
        this._vista = vista;
        this._aplicarColores(vista);

        if (vista.estado === ESTADOS.EXPANDIDO)
            this._mostrarExpandida(vista);
        else if (vista.estado === ESTADOS.ALERTA && vista.alerta)
            this._mostrarAlerta(vista);
        else
            this._mostrarCapsula(vista);

        this._actualizarTinte();
        this._informarZona();
    }

    /**
     * @param {string} estilo - Uno de ESTILOS_ISLA.
     */
    aplicarEstilo(estilo) {
        const definicion = definicionDe(estilo);
        for (const otra of Object.values(DEFINICIONES_ESTILOS))
            this._raiz.classList.toggle(otra.clase, otra === definicion);
        this._luz.establecerActiva(definicion.luzQueSigue);
        if (this._vista) {
            this._aplicarColores(this._vista);
            this._actualizarTinte();
        }
    }

    /** Clic fuera de la isla (lo detecta la parte nativa): se cierra lo abierto. */
    alClicFuera() {
        this._menu.cerrar();
        this._cerrarSiAbierta();
    }

    destruir() {
        this._cancelarCierre();
        this._interaccion.destruir();
        this._luz.destruir();
        this._forma.destruir();
        this._pildora.destruir();
        this._expandida.destruir();
        this._zona.remove();
        this._menu.elemento.remove();
        this._medidor.remove();
    }

    // ───────────────────────── Estados ─────────────────────────

    _mostrarCapsula(vista) {
        const {principal, secundaria} = vista.actividades;
        const actividadAntes = this._pildora.actividad;
        this._pildora.actualizar(principal, vista);
        const {ancho} = this._forma.medir(this._pildora.elemento);
        const forma = {ancho: Math.max(ancho, ALTO_CAPSULA_PX), alto: ALTO_CAPSULA_PX, radio: ALTO_CAPSULA_PX / 2};

        const veniaDeOtroModo = this._modo !== MODOS_FORMA.CAPSULA;
        if (this._modo === MODOS_FORMA.EXPANDIDA)
            this._expandida.alCerrar();
        this._modo = MODOS_FORMA.CAPSULA;

        let promesa;
        if (veniaDeOtroModo)
            promesa = this._forma.mostrar(this._pildora.elemento, {...forma, resorte: RESORTES.CIERRE});
        else if (actividadAntes !== null && actividadAntes !== principal)
            promesa = this._forma.contraerYFlorecer(this._pildora.elemento, forma);
        else
            promesa = this._forma.mostrar(this._pildora.elemento, {...forma, resorte: RESORTES.CAPSULA});
        promesa.then(() => this._informarZona());

        this._mostrarBurbuja(this._burbuja.actualizar(secundaria, vista));
    }

    _mostrarAlerta(vista) {
        const alerta = vista.alerta;
        const vistaAlerta = this._vistaDeAlerta(alerta.tipo);
        vistaAlerta.actualizar(alerta.datos ?? {}, vista);

        const otroEnvio = alerta.orden !== this._ordenAlertaMostrada;
        this._ordenAlertaMostrada = alerta.orden;
        const ancho = ALERTAS_COMPACTAS.has(alerta.tipo) ? ANCHO_ALERTA_COMPACTA_PX : ANCHO_ALERTA_PX;
        const {alto} = this._forma.medir(vistaAlerta.elemento, {ancho});
        const compacta = ALERTAS_COMPACTAS.has(alerta.tipo);
        const forma = {ancho, alto, radio: compacta ? alto / 2 : RADIO_ALERTA_PX};

        const entra = this._modo !== MODOS_FORMA.ALERTA || this._forma.contenido !== vistaAlerta.elemento;
        this._modo = MODOS_FORMA.ALERTA;
        this._mostrarBurbuja(false);
        const promesa = this._forma.mostrar(vistaAlerta.elemento, {
            ...forma, resorte: entra ? RESORTES.APERTURA_ANCHO : RESORTES.CAPSULA,
        });
        promesa.then(() => this._informarZona());
        if (entra || otroEnvio)
            vistaAlerta.animarEntrada?.();
    }

    _mostrarExpandida(vista) {
        const abriendo = this._modo !== MODOS_FORMA.EXPANDIDA;
        this._expandida.actualizar(vista);
        if (abriendo) {
            this._expandida.abrirEn(vista.actividades.principal, this._paginaPedida);
            this._paginaPedida = null;
        }
        this._modo = MODOS_FORMA.EXPANDIDA;
        this._mostrarBurbuja(false);
        this._ajustarExpandida(abriendo ? RESORTES.APERTURA_ALTO : RESORTES.CAPSULA);
    }

    /** Ajusta la isla abierta al alto de la página que se ve. */
    _ajustarExpandida(resorte = RESORTES.CAPSULA) {
        if (this._modo !== MODOS_FORMA.EXPANDIDA)
            return;
        const {alto} = this._forma.medir(this._expandida.elemento, {
            ancho: ANCHO_EXPANDIDO_PX,
            medirAlto: () => this._expandida.altoNecesario(),
        });
        const promesa = this._forma.mostrar(this._expandida.elemento, {ancho: ANCHO_EXPANDIDO_PX, alto, radio: RADIO_TARJETA_PX, resorte});
        promesa.then(() => this._informarZona());
        this._informarZona();
    }

    _vistaDeAlerta(tipo) {
        if (!this._alertas.has(tipo)) {
            const fabrica = this._fabricasAlerta[tipo] ?? (() => new AlertaGenerica());
            this._alertas.set(tipo, fabrica());
        }
        return this._alertas.get(tipo);
    }

    // ───────────────────────── Círculo ─────────────────────────

    _mostrarBurbuja(visible) {
        const contenedor = this._contenedorBurbuja;
        const yaVisible = !contenedor.classList.contains('isla-oculto') && contenedor.dataset.saliendo !== 'si';
        if (visible === yaVisible)
            return;
        if (visible) {
            contenedor.dataset.saliendo = 'no';
            contenedor.classList.remove('isla-oculto');
            animar(contenedor, {'width': '0px', 'margin-left': '0px', 'opacity': '0', 'scale': '0.4'}, {duracion: 0});
            animarConResorte(contenedor, {
                'width': `${LADO_BURBUJA_PX}px`, 'margin-left': `${SEPARACION_BURBUJA_PX}px`, 'opacity': '1', 'scale': '1',
            }, {resorte: RESORTES.FLORECER});
            return;
        }
        contenedor.dataset.saliendo = 'si';
        animarConResorte(contenedor, {'width': '0px', 'margin-left': '0px', 'opacity': '0', 'scale': '0.4'}, {resorte: RESORTES.CIERRE})
            .then(terminado => {
                if (terminado && contenedor.dataset.saliendo === 'si')
                    contenedor.classList.add('isla-oculto');
            });
    }

    // ───────────────────────── Colores ─────────────────────────

    /** El acento de la canción (barra de progreso, onda): en toda la isla, como en Ubuntu. */
    _aplicarColores(vista) {
        const {acento} = coloresDeEstilo(ajuste(AJUSTES.ESTILO_ISLA), vista.pista?.colorPortada ?? null);
        const color = acento ?? 'rgba(255, 255, 255, 0.9)';
        if (this._raiz.dataset.acento === color)
            return;
        this._raiz.dataset.acento = color;
        // Propiedades registradas con @property en el CSS: se pueden animar como colores.
        animar(this._raiz, {'--isla-acento': color}, {duracion: DURACION_CAMBIO_COLOR_MS});
    }

    /**
     * El tinte de la canción, como en Ubuntu: solo donde se ve la música. La cápsula cuando
     * muestra la música, el círculo cuando la música va en él y la isla abierta mientras se ve
     * la página Música. Las alertas y las otras páginas, sin tinte.
     */
    _actualizarTinte() {
        const vista = this._vista;
        if (!vista)
            return;
        const colores = coloresDeEstilo(ajuste(AJUSTES.ESTILO_ISLA), vista.pista?.colorPortada ?? null);
        const {principal, secundaria} = vista.actividades;
        const enCapsula = this._modo === MODOS_FORMA.CAPSULA;
        const musicaEnForma = (enCapsula && principal === ACTIVIDADES.MUSICA) ||
            (this._modo === MODOS_FORMA.EXPANDIDA && this._expandida.paginaActual === PAGINAS.MUSICA);
        this._tenir(this._forma.elemento, musicaEnForma ? colores : null);
        this._tenir(this._contenedorBurbuja, enCapsula && secundaria === ACTIVIDADES.MUSICA ? colores : null);
    }

    /**
     * @param {HTMLElement} elemento
     * @param {{tinteArriba: string, tinteAbajo: string}|null} colores - null = sin tinte.
     */
    _tenir(elemento, colores) {
        const arriba = colores?.tinteArriba ?? SIN_TINTE;
        const abajo = colores?.tinteAbajo ?? SIN_TINTE;
        const clave = `${arriba}|${abajo}`;
        if (elemento.dataset.tinte === clave)
            return;
        elemento.dataset.tinte = clave;
        animar(elemento, {'--isla-tinte-arriba': arriba, '--isla-tinte-abajo': abajo}, {duracion: DURACION_CAMBIO_COLOR_MS});
    }

    // ───────────────────────── Intenciones del usuario ─────────────────────────

    _alTocar() {
        const vista = this._vista;
        if (!vista)
            return;
        this._menu.cerrar();
        if (vista.estado === ESTADOS.ALERTA && vista.alerta) {
            const {tipo, clave, datos} = vista.alerta;
            this._acciones.descartarAlerta(clave);
            // Tocar una notificación abre su app (el chat), como el aviso de Windows.
            if (tipo === TIPOS_ALERTA.NOTIFICACION) {
                this._acciones.notificaciones.activar(datos, [datos.id]);
                return;
            }
            // Tocar otra alerta la quita y abre la isla (como en el iPhone).
            if (tipo !== TIPOS_ALERTA.INDICADOR)
                this._acciones.abrirTarjeta();
            return;
        }
        if (vista.estado !== ESTADOS.EXPANDIDO)
            this._acciones.abrirTarjeta();
    }

    _alTocarBurbuja() {
        const secundaria = this._vista?.actividades?.secundaria;
        if (!secundaria)
            return;
        if (secundaria !== ACTIVIDADES.AURICULARES)
            this._acciones.establecerActividadPreferida(secundaria);
        this._acciones.abrirTarjeta();
    }

    _alDeslizar(direccion) {
        const estado = this._vista?.estado;
        if (estado === ESTADOS.EXPANDIDO)
            this._expandida.cambiarPagina(direccion);
        else if (estado === ESTADOS.REPOSO || estado === ESTADOS.MULTIMEDIA)
            this._acciones.cambiarVistaCompacta(direccion);
    }

    _alEntrar() {
        this._cancelarCierre();
        if (this._vista?.estado === ESTADOS.ALERTA)
            this._acciones.mantenerAlerta(true);
    }

    _alSalir() {
        if (this._vista?.estado === ESTADOS.ALERTA)
            this._acciones.mantenerAlerta(false);
        if (this._vista?.estado !== ESTADOS.EXPANDIDO || this._menu.abierto)
            return;
        this._cancelarCierre();
        // Temporizador de una sola vez (excepción permitida): cerrar al salir con el puntero.
        this._idCierre = setTimeout(protegido('isla: cierre al salir', () => {
            this._idCierre = 0;
            this._cerrarSiAbierta();
        }), TIEMPO_CIERRE_AL_SALIR_MS);
    }

    _cerrarSiAbierta() {
        this._cancelarCierre();
        if (this._vista?.estado === ESTADOS.EXPANDIDO)
            this._acciones.cerrarTarjeta();
    }

    _cancelarCierre() {
        if (this._idCierre) {
            clearTimeout(this._idCierre);
            this._idCierre = 0;
        }
    }

    // ───────────────────────── Zona de clic ─────────────────────────

    /**
     * Rectángulo (en px de la ventana) que debe recibir clics: la isla a su tamaño de
     * destino, el círculo y el menú si está abierto. Mientras una animación crece, se
     * informa ya el tamaño final; al encoger, se informa al terminar.
     */
    _informarZona() {
        const {ancho, alto} = this._forma.tamanoDestino;
        const conBurbuja = !this._contenedorBurbuja.classList.contains('isla-oculto') && this._contenedorBurbuja.dataset.saliendo !== 'si';
        const anchoTotal = ancho + (conBurbuja ? SEPARACION_BURBUJA_PX + LADO_BURBUJA_PX : 0);
        let zona = {
            x: (ANCHO_VENTANA_PX - anchoTotal) / 2 - MARGEN_ZONA_CLIC_PX,
            y: Math.max(0, MARGEN_PANTALLA_PX - MARGEN_ZONA_CLIC_PX),
            ancho: anchoTotal + 2 * MARGEN_ZONA_CLIC_PX,
            alto: alto + MARGEN_PANTALLA_PX + MARGEN_ZONA_CLIC_PX,
        };
        // Lo que se ve ahora mismo también cuenta (la forma puede estar aún encogiendo).
        const visible = this._zona.getBoundingClientRect();
        zona = unir(zona, {x: visible.left, y: visible.top, ancho: visible.width, alto: visible.height});
        if (this._menu.abierto) {
            const menu = this._menu.elemento.getBoundingClientRect();
            zona = unir(zona, {x: menu.left, y: menu.top, ancho: menu.width, alto: menu.height});
        }
        const redondeada = {
            x: Math.floor(zona.x), y: Math.floor(zona.y), ancho: Math.ceil(zona.ancho), alto: Math.ceil(zona.alto),
        };
        const clave = JSON.stringify(redondeada);
        if (clave === this._zonaInformada)
            return;
        this._zonaInformada = clave;
        registrarDepuracion(`isla: zona de clic ${clave}`);
        this._acciones.zonaCambiada(redondeada);
    }
}

/** Rectángulo que cubre a los dos. */
function unir(a, b) {
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    return {x, y, ancho: Math.max(a.x + a.ancho, b.x + b.ancho) - x, alto: Math.max(a.y + a.alto, b.y + b.alto) - y};
}
