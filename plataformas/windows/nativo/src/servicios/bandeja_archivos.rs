// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Bandeja de archivos: lo que se suelta sobre la isla. Tauri ya avisa al soltar archivos
//! sobre su ventana (evento `tauri://drag-drop`, con las rutas); aquí solo se describe cada
//! archivo para la lista (nombre, si es carpeta y su miniatura, la misma del Explorador) y se
//! muestra en su carpeta. Copiarlo para pegar está en servicios/portapapeles.rs. Sacarlo
//! arrastrando usa el mismo arrastre del Explorador (`SHDoDragDrop`): copia o enlace, nunca
//! mover, así el archivo original sigue donde estaba.
//!
//! Privacidad (CONTRIBUIR.md): los archivos no se abren ni se leen, y sus nombres y rutas
//! nunca van al registro.

use serde_json::{json, Value};

/// Lado de la miniatura que se pide a Windows (píxeles).
#[cfg(windows)]
const LADO_MINIATURA: u32 = 64;

/// Nombre, si es carpeta y miniatura de cada ruta: [{ruta, nombre, carpeta, icono}]
/// (`icono` es un `data:` URL o null).
pub fn describir(rutas: &[String]) -> Value {
    #[cfg(windows)]
    {
        use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
        // Win32 · ole32 · CoInitializeEx (este hilo usa WinRT para las miniaturas).
        let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
    }
    Value::Array(rutas.iter().map(|ruta| describir_una(ruta)).collect())
}

fn describir_una(ruta: &str) -> Value {
    let camino = std::path::Path::new(ruta);
    let nombre = camino.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| ruta.to_string());
    let carpeta = camino.is_dir();
    json!({"ruta": ruta, "nombre": nombre, "carpeta": carpeta, "icono": miniatura(ruta, carpeta)})
}

#[cfg(windows)]
fn miniatura(ruta: &str, carpeta: bool) -> Option<String> {
    use windows::core::{Interface, HSTRING};
    use windows::Storage::FileProperties::{ThumbnailMode, ThumbnailOptions};
    use windows::Storage::{IStorageItemProperties, StorageFile, StorageFolder};
    use windows::Storage::Streams::IRandomAccessStreamWithContentType;

    let leer = || -> windows::core::Result<Option<String>> {
        let ruta = HSTRING::from(ruta);
        // WinRT · Windows.Storage · StorageFile / StorageFolder · GetThumbnailAsync (la del Explorador).
        let elemento: IStorageItemProperties = if carpeta {
            StorageFolder::GetFolderFromPathAsync(&ruta)?.join()?.cast()?
        } else {
            StorageFile::GetFileFromPathAsync(&ruta)?.join()?.cast()?
        };
        let imagen = elemento.GetThumbnailAsync(ThumbnailMode::SingleItem, LADO_MINIATURA, ThumbnailOptions::ResizeThumbnail)?.join()?;
        let flujo: IRandomAccessStreamWithContentType = imagen.cast()?;
        super::comun::flujo_como_data_url(&flujo)
    };
    // Sin el error: puede llevar la ruta.
    leer().unwrap_or(None)
}

#[cfg(not(windows))]
fn miniatura(_ruta: &str, _carpeta: bool) -> Option<String> {
    None
}

/// Saca archivos de la isla arrastrándolos hasta otra app, como desde el Explorador. Se llama
/// en el hilo de la ventana (el de OLE) con el botón del ratón apretado; vuelve al soltar.
/// Devuelve true si otra app los recibió.
#[cfg(windows)]
pub fn sacar(ventana: &tauri::WebviewWindow, rutas: &[String]) -> bool {
    use windows::core::HSTRING;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Com::{CoTaskMemFree, IBindCtx, IDataObject};
    use windows::Win32::System::Ole::{IDropSource, DROPEFFECT_COPY, DROPEFFECT_LINK, DROPEFFECT_NONE};
    use windows::Win32::UI::Shell::Common::ITEMIDLIST;
    use windows::Win32::UI::Shell::{BHID_DataObject, SHCreateShellItemArrayFromIDLists, SHDoDragDrop, SHParseDisplayName};

    let hwnd = match ventana.hwnd() {
        Ok(hwnd) => HWND(hwnd.0),
        Err(error) => {
            crate::registro::error("bandeja: ventana para sacar archivos", error);
            return false;
        }
    };
    let mut elementos: Vec<*mut ITEMIDLIST> = Vec::new();
    for ruta in rutas {
        let mut elemento = std::ptr::null_mut();
        // Win32 · shell32 · SHParseDisplayName (la ruta como la ve el Explorador).
        let leido = unsafe { SHParseDisplayName(&HSTRING::from(ruta.as_str()), None::<&IBindCtx>, &mut elemento, 0, None) };
        if leido.is_ok() && !elemento.is_null() {
            elementos.push(elemento);
        }
    }
    let arrastrar = || -> windows::core::Result<bool> {
        if elementos.is_empty() {
            return Ok(false);
        }
        let constantes: Vec<*const ITEMIDLIST> = elementos.iter().map(|elemento| *elemento as *const ITEMIDLIST).collect();
        // Win32 · shell32 · SHCreateShellItemArrayFromIDLists + IShellItemArray::BindToHandler(BHID_DataObject):
        // los mismos datos que da el Explorador (sirven para carpetas, correos, chats y webs).
        let lista = unsafe { SHCreateShellItemArrayFromIDLists(&constantes) }?;
        let datos: IDataObject = unsafe { lista.BindToHandler(None::<&IBindCtx>, &BHID_DataObject) }?;
        // Win32 · shell32 · SHDoDragDrop (con su imagen de arrastre). Sin "mover": el original se queda.
        let efecto = unsafe { SHDoDragDrop(Some(hwnd), &datos, None::<&IDropSource>, DROPEFFECT_COPY | DROPEFFECT_LINK) }?;
        Ok(efecto != DROPEFFECT_NONE)
    };
    let resultado = arrastrar();
    for elemento in elementos {
        unsafe { CoTaskMemFree(Some(elemento as *const core::ffi::c_void)) };
    }
    match resultado {
        Ok(recibido) => recibido,
        Err(_) => {
            // Sin el error: puede llevar la ruta.
            crate::registro::aviso("Bandeja: no se pudieron sacar los archivos arrastrando.");
            false
        }
    }
}

#[cfg(not(windows))]
pub fn sacar(_ventana: &tauri::WebviewWindow, _rutas: &[String]) -> bool {
    false
}

/// Abre la carpeta del archivo con el archivo seleccionado (Explorador).
pub fn mostrar_en_carpeta(ruta: &str) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // explorer.exe /select,"ruta" (las comillas van tal cual: Explorer no entiende otras).
        match std::process::Command::new("explorer.exe").raw_arg(format!("/select,\"{ruta}\"")).spawn() {
            Ok(_) => true,
            Err(error) => {
                crate::registro::error("bandeja: mostrar en la carpeta", error);
                false
            }
        }
    }
    #[cfg(not(windows))]
    {
        let _ = ruta;
        false
    }
}
