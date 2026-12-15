// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Receptor propio de archivos arrastrados sobre la isla (la bandeja), además del de Tauri.
//!
//! Tauri (wry) pone su receptor en las ventanas internas de WebView2 que existen al crear la
//! ventana. La isla se crea oculta y WebView2 puede crear o rehacer esas ventanas después: si el
//! arrastre cae en una sin receptor, Windows sube por sus padres buscando uno. Aquí se pone un
//! receptor en la ventana de la isla (y en sus ventanas internas que aún no tengan uno), cuando
//! la interfaz ya cargó, para que siempre haya quien reciba.
//!
//! Emite `archivos-arrastre` a la isla:
//!   {tipo: "entrar", rutas, x, y} · {tipo: "mover", x, y} · {tipo: "salir"} · {tipo: "soltar", rutas, x, y}
//! con x, y en píxeles físicos de la ventana (como los eventos de arrastre de Tauri).
//! Nunca se abre ni se copia nada: solo se leen las rutas. Al registro va cuántos son, nunca
//! sus nombres.

use tauri::AppHandle;

#[cfg(windows)]
pub fn instalar(app: &AppHandle) {
    let manejador = app.clone();
    if let Err(error) = app.run_on_main_thread(move || windows_impl::instalar(&manejador)) {
        crate::registro::error("bandeja: poner el receptor de archivos", error);
    }
}

#[cfg(not(windows))]
pub fn instalar(_app: &AppHandle) {}

#[cfg(windows)]
mod windows_impl {
    use crate::{registro, ventana};
    use serde_json::{json, Value};
    use tauri::{AppHandle, Emitter, Manager};
    use windows::core::{implement, Ref, Result, BOOL};
    use windows::Win32::Foundation::{HWND, LPARAM, POINT, POINTL};
    use windows::Win32::Graphics::Gdi::ScreenToClient;
    use windows::Win32::System::Com::IDataObject;
    use windows::Win32::System::Ole::{IDropTarget, IDropTarget_Impl, RegisterDragDrop, DROPEFFECT, DROPEFFECT_COPY, DROPEFFECT_NONE};
    use windows::Win32::System::SystemServices::MODIFIERKEYS_FLAGS;
    use windows::Win32::UI::Shell::{IShellItemArray, SHCreateShellItemArrayFromDataObject, SIGDN_FILESYSPATH};
    use windows::Win32::UI::WindowsAndMessaging::EnumChildWindows;

    const EVENTO: &str = "archivos-arrastre";

    #[implement(IDropTarget)]
    struct Receptor {
        app: AppHandle,
        ventana: HWND,
        /// Lo que hay encima son archivos (si no, no se acepta ni se avisa).
        con_archivos: std::cell::Cell<bool>,
    }

    impl Receptor {
        fn emitir(&self, datos: Value) {
            if let Err(error) = self.app.emit_to(ventana::ETIQUETA, EVENTO, datos) {
                registro::error("bandeja: avisar del arrastre", error);
            }
        }

        /// El punto (de pantalla) en píxeles físicos de la ventana de la isla.
        fn en_ventana(&self, punto: &POINTL) -> (i32, i32) {
            let mut punto = POINT { x: punto.x, y: punto.y };
            // Win32 · user32 · ScreenToClient.
            let _ = unsafe { ScreenToClient(self.ventana, &mut punto) };
            (punto.x, punto.y)
        }
    }

    /// Las rutas de lo arrastrado (solo archivos y carpetas con ruta en el disco).
    fn rutas_de(datos: Ref<'_, IDataObject>) -> Vec<String> {
        let Some(datos) = datos.as_ref() else { return Vec::new() };
        let mut rutas = Vec::new();
        unsafe {
            // Win32 · shell32 · SHCreateShellItemArrayFromDataObject (sirve para el Explorador y para navegadores).
            let Ok(elementos) = SHCreateShellItemArrayFromDataObject::<_, IShellItemArray>(datos) else { return rutas };
            for indice in 0..elementos.GetCount().unwrap_or(0) {
                let Ok(elemento) = elementos.GetItemAt(indice) else { continue };
                if let Ok(nombre) = elemento.GetDisplayName(SIGDN_FILESYSPATH) {
                    if let Ok(ruta) = nombre.to_string() {
                        rutas.push(ruta);
                    }
                    windows::Win32::System::Com::CoTaskMemFree(Some(nombre.0 as _));
                }
            }
        }
        rutas
    }

    #[allow(non_snake_case)]
    impl IDropTarget_Impl for Receptor_Impl {
        fn DragEnter(&self, datos: Ref<'_, IDataObject>, _teclas: MODIFIERKEYS_FLAGS, punto: &POINTL, efecto: *mut DROPEFFECT) -> Result<()> {
            let rutas = rutas_de(datos);
            self.con_archivos.set(!rutas.is_empty());
            unsafe { *efecto = if rutas.is_empty() { DROPEFFECT_NONE } else { DROPEFFECT_COPY } };
            if !rutas.is_empty() {
                registro::info(&format!("Bandeja: archivos encima de la isla ({}).", rutas.len()));
                let (x, y) = self.en_ventana(punto);
                self.emitir(json!({"tipo": "entrar", "rutas": rutas, "x": x, "y": y}));
            }
            Ok(())
        }

        fn DragOver(&self, _teclas: MODIFIERKEYS_FLAGS, punto: &POINTL, efecto: *mut DROPEFFECT) -> Result<()> {
            let con_archivos = self.con_archivos.get();
            unsafe { *efecto = if con_archivos { DROPEFFECT_COPY } else { DROPEFFECT_NONE } };
            if con_archivos {
                let (x, y) = self.en_ventana(punto);
                self.emitir(json!({"tipo": "mover", "x": x, "y": y}));
            }
            Ok(())
        }

        fn DragLeave(&self) -> Result<()> {
            if self.con_archivos.replace(false) {
                self.emitir(json!({"tipo": "salir"}));
            }
            Ok(())
        }

        fn Drop(&self, datos: Ref<'_, IDataObject>, _teclas: MODIFIERKEYS_FLAGS, punto: &POINTL, efecto: *mut DROPEFFECT) -> Result<()> {
            self.con_archivos.set(false);
            let rutas = rutas_de(datos);
            unsafe { *efecto = if rutas.is_empty() { DROPEFFECT_NONE } else { DROPEFFECT_COPY } };
            registro::info(&format!("Bandeja: archivos soltados en la isla ({}).", rutas.len()));
            let (x, y) = self.en_ventana(punto);
            self.emitir(json!({"tipo": "soltar", "rutas": rutas, "x": x, "y": y}));
            Ok(())
        }
    }

    /// En el hilo principal (el de OLE): un receptor en la ventana de la isla y en sus ventanas
    /// internas sin receptor. Las que ya tienen el de Tauri, o son de otro proceso, se dejan.
    pub fn instalar(app: &AppHandle) {
        let Some(isla) = app.get_webview_window(ventana::ETIQUETA) else { return };
        let Ok(hwnd) = isla.hwnd() else { return };
        let ventana_isla = HWND(hwnd.0);
        let receptor: IDropTarget = Receptor { app: app.clone(), ventana: ventana_isla, con_archivos: false.into() }.into();

        let mut ventanas = vec![ventana_isla];
        unsafe extern "system" fn anotar(hija: HWND, lista: LPARAM) -> BOOL {
            unsafe { (*(lista.0 as *mut Vec<HWND>)).push(hija) };
            true.into()
        }
        // Win32 · user32 · EnumChildWindows.
        let _ = unsafe { EnumChildWindows(Some(ventana_isla), Some(anotar), LPARAM(&mut ventanas as *mut Vec<HWND> as isize)) };
        // Win32 · ole32 · RegisterDragDrop (falla en las que ya tienen receptor o son de otro proceso: se dejan).
        let puestos = ventanas.iter().filter(|ventana| unsafe { RegisterDragDrop(**ventana, &receptor) }.is_ok()).count();
        registro::info(&format!("Bandeja: receptor de archivos en {puestos} de {} ventanas de la isla.", ventanas.len()));
    }
}
