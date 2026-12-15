// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PanelEvento (capa 1: presentación) — la ventana "Nuevo evento" de Windows (equivale al
 * diálogo de Ubuntu, `ui/dialogoEvento.js`). Oscura como la isla; una opción por línea.
 *
 *   Nuevo evento
 *   [ Título                                  ]
 *   ╭───────────────────────────────────────╮
 *   │ Día              [ 30/11/2026      ▦ ] │
 *   │ Todo el día                     ( ●○ ) │
 *   │ Hora             [ 15:00           ◷ ] │
 *   │ Duración         [ 1 h             ▾ ] │
 *   │ Aviso            [ 15 min antes    ▾ ] │
 *   │ Contar días      [ No              ▾ ] │   "Faltan 12 días" en la página Calendario
 *   ╰───────────────────────────────────────╯
 *   PRÓXIMOS EVENTOS
 *   ▍ Cita con el médico · lun 30 nov · 16:30          Borrar
 *   ───────────────────────────────────────────
 *                          [ Cancelar ] [ Guardar ]   ← fijos abajo
 *
 * Guarda y borra con las acciones que recibe (servicios/recordatorios.js); la isla se
 * entera sola (ajustes EVENTOS y CUENTAS_REGRESIVAS, compartidos entre ventanas).
 */

import {crear, ponerTexto} from '../dom.js';
import {AJUSTES, ajuste, alCambiarAjuste} from '../../logica/ajustes.js';
import {EVENTOS} from '../../logica/constantes.js';
import {
    armarEvento, horaPropuesta, interpretarGuardados, nuevoIdEvento, opcionesRecordatorio,
    recordatorioPredeterminado, textoDuracion,
} from '../../nucleo/dominio/eventos.js';
import {protegido} from '../../nucleo/registro.js';

const dos = numero => String(numero).padStart(2, '0');

/** Date → "2026-11-30" (lo que usa <input type="date">). */
export function diaATexto(dia) {
    return `${dia.getFullYear()}-${dos(dia.getMonth() + 1)}-${dos(dia.getDate())}`;
}

/** "2026-11-30" → Date local (null si no es una fecha). */
export function textoADia(texto) {
    const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto ?? '');
    if (!partes)
        return null;
    const dia = new Date(Number(partes[1]), Number(partes[2]) - 1, Number(partes[3]));
    return Number.isNaN(dia.getTime()) ? null : dia;
}

/** Un botón de la ventana (no es de la isla: sin `isla-captura-clic`). */
function boton(clases, texto, alPulsar, etiquetaAccesible = '') {
    const elemento = crear('button', clases, [texto]);
    elemento.type = 'button';
    if (etiquetaAccesible)
        elemento.setAttribute('aria-label', etiquetaAccesible);
    elemento.addEventListener('click', alPulsar);
    return elemento;
}

/** Lista desplegable con sus opciones. */
function desplegable(nombre) {
    const elemento = crear('select', 'evento-control');
    elemento.setAttribute('aria-label', nombre);
    return elemento;
}

/** Cambia las opciones de una lista desplegable y elige una. */
function ponerOpciones(lista, opciones, valor) {
    lista.replaceChildren(...opciones.map(({valor: suyo, texto}) => {
        const opcion = crear('option', '', [texto]);
        opcion.value = String(suyo);
        return opcion;
    }));
    lista.value = String(valor);
}

/** Una línea "Nombre ........ control". */
function fila(nombre, control) {
    if (control.tagName === 'INPUT' || control.tagName === 'SELECT')
        control.setAttribute('aria-label', nombre);
    return crear('div', 'evento-fila', [crear('span', 'evento-fila-nombre', [nombre]), control]);
}

export class PanelEvento {
    /**
     * @param {object} acciones
     * @param {Function} acciones.agregar - Guarda un evento nuevo: (evento, {cuentaRegresiva}).
     * @param {Function} acciones.borrar - Borra un evento por su id.
     * @param {Function} acciones.cerrar - Cierra la ventana.
     * @param {Date} [dia] - Día propuesto.
     */
    constructor(acciones, dia = new Date()) {
        this._acciones = acciones;
        this._formatoDia = new Intl.DateTimeFormat('es', {weekday: 'short', day: 'numeric', month: 'short'});
        this._formatoHora = new Intl.DateTimeFormat('es', {hour: '2-digit', minute: '2-digit', hour12: false});

        this._titulo = crear('input', 'evento-titulo');
        this._titulo.type = 'text';
        this._titulo.maxLength = EVENTOS.LARGO_MAXIMO_TITULO;
        this._titulo.placeholder = 'Título (p. ej. Cita con el médico)';
        this._titulo.setAttribute('aria-label', 'Título');
        this._titulo.autocomplete = 'off';
        this._titulo.addEventListener('input', protegido('evento: escribir', () => this._mostrarMensaje('')));
        this._titulo.addEventListener('keydown', protegido('evento: Enter', evento => {
            if (evento.key === 'Enter')
                this._guardar();
        }));

        this._dia = crear('input', 'evento-control');
        this._dia.type = 'date';
        this._dia.required = true;

        this._todoElDia = crear('button', 'evento-interruptor', [crear('span', 'evento-interruptor-bolita')]);
        this._todoElDia.type = 'button';
        this._todoElDia.setAttribute('role', 'switch');
        this._todoElDia.setAttribute('aria-label', 'Todo el día');
        this._todoElDia.addEventListener('click', protegido('evento: todo el día', () => this._establecerTodoElDia(!this._esTodoElDia())));

        this._hora = crear('input', 'evento-control');
        this._hora.type = 'time';
        this._hora.step = 60;
        this._hora.required = true;

        this._duracion = desplegable('Duración');
        ponerOpciones(this._duracion, EVENTOS.DURACIONES_MIN.map(minutos => ({valor: minutos, texto: textoDuracion(minutos)})),
            EVENTOS.DURACION_PREDETERMINADA_MIN);
        this._aviso = desplegable('Aviso');
        this._cuentaRegresiva = desplegable('Contar días');
        ponerOpciones(this._cuentaRegresiva, [{valor: 'no', texto: 'No'}, {valor: 'si', texto: 'En la isla'}], 'no');

        this._filaHora = fila('Hora', this._hora);
        this._filaDuracion = fila('Duración', this._duracion);
        this._mensaje = crear('p', 'evento-mensaje');
        this._mensaje.setAttribute('role', 'alert');
        this._lista = crear('section', 'evento-tarjeta evento-lista');

        this.elemento = crear('div', 'evento', [
            crear('main', 'evento-cuerpo', [
                crear('h1', 'evento-encabezado', ['Nuevo evento']),
                this._titulo,
                crear('section', 'evento-tarjeta', [
                    fila('Día', this._dia),
                    fila('Todo el día', this._todoElDia),
                    this._filaHora,
                    this._filaDuracion,
                    fila('Aviso', this._aviso),
                    fila('Contar días', this._cuentaRegresiva),
                ]),
                this._mensaje,
                crear('h2', 'evento-seccion', ['Próximos eventos']),
                this._lista,
                crear('p', 'evento-nota', [
                    'Se guardan solo en este PC. La isla avisa a su hora mientras está abierta (arranca con Windows).',
                ]),
            ]),
            crear('footer', 'evento-botones', [
                boton('evento-boton', 'Cancelar', protegido('evento: cancelar', () => this._acciones.cerrar())),
                boton('evento-boton evento-guardar', 'Guardar', protegido('evento: guardar', () => this._guardar())),
            ]),
        ]);

        // Esc cierra desde cualquier control de la ventana.
        this.elemento.addEventListener('keydown', protegido('evento: Esc', evento => {
            if (evento.key === 'Escape')
                this._acciones.cerrar();
        }));
        this._establecerTodoElDia(false);
        this.elegirDia(dia);
        this._dibujarLista();
        this._dejarDeEscuchar = alCambiarAjuste(AJUSTES.EVENTOS, protegido('evento: lista', () => this._dibujarLista()));
    }

    /**
     * Pone el día (y la hora propuesta). Lo usa también la isla si la ventana ya estaba abierta.
     * @param {Date} dia
     */
    elegirDia(dia) {
        this._dia.value = diaATexto(dia);
        const {hora, minuto} = horaPropuesta(dia, new Date());
        this._hora.value = `${dos(hora)}:${dos(minuto)}`;
        this._titulo.focus();
    }

    destruir() {
        this._dejarDeEscuchar?.();
    }

    // ───────────────────────── Métodos privados ─────────────────────────

    _esTodoElDia() {
        return this._todoElDia.getAttribute('aria-checked') === 'true';
    }

    _establecerTodoElDia(todoElDia) {
        this._todoElDia.setAttribute('aria-checked', String(todoElDia));
        this._todoElDia.classList.toggle('evento-activo', todoElDia);
        this._filaHora.hidden = todoElDia;
        this._filaDuracion.hidden = todoElDia;
        ponerOpciones(this._aviso, opcionesRecordatorio(todoElDia).map(({id, texto}) => ({valor: id, texto})),
            recordatorioPredeterminado(todoElDia));
    }

    _mostrarMensaje(texto) {
        ponerTexto(this._mensaje, texto);
    }

    _guardar() {
        const dia = textoADia(this._dia.value);
        const [hora, minuto] = (this._hora.value || '').split(':').map(Number);
        const todoElDia = this._esTodoElDia();
        let evento;
        try {
            if (!dia)
                throw new Error('Elige un día.');
            if (!todoElDia && !(Number.isInteger(hora) && Number.isInteger(minuto)))
                throw new Error('Elige una hora.');
            evento = {
                id: nuevoIdEvento(),
                ...armarEvento({
                    titulo: this._titulo.value, dia, hora, minuto, todoElDia,
                    duracionMin: Number(this._duracion.value), recordatorio: this._aviso.value,
                }),
            };
        } catch (error) {
            this._mostrarMensaje(error.message);
            this._titulo.focus();
            return;
        }
        this._acciones.agregar(evento, {cuentaRegresiva: this._cuentaRegresiva.value === 'si'});
        this._acciones.cerrar();
    }

    _dibujarLista() {
        const ahora = Date.now();
        const eventos = interpretarGuardados(ajuste(AJUSTES.EVENTOS)).filter(evento => evento.finMs > ahora);
        if (!eventos.length) {
            this._lista.replaceChildren(crear('p', 'evento-vacio', ['No tienes eventos próximos.']));
            return;
        }
        this._lista.replaceChildren(...eventos.map(evento => {
            const aviso = opcionesRecordatorio(evento.todoElDia).find(({id}) => id === evento.recordatorio);
            const cuando = [
                this._formatoDia.format(new Date(evento.inicioMs)),
                evento.todoElDia ? 'Todo el día' : this._formatoHora.format(new Date(evento.inicioMs)),
                evento.avisoMs === null ? null : aviso?.texto,
            ].filter(Boolean).join(' · ');
            return crear('div', 'evento-elemento', [
                crear('span', 'evento-elemento-barra'),
                crear('div', 'evento-elemento-textos', [
                    crear('span', 'evento-elemento-titulo', [evento.titulo]),
                    crear('span', 'evento-elemento-cuando', [cuando]),
                ]),
                boton('evento-borrar', 'Borrar', protegido('evento: borrar', () => this._acciones.borrar(evento.id)),
                    `Borrar ${evento.titulo}`),
            ]);
        }));
    }
}
