// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Raíz de composición de la ventana de Ajustes (ajustes.html). Igual que principal.js:
 * crea las piezas y las conecta, sin lógica propia.
 *
 *   PanelAjustes (ui) ──guarda──▶ logica/ajustes.js ──avisa──▶ la isla (AjustesCompartidos)
 *        ├── buscarLugares ──▶ servicios/clima.js (búsqueda en Open-Meteo)
 *        ├── abrirCarpetaComplemento ──▶ servicios/respuestas.js
 *        └── establecerAtajo ──▶ servicios/atajo.js (lo registra en Windows al cambiarlo)
 */

import {fijarDestinoRegistro, registrarError, registrarInfo} from './nucleo/registro.js';
import {AjustesCompartidos} from './servicios/ajustesCompartidos.js';
import {ServicioAtajo} from './servicios/atajo.js';
import {buscarLugares} from './servicios/clima.js';
import {abrirCarpetaComplemento} from './servicios/respuestas.js';
import {crearDestinoRegistro} from './servicios/plataforma.js';
import {ServicioVentana} from './servicios/ventana.js';
import {PanelAjustes} from './ui/ajustes/panelAjustes.js';

async function iniciar() {
    // Solo para escribir en el registro (no se inicia: esta ventana no es la isla).
    const ventana = new ServicioVentana(() => {});
    fijarDestinoRegistro(crearDestinoRegistro((nivel, texto) => ventana.registrar(nivel, texto)));
    registrarInfo('Ventana de Ajustes abierta.');

    await new AjustesCompartidos().iniciar();
    const atajo = new ServicioAtajo();
    const panel = new PanelAjustes({buscarLugares, abrirCarpetaComplemento, establecerAtajo: (texto, cual) => atajo.establecer(texto, cual)});
    document.getElementById('raiz-ajustes').append(panel.elemento);
}

iniciar().catch(error => registrarError('inicio de Ajustes', error));
