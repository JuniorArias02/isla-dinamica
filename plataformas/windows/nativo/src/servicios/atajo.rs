// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Atajos (servicio) — las combinaciones de teclas que funcionan desde cualquier app, como en
//! Ubuntu (Ajustes → Atajos de teclado):
//!   · "abrir": abre y cierra la isla (por defecto Win + Alt + I, como Super + Alt + I).
//!   · "bandeja": guarda lo copiado en la bandeja (por defecto Win + Alt + B).
//!
//!   · Win32 · RegisterHotKey en un hilo propio con su bucle de mensajes: Windows manda
//!     WM_HOTKEY a ese hilo al pulsar un atajo → evento `atajo` {cual} a la interfaz. Sin sondeo.
//!   · Cambiar el atajo: la interfaz llama a `establecer`, que le pasa la combinación al hilo
//!     (PostThreadMessageW) y espera si Windows la aceptó. Si otra app ya la tiene, se
//!     vuelve a registrar la que había.
//!   · Si la isla estaba oculta (icono junto al reloj), el atajo la vuelve a mostrar.

pub const EVENTO: &str = "atajo";

#[cfg(windows)]
pub use windows_impl::*;

#[cfg(not(windows))]
mod sin_windows {
    use tauri::AppHandle;
    pub fn iniciar(_app: AppHandle) {}
    pub fn establecer(_cual: &str, _combinacion: Option<(u32, u32)>) -> bool {
        false
    }
}
#[cfg(not(windows))]
pub use sin_windows::*;

#[cfg(windows)]
mod windows_impl {
    use super::EVENTO;
    use crate::{registro, ventana};
    use std::collections::HashMap;
    use std::sync::atomic::{AtomicU32, Ordering};
    use std::sync::mpsc::{self, Sender};
    use std::sync::Mutex;
    use std::time::Duration;
    use tauri::{AppHandle, Emitter};
    use windows::Win32::Foundation::{LPARAM, WPARAM};
    use windows::Win32::System::Threading::GetCurrentThreadId;
    use windows::Win32::UI::Input::KeyboardAndMouse::{RegisterHotKey, UnregisterHotKey, HOT_KEY_MODIFIERS, MOD_NOREPEAT};
    use windows::Win32::UI::WindowsAndMessaging::{GetMessageW, PeekMessageW, PostThreadMessageW, MSG, PM_NOREMOVE, WM_APP, WM_HOTKEY};

    /// Número de cada atajo dentro de este hilo, y cómo lo llama la interfaz.
    const ATAJOS: [(i32, &str); 2] = [(1, "abrir"), (2, "bandeja")];
    /// Mensaje propio: "hay una combinación nueva que registrar".
    const WM_CAMBIAR_ATAJO: u32 = WM_APP + 1;
    /// Lo que se espera a que el hilo conteste si Windows aceptó la combinación.
    const ESPERA_RESPUESTA: Duration = Duration::from_secs(2);

    /// Id del hilo del atajo (0 mientras no arranca).
    static HILO: AtomicU32 = AtomicU32::new(0);
    /// Atajo, combinación pedida (None = sin atajo) y por dónde contestar si quedó registrada.
    static PEDIDO: Mutex<Option<(i32, Option<(u32, u32)>, Sender<bool>)>> = Mutex::new(None);

    pub fn iniciar(app: AppHandle) {
        let resultado = std::thread::Builder::new().name("isla-atajo".into()).spawn(move || {
            let mut mensaje = MSG::default();
            let mut actuales: HashMap<i32, (u32, u32)> = HashMap::new();
            unsafe {
                // Win32 · PeekMessageW: crea la cola de mensajes del hilo antes de anunciarlo.
                let _ = PeekMessageW(&mut mensaje, None, 0, 0, PM_NOREMOVE);
                HILO.store(GetCurrentThreadId(), Ordering::SeqCst);
                // Win32 · GetMessageW: espera (sin gastar procesador) hasta el próximo mensaje.
                while GetMessageW(&mut mensaje, None, 0, 0).as_bool() {
                    match mensaje.message {
                        WM_HOTKEY => al_pulsar(&app, mensaje.wParam.0 as i32),
                        WM_CAMBIAR_ATAJO => cambiar(&mut actuales),
                        _ => {}
                    }
                }
            }
        });
        if let Err(error) = resultado {
            registro::error("atajo: crear el hilo", error);
        }
    }

    fn al_pulsar(app: &AppHandle, id: i32) {
        let Some((_, cual)) = ATAJOS.iter().find(|(otro, _)| *otro == id) else { return };
        if *cual == "abrir" && ventana::oculta_por_usuario() {
            ventana::establecer_oculta(app, false);
        }
        if let Err(error) = app.emit(EVENTO, serde_json::json!({"cual": cual})) {
            registro::error("atajo: avisar a la interfaz", error);
        }
    }

    /// Win32 · RegisterHotKey: sin ventana, el WM_HOTKEY llega al hilo que lo registra.
    fn registrar(id: i32, (modificadores, tecla): (u32, u32)) -> windows::core::Result<()> {
        unsafe { RegisterHotKey(None, id, HOT_KEY_MODIFIERS(modificadores) | MOD_NOREPEAT, tecla) }
    }

    /// En el hilo del atajo: suelta el anterior y registra el pedido (o vuelve al anterior).
    fn cambiar(actuales: &mut HashMap<i32, (u32, u32)>) {
        let Some((id, combinacion, respuesta)) = PEDIDO.lock().unwrap_or_else(|v| v.into_inner()).take() else {
            return;
        };
        unsafe {
            // Win32 · UnregisterHotKey (si no había ninguno, falla sin más).
            let _ = UnregisterHotKey(None, id);
        }
        let registrado = match combinacion.map(|c| registrar(id, c)) {
            None => true,
            Some(Ok(())) => true,
            Some(Err(error)) => {
                registro::aviso(&format!("Atajo: Windows no aceptó la combinación ({error})."));
                false
            }
        };
        if registrado {
            match combinacion {
                Some(c) => {
                    actuales.insert(id, c);
                }
                None => {
                    actuales.remove(&id);
                }
            }
        } else if let Some(anterior) = actuales.get(&id).copied() {
            if let Err(error) = registrar(id, anterior) {
                registro::error("atajo: volver al anterior", error);
                actuales.remove(&id);
            }
        }
        let _ = respuesta.send(registrado);
    }

    /// Pone un atajo ("abrir" o "bandeja"): `Some((modificadores MOD_*, tecla virtual))` o None
    /// para quitarlo. Devuelve si Windows lo aceptó.
    pub fn establecer(cual: &str, combinacion: Option<(u32, u32)>) -> bool {
        let Some((id, _)) = ATAJOS.iter().find(|(_, nombre)| *nombre == cual).copied() else { return false };
        let hilo = HILO.load(Ordering::SeqCst);
        if hilo == 0 {
            registro::aviso("Atajo: el hilo todavía no arrancó.");
            return false;
        }
        let (emisor, receptor) = mpsc::channel();
        *PEDIDO.lock().unwrap_or_else(|v| v.into_inner()) = Some((id, combinacion, emisor));
        // Win32 · PostThreadMessageW: despierta al hilo del atajo.
        if let Err(error) = unsafe { PostThreadMessageW(hilo, WM_CAMBIAR_ATAJO, WPARAM(0), LPARAM(0)) } {
            registro::error("atajo: avisar al hilo", error);
            return false;
        }
        receptor.recv_timeout(ESPERA_RESPUESTA).unwrap_or(false)
    }
}
