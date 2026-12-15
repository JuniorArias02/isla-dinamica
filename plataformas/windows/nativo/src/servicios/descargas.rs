// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Descargas (servicio) — mira la carpeta Descargas para ver las descargas del navegador.
//! No habla con el navegador: los navegadores bajan cada archivo con un nombre temporal
//! (.crdownload, .part...) y lo renombran al terminar. Aquí solo se avisa a la interfaz de lo
//! que cambia en la carpeta (evento `descargas`: {tipo, nombre, nuevo, tamano, carpeta}); qué es una
//! descarga lo decide el núcleo (nucleo/dominio/descargas.js).
//!
//! Sin sondeo: `ReadDirectoryChangesW` espera en su propio hilo. Los cambios de tamaño de un
//! mismo archivo se avisan como mucho una vez por segundo. Los nombres nunca van al registro.

pub const EVENTO: &str = "descargas";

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
    use std::collections::HashMap;
    use std::time::{Duration, Instant};
    use tauri::{AppHandle, Emitter};
    use windows::core::HSTRING;
    use windows::Win32::Storage::FileSystem::{
        CreateFileW, ReadDirectoryChangesW, FILE_ACTION_ADDED, FILE_ACTION_MODIFIED, FILE_ACTION_REMOVED,
        FILE_ACTION_RENAMED_NEW_NAME, FILE_ACTION_RENAMED_OLD_NAME, FILE_FLAG_BACKUP_SEMANTICS, FILE_LIST_DIRECTORY,
        FILE_NOTIFY_CHANGE_FILE_NAME, FILE_NOTIFY_CHANGE_LAST_WRITE, FILE_NOTIFY_CHANGE_SIZE, FILE_NOTIFY_INFORMATION,
        FILE_SHARE_DELETE, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
    };
    use windows::Win32::System::Com::CoTaskMemFree;
    use windows::Win32::UI::Shell::{FOLDERID_Downloads, SHGetKnownFolderPath, KF_FLAG_DEFAULT};

    /// Bytes de avisos que Windows puede juntar entre lectura y lectura.
    const TAMANO_AVISOS: usize = 64 * 1024;
    /// Un archivo que crece no se avisa más de una vez por segundo.
    const MINIMO_ENTRE_CAMBIOS: Duration = Duration::from_millis(1000);

    pub fn iniciar(app: AppHandle) {
        comun::hilo_de_servicio("descargas", move || vigilar(&app));
    }

    /// Win32 · shell32 · SHGetKnownFolderPath(FOLDERID_Downloads): la carpeta Descargas del usuario.
    fn carpeta_descargas() -> windows::core::Result<String> {
        let ruta = unsafe { SHGetKnownFolderPath(&FOLDERID_Downloads, KF_FLAG_DEFAULT, None) }?;
        let texto = unsafe { ruta.to_string() }.unwrap_or_default();
        unsafe { CoTaskMemFree(Some(ruta.0 as *const core::ffi::c_void)) };
        Ok(texto)
    }

    fn vigilar(app: &AppHandle) -> windows::core::Result<()> {
        let carpeta = carpeta_descargas()?;
        // Win32 · kernel32 · CreateFileW de la carpeta (solo para escuchar sus cambios; no
        // impide borrarla ni renombrarla).
        let manejador = unsafe {
            CreateFileW(&HSTRING::from(carpeta.as_str()), FILE_LIST_DIRECTORY.0, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                None, OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS, None)
        }?;
        registro::info("Descargas: mirando la carpeta de descargas.");
        // Alineado a 8 bytes (Windows lo pide alineado a 4).
        let mut avisos = vec![0u64; TAMANO_AVISOS / 8];
        let mut ultimos_cambios: HashMap<String, Instant> = HashMap::new();
        let mut nombre_viejo: Option<String> = None;
        let avisar = |tipo: &str, nombre: &str, nuevo: Option<&str>, tamano: Option<u64>| {
            if let Err(error) = app.emit(EVENTO, json!({"tipo": tipo, "nombre": nombre, "nuevo": nuevo, "tamano": tamano, "carpeta": carpeta})) {
                registro::error("descargas: avisar a la interfaz", error);
            }
        };
        loop {
            let mut leidos = 0u32;
            // Win32 · kernel32 · ReadDirectoryChangesW (espera hasta que algo cambie).
            unsafe {
                ReadDirectoryChangesW(manejador, avisos.as_mut_ptr() as *mut core::ffi::c_void, TAMANO_AVISOS as u32, false,
                    FILE_NOTIFY_CHANGE_FILE_NAME | FILE_NOTIFY_CHANGE_SIZE | FILE_NOTIFY_CHANGE_LAST_WRITE, Some(&mut leidos), None, None)
            }?;
            // 0: llegaron más avisos de los que caben (se pierden; la próxima vez sigue).
            if leidos == 0 {
                continue;
            }
            let base = avisos.as_ptr() as *const u8;
            let mut desplazamiento = 0usize;
            loop {
                let aviso = unsafe { &*(base.add(desplazamiento) as *const FILE_NOTIFY_INFORMATION) };
                let largo = aviso.FileNameLength as usize / 2;
                let nombre = String::from_utf16_lossy(unsafe { std::slice::from_raw_parts(aviso.FileName.as_ptr(), largo) });
                match aviso.Action {
                    FILE_ACTION_ADDED => avisar("creado", &nombre, None, None),
                    FILE_ACTION_REMOVED => {
                        ultimos_cambios.remove(&nombre);
                        avisar("borrado", &nombre, None, None);
                    }
                    FILE_ACTION_MODIFIED => {
                        let ahora = Instant::now();
                        let toca = ultimos_cambios.get(&nombre).is_none_or(|antes| ahora.duration_since(*antes) >= MINIMO_ENTRE_CAMBIOS);
                        if toca {
                            ultimos_cambios.insert(nombre.clone(), ahora);
                            // Cuánto ocupa ya (de ahí salen lo bajado y la velocidad). Solo se pide
                            // el tamaño: el archivo no se abre para leerlo.
                            let tamano = std::fs::metadata(std::path::Path::new(&carpeta).join(&nombre)).ok().map(|datos| datos.len());
                            avisar("cambiado", &nombre, None, tamano);
                        }
                    }
                    FILE_ACTION_RENAMED_OLD_NAME => nombre_viejo = Some(nombre),
                    FILE_ACTION_RENAMED_NEW_NAME => {
                        if let Some(viejo) = nombre_viejo.take() {
                            ultimos_cambios.remove(&viejo);
                            avisar("renombrado", &viejo, Some(&nombre), None);
                        } else {
                            avisar("creado", &nombre, None, None);
                        }
                    }
                    _ => {}
                }
                if aviso.NextEntryOffset == 0 {
                    break;
                }
                desplazamiento += aviso.NextEntryOffset as usize;
            }
            comun::protegido("descargas: limpiar", || {
                // Que el mapa no crezca sin fin si se cambian muchos archivos distintos.
                let ahora = Instant::now();
                ultimos_cambios.retain(|_, antes| ahora.duration_since(*antes) < MINIMO_ENTRE_CAMBIOS * 60);
                Ok(())
            });
        }
    }
}
