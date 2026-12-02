// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Icono de la isla en la bandeja (junto al reloj de Windows), como una extensión:
//!   · Clic izquierdo: ocultar / mostrar la isla.
//!   · Clic derecho: menú con "Ocultar la isla" (o "Mostrar"), "Ajustes", "Iniciar con
//!     Windows", el registro de errores y salir.

use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Wry};

use crate::{comandos, inicio, registro, ventana};

const ID_BANDEJA: &str = "isla";
const ID_ALTERNAR: &str = "alternar";
const ID_AJUSTES: &str = "ajustes";
const ID_INICIO: &str = "inicio";
const ID_REGISTRO: &str = "registro";
const ID_SALIR: &str = "salir";

/// La opción del menú que cambia de texto (se guarda para actualizarla).
struct OpcionAlternar(MenuItem<Wry>);

/// La casilla "Iniciar con Windows" (se guarda para mostrar el estado real tras cambiarla).
struct OpcionInicio(CheckMenuItem<Wry>);

fn texto_alternar(oculta: bool) -> &'static str {
    if oculta { "Mostrar la isla" } else { "Ocultar la isla" }
}

fn texto_ayuda(oculta: bool) -> &'static str {
    if oculta { "Isla Dinámica (oculta) · clic para mostrarla" } else { "Isla Dinámica · clic para ocultarla" }
}

pub fn crear(app: &AppHandle) -> tauri::Result<()> {
    let oculta = ventana::oculta_por_usuario();
    let alternar = MenuItem::with_id(app, ID_ALTERNAR, texto_alternar(oculta), true, None::<&str>)?;
    let ajustes = MenuItem::with_id(app, ID_AJUSTES, "Ajustes (clima y más)…", true, None::<&str>)?;
    let iniciar = CheckMenuItem::with_id(app, ID_INICIO, "Iniciar con Windows", true, inicio::activo(), None::<&str>)?;
    let registro_item = MenuItem::with_id(app, ID_REGISTRO, "Abrir el registro de errores", true, None::<&str>)?;
    let salir = MenuItem::with_id(app, ID_SALIR, "Salir de la Isla Dinámica", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[
            &alternar,
            &ajustes,
            &iniciar,
            &PredefinedMenuItem::separator(app)?,
            &registro_item,
            &PredefinedMenuItem::separator(app)?,
            &salir,
        ],
    )?;
    app.manage(OpcionAlternar(alternar));
    app.manage(OpcionInicio(iniciar));

    let mut bandeja = TrayIconBuilder::with_id(ID_BANDEJA)
        .tooltip(texto_ayuda(oculta))
        .menu(&menu)
        // El menú sale con el clic derecho; el izquierdo oculta o muestra (como una extensión).
        .show_menu_on_left_click(false)
        .on_menu_event(|app, evento| match evento.id().as_ref() {
            ID_ALTERNAR => ventana::alternar_oculta(app),
            ID_AJUSTES => comandos::abrir_ventana_de_ajustes(app),
            ID_INICIO => alternar_inicio(app),
            ID_REGISTRO => comandos::abrir_archivo_de_registro(),
            ID_SALIR => {
                registro::info("Isla Dinámica cerrada desde la bandeja.");
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|icono, evento| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = evento {
                ventana::alternar_oculta(icono.app_handle());
            }
        });
    if let Some(icono) = app.default_window_icon() {
        bandeja = bandeja.icon(icono.clone());
    }
    bandeja.build(app)?;
    Ok(())
}

/// Pone el texto del menú y la ayuda del icono de acuerdo con la visibilidad.
pub fn actualizar(app: &AppHandle, oculta: bool) {
    if let Some(opcion) = app.try_state::<OpcionAlternar>() {
        if let Err(error) = opcion.0.set_text(texto_alternar(oculta)) {
            registro::error("bandeja: texto del menú", error);
        }
    }
    if let Some(icono) = app.tray_by_id(ID_BANDEJA) {
        if let Err(error) = icono.set_tooltip(Some(texto_ayuda(oculta))) {
            registro::error("bandeja: ayuda del icono", error);
        }
    }
}

/// Activa o desactiva "Iniciar con Windows" y deja la casilla como quedó de verdad
/// (si Windows no dejó cambiarlo, la casilla vuelve a su estado).
fn alternar_inicio(app: &AppHandle) {
    let activo = inicio::establecer(!inicio::activo());
    if let Some(opcion) = app.try_state::<OpcionInicio>() {
        if let Err(error) = opcion.0.set_checked(activo) {
            registro::error("bandeja: casilla de inicio", error);
        }
    }
}
