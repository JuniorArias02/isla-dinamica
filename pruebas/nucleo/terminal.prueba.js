// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas del aviso de la terminal (nucleo/dominio/terminal.js).
 */

import {ejecutar, prueba, igual, verdadero} from '../utilidades.js';
import {esComandoTerminado, textosComandoTerminado} from '../../nucleo/dominio/terminal.js';

ejecutar('Terminal', async () => {
    await prueba('reconoce el aviso de Ptyxis, Consola y Terminal, en español e inglés', () => {
        verdadero(esComandoTerminado({titulo: 'Comando completado', nombreApp: 'Ptyxis', idApp: 'org.gnome.Ptyxis.desktop'}));
        verdadero(esComandoTerminado({titulo: 'Command completed', nombreApp: 'Console', idApp: 'org.gnome.Console.desktop'}));
        verdadero(esComandoTerminado({titulo: 'Comando completado', nombreApp: 'Terminal'}));
    });

    await prueba('otros avisos, o el mismo texto de otra app, no cuentan', () => {
        verdadero(!esComandoTerminado({titulo: 'Proceso terminado', nombreApp: 'Ptyxis'}));
        verdadero(!esComandoTerminado({titulo: 'Comando completado', nombreApp: 'WhatsApp'}));
        verdadero(!esComandoTerminado({titulo: 'Comando completado en el servidor', nombreApp: 'Ptyxis'}));
    });

    await prueba('el texto: "Terminó" y la pestaña', () => {
        igual(textosComandoTerminado({detalle: '  junior@pc:\n~/proyecto ', aplicacion: {nombre: 'Ptyxis'}}),
            {titulo: 'Terminó', detalle: 'junior@pc: ~/proyecto'});
        igual(textosComandoTerminado({detalle: '', aplicacion: {nombre: 'Ptyxis'}}).detalle, 'Ptyxis');
    });
});
