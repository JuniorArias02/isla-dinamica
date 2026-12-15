// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Widget de música — una ventanita aparte (widget.html), como en Ubuntu: la música en un
//! recuadro que se arrastra a cualquier parte de la pantalla.
//!
//!   · La isla decide cuándo se ve (con el ajuste encendido y música) y le pasa la canción;
//!     esta parte solo crea, mueve, ajusta de tamaño y esconde la ventana.
//!   · Sin bordes, transparente, siempre encima, fuera de la barra de tareas y sin quitar el
//!     foco a la app que se usa.
//!   · Se arrastra con `start_dragging` (el mismo arrastre de una barra de título). Al moverla,
//!     Windows avisa (WindowEvent::Moved) y se manda `widget-movido` {x, y} para recordar el
//!     sitio.
//!   · Con una app a pantalla completa se esconde, igual que la isla (ventana.rs).

use crate::registro;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder, WindowEvent};

pub const ETIQUETA: &str = "widget";
const ANCHO_INICIAL: f64 = 300.0;
const ALTO_INICIAL: f64 = 76.0;
/// Lo que se le deja medir como mucho y como poco (píxeles lógicos).
const LADO_MINIMO: f64 = 40.0;
const LADO_MAXIMO: f64 = 600.0;
/// Sin sitio guardado: a esta distancia del borde derecho (y cuatro veces más del de arriba).
const MARGEN_PX: f64 = 16.0;

/// La isla quiere que se vea (hay música y el ajuste está encendido).
static QUIERE_VERSE: AtomicBool = AtomicBool::new(false);
/// Hay una app a pantalla completa (lo dice ventana.rs).
static PANTALLA_COMPLETA: AtomicBool = AtomicBool::new(false);

/// Lo muestra (lo crea la primera vez). `posicion`: dónde lo dejó el usuario, en píxeles de
/// pantalla; sin ella, arriba a la derecha.
pub fn mostrar(app: &AppHandle, posicion: Option<(i32, i32)>) {
    QUIERE_VERSE.store(true, Ordering::SeqCst);
    let completa = PANTALLA_COMPLETA.load(Ordering::SeqCst);
    if let Some(widget) = app.get_webview_window(ETIQUETA) {
        if completa {
            return;
        }
        if let Err(error) = widget.show() {
            registro::error("widget de música: mostrar", error);
        }
        return;
    }
    let mut constructor = WebviewWindowBuilder::new(app, ETIQUETA, WebviewUrl::App("widget.html".into()))
        .title("Música · Isla Dinámica")
        .inner_size(ANCHO_INICIAL, ALTO_INICIAL)
        .transparent(true)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .shadow(false)
        .focused(false)
        .visible(!completa);
    if posicion.is_none() {
        constructor = constructor.position(0.0, 0.0);
    }
    let widget = match constructor.build() {
        Ok(widget) => widget,
        Err(error) => {
            registro::error("widget de música: crear la ventana", error);
            return;
        }
    };
    let destino = posicion.or_else(|| {
        let monitor = widget.primary_monitor().ok().flatten()?;
        let tamano = widget.outer_size().ok()?;
        let margen = (MARGEN_PX * monitor.scale_factor()) as i32;
        Some((monitor.position().x + monitor.size().width as i32 - tamano.width as i32 - margen, monitor.position().y + margen * 4))
    });
    if let Some((x, y)) = destino {
        if let Err(error) = widget.set_position(PhysicalPosition::new(x, y)) {
            registro::error("widget de música: ponerlo en su sitio", error);
        }
    }
    let aviso = widget.clone();
    widget.on_window_event(move |evento| {
        if let WindowEvent::Moved(posicion) = evento {
            if let Err(error) = aviso.emit_to(ETIQUETA, "widget-movido", serde_json::json!({"x": posicion.x, "y": posicion.y})) {
                registro::error("widget de música: avisar que se movió", error);
            }
        }
    });
    registro::info("Widget de música abierto.");
}

pub fn ocultar(app: &AppHandle) {
    QUIERE_VERSE.store(false, Ordering::SeqCst);
    if let Some(widget) = app.get_webview_window(ETIQUETA) {
        if let Err(error) = widget.hide() {
            registro::error("widget de música: esconder", error);
        }
    }
}

/// Empieza a arrastrarlo (el botón del ratón sigue apretado).
pub fn arrastrar(app: &AppHandle) {
    if let Some(widget) = app.get_webview_window(ETIQUETA) {
        if let Err(error) = widget.start_dragging() {
            registro::error("widget de música: arrastrar", error);
        }
    }
}

/// La ventana pasa a medir `ancho` × `alto` (píxeles lógicos). Si así se saldría de su
/// pantalla (estaba pegada al borde), se corre hacia dentro y devuelve cuánto se corrió
/// (píxeles lógicos, `{dx, dy}`): la tarjeta se queda donde se veía y crece hacia dentro.
pub fn ajustar_tamano(app: &AppHandle, ancho: f64, alto: f64) -> serde_json::Value {
    let quieto = serde_json::json!({"dx": 0, "dy": 0});
    let Some(widget) = app.get_webview_window(ETIQUETA) else { return quieto };
    let (ancho, alto) = (ancho.clamp(LADO_MINIMO, LADO_MAXIMO), alto.clamp(LADO_MINIMO, LADO_MAXIMO));
    let (Ok(Some(monitor)), Ok(posicion)) = (widget.current_monitor(), widget.outer_position()) else {
        if let Err(error) = widget.set_size(tauri::LogicalSize::new(ancho, alto)) {
            registro::error("widget de música: cambiar el tamaño", error);
        }
        return quieto;
    };
    let escala = monitor.scale_factor();
    let (ancho_px, alto_px) = ((ancho * escala).round() as i32, (alto * escala).round() as i32);
    let (inicio, fin) = (*monitor.position(), *monitor.size());
    let x = posicion.x.min(inicio.x + fin.width as i32 - ancho_px).max(inicio.x);
    let y = posicion.y.min(inicio.y + fin.height as i32 - alto_px).max(inicio.y);
    // Primero el sitio y luego el tamaño: así nunca asoma fuera de la pantalla.
    if (x, y) != (posicion.x, posicion.y) {
        if let Err(error) = widget.set_position(PhysicalPosition::new(x, y)) {
            registro::error("widget de música: meterlo en su pantalla", error);
        }
    }
    if let Err(error) = widget.set_size(tauri::PhysicalSize::new(ancho_px as u32, alto_px as u32)) {
        registro::error("widget de música: cambiar el tamaño", error);
    }
    serde_json::json!({"dx": f64::from(x - posicion.x) / escala, "dy": f64::from(y - posicion.y) / escala})
}

/// Pantalla completa (ventana.rs): se esconde; al salir, vuelve si la isla lo quiere.
pub fn por_pantalla_completa(app: &AppHandle, completa: bool) {
    PANTALLA_COMPLETA.store(completa, Ordering::SeqCst);
    let Some(widget) = app.get_webview_window(ETIQUETA) else { return };
    let resultado = if completa {
        widget.hide()
    } else if QUIERE_VERSE.load(Ordering::SeqCst) {
        widget.show()
    } else {
        Ok(())
    };
    if let Err(error) = resultado {
        registro::error("widget de música: pantalla completa", error);
    }
}
