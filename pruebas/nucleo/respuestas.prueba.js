// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas de las respuestas desde la isla (nucleo/dominio/respuestas.js): qué se puede
 * responder, el texto que se envía y el formato de los mensajes con el navegador.
 */

import {ejecutar, prueba, igual, verdadero} from '../utilidades.js';
import {LectorMensajes, empaquetarMensaje, manifiestoPuente, prepararRespuesta, sePuedeResponder}
    from '../../nucleo/dominio/respuestas.js';
import {RESPUESTAS} from '../../nucleo/constantes.js';

const WHATSAPP = {titulo: 'Luis', aplicacion: {id: 'whatsapp', esChat: true}};

ejecutar('Respuestas', async () => {
    await prueba('solo WhatsApp, con título y con el complemento conectado', () => {
        igual(sePuedeResponder(WHATSAPP, true), true);
        igual(sePuedeResponder(WHATSAPP, false), false);
        igual(sePuedeResponder({...WHATSAPP, titulo: ''}, true), false);
        igual(sePuedeResponder({titulo: 'Ana', aplicacion: {id: 'telegram', esChat: true}}, true), false);
        igual(sePuedeResponder(null, true), false);
    });

    await prueba('el texto se limpia y no puede ir vacío', () => {
        igual(prepararRespuesta('  hola \n  qué tal  '), 'hola qué tal');
        igual(prepararRespuesta('x'.repeat(RESPUESTAS.LARGO_MAXIMO + 50)).length, RESPUESTAS.LARGO_MAXIMO);
        let error = null;
        try {
            prepararRespuesta('   ');
        } catch (e) {
            error = e;
        }
        igual(error?.message, 'Escribe algo para enviar.');
    });

    await prueba('manifiesto del puente: solo el complemento de la isla puede usarlo', () => {
        const manifiesto = manifiestoPuente('/ruta/puente.sh');
        igual(manifiesto.name, RESPUESTAS.NOMBRE_PUENTE);
        igual(manifiesto.path, '/ruta/puente.sh');
        igual(manifiesto.allowed_origins, [`chrome-extension://${RESPUESTAS.ID_COMPLEMENTO}/`]);
    });

    await prueba('mensajes: ida y vuelta, también partidos y varios juntos', () => {
        const uno = empaquetarMensaje({id: 1, texto: 'ñandú 👋'});
        const dos = empaquetarMensaje({id: 2});
        igual(new DataView(uno.buffer).getUint32(0, true), uno.length - 4);

        const lector = new LectorMensajes();
        igual(lector.agregar(uno.subarray(0, 3)), []);
        igual(lector.agregar(uno.subarray(3, 9)), []);
        const juntos = new Uint8Array([...uno.subarray(9), ...dos]);
        igual(lector.agregar(juntos), [{id: 1, texto: 'ñandú 👋'}, {id: 2}]);
        igual(lector.agregar(new Uint8Array(0)), []);
    });

    await prueba('mensajes: uno demasiado grande se rechaza', () => {
        const cabecera = new Uint8Array(4);
        new DataView(cabecera.buffer).setUint32(0, RESPUESTAS.BYTES_MAXIMOS_MENSAJE + 1, true);
        let error = null;
        try {
            new LectorMensajes().agregar(cabecera);
        } catch (e) {
            error = e;
        }
        verdadero(error?.message.includes('demasiado grande'), 'debe fallar');
    });
});
