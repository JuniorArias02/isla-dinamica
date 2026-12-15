// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Internet y VPN — núcleo (sin plataforma).
 *
 * "Sin internet" cuando se cae la conexión (no si la apagó el usuario: Wi-Fi apagado, modo
 * avión, equipo suspendido), "Conectado" cuando vuelve, y "VPN conectada / desconectada". El
 * controlador espera ESPERA_SIN_INTERNET_MS antes de decir "Sin internet" (al cambiar de red,
 * la conexión se va un momento). Los nombres de las redes y de la VPN nunca van al registro.
 */

/**
 * @typedef {object} EstadoRed
 * @property {boolean} enLinea - Hay internet.
 * @property {boolean} propio - Sin internet porque el usuario lo quiso (Wi-Fi apagado, modo
 *   avión, suspendido): no se avisa.
 * @property {'wifi'|'cable'|null} tipo - Por dónde llega.
 * @property {string|null} red - El nombre de la red (Wi-Fi o cable).
 * @property {string|null} vpn - El nombre de la VPN activa, o null.
 */

/**
 * Qué cambió entre dos lecturas. La primera lectura (sin anterior) no avisa nada.
 * @param {EstadoRed|null} anterior
 * @param {EstadoRed} actual
 * @returns {{seCayo: boolean, volvio: boolean, vpn: {tipo: 'vpn-conectada'|'vpn-desconectada', nombre: string}|null}}
 */
export function cambiosDeRed(anterior, actual) {
    if (!anterior)
        return {seCayo: false, volvio: false, vpn: null};
    const seCayo = anterior.enLinea && !actual.enLinea && !actual.propio;
    const volvio = !anterior.enLinea && actual.enLinea;
    let vpn = null;
    if ((anterior.vpn ?? null) !== (actual.vpn ?? null)) {
        vpn = actual.vpn
            ? {tipo: 'vpn-conectada', nombre: actual.vpn}
            : {tipo: 'vpn-desconectada', nombre: anterior.vpn};
    }
    return {seCayo, volvio, vpn};
}

/**
 * Lo que muestra el aviso.
 * @param {{tipo: 'sin-internet'|'volvio'|'vpn-conectada'|'vpn-desconectada', nombre?: string|null, por?: 'wifi'|'cable'|null}} aviso
 * @returns {{icono: string, tono: string, titulo: string, detalle: string}}
 */
export function datosAvisoRed(aviso) {
    switch (aviso.tipo) {
    case 'sin-internet':
        return {icono: 'wifi', tono: 'rojo', titulo: 'Sin internet', detalle: aviso.nombre || 'Se perdió la conexión'};
    case 'volvio':
        return {
            icono: aviso.por === 'cable' ? 'cable' : 'wifi',
            tono: 'verde',
            titulo: 'Conectado',
            detalle: aviso.nombre || (aviso.por === 'cable' ? 'Por cable' : 'Internet de vuelta'),
        };
    case 'vpn-conectada':
        return {icono: 'candado', tono: 'azul', titulo: 'VPN conectada', detalle: aviso.nombre || 'VPN'};
    default:
        return {icono: 'candado', tono: 'naranja', titulo: 'VPN desconectada', detalle: aviso.nombre || 'VPN'};
    }
}
