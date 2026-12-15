// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Página Apps: las apps que más usas, para abrirlas desde la isla (como Shell.AppUsage en
//! Ubuntu). Se lee solo al ver la página, sin vigilar nada.
//!
//!   1. Lo que Windows ya cuenta para "Más usadas" del menú Inicio: el registro UserAssist
//!      (HKCU\…\Explorer\UserAssist\{CEBFF5CD…}\Count; nombres en ROT13 y, en sus datos, cuántas
//!      veces se abrió cada una).
//!   2. Si hay pocas, las fijadas en la barra de tareas (sus accesos directos), como las
//!      favoritas del dock en Ubuntu.
//!
//! Abrir una es como hacer doble clic (servicios/comun.rs, `abrir_con_windows`), y solo se abre
//! lo que salió en la última lectura. Los nombres de las apps no van al registro.

use serde_json::{json, Value};
use std::sync::Mutex;

/// Apps que se muestran como mucho (como APPS_FAVORITAS.MAXIMO en el núcleo).
#[cfg(windows)]
const MAXIMO_APPS: usize = 8;

/// Lado del icono que se pide a Windows (píxeles).
#[cfg(windows)]
const LADO_ICONO_PX: u32 = 64;

/// Lo que salió en la última lectura: solo eso se puede abrir.
static ULTIMAS: Mutex<Vec<String>> = Mutex::new(Vec::new());

/// Las apps más usadas: [{id, nombre, icono}] (`icono` es un `data:` URL o null).
pub fn leer() -> Value {
    #[cfg(windows)]
    {
        use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
        // Win32 · ole32 · CoInitializeEx (este hilo usa WinRT para los iconos).
        let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        let apps = windows_apps::leer(MAXIMO_APPS, LADO_ICONO_PX);
        if let Ok(mut ultimas) = ULTIMAS.lock() {
            *ultimas = apps.iter().map(|app| app.id.clone()).collect();
        }
        Value::Array(apps.into_iter().map(|app| json!({"id": app.id, "nombre": app.nombre, "icono": app.icono})).collect())
    }
    #[cfg(not(windows))]
    {
        Value::Array(Vec::new())
    }
}

/// Abre una app de la última lectura. Devuelve si se pudo.
pub fn abrir(id: &str) -> bool {
    let conocida = ULTIMAS.lock().map(|ultimas| ultimas.iter().any(|otra| otra == id)).unwrap_or(false);
    if !conocida {
        crate::registro::aviso("Apps: se pidió abrir una app que no estaba en la lista.");
        return false;
    }
    super::comun::abrir_con_windows(id)
}

/// ROT13 (así guarda Windows los nombres de UserAssist).
pub fn rot13(texto: &str) -> String {
    texto
        .chars()
        .map(|letra| match letra {
            'a'..='z' => (((letra as u8 - b'a') + 13) % 26 + b'a') as char,
            'A'..='Z' => (((letra as u8 - b'A') + 13) % 26 + b'A') as char,
            _ => letra,
        })
        .collect()
}

/// Lo que no es una app que se quiera abrir otra vez (instaladores, ayudantes del sistema).
pub fn es_ayudante(ruta: &str) -> bool {
    let nombre = ruta.rsplit(['\\', '/']).next().unwrap_or(ruta).to_lowercase();
    ["setup", "install", "unins", "update", "rundll", "dllhost", "consent", "msiexec", "isla-dinamica", "islad"]
        .iter()
        .any(|parte| nombre.contains(parte))
}

/// Cuántas veces se abrió, según los datos de un valor de UserAssist (Windows 7 en adelante:
/// 72 bytes; las veces van en los bytes 4 a 8).
pub fn veces_abierta(datos: &[u8]) -> u32 {
    if datos.len() < 8 {
        return 0;
    }
    u32::from_le_bytes([datos[4], datos[5], datos[6], datos[7]])
}

#[cfg(windows)]
pub(crate) mod windows_apps {
    use windows::core::{GUID, HSTRING, PCWSTR, PWSTR};
    use windows::Foundation::Size;
    use windows::Win32::Foundation::ERROR_SUCCESS;
    use windows::Win32::System::Com::CoTaskMemFree;
    use windows::Win32::System::Registry::{RegCloseKey, RegEnumValueW, RegOpenKeyExW, HKEY, HKEY_CURRENT_USER, KEY_READ};
    use windows::Win32::UI::Shell::{SHGetKnownFolderPath, KNOWN_FOLDER_FLAG};

    pub struct App {
        /// Lo que se abre: una ruta (.exe o acceso directo) o "shell:AppsFolder\<AUMID>".
        pub id: String,
        pub nombre: String,
        pub icono: Option<String>,
    }

    const USER_ASSIST: &str =
        "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\UserAssist\\{CEBFF5CD-ACE2-4F4F-9178-9926F41749EA}\\Count";

    pub fn leer(maximo: usize, lado: u32) -> Vec<App> {
        let mut apps: Vec<App> = Vec::new();
        let mut sumar = |app: Option<App>| {
            if let Some(app) = app {
                if apps.len() < maximo && !apps.iter().any(|otra| otra.id.eq_ignore_ascii_case(&app.id) || otra.nombre == app.nombre) {
                    apps.push(app);
                }
            }
        };
        for nombre in mas_usadas() {
            sumar(describir(&nombre, lado));
        }
        for acceso in fijadas() {
            sumar(describir_acceso(&acceso, lado));
        }
        apps
    }

    /// Los nombres de UserAssist (ya sin ROT13), de la más abierta a la menos.
    fn mas_usadas() -> Vec<String> {
        let mut clave = HKEY::default();
        // Win32 · advapi32 · RegOpenKeyExW (solo lectura, del usuario).
        if unsafe { RegOpenKeyExW(HKEY_CURRENT_USER, &HSTRING::from(USER_ASSIST), None, KEY_READ, &mut clave) } != ERROR_SUCCESS {
            return Vec::new();
        }
        let mut lista: Vec<(u32, String)> = Vec::new();
        let mut indice = 0u32;
        loop {
            let mut nombre = [0u16; 1024];
            let mut largo_nombre = nombre.len() as u32;
            let mut datos = [0u8; 128];
            let mut largo_datos = datos.len() as u32;
            // Win32 · advapi32 · RegEnumValueW.
            let resultado = unsafe {
                RegEnumValueW(
                    clave, indice, Some(PWSTR(nombre.as_mut_ptr())), &mut largo_nombre, None, None,
                    Some(datos.as_mut_ptr()), Some(&mut largo_datos),
                )
            };
            indice += 1;
            if resultado != ERROR_SUCCESS {
                // Un valor más grande que la memoria (ERROR_MORE_DATA) se salta; el resto acaba.
                if resultado.0 == 234 {
                    continue;
                }
                break;
            }
            let texto = super::rot13(&String::from_utf16_lossy(&nombre[..largo_nombre as usize]));
            let veces = super::veces_abierta(&datos[..largo_datos as usize]);
            if veces > 0 {
                lista.push((veces, texto));
            }
        }
        unsafe {
            let _ = RegCloseKey(clave);
        }
        lista.sort_by(|a, b| b.0.cmp(&a.0));
        lista.into_iter().map(|(_, nombre)| nombre).collect()
    }

    /// Los accesos directos fijados en la barra de tareas.
    fn fijadas() -> Vec<std::path::PathBuf> {
        let Some(datos) = std::env::var_os("APPDATA") else { return Vec::new() };
        let carpeta = std::path::Path::new(&datos).join("Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar");
        let Ok(entradas) = std::fs::read_dir(carpeta) else { return Vec::new() };
        let mut accesos: Vec<_> = entradas
            .filter_map(|entrada| entrada.ok().map(|e| e.path()))
            .filter(|ruta| ruta.extension().is_some_and(|ext| ext.eq_ignore_ascii_case("lnk")))
            .collect();
        accesos.sort();
        accesos
    }

    /// Una entrada de UserAssist: "{GUID de carpeta}\ruta\app.exe" o un AUMID.
    fn describir(nombre: &str, lado: u32) -> Option<App> {
        if super::es_ayudante(nombre) {
            return None;
        }
        if let Some(ruta) = ruta_de(nombre) {
            if !ruta.to_lowercase().ends_with(".exe") || !std::path::Path::new(&ruta).is_file() {
                return None;
            }
            let titulo = descripcion_de(&ruta).unwrap_or_else(|| super::super::comun::nombre_amigable(&ruta));
            let icono = icono_de_archivo(&ruta, lado);
            return Some(App { id: ruta, nombre: titulo, icono });
        }
        // Sin ruta: un AUMID (apps de la Tienda, Explorador, Edge…).
        if nombre.contains('\\') || nombre.contains(':') || nombre.starts_with("UEME_") {
            return None;
        }
        // WinRT · Windows.ApplicationModel · AppInfo.GetFromAppUserModelId (nombre y logo).
        let info = windows::ApplicationModel::AppInfo::GetFromAppUserModelId(&HSTRING::from(nombre)).ok()?;
        let pantalla = info.DisplayInfo().ok()?;
        let titulo = pantalla.DisplayName().ok()?.to_string();
        if titulo.is_empty() {
            return None;
        }
        let icono = (|| {
            let logo = pantalla.GetLogo(Size { Width: lado as f32, Height: lado as f32 }).ok()?;
            let flujo = logo.OpenReadAsync().ok()?.join().ok()?;
            super::super::comun::flujo_como_data_url(&flujo).ok().flatten()
        })();
        Some(App { id: format!("shell:AppsFolder\\{nombre}"), nombre: titulo, icono })
    }

    fn describir_acceso(acceso: &std::path::Path, lado: u32) -> Option<App> {
        let ruta = acceso.to_string_lossy().into_owned();
        let titulo = acceso.file_stem()?.to_string_lossy().into_owned();
        if super::es_ayudante(&titulo) {
            return None;
        }
        let icono = icono_de_archivo(&ruta, lado);
        Some(App { id: ruta, nombre: titulo, icono })
    }

    /// "{6D809377-…}\Programa\app.exe" → "C:\Program Files\Programa\app.exe".
    fn ruta_de(nombre: &str) -> Option<String> {
        if nombre.len() > 2 && nombre.as_bytes()[1] == b':' {
            return Some(nombre.to_string());
        }
        let resto = nombre.strip_prefix('{')?;
        let (guid, ruta) = resto.split_once("}\\")?;
        let numero = u128::from_str_radix(&guid.replace('-', ""), 16).ok()?;
        let carpeta = GUID::from_u128(numero);
        // Win32 · shell32 · SHGetKnownFolderPath.
        let base = unsafe { SHGetKnownFolderPath(&carpeta, KNOWN_FOLDER_FLAG(0), None) }.ok()?;
        let texto = unsafe { base.to_string() }.ok();
        unsafe { CoTaskMemFree(Some(base.0 as *const core::ffi::c_void)) };
        Some(format!("{}\\{ruta}", texto?))
    }

    /// El nombre que el programa dice de sí mismo ("Visual Studio Code").
    pub fn descripcion_de(ruta: &str) -> Option<String> {
        use windows::Win32::Storage::FileSystem::{GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW};
        let archivo = HSTRING::from(ruta);
        // Win32 · version · GetFileVersionInfoSizeW / GetFileVersionInfoW / VerQueryValueW.
        let tamano = unsafe { GetFileVersionInfoSizeW(&archivo, None) };
        if tamano == 0 {
            return None;
        }
        let mut bloque = vec![0u8; tamano as usize];
        unsafe { GetFileVersionInfoW(&archivo, None, tamano, bloque.as_mut_ptr() as *mut _) }.ok()?;
        let mut puntero = std::ptr::null_mut();
        let mut largo = 0u32;
        let traducciones = HSTRING::from("\\VarFileInfo\\Translation");
        if !unsafe { VerQueryValueW(bloque.as_ptr() as *const _, &traducciones, &mut puntero, &mut largo) }.as_bool() || largo < 4 {
            return None;
        }
        let (idioma, pagina) = unsafe { (*(puntero as *const u16), *(puntero as *const u16).add(1)) };
        let consulta = HSTRING::from(format!("\\StringFileInfo\\{idioma:04x}{pagina:04x}\\FileDescription"));
        let mut texto = std::ptr::null_mut();
        let mut letras = 0u32;
        if !unsafe { VerQueryValueW(bloque.as_ptr() as *const _, &consulta, &mut texto, &mut letras) }.as_bool() || letras == 0 {
            return None;
        }
        let descripcion = unsafe { PCWSTR(texto as *const u16).to_string() }.ok()?;
        let descripcion = descripcion.trim().to_string();
        (!descripcion.is_empty()).then_some(descripcion)
    }

    /// El icono de un .exe o de un acceso directo (el mismo del Explorador), en PNG.
    pub fn icono_de_archivo(ruta: &str, lado: u32) -> Option<String> {
        use windows::core::Interface;
        use windows::Storage::FileProperties::{ThumbnailMode, ThumbnailOptions};
        use windows::Storage::Streams::IRandomAccessStreamWithContentType;
        use windows::Storage::StorageFile;
        // WinRT · Windows.Storage · StorageFile · GetThumbnailAsync.
        let archivo = StorageFile::GetFileFromPathAsync(&HSTRING::from(ruta)).ok()?.join().ok()?;
        let imagen = archivo.GetThumbnailAsync(ThumbnailMode::SingleItem, lado, ThumbnailOptions::UseCurrentScale).ok()?.join().ok()?;
        let flujo: IRandomAccessStreamWithContentType = imagen.cast().ok()?;
        super::super::comun::flujo_como_data_url(&flujo).ok().flatten()
    }
}

#[cfg(test)]
mod pruebas {
    use super::{es_ayudante, rot13, veces_abierta};

    #[test]
    fn rot13_ida_y_vuelta() {
        assert_eq!(rot13("{6Q809377-6NS0-444O-8957-N3773S02200R}\\Fcbgvsl\\Fcbgvsl.rkr"),
            "{6D809377-6AF0-444B-8957-A3773F02200E}\\Spotify\\Spotify.exe");
        assert_eq!(rot13(&rot13("Microsoft.Windows.Explorer")), "Microsoft.Windows.Explorer");
    }

    #[test]
    fn ayudantes_fuera() {
        assert!(es_ayudante("C:\\Descargas\\ChromeSetup.exe"));
        assert!(es_ayudante("C:\\Program Files\\App\\unins000.exe"));
        assert!(!es_ayudante("C:\\Program Files\\Spotify\\Spotify.exe"));
    }

    #[test]
    fn veces_de_los_datos() {
        let mut datos = [0u8; 72];
        datos[4] = 12;
        assert_eq!(veces_abierta(&datos), 12);
        assert_eq!(veces_abierta(&[1, 2]), 0);
    }
}
