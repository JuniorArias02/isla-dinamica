// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Motor de movimiento de la Isla Dinámica.
 *
 * Toda animación de la isla pasa por aquí. Aporta tres cosas sobre `actor.ease()`:
 *
 *  1. Forzado opcional: si el ajuste "Animaciones siempre" está activo, la isla anima aunque
 *     GNOME tenga las animaciones apagadas (`animationRequired`). El resto del
 *     escritorio sigue como el usuario lo tenga.
 *
 *  2. Resortes: la forma se pasa un poco del destino, rebota y se asienta (como iOS).
 *     Cada resorte se ajusta antes al estilo de movimiento y a la velocidad que eligió el
 *     usuario (ajustarResorte, en el núcleo).
 *     Con USAR_RESORTE_FISICO=true se usa la ecuación real de un resorte amortiguado;
 *     con false (por defecto) se usa la curva integrada de GNOME más parecida
 *     (ver AMORTIGUACION_SIN_REBOTE en constantes.js).
 *
 *  3. Desenfoque de contenido: el contenido entra y sale desenfocado + transparente
 *     + escalado, como en la Dynamic Island. El efecto existe solo durante la
 *     transición (~300 ms) y se elimina al terminar para no cargar la GPU.
 *
 * Todo sigue siendo una transición del compositor: ningún temporizador en JS.
 */

import Clutter from 'gi://Clutter';
import Graphene from 'gi://Graphene';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {
    AMORTIGUACION_REBOTE_FUERTE,
    AMORTIGUACION_SIN_REBOTE,
    CURVA_REBOTE_FUERTE,
    FACTOR_DURACION_CON_REBOTE_MS,
    FACTOR_DURACION_SIN_REBOTE_MS,
    USAR_RESORTE_FISICO,
    USAR_DESENFOQUE,
    DESENFOQUE_CONTENIDO_PX,
    DURACION_CONTENIDO_ENTRADA_MS,
    DURACION_CONTENIDO_SALIDA_MS,
} from '../constantes.js';
import {registrarAviso} from '../registro.js';
import {ajustarResorte, duracionResorte as duracionFisica, posicionResorte} from '../../nucleo/presentacion/resortes.js';
import {ajuste, AJUSTES} from '../ajustes.js';

/** @returns {boolean} Si la isla debe animar aunque GNOME tenga las animaciones apagadas. */
function animacionObligatoria() {
    return ajuste(AJUSTES.FORZAR_ANIMACIONES);
}

const NOMBRE_EFECTO_DESENFOQUE = 'isla-desenfoque';

/**
 * El resorte según el estilo de movimiento y la velocidad que eligió el usuario.
 * @param {{respuesta: number, amortiguacion: number}} resorte - De RESORTES.
 * @returns {{respuesta: number, amortiguacion: number}}
 */
function resorteDelUsuario(resorte) {
    return ajustarResorte(resorte, ajuste(AJUSTES.MOVIMIENTO_ISLA), ajuste(AJUSTES.VELOCIDAD_MOVIMIENTO));
}

/**
 * La curva integrada de GNOME que imita a un resorte (ya ajustado).
 * @param {{respuesta: number, amortiguacion: number}} resorte
 * @returns {{duracion: number, modo: Clutter.AnimationMode, bezier: boolean}} Con `bezier`, la
 *   animación se crea lineal y luego se le pone CURVA_REBOTE_FUERTE (ponerCurva).
 */
function curvaDe(resorte) {
    if (resorte.amortiguacion >= AMORTIGUACION_SIN_REBOTE) {
        return {
            duracion: Math.round(resorte.respuesta * FACTOR_DURACION_SIN_REBOTE_MS),
            modo: Clutter.AnimationMode.EASE_OUT_CUBIC,
            bezier: false,
        };
    }
    const bezier = resorte.amortiguacion < AMORTIGUACION_REBOTE_FUERTE;
    return {
        duracion: Math.round(resorte.respuesta * FACTOR_DURACION_CON_REBOTE_MS),
        modo: bezier ? Clutter.AnimationMode.LINEAR : Clutter.AnimationMode.EASE_OUT_BACK,
        bezier,
    };
}

/**
 * Cambia la curva de las transiciones recién creadas por CURVA_REBOTE_FUERTE (la calcula
 * Clutter, en C: no corre JavaScript en cada fotograma).
 * @param {Clutter.Actor} actor
 * @param {string[]} nombres - Propiedades animadas.
 */
function ponerCurvaReboteFuerte(actor, nombres) {
    const [x1, y1, x2, y2] = CURVA_REBOTE_FUERTE;
    const control1 = new Graphene.Point({x: x1, y: y1});
    const control2 = new Graphene.Point({x: x2, y: y2});
    for (const nombre of nombres) {
        const transicion = actor.get_transition(nombre.replaceAll('_', '-'));
        if (!transicion)
            continue;
        try {
            transicion.set_cubic_bezier_progress(control1, control2);
        } catch (error) {
            transicion.set_progress_mode(Clutter.AnimationMode.EASE_OUT_BACK);
            if (!avisoResorteMostrado) {
                avisoResorteMostrado = true;
                registrarAviso(`Curva de rebote fuerte no disponible, se usa EASE_OUT_BACK: ${error.message}`);
            }
        }
    }
}

let avisoResorteMostrado = false;

// ───────────────────────── Animación básica ─────────────────────────

/**
 * Igual que `actor.ease(props)`, pero respetando el ajuste "Animaciones siempre".
 * @param {Clutter.Actor} actor
 * @param {object} propiedades - Propiedades destino + duration, mode, delay, onComplete...
 */
export function animar(actor, propiedades) {
    actor.ease({...propiedades, animationRequired: animacionObligatoria()});
}

/**
 * Igual que `actor.ease_property()`, pero respetando el ajuste "Animaciones siempre".
 * @param {Clutter.Actor} actor
 * @param {string} propiedad - Nombre de la propiedad (admite '@effects.nombre.prop').
 * @param {*} valor - Valor destino.
 * @param {object} parametros - duration, mode, delay, onComplete...
 */
export function animarPropiedad(actor, propiedad, valor, parametros) {
    actor.ease_property(propiedad, valor, {...parametros, animationRequired: animacionObligatoria()});
}

/**
 * Anima un valor cualquiera de 0 a 1 (ej. mezclar dos colores), para lo que no es una
 * propiedad de un actor. Sigue el reloj de dibujado del actor y, como animar(), respeta
 * el ajuste "Animaciones siempre": con las animaciones apagadas, salta al final.
 *
 * @param {Clutter.Actor} actor - Actor al que pertenece (marca el ritmo de los fotogramas).
 * @param {object} opciones
 * @param {number} opciones.duracion - Milisegundos.
 * @param {Function} opciones.alCambiar - Recibe el avance (0–1, ya con la curva) en cada fotograma.
 * @param {Clutter.AnimationMode} [opciones.modo=EASE_IN_OUT_QUAD]
 * @param {Function} [opciones.alTerminar]
 * @returns {Clutter.Timeline|null} Para detenerla (stop()) si llega otra; null si fue instantánea.
 */
export function animarValor(actor, {duracion, alCambiar, modo = Clutter.AnimationMode.EASE_IN_OUT_QUAD, alTerminar}) {
    const conAnimacion = animacionObligatoria() || St.Settings.get().enable_animations;
    if (!conAnimacion || duracion <= 0 || !actor.mapped) {
        alCambiar(1);
        alTerminar?.();
        return null;
    }
    const linea = new Clutter.Timeline({actor, duration: duracion, progress_mode: modo});
    linea.connect('new-frame', () => alCambiar(linea.get_progress()));
    linea.connect('completed', () => {
        alCambiar(1);
        alTerminar?.();
    });
    linea.start();
    return linea;
}

// ───────────────────────── Resortes ─────────────────────────

/**
 * Como animarValor(), pero el avance sigue un resorte físico: puede pasarse de 1 y volver
 * (rebote). Para lo que se calcula fotograma a fotograma (ej. un vuelo hacia algo que se mueve).
 *
 * @param {Clutter.Actor} actor - Marca el ritmo de los fotogramas.
 * @param {object} opciones
 * @param {{respuesta: number, amortiguacion: number}} opciones.resorte
 * @param {Function} opciones.alCambiar - Recibe el avance (0 → ~1, con rebote) en cada fotograma.
 * @param {Function} [opciones.alTerminar]
 * @returns {Clutter.Timeline|null} Para detenerla (stop()); null si fue instantánea.
 */
export function animarValorConResorte(actor, {resorte: resorteBase, alCambiar, alTerminar}) {
    const resorte = resorteDelUsuario(resorteBase);
    const conAnimacion = animacionObligatoria() || St.Settings.get().enable_animations;
    if (!conAnimacion || !actor.mapped) {
        alCambiar(1);
        alTerminar?.();
        return null;
    }
    const linea = new Clutter.Timeline({actor, duration: duracionFisica(resorte)});
    linea.connect('new-frame', () => alCambiar(posicionResorte(resorte, linea.get_elapsed_time() / 1000)));
    linea.connect('completed', () => {
        alCambiar(1);
        alTerminar?.();
    });
    linea.start();
    return linea;
}

/**
 * Tiempo (ms) que tarda un resorte en asentarse (con el resorte físico, el del núcleo).
 * @param {{respuesta: number, amortiguacion: number}} resorte
 * @returns {number}
 */
export function duracionResorte(resorte) {
    const delUsuario = resorteDelUsuario(resorte);
    return USAR_RESORTE_FISICO ? duracionFisica(delUsuario) : curvaDe(delUsuario).duracion;
}

/**
 * Anima propiedades con un resorte físico.
 *
 * @param {Clutter.Actor} actor
 * @param {object} propiedades - Valores destino (ej. {width: 420, x: 300}).
 * @param {object} opciones
 * @param {{respuesta: number, amortiguacion: number}} opciones.resorte
 * @param {number} [opciones.retraso=0] - ms antes de empezar.
 * @param {Function} [opciones.alTerminar] - Solo si la animación llega al final.
 */
export function animarConResorte(actor, propiedades, {resorte: resorteBase, retraso = 0, alTerminar}) {
    const resorte = resorteDelUsuario(resorteBase);
    if (!USAR_RESORTE_FISICO) {
        animarConCurvaIntegrada(actor, propiedades, {resorte, retraso, alTerminar});
        return;
    }

    const duracion = duracionFisica(resorte);
    const nombres = Object.keys(propiedades);

    actor.ease({
        ...propiedades,
        duration: duracion,
        delay: retraso,
        mode: Clutter.AnimationMode.LINEAR,
        animationRequired: animacionObligatoria(),
        onComplete: alTerminar,
    });

    // Se reemplaza el progreso lineal por la curva del resorte en cada transición creada.
    for (const nombre of nombres) {
        const transicion = actor.get_transition(nombre.replaceAll('_', '-'));
        if (!transicion)
            continue;
        try {
            transicion.set_progress_func((_linea, transcurrido, total) => {
                if (total <= 0 || transcurrido >= total)
                    return 1;
                // Se usa el tiempo real (no normalizado) para que la física sea la misma
                // aunque el sistema acelere o ralentice las animaciones.
                const segundos = (transcurrido / total) * (duracion / 1000);
                return posicionResorte(resorte, segundos);
            });
        } catch (error) {
            // Si esta versión de Clutter no admite curvas propias, se usa la más parecida.
            transicion.set_progress_mode(Clutter.AnimationMode.EASE_OUT_BACK);
            if (!avisoResorteMostrado) {
                avisoResorteMostrado = true;
                registrarAviso(`Resortes no disponibles, se usa EASE_OUT_BACK: ${error.message}`);
            }
        }
    }
}

/**
 * Equivalente al resorte (ya ajustado) con las curvas integradas de GNOME (código en C,
 * probado). Ver curvaDe().
 */
function animarConCurvaIntegrada(actor, propiedades, {resorte, retraso, alTerminar}) {
    const {duracion, modo, bezier} = curvaDe(resorte);
    actor.ease({
        ...propiedades,
        duration: duracion,
        delay: retraso,
        mode: modo,
        animationRequired: animacionObligatoria(),
        onComplete: alTerminar,
    });
    if (bezier)
        ponerCurvaReboteFuerte(actor, Object.keys(propiedades));
}

/**
 * Anima una propiedad GObject propia (ej. el progreso de un componente) con un resorte.
 * `actor.ease()` solo sabe animar propiedades de Clutter; esta usa `ease_property`.
 *
 * @param {Clutter.Actor} actor
 * @param {string} propiedad - Nombre de la propiedad.
 * @param {number} valor - Valor destino.
 * @param {object} opciones
 * @param {{respuesta: number, amortiguacion: number}} opciones.resorte
 * @param {Function} [opciones.alTerminar] - Solo si la animación llega al final.
 */
export function animarPropiedadConResorte(actor, propiedad, valor, {resorte, alTerminar}) {
    const {duracion, modo, bezier} = curvaDe(resorteDelUsuario(resorte));
    actor.ease_property(propiedad, valor, {
        duration: duracion,
        mode: modo,
        animationRequired: animacionObligatoria(),
        onComplete: alTerminar,
    });
    if (bezier)
        ponerCurvaReboteFuerte(actor, [propiedad]);
}

// ───────────────────────── Contenido con desenfoque ─────────────────────────

function obtenerDesenfoque(actor) {
    let efecto = actor.get_effect(NOMBRE_EFECTO_DESENFOQUE);
    if (!efecto) {
        efecto = new Shell.BlurEffect({mode: Shell.BlurMode.ACTOR, radius: 0, brightness: 1});
        actor.add_effect_with_name(NOMBRE_EFECTO_DESENFOQUE, efecto);
    }
    return efecto;
}

function quitarDesenfoque(actor) {
    if (actor.get_effect(NOMBRE_EFECTO_DESENFOQUE))
        actor.remove_effect_by_name(NOMBRE_EFECTO_DESENFOQUE);
}

/**
 * El contenido aparece como en la Dynamic Island: de desenfocado, transparente
 * y un poco pequeño, a nítido y a tamaño real.
 *
 * @param {Clutter.Actor} actor
 * @param {object} [opciones]
 * @param {number} [opciones.retraso=0]
 * @param {number} [opciones.escalaInicial=0.92]
 * @param {number} [opciones.pivoteY=0] - 0 = crece desde arriba (la cámara/cápsula).
 */
export function entrarConDesenfoque(actor, {retraso = 0, escalaInicial = 0.92, pivoteY = 0} = {}) {
    for (const propiedad of ['opacity', 'scale-x', 'scale-y'])
        actor.remove_transition(propiedad);

    actor.set_pivot_point(0.5, pivoteY);
    actor.set({opacity: 0, scale_x: escalaInicial, scale_y: escalaInicial});

    const parametros = {
        duration: DURACION_CONTENIDO_ENTRADA_MS,
        delay: retraso,
        mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
    };
    animar(actor, {opacity: 255, scale_x: 1, scale_y: 1, ...parametros});

    if (!USAR_DESENFOQUE)
        return;
    const efecto = obtenerDesenfoque(actor);
    actor.remove_transition(`@effects.${NOMBRE_EFECTO_DESENFOQUE}.radius`);
    efecto.radius = DESENFOQUE_CONTENIDO_PX;
    animarPropiedad(actor, `@effects.${NOMBRE_EFECTO_DESENFOQUE}.radius`, 0, {
        ...parametros,
        // Al terminar se elimina el efecto: la GPU solo trabaja durante la transición.
        onComplete: () => quitarDesenfoque(actor),
    });
}

/**
 * El contenido se va desenfocándose y desvaneciéndose (más rápido que la entrada).
 * @param {Clutter.Actor} actor
 * @param {Function} [alTerminar] - Solo si la salida termina (no si se interrumpe).
 */
export function salirConDesenfoque(actor, alTerminar) {
    const parametros = {
        duration: DURACION_CONTENIDO_SALIDA_MS,
        mode: Clutter.AnimationMode.EASE_IN_QUAD,
    };
    actor.set_pivot_point(0.5, 0);
    animar(actor, {opacity: 0, scale_x: 0.96, scale_y: 0.96, ...parametros, onComplete: alTerminar});

    if (!USAR_DESENFOQUE)
        return;
    const efecto = obtenerDesenfoque(actor);
    actor.remove_transition(`@effects.${NOMBRE_EFECTO_DESENFOQUE}.radius`);
    efecto.radius = 0;
    animarPropiedad(actor, `@effects.${NOMBRE_EFECTO_DESENFOQUE}.radius`, DESENFOQUE_CONTENIDO_PX, parametros);
}

/**
 * Deja el actor nítido, visible y a tamaño real, sin transiciones pendientes.
 * @param {Clutter.Actor} actor
 */
export function restablecerContenido(actor) {
    for (const propiedad of ['opacity', 'scale-x', 'scale-y'])
        actor.remove_transition(propiedad);
    actor.remove_transition(`@effects.${NOMBRE_EFECTO_DESENFOQUE}.radius`);
    quitarDesenfoque(actor);
    actor.set({opacity: 255, scale_x: 1, scale_y: 1});
}
