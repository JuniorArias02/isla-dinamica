// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Lo de Windows de las respuestas: el registro de los navegadores y la señal con la que la
//! isla avisa al puente de que ya escucha.

#[cfg(windows)]
mod windows_impl {
    use std::os::windows::ffi::OsStrExt;
    use std::path::Path;

    use windows::core::{w, HSTRING, PCWSTR};
    use windows::Win32::Foundation::{ERROR_FILE_NOT_FOUND, HANDLE, WAIT_OBJECT_0};
    use windows::Win32::System::Registry::{RegDeleteKeyW, RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ};
    use windows::Win32::System::Threading::{CreateEventW, ResetEvent, SetEvent, WaitForSingleObject, INFINITE};

    use super::super::NOMBRE_PUENTE;
    use crate::registro;

    /// Donde cada navegador busca sus puentes (HKEY_CURRENT_USER). Si el navegador no está
    /// instalado, la clave no molesta; se borra al apagar el ajuste.
    const NAVEGADORES: [&str; 4] = [
        "Software\\Google\\Chrome\\NativeMessagingHosts",
        "Software\\BraveSoftware\\Brave-Browser\\NativeMessagingHosts",
        "Software\\Microsoft\\Edge\\NativeMessagingHosts",
        "Software\\Chromium\\NativeMessagingHosts",
    ];

    const SENAL: PCWSTR = w!("Local\\IslaDinamica-Respuestas");

    fn clave(base: &str) -> HSTRING {
        HSTRING::from(format!("{base}\\{NOMBRE_PUENTE}"))
    }

    pub fn registrar_en_navegadores(manifiesto: &Path) -> windows::core::Result<()> {
        let valor: Vec<u16> = manifiesto.as_os_str().encode_wide().chain(std::iter::once(0)).collect();
        for base in NAVEGADORES {
            unsafe {
                RegSetKeyValueW(HKEY_CURRENT_USER, &clave(base), PCWSTR::null(), REG_SZ.0,
                    Some(valor.as_ptr().cast()), (valor.len() * 2) as u32)
            }
            .ok()?;
        }
        Ok(())
    }

    pub fn quitar_de_navegadores() {
        for base in NAVEGADORES {
            let resultado = unsafe { RegDeleteKeyW(HKEY_CURRENT_USER, &clave(base)) };
            if resultado != ERROR_FILE_NOT_FOUND {
                if let Err(error) = resultado.ok() {
                    registro::error("respuestas: quitar el puente de un navegador", error);
                }
            }
        }
    }

    fn abrir_senal() -> windows::core::Result<HANDLE> {
        // Manual: queda encendida para todos los puentes que esperen.
        unsafe { CreateEventW(None, true, false, SENAL) }
    }

    /// La isla ya escucha: los puentes que esperaban se conectan. La señal queda abierta
    /// mientras viva la isla (no se cierra a propósito).
    pub fn avisar_que_escucha() {
        match abrir_senal() {
            Ok(senal) => {
                if let Err(error) = unsafe { SetEvent(senal) } {
                    registro::error("respuestas: encender la señal", error);
                }
            }
            Err(error) => registro::error("respuestas: crear la señal", error),
        }
    }

    /// La señal vista desde el puente.
    pub struct Senal(HANDLE);

    impl Senal {
        pub fn abrir() -> Option<Senal> {
            match abrir_senal() {
                Ok(senal) => Some(Senal(senal)),
                Err(error) => {
                    registro::error("puente: abrir la señal de la isla", error);
                    None
                }
            }
        }

        /// Apaga la señal (quedó encendida de una isla que ya no está).
        pub fn apagar(&self) {
            if let Err(error) = unsafe { ResetEvent(self.0) } {
                registro::error("puente: apagar la señal", error);
            }
        }

        /// Espera, sin gastar nada, a que una isla la encienda.
        pub fn esperar(&self) -> bool {
            let resultado = unsafe { WaitForSingleObject(self.0, INFINITE) };
            resultado == WAIT_OBJECT_0
        }
    }
}

#[cfg(windows)]
pub use windows_impl::*;

#[cfg(not(windows))]
mod otros {
    use std::path::Path;

    pub fn registrar_en_navegadores(_manifiesto: &Path) -> Result<(), String> {
        Ok(())
    }
    pub fn quitar_de_navegadores() {}
    pub fn avisar_que_escucha() {}

    pub struct Senal;

    impl Senal {
        pub fn abrir() -> Option<Senal> {
            None
        }
        pub fn apagar(&self) {}
        pub fn esperar(&self) -> bool {
            false
        }
    }
}

#[cfg(not(windows))]
pub use otros::*;
