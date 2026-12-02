// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Portapapeles (servicio) — "Copiado". Una ventana invisible de solo mensajes escucha el
//! aviso WM_CLIPBOARDUPDATE de Windows (AddClipboardFormatListener), sin sondeo.
//!
//! Privacidad (CONTRIBUIR.md): solo se mira QUÉ TIPO de cosa se copió y desde qué app.
//! El contenido nunca se abre ni se lee.

pub const EVENTO: &str = "portapapeles";

#[cfg(windows)]
pub use windows_impl::iniciar;

#[cfg(not(windows))]
pub fn iniciar(_app: tauri::AppHandle) {}

#[cfg(windows)]
mod windows_impl {
    use super::EVENTO;
    use crate::registro;
    use crate::servicios::comun;
    use serde_json::json;
    use std::sync::OnceLock;
    use tauri::{AppHandle, Emitter};
    use windows::core::{w, Result};
    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows::Win32::System::DataExchange::{AddClipboardFormatListener, GetClipboardOwner, IsClipboardFormatAvailable, RegisterClipboardFormatW};
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::System::Ole::{CF_BITMAP, CF_DIB, CF_HDROP, CF_UNICODETEXT};
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, GetWindowThreadProcessId, RegisterClassW, TranslateMessage,
        HWND_MESSAGE, MSG, WINDOW_EX_STYLE, WINDOW_STYLE, WM_CLIPBOARDUPDATE, WNDCLASSW,
    };

    static APP: OnceLock<AppHandle> = OnceLock::new();

    pub fn iniciar(app: AppHandle) {
        let _ = APP.set(app);
        let resultado = std::thread::Builder::new().name("isla-portapapeles".into()).spawn(|| {
            if let Err(error) = escuchar() {
                registro::error("portapapeles: inicio", error);
            }
        });
        if let Err(error) = resultado {
            registro::error("portapapeles: crear el hilo", error);
        }
    }

    fn escuchar() -> Result<()> {
        unsafe {
            let instancia = GetModuleHandleW(None)?;
            let clase = w!("IslaDinamicaPortapapeles");
            let descripcion = WNDCLASSW {
                lpfnWndProc: Some(procedimiento),
                hInstance: instancia.into(),
                lpszClassName: clase,
                ..Default::default()
            };
            RegisterClassW(&descripcion);
            let ventana = CreateWindowExW(
                WINDOW_EX_STYLE(0),
                clase,
                w!(""),
                WINDOW_STYLE(0),
                0,
                0,
                0,
                0,
                Some(HWND_MESSAGE),
                None,
                Some(instancia.into()),
                None,
            )?;
            AddClipboardFormatListener(ventana)?;
            registro::info("Portapapeles: escuchando a Windows.");
            let mut mensaje = MSG::default();
            while GetMessageW(&mut mensaje, None, 0, 0).as_bool() {
                let _ = TranslateMessage(&mensaje);
                DispatchMessageW(&mensaje);
            }
        }
        Ok(())
    }

    unsafe extern "system" fn procedimiento(ventana: HWND, mensaje: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if mensaje == WM_CLIPBOARDUPDATE {
            comun::protegido("portapapeles: aviso", || {
                avisar();
                Ok(())
            });
            return LRESULT(0);
        }
        DefWindowProcW(ventana, mensaje, wparam, lparam)
    }

    fn hay_formato(formato: u32) -> bool {
        unsafe { IsClipboardFormatAvailable(formato).is_ok() }
    }

    fn avisar() {
        let Some(app) = APP.get() else { return };
        let png = unsafe { RegisterClipboardFormatW(w!("PNG")) };
        let tipo = if hay_formato(CF_HDROP.0 as u32) {
            "archivos"
        } else if hay_formato(CF_BITMAP.0 as u32) || hay_formato(CF_DIB.0 as u32) || (png != 0 && hay_formato(png)) {
            "imagen"
        } else if hay_formato(CF_UNICODETEXT.0 as u32) {
            "texto"
        } else {
            "otro"
        };
        let aplicacion = unsafe { GetClipboardOwner() }.ok().and_then(|dueno| {
            let mut pid = 0u32;
            unsafe { GetWindowThreadProcessId(dueno, Some(&mut pid)) };
            if pid == std::process::id() {
                return None;
            }
            comun::ejecutable_de_proceso(pid).map(|exe| comun::nombre_amigable(&exe))
        });
        if let Err(error) = app.emit(EVENTO, json!({"tipo": tipo, "aplicacion": aplicacion})) {
            registro::error("portapapeles: avisar a la interfaz", error);
        }
    }
}
