// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaNotificaciones — las notificaciones recientes, una fila por chat (como en Ubuntu):
 * tocar una fila abre la app; la ✕ la quita; "Borrar" las quita todas.
 * ↩ → responder sin abrir la app (solo WhatsApp, con el complemento del navegador conectado).
 */

import {crear, crearBoton, mostrar, ponerTexto} from '../dom.js';
import {ICONOS, icono} from '../iconos.js';
import {Avatar} from '../componentes/avatar.js';
import {textoVisible} from './alertaNotificacion.js';
import {agruparPorChat} from '../../nucleo/dominio/conversaciones.js';
import {sePuedeResponder} from '../../nucleo/dominio/respuestas.js';
import {formatearHace, textoMensajesNuevos} from '../../nucleo/presentacion/formato.js';
import {FILAS_NOTIFICACIONES} from '../../logica/constantes.js';
import {protegido} from '../../nucleo/registro.js';

/** Una fila: un chat (o una notificación suelta). */
class FilaNotificacion {
    /** @param {object} acciones - {activar(datos, ids), descartar(ids, datos), responder(datos)} */
    constructor(acciones) {
        this._avatar = new Avatar();
        this._titulo = crear('span', 'isla-fila-titulo');
        this._meta = crear('span', 'isla-fila-meta');
        this._cuerpo = crear('span', 'isla-fila-cuerpo');
        this._contador = crear('span', 'isla-notificacion-contador');
        this._grupo = null;
        const cerrar = crearBoton('isla-fila-cerrar', [icono(ICONOS.CERRAR, 'isla-icono-mini')], () => {
            if (this._grupo)
                acciones.descartar(this._grupo.ids, this._grupo.ultima);
        }, 'Quitar');
        this._responder = crearBoton('isla-fila-responder', [icono(ICONOS.RESPONDER, 'isla-icono-mini')], () => {
            if (this._grupo)
                acciones.responder(this._grupo.ultima);
        }, 'Responder');
        this.elemento = crear('div', 'isla-fila-notificacion isla-captura-clic', [
            this._avatar.elemento,
            crear('div', 'isla-fila-textos', [
                crear('div', 'isla-notificacion-cabecera', [this._titulo, this._meta]),
                this._contador,
                this._cuerpo,
            ]),
            this._responder,
            cerrar,
        ]);
        this.elemento.addEventListener('click', protegido('notificaciones: abrir', evento => {
            evento.stopPropagation();
            if (this._grupo)
                acciones.activar(this._grupo.ultima, this._grupo.ids);
        }));
    }

    /**
     * @param {{ultima: object, ids: string[], cantidad: number}} grupo
     * @param {boolean} respuestasListas - Se puede responder desde la isla.
     */
    actualizar(grupo, respuestasListas) {
        this._grupo = grupo;
        const datos = grupo.ultima;
        mostrar(this._responder, sePuedeResponder(datos, respuestasListas));
        this._avatar.actualizar(datos);
        ponerTexto(this._titulo, datos.titulo);
        const nombreApp = datos.aplicacion?.nombre;
        const hace = formatearHace(datos.marcaTiempoMs ?? Date.now());
        ponerTexto(this._meta, nombreApp ? `${nombreApp} · ${hace}` : hace);
        const varios = grupo.cantidad > 1;
        mostrar(this._contador, varios);
        ponerTexto(this._contador, varios ? textoMensajesNuevos(grupo.cantidad) : '');
        ponerTexto(this._cuerpo, textoVisible({...datos, cantidad: grupo.cantidad}));
    }
}

export class PaginaNotificaciones {
    /** @param {object} acciones - {activar(datos, ids), descartar(ids, datos), limpiar(), responder(datos)} */
    constructor(acciones) {
        this._filas = [];
        for (let i = 0; i < FILAS_NOTIFICACIONES; i++)
            this._filas.push(new FilaNotificacion(acciones));
        this._mas = crear('span', 'isla-notificaciones-mas');
        this.elemento = crear('div', 'isla-pagina isla-pagina-notificaciones', [
            crear('div', 'isla-notificaciones-cabecera', [
                crear('span', 'isla-pagina-titulo', ['Notificaciones']),
                crearBoton('isla-boton-pastilla isla-boton-claro isla-boton-borrar', ['Borrar'], () => acciones.limpiar()),
            ]),
            crear('div', 'isla-lista-notificaciones', this._filas.map(fila => fila.elemento)),
            this._mas,
        ]);
    }

    /** @param {object} vista */
    actualizar(vista) {
        const grupos = agruparPorChat(vista.notificaciones ?? []);
        this._filas.forEach((fila, indice) => {
            const grupo = grupos[indice];
            mostrar(fila.elemento, Boolean(grupo));
            if (grupo)
                fila.actualizar(grupo, Boolean(vista.respuestasListas));
        });
        const restantes = grupos.length - FILAS_NOTIFICACIONES;
        mostrar(this._mas, restantes > 0);
        ponerTexto(this._mas, restantes > 0 ? `y ${restantes} más` : '');
    }

    establecerVisible() {
        // Página estática.
    }
}
