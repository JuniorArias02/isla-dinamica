// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * La impresora — núcleo (sin plataforma).
 *
 * El servidor de impresión (CUPS) avisa de cada trabajo: creado, imprimiendo, terminado,
 * cancelado... La isla lo dice a su manera: "Imprimiendo…" (con las páginas hechas, si las
 * cuenta la impresora) y "Listo". El nombre del documento nunca se muestra ni va al registro.
 *
 *   leerTrabajoImpresion(argumentos) → el trabajo, o null si el aviso no es de un trabajo.
 *   datosAvisoImpresion(trabajo)     → lo que muestra el aviso.
 *   esAvisoImpresionDeGnome(aviso)   → los de GNOME ("Imprimiendo", "Impresión completa"…): la
 *                                      isla ya los dice.
 */

/** Estados de un trabajo de CUPS (job-state, RFC 8011). */
const ESTADO_CUPS = Object.freeze({
    PENDIENTE: 3,
    RETENIDO: 4,
    IMPRIMIENDO: 5,
    DETENIDO: 6,
    CANCELADO: 7,
    ABORTADO: 8,
    COMPLETADO: 9,
});

/** Estados de la isla, y si el trabajo ya acabó. */
export const ESTADOS_IMPRESION = Object.freeze({
    EN_COLA: 'en-cola',
    IMPRIMIENDO: 'imprimiendo',
    DETENIDA: 'detenida',
    CANCELADA: 'cancelada',
    FALLO: 'fallo',
    LISTA: 'lista',
});

const FINALES = new Set([ESTADOS_IMPRESION.CANCELADA, ESTADOS_IMPRESION.FALLO, ESTADOS_IMPRESION.LISTA]);

/** Argumentos de las señales de trabajos de CUPS, en orden. */
const ARGUMENTOS_TRABAJO = 11;

/** Los avisos de GNOME sobre trabajos de impresión, en español e inglés. */
const PATRON_AVISO_GNOME = /^(?:imprimiendo|impresi[óo]n (?:completa|cancelada|abortada|detenida)|printing(?: (?:completed|cancelled|aborted|stopped))?)$/i;

/**
 * @typedef {object} TrabajoImpresion
 * @property {number} id
 * @property {string} estado - Uno de ESTADOS_IMPRESION.
 * @property {string} impresora - Su nombre (nunca al registro).
 * @property {number} paginas - Las ya impresas (0 si la impresora no las cuenta).
 * @property {boolean} final - Ya no cambia más.
 */

/**
 * Lee un aviso de trabajo de CUPS (JobCreated, JobState, JobProgress, JobCompleted, JobStopped):
 * texto, uri y nombre de la impresora, su estado, sus motivos, si acepta trabajos, id del
 * trabajo, su estado, sus motivos, su nombre y las páginas hechas.
 * @param {Array} argumentos
 * @returns {TrabajoImpresion|null}
 */
export function leerTrabajoImpresion(argumentos) {
    if (!Array.isArray(argumentos) || argumentos.length < ARGUMENTOS_TRABAJO)
        return null;
    const [, , impresora, , , , id, estadoCups, motivos, , paginas] = argumentos;
    if (!Number.isInteger(id) || id <= 0)
        return null;
    let estado;
    switch (estadoCups) {
    case ESTADO_CUPS.PENDIENTE:
    case ESTADO_CUPS.RETENIDO:
        estado = ESTADOS_IMPRESION.EN_COLA;
        break;
    case ESTADO_CUPS.IMPRIMIENDO:
        estado = ESTADOS_IMPRESION.IMPRIMIENDO;
        break;
    case ESTADO_CUPS.DETENIDO:
        estado = ESTADOS_IMPRESION.DETENIDA;
        break;
    case ESTADO_CUPS.CANCELADO:
        // CUPS marca "cancelado" también lo que la impresora no pudo imprimir.
        estado = /abort|error/i.test(String(motivos ?? '')) ? ESTADOS_IMPRESION.FALLO : ESTADOS_IMPRESION.CANCELADA;
        break;
    case ESTADO_CUPS.ABORTADO:
        estado = ESTADOS_IMPRESION.FALLO;
        break;
    case ESTADO_CUPS.COMPLETADO:
        estado = ESTADOS_IMPRESION.LISTA;
        break;
    default:
        return null;
    }
    return {
        id,
        estado,
        impresora: String(impresora ?? ''),
        paginas: Number.isInteger(paginas) && paginas > 0 ? paginas : 0,
        final: FINALES.has(estado),
    };
}

/** Bits del estado de un trabajo en la cola de Windows (JOB_STATUS_* de winspool). */
const ESTADO_WINDOWS = Object.freeze({
    PAUSADO: 0x1,
    ERROR: 0x2,
    BORRANDO: 0x4,
    IMPRIMIENDO: 0x10,
    SIN_CONEXION: 0x20,
    SIN_PAPEL: 0x40,
    IMPRESO: 0x80,
    BORRADO: 0x100,
    BLOQUEADO: 0x200,
    ATENCION: 0x400,
    COMPLETO: 0x1000,
});

/** Un problema de la impresora: sin papel, sin conexión, en pausa, pide atención… */
const PROBLEMAS_WINDOWS = ESTADO_WINDOWS.PAUSADO | ESTADO_WINDOWS.ERROR | ESTADO_WINDOWS.SIN_CONEXION |
    ESTADO_WINDOWS.SIN_PAPEL | ESTADO_WINDOWS.BLOQUEADO | ESTADO_WINDOWS.ATENCION;

/**
 * Lee un trabajo de la cola de Windows (EnumJobs): su estado en bits y, si ya salió de la cola,
 * el último estado que tuvo. Al salir sin que se borrara a mano, se imprimió (muchas impresoras,
 * como las de tickets, no marcan "impreso").
 * @param {{id: number, estado: number, impresora: string, paginas: number, quitado?: boolean}} nativo
 * @returns {TrabajoImpresion|null}
 */
export function leerTrabajoDeWindows({id, estado: bits, impresora, paginas, quitado = false}) {
    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(bits))
        return null;
    const impreso = (bits & (ESTADO_WINDOWS.IMPRESO | ESTADO_WINDOWS.COMPLETO)) !== 0;
    const borrando = (bits & (ESTADO_WINDOWS.BORRANDO | ESTADO_WINDOWS.BORRADO)) !== 0;
    let estado;
    if (impreso)
        estado = ESTADOS_IMPRESION.LISTA;
    else if (borrando)
        estado = (bits & ESTADO_WINDOWS.ERROR) !== 0 ? ESTADOS_IMPRESION.FALLO : ESTADOS_IMPRESION.CANCELADA;
    else if (quitado)
        estado = ESTADOS_IMPRESION.LISTA;
    else if ((bits & PROBLEMAS_WINDOWS) !== 0)
        estado = ESTADOS_IMPRESION.DETENIDA;
    else if ((bits & ESTADO_WINDOWS.IMPRIMIENDO) !== 0)
        estado = ESTADOS_IMPRESION.IMPRIMIENDO;
    else
        estado = ESTADOS_IMPRESION.EN_COLA;
    return {
        id,
        estado,
        impresora: String(impresora ?? ''),
        paginas: Number.isInteger(paginas) && paginas > 0 ? paginas : 0,
        final: FINALES.has(estado),
    };
}

/**
 * @param {TrabajoImpresion} trabajo
 * @returns {{icono: string, tono: string, titulo: string, detalle: string}}
 */
export function datosAvisoImpresion(trabajo) {
    const impresora = trabajo.impresora || 'Impresora';
    const base = {icono: 'impresora'};
    switch (trabajo.estado) {
    case ESTADOS_IMPRESION.LISTA:
        return {...base, tono: 'verde', titulo: 'Listo', detalle: `Impreso en ${impresora}`};
    case ESTADOS_IMPRESION.CANCELADA:
        return {...base, tono: 'naranja', titulo: 'Impresión cancelada', detalle: impresora};
    case ESTADOS_IMPRESION.FALLO:
        return {...base, tono: 'rojo', titulo: 'No se pudo imprimir', detalle: impresora};
    case ESTADOS_IMPRESION.DETENIDA:
        return {...base, tono: 'naranja', titulo: 'Impresora detenida', detalle: impresora};
    default: {
        const {paginas} = trabajo;
        const hechas = paginas === 1 ? '1 página' : `${paginas} páginas`;
        return {...base, tono: 'azul', titulo: 'Imprimiendo…', detalle: paginas > 0 ? `${hechas} · ${impresora}` : impresora};
    }
    }
}

/**
 * ¿Es uno de los avisos de GNOME sobre un trabajo de impresión?
 * @param {{titulo?: string}} aviso
 * @returns {boolean}
 */
export function esAvisoImpresionDeGnome({titulo = ''}) {
    return PATRON_AVISO_GNOME.test(String(titulo).trim());
}
