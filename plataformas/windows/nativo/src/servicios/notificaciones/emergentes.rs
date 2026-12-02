// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Avisos emergentes de Windows — "Avisos solo en la isla" (ajuste, encendido por defecto).
//!
//! Mientras la isla corre, una app cuyos avisos ya llegan a la isla deja de mostrar además el
//! aviso emergente de Windows. Es la casilla "Mostrar banners de notificación" de cada app
//! (Configuración → Sistema → Notificaciones), guardada en:
//!
//!   HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Notifications\Settings\<app>
//!   · ShowBanner (DWORD) = 0
//!
//! El aviso sigue llegando al centro de notificaciones, que es de donde lo lee la isla.
//!
//! Cada app se apaga la primera vez que la isla recibe uno de sus avisos (ese primero todavía
//! sale también en Windows). Lo que había antes se apunta en `emergentes.json`; al salir de la
//! isla o al apagar el ajuste, cada app vuelve a quedar como estaba. Si la isla se cerró de
//! golpe, lo apuntado se conserva y se repone la próxima vez que se apague o se salga.

use std::collections::BTreeMap;
use std::fs;
use std::sync::Mutex;

use crate::registro;

/// app (AUMID) → valor que tenía ShowBanner antes (None = no tenía, es decir, se mostraban).
type Originales = BTreeMap<String, Option<u32>>;

struct Estado {
    /// La interfaz dijo que el ajuste está encendido (hasta entonces no se toca nada).
    activo: bool,
    originales: Option<Originales>,
}

static ESTADO: Mutex<Estado> = Mutex::new(Estado { activo: false, originales: None });

fn ruta() -> std::path::PathBuf {
    registro::carpeta().join("emergentes.json")
}

fn cargar() -> Originales {
    let Ok(texto) = fs::read_to_string(ruta()) else { return Originales::new() };
    serde_json::from_str(&texto).unwrap_or_else(|error| {
        registro::aviso(&format!("avisos de Windows: emergentes.json dañado ({error}); se ignora"));
        Originales::new()
    })
}

fn guardar(originales: &Originales) {
    let resultado = if originales.is_empty() {
        match fs::remove_file(ruta()) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(error),
            _ => Ok(()),
        }
    } else {
        fs::create_dir_all(registro::carpeta())
            .and_then(|_| fs::write(ruta(), serde_json::to_string_pretty(originales).unwrap_or_default()))
    };
    if let Err(error) = resultado {
        registro::error("avisos de Windows: guardar emergentes.json", error);
    }
}

fn originales(estado: &mut Estado) -> &mut Originales {
    estado.originales.get_or_insert_with(cargar)
}

/// La interfaz enciende o apaga "Avisos solo en la isla".
pub fn establecer(activo: bool) {
    let Ok(mut estado) = ESTADO.lock() else { return };
    estado.activo = activo;
    registro::info(if activo { "Avisos de Windows: solo en la isla." } else { "Avisos de Windows: también los de Windows." });
    if !activo {
        restaurar(&mut estado);
    }
}

/// Llegó a la isla un aviso de esta app: Windows deja de mostrar el suyo.
pub fn al_llegar(id_app: &str) {
    if id_app.is_empty() {
        return;
    }
    let Ok(mut estado) = ESTADO.lock() else { return };
    if !estado.activo || originales(&mut estado).contains_key(id_app) {
        return;
    }
    let previo = sistema::leer(id_app);
    if let Err(error) = sistema::escribir(id_app, 0) {
        registro::error("avisos de Windows: apagar el aviso de una app", error);
        return;
    }
    registro::info("Avisos de Windows: una app más muestra sus avisos solo en la isla.");
    let lista = originales(&mut estado);
    lista.insert(id_app.to_string(), previo);
    guardar(lista);
}

/// Al salir de la isla: cada app vuelve a mostrar sus avisos como antes.
pub fn restaurar_todo() {
    if let Ok(mut estado) = ESTADO.lock() {
        restaurar(&mut estado);
    }
}

fn restaurar(estado: &mut Estado) {
    let lista = originales(estado);
    if lista.is_empty() {
        return;
    }
    let mut pendientes = Originales::new();
    for (id_app, previo) in std::mem::take(lista) {
        let resultado = match previo {
            Some(valor) => sistema::escribir(&id_app, valor),
            None => sistema::borrar(&id_app),
        };
        if let Err(error) = resultado {
            registro::error("avisos de Windows: devolver el aviso de una app", error);
            pendientes.insert(id_app, previo);
        }
    }
    registro::info("Avisos de Windows: las apps vuelven a mostrar sus avisos como antes.");
    *lista = pendientes;
    guardar(lista);
}

#[cfg(windows)]
mod sistema {
    use windows::core::{w, HSTRING, PCWSTR};
    use windows::Win32::Foundation::ERROR_FILE_NOT_FOUND;
    use windows::Win32::System::Registry::{
        RegDeleteKeyValueW, RegGetValueW, RegSetKeyValueW, HKEY_CURRENT_USER, REG_DWORD, RRF_RT_REG_DWORD,
    };

    const VALOR: PCWSTR = w!("ShowBanner");

    fn clave(id_app: &str) -> HSTRING {
        HSTRING::from(format!("Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings\\{id_app}"))
    }

    pub fn leer(id_app: &str) -> Option<u32> {
        let mut valor = 0u32;
        let mut bytes = std::mem::size_of::<u32>() as u32;
        let resultado = unsafe {
            RegGetValueW(HKEY_CURRENT_USER, &clave(id_app), VALOR, RRF_RT_REG_DWORD, None,
                Some((&mut valor as *mut u32).cast()), Some(&mut bytes))
        };
        resultado.is_ok().then_some(valor)
    }

    pub fn escribir(id_app: &str, valor: u32) -> windows::core::Result<()> {
        unsafe {
            RegSetKeyValueW(HKEY_CURRENT_USER, &clave(id_app), VALOR, REG_DWORD.0,
                Some((&valor as *const u32).cast()), std::mem::size_of::<u32>() as u32)
        }
        .ok()
    }

    pub fn borrar(id_app: &str) -> windows::core::Result<()> {
        let resultado = unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, &clave(id_app), VALOR) };
        if resultado == ERROR_FILE_NOT_FOUND {
            return Ok(());
        }
        resultado.ok()
    }
}

#[cfg(not(windows))]
mod sistema {
    pub fn leer(_id_app: &str) -> Option<u32> {
        None
    }
    pub fn escribir(_id_app: &str, _valor: u32) -> Result<(), String> {
        Ok(())
    }
    pub fn borrar(_id_app: &str) -> Result<(), String> {
        Ok(())
    }
}
