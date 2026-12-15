// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas del catálogo de ajustes comunes (nucleo/ajustes.js).
 */

import {ejecutar, prueba, igual, verdadero} from '../utilidades.js';
import {AJUSTES_COMUNES, ESTILOS_ISLA, POR_DEFECTO_COMUNES, lugarValido} from '../../nucleo/ajustes.js';

ejecutar('Ajustes comunes', async () => {
    await prueba('cada valor por defecto es de una clave del catálogo', () => {
        const claves = Object.values(AJUSTES_COMUNES);
        for (const clave of Object.keys(POR_DEFECTO_COMUNES))
            verdadero(claves.includes(clave), `clave desconocida: ${clave}`);
        // Las dos sin valor común (cada plataforma pone el suyo; ver nucleo/ajustes.js).
        igual(claves.filter(clave => !(clave in POR_DEFECTO_COMUNES)), [AJUSTES_COMUNES.ESTILO_ISLA, AJUSTES_COMUNES.CLIMA_LUGAR]);
    });

    await prueba('claves en minúsculas con guiones (como GSettings) y estilos conocidos', () => {
        for (const clave of Object.values(AJUSTES_COMUNES))
            verdadero(/^[a-z]+(-[a-z]+)*$/.test(clave), clave);
        igual(Object.values(ESTILOS_ISLA), ['cristal', 'clasico', 'solido', 'agua']);
    });

    await prueba('una ciudad sin coordenadas no vale', () => {
        const medellin = {nombre: 'Medellín', latitud: 6.25, longitud: -75.56};
        igual(lugarValido(medellin), medellin);
        igual(lugarValido({nombre: 'x'}), null);
        igual(lugarValido(null), null);
        igual(lugarValido({latitud: 'a', longitud: 2}), null);
    });
});
