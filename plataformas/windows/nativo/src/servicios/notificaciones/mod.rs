// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Notificaciones (servicio) — WhatsApp, Telegram y cualquier aviso de Windows.
//!
//! Dos caminos, en este orden (el registro dice cuál se usa en cada equipo):
//!   1. `oyente`: la API oficial `UserNotificationListener` (pide permiso una vez). Puede no
//!      estar disponible para una app portable (sin "identidad de paquete").
//!   2. `base_de_datos`: la lista de notificaciones que Windows guarda para el usuario
//!      (`%LOCALAPPDATA%\Microsoft\Windows\Notifications\wpndatabase.db`), leída en solo
//!      lectura cuando la carpeta avisa de un cambio.
//!
//! Los dos entregan lo mismo a la interfaz: evento `notificacion` (ver `Notificacion`) y
//! `notificacion-quitada` {id}. La interfaz reconoce la app (WhatsApp, Telegram...) y agrupa.
//!
//! Con "Avisos solo en la isla", Windows deja de mostrar su propio aviso de esas apps
//! (`emergentes`).
//!
//! Privacidad (CONTRIBUIR.md): el texto de una notificación nunca va al registro.

mod base_de_datos;
pub mod emergentes;
mod oyente;
mod sqlite;
pub mod toast;

use serde::Serialize;
use serde_json::json;
use tauri::{AppHandle, Emitter};

use crate::registro;

pub const EVENTO: &str = "notificacion";
pub const EVENTO_QUITADA: &str = "notificacion-quitada";

/// Lo que llega a la interfaz por cada notificación nueva.
#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Notificacion {
    /// Único dentro de la sesión ("o-12" del oyente, "b-345" de la base de datos).
    pub id: String,
    /// Identificador de la app en Windows (AUMID), p. ej. "5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App" o "Chrome".
    pub id_app: String,
    /// Nombre legible de la app ("WhatsApp", "Chrome"...).
    pub nombre_app: String,
    /// Textos en orden: el primero suele ser el título (el contacto), luego el mensaje.
    pub textos: Vec<String>,
    /// Web de origen cuando la notificación viene del navegador ("web.whatsapp.com").
    pub origen: Option<String>,
    /// Imagen de la notificación (normalmente la foto del contacto), como `data:` URL.
    pub imagen: Option<String>,
    /// Icono de la app, como `data:` URL.
    pub icono: Option<String>,
    /// Textos de los botones ("Responder", "Contestar"...), para reconocer llamadas.
    pub botones: Vec<String>,
    /// Cuándo llegó (ms desde 1970).
    pub llegada_ms: i64,
}

pub fn emitir(app: &AppHandle, notificacion: &Notificacion) {
    registro::escribir("depuracion", &format!("notificaciones: nueva de «{}»", notificacion.nombre_app));
    if let Err(error) = app.emit(EVENTO, notificacion) {
        registro::error("notificaciones: avisar a la interfaz", error);
        return;
    }
    emergentes::al_llegar(&notificacion.id_app);
}

pub fn emitir_quitada(app: &AppHandle, id: &str) {
    if let Err(error) = app.emit(EVENTO_QUITADA, json!({"id": id})) {
        registro::error("notificaciones: avisar que se quitó", error);
    }
}

#[cfg(windows)]
pub fn iniciar(app: AppHandle) {
    use crate::servicios::comun;
    comun::hilo_de_servicio("notificaciones", move || {
        match oyente::iniciar(app.clone()) {
            Ok(()) => registro::info("Notificaciones: método 1 (oyente oficial de Windows) funcionando."),
            Err(error) => {
                registro::aviso(&format!("Notificaciones: el oyente oficial no está disponible ({error}); se usa el método 2."));
                // Este método no vuelve: espera los cambios de la carpeta en este mismo hilo.
                if let Err(error) = base_de_datos::escuchar(app) {
                    registro::error("Notificaciones: el método 2 tampoco funciona", error);
                }
            }
        }
        Ok(())
    });
}

#[cfg(not(windows))]
pub fn iniciar(_app: AppHandle) {}

/// Milisegundos desde 1970 a partir de un tiempo de Windows (100 ns desde 1601).
pub fn ms_desde_tiempo_windows(tiempo_100ns: i64) -> i64 {
    const EPOCA_WINDOWS_100NS: i64 = 116_444_736_000_000_000;
    const UNIDADES_100NS_POR_MS: i64 = 10_000;
    if tiempo_100ns <= EPOCA_WINDOWS_100NS {
        return std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis() as i64)
            .unwrap_or(0);
    }
    (tiempo_100ns - EPOCA_WINDOWS_100NS) / UNIDADES_100NS_POR_MS
}
