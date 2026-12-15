// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Raíz de composición del widget de música (widget.html). Como ventanaRespuesta.js: crea las
 * piezas y las conecta, sin lógica propia.
 *
 *   la isla ──widget-musica-pista──▶ WidgetMusica (ui)
 *   WidgetMusica ──widget-musica-accion──▶ la isla (pausar, anterior, siguiente, buscar…)
 *   WidgetMusica ──widget-musica-pedir-letra──▶ la isla ──widget-musica-letra──▶ WidgetMusica
 *   Windows ──widget-movido──▶ se guarda el sitio (ajuste widget-musica-posicion)
 *
 * La canción la da la isla, que ya la sigue (servicios/enlaceWidgetMusica.js); al abrirse, el
 * widget le avisa con `widget-musica-listo` para recibir la que suena. El estilo, el tema, la
 * forma y las letras salen de los ajustes, compartidos con la isla.
 *
 * Sin la app de Windows (abriendo widget.html en un navegador) muestra una canción de ejemplo.
 */

import {fijarDestinoRegistro, protegido, registrarError, registrarInfo} from './nucleo/registro.js';
import {AJUSTES, ajuste, alCambiarAjuste, guardarAjuste} from './logica/ajustes.js';
import {WIDGET_MUSICA} from './logica/constantes.js';
import {AjustesCompartidos} from './servicios/ajustesCompartidos.js';
import {CanalWidgetMusica} from './servicios/canalWidgetMusica.js';
import {crearDestinoRegistro} from './servicios/plataforma.js';
import {escuchar, hayNativo, invocar} from './servicios/puente.js';
import {ServicioVentana} from './servicios/ventana.js';
import {WidgetMusica} from './ui/widget/widgetMusica.js';

async function iniciar() {
    // Solo para escribir en el registro (no se inicia: esta ventana no es la isla).
    const ventana = new ServicioVentana(() => {});
    fijarDestinoRegistro(crearDestinoRegistro((nivel, texto) => ventana.registrar(nivel, texto)));
    await new AjustesCompartidos().iniciar();

    const canal = new CanalWidgetMusica();
    const widget = new WidgetMusica({
        alternar: () => canal.accion('alternar'),
        anterior: () => canal.accion('anterior'),
        siguiente: () => canal.accion('siguiente'),
        irAPosicion: posicionMs => canal.accion('irAPosicion', posicionMs),
        mostrarReproductor: () => canal.accion('mostrarReproductor'),
        elegirFuente: id => canal.accion('elegirFuente', id),
        letrasActivas: () => Boolean(ajuste(AJUSTES.LETRAS_CANCIONES)),
        obtenerLetras: pista => canal.obtenerLetras(pista),
        arrastrar: () => invocar('widget_musica_arrastrar'),
        tamano: (ancho, alto) => invocar('widget_musica_tamano', {ancho, alto}),
    });
    document.getElementById('raiz-widget').append(widget.elemento);

    // Lo que se cambie en Ajustes se ve al momento, como en la isla.
    const alEstilo = protegido('widget: estilo', () => widget.aplicarEstilo());
    for (const clave of [AJUSTES.ESTILO_ISLA, AJUSTES.TEMA_ISLA, AJUSTES.FORMA_ISLA])
        alCambiarAjuste(clave, alEstilo);
    alCambiarAjuste(AJUSTES.LETRAS_CANCIONES, protegido('widget: letras', () => widget.alCambiarLetras()));

    await canal.iniciar(pista => widget.actualizar(pista));
    // El sitio se guarda al terminar de moverlo (Windows avisa muchas veces mientras se arrastra).
    let idGuardar = 0;
    await escuchar('widget-movido', protegido('widget: movido', ({x, y}) => {
        clearTimeout(idGuardar);
        idGuardar = setTimeout(protegido('widget: guardar el sitio', () => guardarAjuste(AJUSTES.WIDGET_MUSICA_POSICION, [x, y])),
            WIDGET_MUSICA.GUARDAR_SITIO_MS);
    }));
    if (!hayNativo) {
        widget.actualizar({
            titulo: 'Canción de ejemplo', artista: 'Artista', reproduciendo: true, portada: null,
            colorPortada: {r: 196, g: 72, b: 110}, duracionMs: 200000, posicionMs: 61000, puedeBuscar: true,
            puedeAlternar: true, puedeAnterior: true, puedeSiguiente: true,
        });
    }
    await canal.listo();
    registrarInfo('Widget de música listo.');
}

iniciar().catch(error => registrarError('inicio del widget de música', error));
