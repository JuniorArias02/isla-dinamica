// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Modelos de AirPods y Beats (núcleo): qué audífonos son, a partir del número de producto
 * que anuncian por Bluetooth, y qué saben hacer.
 *
 *   modeloDesdeModalias('bluetooth:v004Cp2014d…')  → modelo (Linux: BlueZ, Device1.Modalias)
 *   modeloDesdeIdHardware('…_VID&0001004c_PID&2014') → modelo (Windows: id de hardware)
 *   modeloDesdeProducto(0x004C, 0x2014)             → modelo
 *   leerAnuncioProximidad(bytes)                     → modelo y batería de cada pieza
 *                                                      (Windows: anuncio BLE de Apple)
 *   combinarBaterias(anterior, aviso)                → batería de cada pieza tras un aviso:
 *                                                      la que se desconecta guarda su último
 *                                                      nivel y queda "no conectada" (en gris)
 *   nivelMostrado(dispositivo)                       → el porcentaje si solo cabe uno
 *
 * Modelo = {producto, nombre, forma, modosRuido, estuche}:
 *   forma       'airpods' (con palito), 'pro' (con almohadilla), 'max' (de diadema) o 'beats'.
 *   modosRuido  los modos que admite, en el orden del selector (vacío: no controla el ruido).
 *   estuche     si tiene estuche con batería propia.
 *
 * Los clones suelen copiar el número de un modelo de Apple, así que se muestran como ese
 * modelo. Si no hay número de Apple, devuelve null y la isla usa lo genérico.
 *
 * Los números vienen de proyectos de la comunidad que hablan con los AirPods (pods-control,
 * LibrePods, AirPodsDesktop) y de The Apple Wiki. Apple no los publica.
 */

/** Fabricantes de los AirPods y de los Beats (Bluetooth SIG). */
const FABRICANTE_APPLE = 0x004C;

/** Modos de ruido, por nombre (cada plataforma los traduce a su protocolo). */
export const MODOS = Object.freeze({
    CANCELACION: 'cancelacion',
    NORMAL: 'normal',
    TRANSPARENCIA: 'transparencia',
    ADAPTATIVO: 'adaptativo',
});

export const FORMAS = Object.freeze({
    AIRPODS: 'airpods',
    PRO: 'pro',
    MAX: 'max',
    BEATS: 'beats',
});

const SIN_RUIDO = Object.freeze([]);
const CON_RUIDO = Object.freeze([MODOS.CANCELACION, MODOS.NORMAL, MODOS.TRANSPARENCIA]);
const CON_ADAPTATIVO = Object.freeze([MODOS.CANCELACION, MODOS.ADAPTATIVO, MODOS.TRANSPARENCIA, MODOS.NORMAL]);

/** [productos, nombre, forma, modos de ruido, estuche con batería] */
const TABLA = [
    [[0x2002], 'AirPods 1', FORMAS.AIRPODS, SIN_RUIDO, true],
    [[0x200F], 'AirPods 2', FORMAS.AIRPODS, SIN_RUIDO, true],
    [[0x2013], 'AirPods 3', FORMAS.AIRPODS, SIN_RUIDO, true],
    [[0x2019], 'AirPods 4', FORMAS.AIRPODS, SIN_RUIDO, true],
    [[0x201B], 'AirPods 4 con cancelación', FORMAS.AIRPODS, CON_ADAPTATIVO, true],
    [[0x2030, 0x2036], 'AirPods 5', FORMAS.AIRPODS, CON_ADAPTATIVO, true],
    [[0x200E], 'AirPods Pro', FORMAS.PRO, CON_RUIDO, true],
    [[0x2014, 0x2024], 'AirPods Pro 2', FORMAS.PRO, CON_ADAPTATIVO, true],
    [[0x2027], 'AirPods Pro 3', FORMAS.PRO, CON_ADAPTATIVO, true],
    [[0x200A, 0x201F], 'AirPods Max', FORMAS.MAX, CON_RUIDO, false],
    [[0x202D], 'AirPods Max 2', FORMAS.MAX, CON_ADAPTATIVO, false],
    [[0x200B], 'Powerbeats Pro', FORMAS.BEATS, SIN_RUIDO, true],
    [[0x201D], 'Powerbeats Pro 2', FORMAS.BEATS, CON_RUIDO, true],
    [[0x202F], 'Powerbeats Fit', FORMAS.BEATS, CON_RUIDO, true],
    [[0x2010], 'Beats Flex', FORMAS.BEATS, SIN_RUIDO, false],
    [[0x2011], 'Beats Studio Buds', FORMAS.BEATS, CON_RUIDO, true],
    [[0x2016], 'Beats Studio Buds +', FORMAS.BEATS, CON_RUIDO, true],
    [[0x2012], 'Beats Fit Pro', FORMAS.BEATS, CON_RUIDO, true],
    [[0x2006], 'Beats Solo3', FORMAS.MAX, SIN_RUIDO, false],
    [[0x200C], 'Beats Solo Pro', FORMAS.MAX, CON_RUIDO, false],
    [[0x2009], 'Beats Studio3', FORMAS.MAX, CON_RUIDO, false],
    [[0x2017], 'Beats Studio Pro', FORMAS.MAX, CON_RUIDO, false],
];

const MODELOS = new Map(TABLA.flatMap(([productos, nombre, forma, modosRuido, estuche]) =>
    productos.map(producto => [producto, Object.freeze({producto, nombre, forma, modosRuido, estuche})])));

/**
 * @param {number} fabricante - Id del fabricante (Bluetooth SIG).
 * @param {number} producto
 * @returns {object|null} El modelo, o null si no es de Apple o no se conoce.
 */
export function modeloDesdeProducto(fabricante, producto) {
    if (fabricante !== FABRICANTE_APPLE)
        return null;
    return MODELOS.get(producto) ?? null;
}

/**
 * @param {string} modalias - Ej. "bluetooth:v004Cp2014dA179" (BlueZ, Device1.Modalias).
 * @returns {object|null}
 */
export function modeloDesdeModalias(modalias) {
    const partes = /^bluetooth:v([0-9a-f]{4})p([0-9a-f]{4})/i.exec(String(modalias ?? ''));
    return partes ? modeloDesdeProducto(parseInt(partes[1], 16), parseInt(partes[2], 16)) : null;
}

/**
 * @param {string} id - Id de hardware de Windows, ej. "BTHENUM\{…}_VID&0001004c_PID&2014".
 * @returns {object|null}
 */
export function modeloDesdeIdHardware(id) {
    // VID&0001004c: los primeros dígitos dicen de qué lista es el id; el fabricante son los 4 últimos.
    const fabricante = /VID&([0-9a-f]{4,8})/i.exec(String(id ?? ''));
    const producto = /PID&([0-9a-f]{4})/i.exec(String(id ?? ''));
    return fabricante && producto
        ? modeloDesdeProducto(parseInt(fabricante[1].slice(-4), 16), parseInt(producto[1], 16))
        : null;
}

// ───────────────────────── Batería de cada pieza ─────────────────────────

/** Las piezas que pueden tener batería propia. */
export const PIEZAS_AIRPODS = Object.freeze(['izquierdo', 'derecho', 'estuche', 'unico']);

/**
 * En un aviso de batería: esa pieza dijo que no está (apagada, sin batería, lejos, o el estuche
 * cerrado). Sin la clave en el aviso = no se sabe nada nuevo de esa pieza.
 */
export const PIEZA_DESCONECTADA = Object.freeze({desconectada: true});

/**
 * Junta un aviso de batería con lo que ya se sabía. Los AirPods no siempre mandan todas las
 * piezas, y la que se apaga avisa sin nivel: se queda con el último que tuvo y `conectada: false`
 * (la isla la pinta en gris), así se sabe cuál falla y con cuánta carga se fue.
 * @param {object|null} anterior - Lo que devolvió la vez anterior (o null).
 * @param {object} aviso - Por pieza: {nivel, cargando}, PIEZA_DESCONECTADA, o sin la clave.
 * @returns {{izquierdo, derecho, estuche, unico}} Cada pieza: {nivel: 0–100|null, cargando,
 *   conectada}, o null si nunca se supo de ella.
 */
export function combinarBaterias(anterior, aviso) {
    const piezas = {};
    for (const clave of PIEZAS_AIRPODS) {
        const antes = anterior?.[clave] ?? null;
        const nuevo = aviso?.[clave] ?? null;
        if (!nuevo)
            piezas[clave] = antes;
        else if (nuevo.desconectada)
            piezas[clave] = {nivel: antes?.nivel ?? null, cargando: false, conectada: false};
        else
            piezas[clave] = {nivel: nuevo.nivel, cargando: Boolean(nuevo.cargando), conectada: true};
    }
    return piezas;
}

/**
 * Lo que cambió de estado (no de nivel) entre dos momentos, para el registro: "derecho sin
 * conexión", "estuche cargando". Vacío si solo cambió el porcentaje.
 * @param {object|null} antes - Piezas de combinarBaterias().
 * @param {object|null} despues
 * @returns {string[]}
 */
export function cambiosDeConexion(antes, despues) {
    const estado = pieza => {
        if (!pieza)
            return null;
        if (!pieza.conectada)
            return 'sin conexión';
        return pieza.cargando ? 'cargando' : 'en uso';
    };
    return PIEZAS_AIRPODS
        .filter(clave => estado(antes?.[clave]) !== estado(despues?.[clave]) && despues?.[clave])
        .map(clave => `${clave} ${estado(despues[clave])}`);
}

/**
 * Porcentaje a mostrar cuando solo cabe uno: el auricular conectado con menos batería (es el
 * que se acabará primero). Uno sin conexión no cuenta. Sin datos por pieza, la batería general.
 * @param {object} dispositivo - {bateria, airpods}
 * @returns {number|null}
 */
export function nivelMostrado(dispositivo) {
    const {izquierdo, derecho, unico} = dispositivo?.airpods ?? {};
    const niveles = [izquierdo, derecho, unico]
        .filter(pieza => pieza?.conectada !== false && Number.isFinite(pieza?.nivel))
        .map(pieza => pieza.nivel);
    if (niveles.length > 0)
        return Math.min(...niveles);
    return Number.isFinite(dispositivo?.bateria) ? dispositivo.bateria : null;
}

/**
 * @param {object|null} airpods - Piezas de combinarBaterias().
 * @returns {boolean} true si se sabe algo de alguna pieza.
 */
export function tieneBateriasDetalladas(airpods) {
    return PIEZAS_AIRPODS.some(clave => Boolean(airpods?.[clave]));
}

/** Tipo "proximity pairing" de los anuncios BLE de Apple (lo que usa el iPhone para el aviso). */
const TIPO_PROXIMIDAD = 0x07;
/** Largo mínimo útil: tipo, largo, prefijo, producto (2), estado, baterías, carga. */
const LARGO_MINIMO_PROXIMIDAD = 8;
/** En un nibble de batería, 15 = sin dato (la pieza no está o el estuche está cerrado). */
const SIN_DATO = 0x0F;

/** Nibble de batería (0–10, en decenas) → porcentaje, o null. */
function nivelDeNibble(valor) {
    return valor === SIN_DATO || valor > 10 ? null : valor * 10;
}

/**
 * Lee el anuncio BLE "proximity pairing" que mandan los AirPods y los Beats (datos de
 * fabricante 0x004C, sin el id). En Windows es la única forma de saber la batería de cada
 * pieza sin un controlador. Formato (lo que leen OpenPods y AirPodsDesktop):
 *
 *   [0] 0x07 · [1] largo · [2] prefijo · [3..4] producto (el byte bajo primero)
 *   [5] estado: el bit 0x20 dice qué auricular va en el nibble alto del byte 6
 *   [6] baterías de los dos auriculares, un nibble cada uno (0–10 = decenas; 15 = sin dato)
 *   [7] nibble alto: cargando (bits de un auricular, del otro y 0x4 del estuche);
 *       nibble bajo: batería del estuche
 *
 * Los de diadema (AirPods Max) dan una sola batería: va en `unico`. Las piezas que el modelo no
 * tiene no van en el resultado.
 * @param {Uint8Array|number[]} bytes
 * @returns {{producto: number, modelo: object|null, izquierdo?, derecho?, estuche?, unico?}|null}
 *   Cada pieza: {nivel: 0–100, cargando} o PIEZA_DESCONECTADA (un 15: no está). Se junta con
 *   lo anterior con combinarBaterias().
 */
export function leerAnuncioProximidad(bytes) {
    const datos = Array.from(bytes ?? []);
    if (datos.length < LARGO_MINIMO_PROXIMIDAD || datos[0] !== TIPO_PROXIMIDAD)
        return null;
    const producto = datos[3] | (datos[4] << 8);
    const modelo = modeloDesdeProducto(FABRICANTE_APPLE, producto);
    // Si el bit está apagado, el izquierdo va en el nibble alto (como en OpenPods).
    const izquierdoArriba = (datos[5] & 0x20) === 0;
    const alto = datos[6] >> 4;
    const bajo = datos[6] & 0x0F;
    const carga = datos[7] >> 4;
    const pieza = (valor, cargando) => {
        const nivel = nivelDeNibble(valor);
        return nivel === null ? PIEZA_DESCONECTADA : {nivel, cargando};
    };
    const izquierdo = pieza(izquierdoArriba ? alto : bajo, Boolean(carga & (izquierdoArriba ? 0b10 : 0b01)));
    const derecho = pieza(izquierdoArriba ? bajo : alto, Boolean(carga & (izquierdoArriba ? 0b01 : 0b10)));
    const estuche = pieza(datos[7] & 0x0F, Boolean(carga & 0b100));

    if (modelo?.forma === FORMAS.MAX) {
        const unico = [izquierdo, derecho].filter(lectura => !lectura.desconectada).sort((a, b) => b.nivel - a.nivel)[0];
        return {producto, modelo, unico: unico ?? PIEZA_DESCONECTADA};
    }
    return modelo?.estuche === false ? {producto, modelo, izquierdo, derecho} : {producto, modelo, izquierdo, derecho, estuche};
}

/**
 * El texto de debajo del nombre: el modelo, salvo que el nombre ya lo diga
 * ("AirPods Pro 2" → no se repite; "Audífonos de Ana" → "AirPods Pro 2").
 * @param {string} nombre - El nombre que tiene el dispositivo.
 * @param {object|null} modelo
 * @returns {string|null}
 */
export function modeloVisible(nombre, modelo) {
    if (!modelo)
        return null;
    const limpio = texto => String(texto ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return limpio(nombre).includes(limpio(modelo.nombre)) ? null : modelo.nombre;
}
