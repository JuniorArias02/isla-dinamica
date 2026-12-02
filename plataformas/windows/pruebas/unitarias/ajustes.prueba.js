// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas de los ajustes (almacenamiento simulado: en Node no hay localStorage).
 */

import {ejecutar, prueba, igual} from '../utilidades.js';

const memoria = new Map();
globalThis.localStorage = {
    getItem: clave => (memoria.has(clave) ? memoria.get(clave) : null),
    setItem: (clave, valor) => memoria.set(clave, String(valor)),
};

const {
    AJUSTES, ESTILOS_ISLA, ajuste, alCambiarAjuste, guardarAjuste, valoresPorDefecto, escucharOtrasVentanas, notificarCambioExterno,
} = await import('../../interfaz/logica/ajustes.js');

ejecutar('Ajustes', async () => {
    await prueba('cada clave tiene valor por defecto', () => {
        for (const clave of Object.values(AJUSTES))
            igual(clave in valoresPorDefecto(), true, clave);
    });

    await prueba('sin guardar, se usa el valor por defecto (negro clásico)', () => {
        igual(ajuste(AJUSTES.ESTILO_ISLA), ESTILOS_ISLA.CLASICO);
    });

    await prueba('guardar avisa y se recuerda', () => {
        const recibidos = [];
        const dejar = alCambiarAjuste(AJUSTES.ESTILO_ISLA, valor => recibidos.push(valor));
        guardarAjuste(AJUSTES.ESTILO_ISLA, ESTILOS_ISLA.CRISTAL);
        dejar();
        guardarAjuste(AJUSTES.ESTILO_ISLA, ESTILOS_ISLA.CLASICO);
        igual(recibidos, [ESTILOS_ISLA.CRISTAL]);
        igual(ajuste(AJUSTES.ESTILO_ISLA), ESTILOS_ISLA.CLASICO);
    });

    await prueba('un valor dañado no rompe: vuelve al de por defecto', () => {
        memoria.set('isla-dinamica:tiempo-cierre-ms', '{roto');
        igual(ajuste(AJUSTES.TIEMPO_CIERRE_MS), 3000);
    });

    await prueba('el clima viene apagado por defecto (consulta internet)', () => {
        igual(ajuste(AJUSTES.CLIMA_MODO), 'apagado');
        igual(ajuste(AJUSTES.CLIMA_LUGAR), null);
    });

    await prueba('cambio desde otra ventana: avisa una sola vez', () => {
        escucharOtrasVentanas();
        const recibidos = [];
        const dejar = alCambiarAjuste(AJUSTES.CLIMA_MODO, valor => recibidos.push(valor));
        // La ventana de Ajustes guarda en el almacenamiento compartido...
        memoria.set('isla-dinamica:clima-modo', JSON.stringify('reposo'));
        // ...y el aviso llega por los dos caminos (evento storage y evento de la app).
        notificarCambioExterno(AJUSTES.CLIMA_MODO);
        notificarCambioExterno(AJUSTES.CLIMA_MODO);
        notificarCambioExterno('clave-que-no-existe');
        dejar();
        igual(recibidos, ['reposo']);
    });
});
