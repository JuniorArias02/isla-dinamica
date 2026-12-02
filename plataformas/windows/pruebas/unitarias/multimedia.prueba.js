// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Pruebas del MonitorMultimedia: el estado "cargando" (esqueleto) al cambiar de canción.
 * Sin Tauri, el puente funciona en modo demostración: `simular()` hace llegar los eventos.
 */

import {ejecutar, prueba, igual, verdadero, esperar} from '../utilidades.js';
import {MonitorMultimedia} from '../../interfaz/servicios/musica.js';
import {simular} from '../../interfaz/servicios/puente.js';
import {TIEMPO_ESPERA_PISTA_MS} from '../../interfaz/logica/constantes.js';

const CANCION = {
    aplicacion: 'Spotify', titulo: 'Uno', artista: 'Artista', portada: null, duracionMs: 200000, posicionMs: 50000,
    reproduciendo: true, puedeSiguiente: true, puedeAnterior: true, puedeAlternar: true, puedeBuscar: true,
};

/** Crea un monitor que guarda la última pista y audio recibidos. */
async function crear() {
    const recibido = {pista: undefined, audio: undefined};
    const monitor = new MonitorMultimedia(pista => {
        recibido.pista = pista;
    }, audio => {
        recibido.audio = audio;
    });
    await monitor.iniciar();
    return {monitor, recibido};
}

ejecutar('Multimedia (cambio de canción)', async () => {
    await prueba('una canción llega tal cual, sin cargar', async () => {
        const {monitor, recibido} = await crear();
        simular('musica', CANCION);
        igual(recibido.pista.titulo, 'Uno');
        igual(recibido.pista.cargando, false);
        monitor.destruir();
    });

    await prueba('datos vacíos tras una canción = cargando (no se pierde la música)', async () => {
        const {monitor, recibido} = await crear();
        simular('musica', CANCION);
        simular('musica', null);
        igual(recibido.pista.cargando, true);
        igual(recibido.pista.reproduciendo, true, 'sigue sonando para la cápsula');
        igual(recibido.pista.portada, null);
        simular('musica', {...CANCION, titulo: 'Dos'});
        igual(recibido.pista.cargando, false);
        igual(recibido.pista.titulo, 'Dos');
        monitor.destruir();
    });

    await prueba('siguiente: esqueleto al instante y hasta que cambia la canción', async () => {
        const {monitor, recibido} = await crear();
        simular('musica', CANCION);
        monitor.siguiente();
        igual(recibido.pista.cargando, true, 'al pulsar');
        simular('musica', {...CANCION, reproduciendo: false});
        igual(recibido.pista.cargando, true, 'la canción vieja (en pausa) no quita el esqueleto');
        simular('musica', {...CANCION, titulo: 'Dos', posicionMs: 0});
        igual(recibido.pista.cargando, false);
        igual(recibido.pista.titulo, 'Dos');
        monitor.destruir();
    });

    await prueba('anterior que vuelve a empezar la misma canción también termina la espera', async () => {
        const {monitor, recibido} = await crear();
        simular('musica', CANCION);
        monitor.anterior();
        simular('musica', {...CANCION, posicionMs: 400});
        igual(recibido.pista.cargando, false);
        igual(recibido.pista.titulo, 'Uno');
        monitor.destruir();
    });

    await prueba('sin nada sonando antes, datos vacíos no inventan una carga', async () => {
        const {monitor, recibido} = await crear();
        simular('musica', null);
        igual(recibido.pista, null);
        monitor.destruir();
    });

    await prueba('si la canción nueva no llega, al terminar la espera se muestra lo último de Windows', async () => {
        const {monitor, recibido} = await crear();
        simular('musica', CANCION);
        monitor.siguiente();
        simular('musica', {...CANCION, reproduciendo: false});
        await esperar(TIEMPO_ESPERA_PISTA_MS + 200);
        igual(recibido.pista.cargando, false);
        igual(recibido.pista.reproduciendo, false);
        monitor.destruir();
    });

    await prueba('si se cierra el reproductor, al terminar la espera ya no hay música', async () => {
        const {monitor, recibido} = await crear();
        simular('musica', CANCION);
        simular('musica', null);
        verdadero(recibido.pista?.cargando, 'primero, cargando');
        await esperar(TIEMPO_ESPERA_PISTA_MS + 200);
        igual(recibido.pista, null);
        monitor.destruir();
    });
});
