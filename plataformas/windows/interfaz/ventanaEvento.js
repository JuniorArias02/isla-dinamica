// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Raíz de composición de la ventana "Nuevo evento" (evento.html). Igual que ventanaAjustes.js:
 * crea las piezas y las conecta, sin lógica propia.
 *
 *   PanelEvento (ui) ──agregar/borrar──▶ servicios/recordatorios.js ──ajuste EVENTOS──▶ la isla
 *                    ──"Contar días"──▶ ajuste CUENTAS_REGRESIVAS ──▶ la página Calendario
 *
 * El día llega en la dirección (`evento.html?dia=2026-11-30`). Si la ventana ya estaba
 * abierta, la parte nativa llama a `window.islaElegirDia('2026-11-30')`.
 */

import {fijarDestinoRegistro, protegido, registrarError, registrarInfo} from './nucleo/registro.js';
import {agregarCuentaRegresiva} from './nucleo/dominio/cuentaRegresiva.js';
import {AJUSTES, ajuste, guardarAjuste} from './logica/ajustes.js';
import {AjustesCompartidos} from './servicios/ajustesCompartidos.js';
import {agregarEvento, borrarEvento} from './servicios/recordatorios.js';
import {crearDestinoRegistro} from './servicios/plataforma.js';
import {ServicioVentana} from './servicios/ventana.js';
import {PanelEvento, textoADia} from './ui/eventos/panelEvento.js';

async function iniciar() {
    // Solo para escribir en el registro (no se inicia: esta ventana no es la isla).
    const ventana = new ServicioVentana(() => {});
    fijarDestinoRegistro(crearDestinoRegistro((nivel, texto) => ventana.registrar(nivel, texto)));
    registrarInfo('Ventana "Nuevo evento" abierta.');

    await new AjustesCompartidos().iniciar();
    const dia = textoADia(new URLSearchParams(location.search).get('dia')) ?? new Date();
    const panel = new PanelEvento({
        agregar: (evento, {cuentaRegresiva = false} = {}) => {
            agregarEvento(evento);
            if (cuentaRegresiva) {
                guardarAjuste(AJUSTES.CUENTAS_REGRESIVAS,
                    agregarCuentaRegresiva(ajuste(AJUSTES.CUENTAS_REGRESIVAS), evento, new Date()));
            }
            registrarInfo(`Evento creado${evento.avisoMs === null ? '' : ' con aviso'}${cuentaRegresiva ? ' y cuenta regresiva' : ''}.`);
        },
        borrar: id => {
            borrarEvento(id);
            registrarInfo('Evento borrado.');
        },
        cerrar: () => ventana.cerrarEvento(),
    }, dia);
    document.getElementById('raiz-evento').append(panel.elemento);
    globalThis.islaElegirDia = protegido('evento: elegir día', texto => {
        const elegido = textoADia(texto);
        if (elegido)
            panel.elegirDia(elegido);
    });
}

iniciar().catch(error => registrarError('inicio de "Nuevo evento"', error));
