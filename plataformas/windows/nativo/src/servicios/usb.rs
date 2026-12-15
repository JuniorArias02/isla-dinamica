// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Memorias USB: al conectarlas, abrirlas y expulsarlas desde la isla (como en Ubuntu,
//! nucleo/dominio/usb.js).
//!
//!   · Conectada / quitada: un `DeviceWatcher` de las unidades extraíbles
//!     (`Windows.Devices.Portable.StorageDevice.GetDeviceSelector`), sin sondeo. Las que ya
//!     estaban al arrancar no se avisan.
//!   · Nombre, tamaño y espacio libre: `StorageDevice.FromId` (su carpeta, "E:\") y
//!     GetDiskFreeSpaceExW (sin abrir nada).
//!   · Expulsar: lo mismo que "Quitar hardware de forma segura" con una memoria: bloquear el
//!     volumen (si algo lo usa, "Está en uso"), desmontarlo y pedir que se expulse
//!     (FSCTL_LOCK_VOLUME, FSCTL_DISMOUNT_VOLUME, IOCTL_STORAGE_MEDIA_REMOVAL, IOCTL_STORAGE_EJECT_MEDIA).
//!
//! Evento `usb` {tipo: 'conectada'|'quitada', id, nombre?, tamanoBytes?, libreBytes?}; el id es
//! la carpeta de la unidad. Los nombres de las memorias nunca van al registro.

/// Expulsa la memoria: 'expulsada', 'en-uso' o 'fallo' (los tipos de EventoUsb del núcleo).
pub fn expulsar(id: &str) -> &'static str {
    sistema::expulsar(id)
}

/// Abre la memoria en el Explorador.
pub fn abrir(id: &str) -> bool {
    if !sistema::es_conocida(id) {
        crate::registro::aviso("USB: se pidió abrir una unidad que no es una memoria conectada.");
        return false;
    }
    super::comun::abrir_con_windows(id)
}

pub fn iniciar(app: tauri::AppHandle) {
    sistema::iniciar(app);
}

#[cfg(windows)]
mod sistema {
    use crate::registro;
    use crate::servicios::comun;
    use serde_json::json;
    use std::collections::{HashMap, HashSet};
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Mutex;
    use tauri::{AppHandle, Emitter};
    use windows::core::HSTRING;
    use windows::Devices::Enumeration::{DeviceInformation, DeviceInformationUpdate, DeviceWatcher};
    use windows::Devices::Portable::StorageDevice;
    use windows::Foundation::TypedEventHandler;
    use windows::Win32::Foundation::{CloseHandle, GENERIC_READ, GENERIC_WRITE};
    use windows::Win32::Storage::FileSystem::{CreateFileW, GetDiskFreeSpaceExW, FILE_FLAGS_AND_ATTRIBUTES, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING};
    use windows::Win32::System::IO::DeviceIoControl;

    const EVENTO: &str = "usb";
    // Códigos de winioctl.h.
    const FSCTL_LOCK_VOLUME: u32 = 0x0009_0018;
    const FSCTL_DISMOUNT_VOLUME: u32 = 0x0009_0020;
    const IOCTL_STORAGE_MEDIA_REMOVAL: u32 = 0x002D_4804;
    const IOCTL_STORAGE_EJECT_MEDIA: u32 = 0x002D_4808;
    /// Intentos de bloquear el volumen (otra app puede soltarlo un instante después).
    const INTENTOS_BLOQUEO: usize = 5;
    const ESPERA_BLOQUEO_MS: u64 = 300;

    /// Id del dispositivo → carpeta de la unidad ("E:\").
    static UNIDADES: Mutex<Option<HashMap<String, String>>> = Mutex::new(None);
    /// Las que expulsó la isla: al desaparecer no se quita "Ya puedes sacarla".
    static EXPULSADAS: Mutex<Option<HashSet<String>>> = Mutex::new(None);
    /// Las que ya estaban al arrancar no se avisan (hasta EnumerationCompleted).
    static ENUMERADAS: AtomicBool = AtomicBool::new(false);
    /// El vigilante vive lo que la app.
    static VIGILANTE: Mutex<Option<DeviceWatcher>> = Mutex::new(None);

    pub fn es_conocida(carpeta: &str) -> bool {
        UNIDADES.lock().map(|u| u.as_ref().is_some_and(|mapa| mapa.values().any(|c| c == carpeta))).unwrap_or(false)
    }

    pub fn iniciar(app: AppHandle) {
        comun::hilo_de_servicio("usb", move || {
            // WinRT · StorageDevice.GetDeviceSelector + DeviceInformation.CreateWatcher.
            let vigilante = DeviceInformation::CreateWatcherAqsFilter(&StorageDevice::GetDeviceSelector()?)?;
            let app_nueva = app.clone();
            vigilante.Added(&TypedEventHandler::<DeviceWatcher, DeviceInformation>::new(move |_, info| {
                comun::protegido("usb: conectada", || {
                    if let Some(info) = info.as_ref() {
                        al_conectar(&app_nueva, &info.Id()?.to_string());
                    }
                    Ok(())
                });
                Ok(())
            }))?;
            let app_quitada = app.clone();
            vigilante.Removed(&TypedEventHandler::<DeviceWatcher, DeviceInformationUpdate>::new(move |_, cambio| {
                comun::protegido("usb: quitada", || {
                    if let Some(cambio) = cambio.as_ref() {
                        al_quitar(&app_quitada, &cambio.Id()?.to_string());
                    }
                    Ok(())
                });
                Ok(())
            }))?;
            vigilante.EnumerationCompleted(&TypedEventHandler::new(|_, _| {
                ENUMERADAS.store(true, Ordering::SeqCst);
                Ok(())
            }))?;
            vigilante.Start()?;
            *VIGILANTE.lock().unwrap_or_else(|v| v.into_inner()) = Some(vigilante);
            registro::info("USB: escuchando las memorias.");
            Ok(())
        });
    }

    fn al_conectar(app: &AppHandle, id: &str) {
        // WinRT · StorageDevice.FromId: la carpeta raíz de la unidad.
        let Ok(carpeta) = StorageDevice::FromId(&HSTRING::from(id)) else { return };
        let ruta = carpeta.Path().map(|t| t.to_string()).unwrap_or_default();
        if ruta.is_empty() {
            return;
        }
        let nombre = carpeta.DisplayName().map(|t| t.to_string()).unwrap_or_default();
        UNIDADES.lock().unwrap_or_else(|v| v.into_inner()).get_or_insert_with(HashMap::new).insert(id.to_string(), ruta.clone());
        if !ENUMERADAS.load(Ordering::SeqCst) {
            return;
        }
        let (mut libre, mut total) = (0u64, 0u64);
        // Win32 · kernel32 · GetDiskFreeSpaceExW (tamaño y libre, sin abrir nada).
        let medida = unsafe { GetDiskFreeSpaceExW(&HSTRING::from(ruta.as_str()), Some(&mut libre), Some(&mut total), None) }.is_ok();
        registro::info("USB: memoria conectada.");
        let datos = json!({
            "tipo": "conectada", "id": ruta, "nombre": nombre,
            "tamanoBytes": if medida { Some(total) } else { None },
            "libreBytes": if medida { Some(libre) } else { None },
        });
        if let Err(error) = app.emit(EVENTO, datos) {
            registro::error("usb: avisar a la interfaz", error);
        }
    }

    fn al_quitar(app: &AppHandle, id: &str) {
        let Some(ruta) = UNIDADES.lock().unwrap_or_else(|v| v.into_inner()).as_mut().and_then(|mapa| mapa.remove(id)) else { return };
        let expulsada = EXPULSADAS.lock().unwrap_or_else(|v| v.into_inner()).as_mut().is_some_and(|lista| lista.remove(&ruta));
        if expulsada {
            return;
        }
        if let Err(error) = app.emit(EVENTO, json!({"tipo": "quitada", "id": ruta})) {
            registro::error("usb: avisar a la interfaz", error);
        }
    }

    pub fn expulsar(carpeta: &str) -> &'static str {
        if !es_conocida(carpeta) {
            return "fallo";
        }
        let letra = carpeta.trim_end_matches('\\');
        if letra.len() != 2 || !letra.ends_with(':') {
            return "fallo";
        }
        // Win32 · kernel32 · CreateFileW(\\.\E:): el volumen, para hablarle directamente.
        let Ok(volumen) = (unsafe {
            CreateFileW(&HSTRING::from(format!("\\\\.\\{letra}")), (GENERIC_READ | GENERIC_WRITE).0,
                FILE_SHARE_READ | FILE_SHARE_WRITE, None, OPEN_EXISTING, FILE_FLAGS_AND_ATTRIBUTES(0), None)
        }) else {
            return "fallo";
        };
        let control = |codigo: u32, entrada: Option<&[u8]>| unsafe {
            let mut devueltos = 0u32;
            // Win32 · kernel32 · DeviceIoControl.
            DeviceIoControl(volumen, codigo, entrada.map(|e| e.as_ptr() as *const _), entrada.map_or(0, |e| e.len() as u32),
                None, 0, Some(&mut devueltos), None).is_ok()
        };
        let mut bloqueado = false;
        for intento in 0..INTENTOS_BLOQUEO {
            if control(FSCTL_LOCK_VOLUME, None) {
                bloqueado = true;
                break;
            }
            if intento + 1 < INTENTOS_BLOQUEO {
                std::thread::sleep(std::time::Duration::from_millis(ESPERA_BLOQUEO_MS));
            }
        }
        let resultado = if !bloqueado {
            "en-uso"
        } else if control(FSCTL_DISMOUNT_VOLUME, None)
            && control(IOCTL_STORAGE_MEDIA_REMOVAL, Some(&[0u8]))
            && control(IOCTL_STORAGE_EJECT_MEDIA, None)
        {
            EXPULSADAS.lock().unwrap_or_else(|v| v.into_inner()).get_or_insert_with(HashSet::new).insert(carpeta.to_string());
            "expulsada"
        } else {
            "fallo"
        };
        unsafe {
            let _ = CloseHandle(volumen);
        }
        registro::info(&format!("USB: expulsar → {resultado}."));
        resultado
    }
}

#[cfg(not(windows))]
mod sistema {
    pub fn es_conocida(_carpeta: &str) -> bool {
        false
    }
    pub fn expulsar(_carpeta: &str) -> &'static str {
        "fallo"
    }
    pub fn iniciar(_app: tauri::AppHandle) {}
}
