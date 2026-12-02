// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Copia lo compartido dentro de cada plataforma.
 *
 *   nucleo/           → plataformas/gnome/nucleo/          y plataformas/windows/interfaz/nucleo/
 *   recursos/iconos/  → plataformas/gnome/recursos/iconos/ y plataformas/windows/interfaz/iconos/
 *   plataformas/navegador/ → plataformas/gnome/navegador/ (el complemento para responder chats)
 *
 * Por qué copiar y no importar desde fuera: extensions.gnome.org exige que la extensión traiga
 * todo su código dentro de su carpeta, y Tauri solo sirve la carpeta `interfaz/`. Las copias
 * no se guardan en git (.gitignore), se crean de solo lectura (para no editarlas por error) y
 * se rehacen con cada `npm run probar`, `npm run empaquetar:gnome` o `npm run sincronizar`.
 *
 *   node herramientas/sincronizar.mjs              copia
 *   node herramientas/sincronizar.mjs --comprobar  solo comprueba que las copias estén al día
 */

import {chmodSync, cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync} from 'node:fs';
import {join, relative, resolve} from 'node:path';

const RAIZ = resolve(import.meta.dirname, '..');

/** Qué se copia y adónde. */
const COPIAS = [
    {origen: 'nucleo', destinos: ['plataformas/gnome/nucleo', 'plataformas/windows/interfaz/nucleo']},
    {origen: 'recursos/iconos', destinos: ['plataformas/gnome/recursos/iconos', 'plataformas/windows/interfaz/iconos']},
    // El complemento del navegador viaja dentro del paquete de GNOME (Ajustes → Responder).
    {origen: 'plataformas/navegador', destinos: ['plataformas/gnome/navegador']},
];

const SOLO_LECTURA = 0o444;
const LECTURA_ESCRITURA = 0o644;

/** Todos los archivos de una carpeta (rutas relativas a ella). */
function archivos(carpeta, base = carpeta) {
    if (!existsSync(carpeta))
        return [];
    return readdirSync(carpeta).flatMap(nombre => {
        const ruta = join(carpeta, nombre);
        return statSync(ruta).isDirectory() ? archivos(ruta, base) : [relative(base, ruta)];
    }).sort();
}

/** Diferencias entre el original y una copia (vacío = al día). */
function diferencias(origen, destino) {
    const deOrigen = archivos(origen);
    const deDestino = archivos(destino);
    const faltan = deOrigen.filter(archivo => !deDestino.includes(archivo));
    const sobran = deDestino.filter(archivo => !deOrigen.includes(archivo));
    const distintos = deOrigen.filter(archivo => deDestino.includes(archivo)
        && !readFileSync(join(origen, archivo)).equals(readFileSync(join(destino, archivo))));
    return [...faltan.map(a => `falta ${a}`), ...sobran.map(a => `sobra ${a}`), ...distintos.map(a => `distinto ${a}`)];
}

function copiar(origen, destino) {
    // Nunca se borra una copia si no hay de dónde rehacerla.
    if (!existsSync(origen) || archivos(origen).length === 0)
        throw new Error(`no existe ${relative(RAIZ, origen)}: no se toca ${relative(RAIZ, destino)}`);
    for (const archivo of archivos(destino))
        chmodSync(join(destino, archivo), LECTURA_ESCRITURA);
    rmSync(destino, {recursive: true, force: true});
    cpSync(origen, destino, {recursive: true});
    for (const archivo of archivos(destino))
        chmodSync(join(destino, archivo), SOLO_LECTURA);
}

const soloComprobar = process.argv.includes('--comprobar');
let problemas = 0;
for (const {origen, destinos} of COPIAS) {
    for (const destino of destinos) {
        const rutaOrigen = join(RAIZ, origen);
        const rutaDestino = join(RAIZ, destino);
        if (soloComprobar) {
            const lista = diferencias(rutaOrigen, rutaDestino);
            if (lista.length) {
                problemas++;
                console.log(`  ✘ ${destino} no está al día (npm run sincronizar): ${lista.slice(0, 5).join(', ')}`);
            }
        } else {
            copiar(rutaOrigen, rutaDestino);
        }
    }
}
if (soloComprobar && problemas === 0)
    console.log('  ✔ las copias de nucleo/ y recursos/iconos/ están al día');
process.exitCode = problemas ? 1 : 0;
