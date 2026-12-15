// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Portapapeles (servicio) — "Copiado". Una ventana invisible de solo mensajes escucha el
//! aviso WM_CLIPBOARDUPDATE de Windows (AddClipboardFormatListener), sin sondeo.
//!
//! Privacidad (CONTRIBUIR.md): el aviso solo dice QUÉ TIPO de cosa se copió y desde qué app.
//! El contenido solo se lee con el comando `portapapeles_leer`, que la interfaz pide si el
//! usuario encendió "Historial del portapapeles"; queda en la memoria de la interfaz, nunca en
//! el registro ni en disco. Lo que una app marca como privado (gestores de contraseñas:
//! "ExcludeClipboardContentFromMonitorProcessing", "CanIncludeInClipboardHistory" = 0,
//! "Clipboard Viewer Ignore") no se lee nunca.
//!
//! `portapapeles_escribir` vuelve a poner una copia del historial (texto, o la imagen como
//! CF_DIB) o los archivos de la bandeja (CF_HDROP, como al copiar en el Explorador). Ese cambio llega con `propio: true` para que no se guarde otra vez.

pub const EVENTO: &str = "portapapeles";

#[cfg(windows)]
pub use windows_impl::{archivos_copiados, escribir, iniciar, leer};

#[cfg(not(windows))]
pub fn iniciar(_app: tauri::AppHandle) {}

#[cfg(not(windows))]
pub fn leer() -> serde_json::Value {
    serde_json::Value::Null
}

#[cfg(not(windows))]
pub fn escribir(_entrada: &serde_json::Value) -> bool {
    false
}

#[cfg(not(windows))]
pub fn archivos_copiados() -> Option<Vec<String>> {
    None
}

#[cfg(windows)]
mod windows_impl {
    use super::EVENTO;
    use crate::registro;
    use crate::servicios::comun;
    use base64::Engine;
    use serde_json::{json, Value};
    use std::hash::{Hash, Hasher};
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::OnceLock;
    use std::time::{Duration, SystemTime, UNIX_EPOCH};
    use tauri::{AppHandle, Emitter};
    use windows::core::{w, Result};
    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows::Win32::Foundation::{GlobalFree, HANDLE, HGLOBAL};
    use windows::Win32::System::DataExchange::{
        AddClipboardFormatListener, CloseClipboard, EmptyClipboard, GetClipboardData, GetClipboardOwner, IsClipboardFormatAvailable,
        OpenClipboard, RegisterClipboardFormatW, SetClipboardData,
    };
    use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE};
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::System::Ole::{CF_BITMAP, CF_DIB, CF_HDROP, CF_UNICODETEXT};
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, GetWindowThreadProcessId, RegisterClassW, TranslateMessage,
        HWND_MESSAGE, MSG, WINDOW_EX_STYLE, WINDOW_STYLE, WM_CLIPBOARDUPDATE, WNDCLASSW,
    };

    static APP: OnceLock<AppHandle> = OnceLock::new();
    /// Cuándo la isla puso algo en el portapapeles (ms desde 1970): ese aviso es "propio".
    static ESCRITO_MS: AtomicU64 = AtomicU64::new(0);
    /// Un aviso hasta este tiempo después de escribir es el de la propia isla.
    const MARGEN_PROPIO: Duration = Duration::from_millis(600);
    /// Otra app puede tener el portapapeles abierto un instante: se reintenta.
    const INTENTOS_ABRIR: u32 = 6;
    const ESPERA_ABRIR: Duration = Duration::from_millis(25);
    /// Como en el núcleo (PORTAPAPELES): texto en letras e imagen en bytes.
    const LARGO_MAXIMO_TEXTO: usize = 100_000;
    const PESO_MAXIMO_IMAGEN: usize = 25 * 1024 * 1024;
    /// Cabecera de un archivo .bmp (lo que va delante de un CF_DIB para verlo como imagen).
    const CABECERA_BMP: usize = 14;
    const BI_BITFIELDS: u32 = 3;

    fn ahora_ms() -> u64 {
        SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
    }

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
        let propio = ahora_ms().saturating_sub(ESCRITO_MS.load(Ordering::Relaxed)) < MARGEN_PROPIO.as_millis() as u64;
        if let Err(error) = app.emit(EVENTO, json!({"tipo": tipo, "aplicacion": aplicacion, "propio": propio})) {
            registro::error("portapapeles: avisar a la interfaz", error);
        }
    }

    // ───────────────────────── Historial: leer y escribir ─────────────────────────

    /// Abre el portapapeles (reintentando si otra app lo tiene) y lo cierra al salir.
    struct Abierto;
    impl Abierto {
        fn abrir() -> Option<Self> {
            for _ in 0..INTENTOS_ABRIR {
                // Win32 · user32 · OpenClipboard.
                if unsafe { OpenClipboard(None) }.is_ok() {
                    return Some(Abierto);
                }
                std::thread::sleep(ESPERA_ABRIR);
            }
            registro::aviso("Portapapeles: otra app lo tiene abierto.");
            None
        }
    }
    impl Drop for Abierto {
        fn drop(&mut self) {
            // Win32 · user32 · CloseClipboard.
            let _ = unsafe { CloseClipboard() };
        }
    }

    fn formato(nombre: &str) -> u32 {
        // Win32 · user32 · RegisterClipboardFormatW (da el número del formato con ese nombre).
        unsafe { RegisterClipboardFormatW(&windows::core::HSTRING::from(nombre)) }
    }

    /// Los bytes de un formato (con el portapapeles ya abierto).
    fn bytes_de(formato: u32) -> Option<Vec<u8>> {
        unsafe {
            // Win32 · user32 · GetClipboardData + kernel32 · GlobalLock / GlobalSize.
            let memoria = HGLOBAL(GetClipboardData(formato).ok()?.0);
            let tamano = GlobalSize(memoria);
            let puntero = GlobalLock(memoria) as *const u8;
            if puntero.is_null() {
                return None;
            }
            let bytes = std::slice::from_raw_parts(puntero, tamano).to_vec();
            let _ = GlobalUnlock(memoria);
            Some(bytes)
        }
    }

    /// ¿La app pidió que esto no se guarde? (gestores de contraseñas).
    fn es_privado() -> bool {
        if hay_formato(formato("ExcludeClipboardContentFromMonitorProcessing")) || hay_formato(formato("Clipboard Viewer Ignore")) {
            return true;
        }
        let historial = formato("CanIncludeInClipboardHistory");
        hay_formato(historial) && bytes_de(historial).is_some_and(|valor| valor.get(..4) == Some(&[0, 0, 0, 0]))
    }

    /// Un CF_DIB como archivo .bmp (la interfaz lo muestra tal cual).
    fn bmp_de_dib(dib: &[u8]) -> Option<(Vec<u8>, i32, i32)> {
        let leer_u32 = |desde: usize| dib.get(desde..desde + 4).map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]));
        let tamano_cabecera = leer_u32(0)? as usize;
        let ancho = leer_u32(4)? as i32;
        let alto = leer_u32(8)? as i32;
        let bits = u16::from_le_bytes([*dib.get(14)?, *dib.get(15)?]);
        let compresion = leer_u32(16)?;
        let colores_usados = leer_u32(32)? as usize;
        let mascaras = if compresion == BI_BITFIELDS && tamano_cabecera == 40 { 12 } else { 0 };
        let paleta = if colores_usados > 0 { colores_usados } else if bits <= 8 { 1 << bits } else { 0 };
        let inicio = CABECERA_BMP + tamano_cabecera + mascaras + paleta * 4;
        let total = CABECERA_BMP + dib.len();
        let mut bmp = Vec::with_capacity(total);
        bmp.extend_from_slice(b"BM");
        bmp.extend_from_slice(&(total as u32).to_le_bytes());
        bmp.extend_from_slice(&[0; 4]);
        bmp.extend_from_slice(&(inicio as u32).to_le_bytes());
        bmp.extend_from_slice(dib);
        Some((bmp, ancho, alto.abs()))
    }

    /// Lo copiado, para el historial: {tipo: "texto", texto} o {tipo: "imagen", bmp, huella,
    /// ancho, alto}. Null si no hay nada que guardar (archivos, algo privado, muy grande...).
    pub fn leer() -> Value {
        let Some(_abierto) = Abierto::abrir() else { return Value::Null };
        if es_privado() || hay_formato(CF_HDROP.0 as u32) {
            return Value::Null;
        }
        if hay_formato(CF_DIB.0 as u32) {
            let Some(dib) = bytes_de(CF_DIB.0 as u32) else { return Value::Null };
            if dib.len() > PESO_MAXIMO_IMAGEN {
                registro::info(&format!("Portapapeles: imagen de {} bytes, no se guarda.", dib.len()));
                return Value::Null;
            }
            let Some((bmp, ancho, alto)) = bmp_de_dib(&dib) else { return Value::Null };
            let mut resumen = std::collections::hash_map::DefaultHasher::new();
            dib.hash(&mut resumen);
            return json!({
                "tipo": "imagen",
                "bmp": base64::engine::general_purpose::STANDARD.encode(bmp),
                "huella": format!("{:016x}", resumen.finish()),
                "ancho": ancho,
                "alto": alto,
            });
        }
        if hay_formato(CF_UNICODETEXT.0 as u32) {
            let Some(bytes) = bytes_de(CF_UNICODETEXT.0 as u32) else { return Value::Null };
            let letras: Vec<u16> = bytes.chunks_exact(2).map(|par| u16::from_le_bytes([par[0], par[1]])).take_while(|&c| c != 0).collect();
            if letras.len() > LARGO_MAXIMO_TEXTO {
                return Value::Null;
            }
            return json!({"tipo": "texto", "texto": String::from_utf16_lossy(&letras)});
        }
        Value::Null
    }

    /// Los archivos copiados en el Explorador (CF_HDROP), para "guardar lo copiado en la
    /// bandeja". Solo al pulsar su atajo; None si no hay archivos o la app lo marcó privado.
    pub fn archivos_copiados() -> Option<Vec<String>> {
        let _abierto = Abierto::abrir()?;
        if es_privado() || !hay_formato(CF_HDROP.0 as u32) {
            return None;
        }
        let rutas = rutas_de_lista(&bytes_de(CF_HDROP.0 as u32)?);
        (!rutas.is_empty()).then_some(rutas)
    }

    /// Las rutas de una lista DROPFILES (lo contrario de `lista_de_archivos`).
    fn rutas_de_lista(bytes: &[u8]) -> Vec<String> {
        const CABECERA_DROPFILES: usize = 20;
        if bytes.len() < CABECERA_DROPFILES {
            return Vec::new();
        }
        let inicio = u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]) as usize;
        let ancha = u32::from_le_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]) != 0;
        let Some(resto) = bytes.get(inicio..) else { return Vec::new() };
        let texto = if ancha {
            String::from_utf16_lossy(&resto.chunks_exact(2).map(|par| u16::from_le_bytes([par[0], par[1]])).collect::<Vec<_>>())
        } else {
            String::from_utf8_lossy(resto).into_owned()
        };
        texto.split('\0').take_while(|ruta| !ruta.is_empty()).map(str::to_string).collect()
    }

    /// Pone unos bytes en el portapapeles (ya abierto y vacío) con ese formato.
    fn poner(formato: u32, bytes: &[u8]) -> bool {
        unsafe {
            // Win32 · kernel32 · GlobalAlloc + user32 · SetClipboardData (el sistema se queda la memoria).
            let Ok(memoria) = GlobalAlloc(GMEM_MOVEABLE, bytes.len()) else { return false };
            let puntero = GlobalLock(memoria) as *mut u8;
            if puntero.is_null() {
                let _ = GlobalFree(Some(memoria));
                return false;
            }
            std::ptr::copy_nonoverlapping(bytes.as_ptr(), puntero, bytes.len());
            let _ = GlobalUnlock(memoria);
            if SetClipboardData(formato, Some(HANDLE(memoria.0))).is_err() {
                let _ = GlobalFree(Some(memoria));
                return false;
            }
            true
        }
    }

    /// Una lista de archivos como la deja el Explorador al copiar (CF_HDROP): una cabecera
    /// DROPFILES y las rutas en UTF-16, cada una terminada en 0 y un 0 más al final.
    fn lista_de_archivos(rutas: &[&str]) -> Vec<u8> {
        const CABECERA_DROPFILES: u32 = 20;
        let mut bytes = Vec::new();
        bytes.extend_from_slice(&CABECERA_DROPFILES.to_le_bytes()); // pFiles: dónde empiezan las rutas
        bytes.extend_from_slice(&[0; 8]); // pt
        bytes.extend_from_slice(&0u32.to_le_bytes()); // fNC
        bytes.extend_from_slice(&1u32.to_le_bytes()); // fWide: rutas en UTF-16
        for ruta in rutas {
            bytes.extend(ruta.encode_utf16().chain(std::iter::once(0)).flat_map(u16::to_le_bytes));
        }
        bytes.extend_from_slice(&[0, 0]);
        bytes
    }

    /// Pone algo en el portapapeles: {tipo: "texto", texto}, {tipo: "imagen", bmp} (copia del
    /// historial) o {tipo: "archivos", rutas} (bandeja: se pegan como si se copiaran en el Explorador).
    pub fn escribir(entrada: &Value) -> bool {
        let formatos: Vec<(u32, Vec<u8>)> = match entrada.get("tipo").and_then(Value::as_str) {
            Some("texto") => {
                let texto = entrada.get("texto").and_then(Value::as_str).unwrap_or_default();
                let bytes: Vec<u8> = texto.encode_utf16().chain(std::iter::once(0)).flat_map(u16::to_le_bytes).collect();
                vec![(CF_UNICODETEXT.0 as u32, bytes)]
            }
            Some("imagen") => {
                let Some(bmp) = entrada.get("bmp").and_then(Value::as_str)
                    .and_then(|texto| base64::engine::general_purpose::STANDARD.decode(texto).ok()) else { return false };
                if bmp.len() <= CABECERA_BMP {
                    return false;
                }
                vec![(CF_DIB.0 as u32, bmp[CABECERA_BMP..].to_vec())]
            }
            Some("archivos") => {
                let rutas: Vec<&str> = entrada.get("rutas").and_then(Value::as_array)
                    .map(|lista| lista.iter().filter_map(Value::as_str).collect()).unwrap_or_default();
                if rutas.is_empty() {
                    return false;
                }
                // "Preferred DropEffect" = DROPEFFECT_COPY: pegar copia, no mueve el original.
                const DROPEFFECT_COPY: u32 = 1;
                vec![
                    (CF_HDROP.0 as u32, lista_de_archivos(&rutas)),
                    (formato("Preferred DropEffect"), DROPEFFECT_COPY.to_le_bytes().to_vec()),
                ]
            }
            _ => return false,
        };
        let Some(_abierto) = Abierto::abrir() else { return false };
        ESCRITO_MS.store(ahora_ms(), Ordering::Relaxed);
        // Win32 · user32 · EmptyClipboard.
        if unsafe { EmptyClipboard() }.is_err() {
            return false;
        }
        formatos.iter().all(|(formato_destino, bytes)| poner(*formato_destino, bytes))
    }
}
