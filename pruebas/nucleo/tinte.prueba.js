// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas del color de la portada y del tinte (nucleo/presentacion/colorPortada.js y tinte.js).
 */

import {ejecutar, prueba, igual, verdadero} from '../utilidades.js';
import {aHsl, colorDeTinte, colorDeAcento, cssRgba, mismoColor, mezclarColores} from '../../nucleo/presentacion/tinte.js';
import {colorDominante, esLogoTransparente} from '../../nucleo/presentacion/colorPortada.js';

/** Imagen RGB de ancho×alto con los colores dados (uno por píxel, en orden, repetidos). */
function imagen(colores, ancho = 4, alto = 4) {
    const pixeles = new Uint8Array(ancho * alto * 3);
    for (let i = 0; i < ancho * alto; i++)
        pixeles.set(colores[i % colores.length], i * 3);
    return {pixeles, forma: {ancho, alto, canales: 3}};
}

ejecutar('Color de la portada y tinte', async () => {
    await prueba('el color dominante prefiere el color vivo al gris, al blanco y al negro', () => {
        const {pixeles, forma} = imagen([[20, 20, 20], [240, 240, 240], [128, 128, 128], [200, 90, 30]]);
        const {r, g, b} = colorDominante(pixeles, forma);
        verdadero(r > g && g > b, `debería tirar a naranja: ${r},${g},${b}`);
    });
    await prueba('una imagen transparente no tiene color', () => {
        const pixeles = new Uint8Array(4 * 4 * 4); // RGBA todo a 0 (transparente)
        igual(colorDominante(pixeles, {ancho: 4, alto: 4, canales: 4}), null);
    });
    await prueba('un logo con fondo transparente no es una portada; una portada opaca sí', () => {
        const logo = new Uint8Array(4 * 4 * 4);
        for (const i of [5, 6, 9, 10]) // solo el centro tiene dibujo
            logo.set([255, 160, 0, 255], i * 4);
        verdadero(esLogoTransparente(logo, {ancho: 4, alto: 4}), 'el logo debería reconocerse');
        const portada = new Uint8Array(4 * 4 * 4).fill(255);
        verdadero(!esLogoTransparente(portada, {ancho: 4, alto: 4}), 'una portada opaca no es un logo');
    });
    await prueba('el tinte nunca es tan oscuro ni tan claro que no se vea o no deje leer', () => {
        for (const color of [{r: 5, g: 5, b: 40}, {r: 250, g: 240, b: 200}, {r: 200, g: 90, b: 30}]) {
            const {l} = aHsl(colorDeTinte(color));
            verdadero(l >= 0.29 && l <= 0.49, `luz del tinte fuera de rango: ${l}`);
            const acento = aHsl(colorDeAcento(color));
            verdadero(acento.l >= 0.61 && acento.l <= 0.75, `luz del acento fuera de rango: ${acento.l}`);
        }
    });
    await prueba('un gris se queda gris (no se inventa un color)', () => {
        const {s} = aHsl(colorDeTinte({r: 128, g: 128, b: 128}));
        igual(s, 0);
    });
    await prueba('el cambio de color pasa suave de uno a otro (de rojo a azul, por violeta)', () => {
        const rojo = {r: 255, g: 0, b: 0};
        const azul = {r: 0, g: 0, b: 255};
        igual(mezclarColores(rojo, azul, 0), rojo);
        igual(mezclarColores(rojo, azul, 1), azul);
        igual(mezclarColores(rojo, azul, 0.5), {r: 128, g: 0, b: 128});
    });
    await prueba('sin color no hay tinte, y los colores se comparan bien', () => {
        igual(colorDeTinte(null), null);
        igual(colorDeAcento(null), null);
        igual(cssRgba({r: 1, g: 2, b: 3}, 0.5), 'rgba(1, 2, 3, 0.5)');
        verdadero(mismoColor(null, null) && mismoColor({r: 1, g: 2, b: 3}, {r: 1, g: 2, b: 3}) && !mismoColor(null, {r: 0, g: 0, b: 0}), 'mismoColor');
    });
    await prueba('el acento siempre es más claro que el tinte', () => {
        for (const color of [{r: 255, g: 255, b: 255}, {r: 5, g: 5, b: 30}, {r: 220, g: 30, b: 40}])
            verdadero(aHsl(colorDeAcento(color)).l > aHsl(colorDeTinte(color)).l, 'acento más claro');
    });
});
