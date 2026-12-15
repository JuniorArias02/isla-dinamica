// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * GuardadorCopiado — Capa 3: lo que tengas copiado, a la bandeja (atajo Win + Alt + B, como en
 * Ubuntu).
 *
 *   · Archivos copiados en el Explorador: se toman tal cual.
 *   · Un texto o una imagen: la parte nativa los escribe en un archivo de la isla
 *     (%LOCALAPPDATA%\isla-dinamica\bandeja\, nativo/src/servicios/guardar_copiado.rs) para
 *     poder arrastrarlos a otra app. El texto se llama como sus primeras palabras.
 *
 * Los archivos de la isla se borran al salir de la bandeja (olvidarSalvo). Lo copiado solo se
 * lee al pulsar el atajo, nunca lo que una app marca como privado, y nunca va al registro.
 */

import {invocar} from './puente.js';
import {nombreDeTextoCopiado} from '../nucleo/dominio/bandeja.js';

export class GuardadorCopiado {
    /**
     * Lo copiado, como rutas para la bandeja. [] si no hay nada que guardar.
     * @returns {Promise<string[]>}
     */
    async guardar() {
        const archivos = await invocar('portapapeles_archivos');
        if (archivos?.length)
            return archivos;
        const leido = await invocar('portapapeles_leer');
        let ruta = null;
        if (leido?.tipo === 'texto' && leido.texto.trim())
            ruta = await invocar('bandeja_escribir_copiado', {nombre: nombreDeTextoCopiado(leido.texto), texto: leido.texto});
        else if (leido?.tipo === 'imagen')
            ruta = await invocar('bandeja_escribir_copiado', {nombre: 'Imagen copiada.bmp', bmp: leido.bmp});
        return ruta ? [ruta] : [];
    }

    /**
     * Los archivos de la isla que ya no están en la bandeja se borran.
     * @param {string[]} vigentes - Rutas que siguen en la bandeja.
     */
    olvidarSalvo(vigentes) {
        return invocar('bandeja_olvidar_copiado', {vigentes});
    }
}
