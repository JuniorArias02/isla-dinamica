// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! La impresora: "Imprimiendo…", "Listo", cancelada o con un problema (como en Ubuntu,
//! nucleo/dominio/impresion.js).
//!
//!   · La cola de Windows avisa de cada cambio de un trabajo: FindFirstPrinterChangeNotification
//!     (PRINTER_CHANGE_JOB) por impresora, esperando en su propio hilo (sin sondeo). También se
//!     escucha el servidor de impresión (PRINTER_CHANGE_PRINTER) para las impresoras nuevas.
//!   · Con cada aviso se leen los trabajos de esa impresora (EnumJobsW, nivel 1): estado, páginas
//!     y nombre de la impresora. Los que desaparecen salen con su último estado y `quitado`.
//!
//! La isla no imprime ni toca la cola. Evento `impresion` {id, estado, impresora, paginas,
//! quitado}. Los nombres de las impresoras y de los documentos nunca van al registro (el del
//! documento ni se lee).

pub fn iniciar(app: tauri::AppHandle) {
    sistema::iniciar(app);
}

#[cfg(windows)]
mod sistema {
    use crate::registro;
    use serde_json::json;
    use std::collections::HashMap;
    use tauri::{AppHandle, Emitter};
    use windows::core::{HSTRING, PCWSTR, PWSTR};
    use windows::Win32::Foundation::{HANDLE, WAIT_OBJECT_0};
    use windows::Win32::Graphics::Printing::{
        ClosePrinter, EnumJobsW, EnumPrintersW, FindClosePrinterChangeNotification, FindFirstPrinterChangeNotification,
        FindNextPrinterChangeNotification, OpenPrinterW, JOB_INFO_1W, PRINTER_CHANGE_JOB, PRINTER_CHANGE_PRINTER,
        PRINTER_ENUM_CONNECTIONS, PRINTER_ENUM_LOCAL, PRINTER_HANDLE, PRINTER_INFO_4W,
    };
    use windows::Win32::System::Threading::{WaitForMultipleObjects, INFINITE};

    const EVENTO: &str = "impresion";
    /// WaitForMultipleObjects espera 64 cosas como mucho (una es el servidor).
    const MAXIMO_IMPRESORAS: usize = 63;

    /// Una impresora que se escucha.
    struct Escucha {
        impresora: PRINTER_HANDLE,
        aviso: HANDLE,
        /// Trabajo → (estado en bits, páginas, nombre de la impresora).
        trabajos: HashMap<u32, (u32, u32, String)>,
    }

    impl Drop for Escucha {
        fn drop(&mut self) {
            unsafe {
                let _ = FindClosePrinterChangeNotification(self.aviso);
                let _ = ClosePrinter(self.impresora);
            }
        }
    }

    fn texto(puntero: PWSTR) -> String {
        if puntero.is_null() {
            return String::new();
        }
        unsafe { puntero.to_string() }.unwrap_or_default()
    }

    /// Los nombres de las impresoras del equipo (y las de red conectadas).
    fn impresoras() -> Vec<String> {
        let (mut necesario, mut cuantas) = (0u32, 0u32);
        let banderas = PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS;
        // Win32 · winspool · EnumPrintersW (nivel 4: solo nombres).
        let _ = unsafe { EnumPrintersW(banderas, PCWSTR::null(), 4, None, &mut necesario, &mut cuantas) };
        if necesario == 0 {
            return Vec::new();
        }
        let mut memoria = vec![0u8; necesario as usize];
        if unsafe { EnumPrintersW(banderas, PCWSTR::null(), 4, Some(&mut memoria), &mut necesario, &mut cuantas) }.is_err() {
            return Vec::new();
        }
        let lista = unsafe { std::slice::from_raw_parts(memoria.as_ptr() as *const PRINTER_INFO_4W, cuantas as usize) };
        lista.iter().map(|info| texto(info.pPrinterName)).filter(|n| !n.is_empty()).take(MAXIMO_IMPRESORAS).collect()
    }

    fn abrir(nombre: Option<&str>) -> Option<PRINTER_HANDLE> {
        let mut manejador = PRINTER_HANDLE::default();
        let nombre = nombre.map(HSTRING::from);
        let puntero = nombre.as_ref().map_or(PCWSTR::null(), |n| PCWSTR(n.as_ptr()));
        // Win32 · winspool · OpenPrinterW (sin nombre: el servidor de impresión del equipo).
        unsafe { OpenPrinterW(puntero, &mut manejador, None) }.ok()?;
        Some(manejador)
    }

    fn escuchar(nombre: &str) -> Option<Escucha> {
        let impresora = abrir(Some(nombre))?;
        // Win32 · winspool · FindFirstPrinterChangeNotification(PRINTER_CHANGE_JOB).
        let aviso = unsafe { FindFirstPrinterChangeNotification(impresora, PRINTER_CHANGE_JOB, 0, None) };
        if aviso.is_invalid() {
            unsafe {
                let _ = ClosePrinter(impresora);
            }
            return None;
        }
        let mut escucha = Escucha { impresora, aviso, trabajos: HashMap::new() };
        // Los trabajos que ya estaban (no se avisan).
        escucha.trabajos = leer_trabajos(impresora);
        Some(escucha)
    }

    fn leer_trabajos(impresora: PRINTER_HANDLE) -> HashMap<u32, (u32, u32, String)> {
        let mut trabajos = HashMap::new();
        let (mut necesario, mut cuantos) = (0u32, 0u32);
        // Win32 · winspool · EnumJobsW (nivel 1: estado y páginas).
        let _ = unsafe { EnumJobsW(impresora, 0, u32::MAX, 1, None, &mut necesario, &mut cuantos) };
        if necesario == 0 {
            return trabajos;
        }
        let mut memoria = vec![0u8; necesario as usize];
        if unsafe { EnumJobsW(impresora, 0, u32::MAX, 1, Some(&mut memoria), &mut necesario, &mut cuantos) }.is_err() {
            return trabajos;
        }
        let lista = unsafe { std::slice::from_raw_parts(memoria.as_ptr() as *const JOB_INFO_1W, cuantos as usize) };
        for trabajo in lista {
            trabajos.insert(trabajo.JobId, (trabajo.Status, trabajo.PagesPrinted, texto(trabajo.pPrinterName)));
        }
        trabajos
    }

    fn avisar(app: &AppHandle, id: u32, (estado, paginas, impresora): &(u32, u32, String), quitado: bool) {
        let datos = json!({"id": id, "estado": estado, "impresora": impresora, "paginas": paginas, "quitado": quitado});
        if let Err(error) = app.emit(EVENTO, datos) {
            registro::error("impresión: avisar a la interfaz", error);
        }
    }

    /// Lo que cambió en una impresora desde la última vez.
    fn revisar(app: &AppHandle, escucha: &mut Escucha) {
        let mut cambio = 0u32;
        // Win32 · winspool · FindNextPrinterChangeNotification (deja el aviso listo para el siguiente).
        unsafe {
            let _ = FindNextPrinterChangeNotification(escucha.aviso, Some(&mut cambio), None, None);
        }
        let ahora = leer_trabajos(escucha.impresora);
        for (id, datos) in &ahora {
            if escucha.trabajos.get(id) != Some(datos) {
                avisar(app, *id, datos, false);
            }
        }
        for (id, datos) in &escucha.trabajos {
            if !ahora.contains_key(id) {
                avisar(app, *id, datos, true);
            }
        }
        escucha.trabajos = ahora;
    }

    pub fn iniciar(app: AppHandle) {
        let resultado = std::thread::Builder::new().name("isla-impresion".into()).spawn(move || {
            let Some(servidor) = abrir(None) else {
                registro::aviso("Impresión: no se pudo abrir la cola de impresión.");
                return;
            };
            // Win32 · winspool · FindFirstPrinterChangeNotification(PRINTER_CHANGE_PRINTER): impresoras nuevas o quitadas.
            let aviso_servidor = unsafe { FindFirstPrinterChangeNotification(servidor, PRINTER_CHANGE_PRINTER, 0, None) };
            let mut escuchas: Vec<Escucha> = impresoras().iter().filter_map(|nombre| escuchar(nombre)).collect();
            registro::info(&format!("Impresión: escuchando {} impresora(s).", escuchas.len()));
            loop {
                let mut esperas: Vec<HANDLE> = escuchas.iter().map(|e| e.aviso).collect();
                if !aviso_servidor.is_invalid() {
                    esperas.push(aviso_servidor);
                }
                if esperas.is_empty() {
                    return;
                }
                // Win32 · kernel32 · WaitForMultipleObjects: hasta que la cola avise de algo.
                let resultado = unsafe { WaitForMultipleObjects(&esperas, false, INFINITE) };
                let indice = resultado.0.wrapping_sub(WAIT_OBJECT_0.0) as usize;
                if indice >= esperas.len() {
                    registro::aviso("Impresión: se dejó de escuchar la cola.");
                    return;
                }
                if indice < escuchas.len() {
                    revisar(&app, &mut escuchas[indice]);
                    continue;
                }
                // Cambió la lista de impresoras: se vuelve a escuchar cada una.
                unsafe {
                    let _ = FindNextPrinterChangeNotification(aviso_servidor, None, None, None);
                }
                escuchas.clear();
                escuchas = impresoras().iter().filter_map(|nombre| escuchar(nombre)).collect();
                registro::info(&format!("Impresión: ahora hay {} impresora(s).", escuchas.len()));
            }
        });
        if let Err(error) = resultado {
            registro::error("impresión: crear el hilo", error);
        }
    }
}

#[cfg(not(windows))]
mod sistema {
    pub fn iniciar(_app: tauri::AppHandle) {}
}
