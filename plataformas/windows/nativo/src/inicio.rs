// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Iniciar con Windows — un valor en el registro de inicio del usuario:
//!   HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Run · "IslaDinamica" = "<ruta del .exe>"
//! Es lo mismo que usan las apps normales: aparece en Administrador de tareas →
//! Aplicaciones de arranque, y no necesita permisos de administrador.
//!
//! El registro es la única fuente de verdad (no se guarda copia en preferencias.json).
//! Como el .exe es portable, al arrancar se corrige la ruta si el usuario lo movió.

use crate::registro;

#[cfg(windows)]
mod sistema {
    use windows::core::{w, PCWSTR};
    use windows::Win32::System::Registry::{
        RegDeleteKeyValueW, RegGetValueW, RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ, RRF_RT_REG_SZ,
    };

    const CLAVE: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
    const NOMBRE: PCWSTR = w!("IslaDinamica");
    /// Ruta máxima que se lee del registro (caracteres UTF-16).
    const LARGO_MAXIMO: usize = 2048;

    /// Lo que hay guardado ahora (None si no está activado).
    pub fn valor_actual() -> Option<String> {
        let mut memoria = vec![0u16; LARGO_MAXIMO];
        let mut bytes = (memoria.len() * 2) as u32;
        let resultado = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                CLAVE,
                NOMBRE,
                RRF_RT_REG_SZ,
                None,
                Some(memoria.as_mut_ptr().cast()),
                Some(&mut bytes),
            )
        };
        if resultado.is_err() {
            return None;
        }
        let largo = (bytes as usize / 2).saturating_sub(1);
        Some(String::from_utf16_lossy(&memoria[..largo.min(memoria.len())]))
    }

    pub fn guardar(orden: &str) -> windows::core::Result<()> {
        let texto: Vec<u16> = orden.encode_utf16().chain(std::iter::once(0)).collect();
        unsafe {
            RegSetKeyValueW(
                HKEY_CURRENT_USER,
                CLAVE,
                NOMBRE,
                REG_SZ.0,
                Some(texto.as_ptr().cast()),
                (texto.len() * 2) as u32,
            )
        }
        .ok()
    }

    pub fn quitar() -> windows::core::Result<()> {
        unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, CLAVE, NOMBRE) }.ok()
    }
}

#[cfg(not(windows))]
mod sistema {
    pub fn valor_actual() -> Option<String> {
        None
    }
    pub fn guardar(_orden: &str) -> Result<(), String> {
        Ok(())
    }
    pub fn quitar() -> Result<(), String> {
        Ok(())
    }
}

/// La orden que arranca esta misma copia del .exe (entre comillas por los espacios).
fn orden_actual() -> Option<String> {
    match std::env::current_exe() {
        Ok(ruta) => Some(format!("\"{}\"", ruta.display())),
        Err(error) => {
            registro::error("inicio: ruta del programa", error);
            None
        }
    }
}

/// ¿Está activado "Iniciar con Windows"?
pub fn activo() -> bool {
    sistema::valor_actual().is_some()
}

/// Activa o desactiva el arranque con Windows. Devuelve si quedó activado.
pub fn establecer(activar: bool) -> bool {
    let resultado = if activar {
        match orden_actual() {
            Some(orden) => sistema::guardar(&orden).map_err(|e| e.to_string()),
            None => Err("no se conoce la ruta del programa".to_string()),
        }
    } else {
        sistema::quitar().map_err(|e| e.to_string())
    };
    match resultado {
        Ok(()) => registro::info(if activar { "Iniciar con Windows: activado." } else { "Iniciar con Windows: desactivado." }),
        Err(error) => registro::error("inicio: cambiar el arranque con Windows", error),
    }
    activo()
}

/// Al arrancar: si está activado pero apunta a otra ruta (el .exe se movió), se corrige.
pub fn corregir_ruta() {
    let (Some(guardada), Some(actual)) = (sistema::valor_actual(), orden_actual()) else { return };
    if !guardada.eq_ignore_ascii_case(&actual) {
        registro::info("Iniciar con Windows: el programa cambió de carpeta; se actualiza la ruta.");
        if let Err(error) = sistema::guardar(&actual) {
            registro::error("inicio: actualizar la ruta", error);
        }
    }
}
