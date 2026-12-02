// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Arma el paquete para probar en Windows: dist/windows/IslaDinamica-<versión>-Windows.zip con
 * "Isla Dinamica.exe", "LEEME - Como probar.txt" (sale de plataformas/windows/paquete/LEEME.md)
 * y la carpeta "Complemento WhatsApp" (plataformas/navegador/, para responder desde la isla).
 *
 *   npm run empaquetar:windows
 *
 * Compila desde Ubuntu con cargo-xwin (ver CONTRIBUIR.md, "Compilar para Windows"): Rust,
 * cargo-xwin y LLVM tienen que estar en el PATH (y NSISDIR si se usa el instalador).
 */

import {execFileSync} from 'node:child_process';
import {copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';

const RAIZ = resolve(import.meta.dirname, '..');
const NATIVO = join(RAIZ, 'plataformas/windows/nativo');
const DESTINO = 'x86_64-pc-windows-msvc';

const correr = (programa, argumentos, opciones = {}) =>
    execFileSync(programa, argumentos, {stdio: 'inherit', ...opciones});

// 1. La interfaz necesita su copia del núcleo y de los iconos.
correr('node', [join(RAIZ, 'herramientas/sincronizar.mjs')]);

// 2. El .exe (lleva dentro toda la interfaz).
correr('cargo', ['xwin', 'build', '--release', '--target', DESTINO], {cwd: NATIVO});

// 3. El paquete: el .exe y el LEEME (sin formato Markdown, con BOM y fin de línea de Windows).
const {version} = JSON.parse(readFileSync(join(NATIVO, 'tauri.conf.json'), 'utf8'));
const carpeta = join(RAIZ, 'dist/windows/paquete');
rmSync(carpeta, {recursive: true, force: true});
mkdirSync(carpeta, {recursive: true});
copyFileSync(join(NATIVO, `target/${DESTINO}/release/isla-dinamica.exe`), join(carpeta, 'Isla Dinamica.exe'));
const leeme = readFileSync(join(RAIZ, 'plataformas/windows/paquete/LEEME.md'), 'utf8')
    .replaceAll('**', '').replaceAll('`', '').replace(/\r?\n/g, '\r\n');
/** Marca de UTF-8 (BOM): el Bloc de notas de Windows reconoce así las tildes. */
const BOM = String.fromCharCode(0xfeff);
writeFileSync(join(carpeta, 'LEEME - Como probar.txt'), `${BOM}${leeme}`);

// El complemento del navegador: el .exe lo busca junto a él con este nombre
// (nativo/src/servicios/respuestas/mod.rs, carpeta_complemento).
const COMPLEMENTO = 'Complemento WhatsApp';
cpSync(join(RAIZ, 'plataformas/navegador'), join(carpeta, COMPLEMENTO), {recursive: true});

const zip = join(RAIZ, `dist/windows/IslaDinamica-${version}-Windows.zip`);
rmSync(zip, {force: true});
correr('zip', ['-q', '-9', '-r', zip, 'Isla Dinamica.exe', 'LEEME - Como probar.txt', COMPLEMENTO], {cwd: carpeta});
console.log(`✔ ${zip}`);
