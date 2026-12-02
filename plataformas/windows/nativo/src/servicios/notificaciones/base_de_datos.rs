// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Método 2: la lista de notificaciones que Windows guarda para el usuario
//! (`%LOCALAPPDATA%\Microsoft\Windows\Notifications\wpndatabase.db`, SQLite).
//!
//! Sin sondeo: se espera el aviso de cambio de esa carpeta (FindFirstChangeNotificationW).
//! Con cada aviso se leen las notificaciones nuevas (Id mayor que el último visto) y se
//! comprueba cuáles desaparecieron (el usuario las cerró o la app las quitó).
//! Se abre en solo lectura: Windows sigue usándola con normalidad.

#![cfg(windows)]

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::AppHandle;

use super::sqlite::{Base, Tipo};
use super::{emitir, emitir_quitada, ms_desde_tiempo_windows, toast, Notificacion};
use crate::registro;
use crate::servicios::comun;

/// Tras el aviso de la carpeta, Windows aún está escribiendo: se espera un instante.
const ESPERA_ASENTAR_MS: u64 = 250;
/// Imágenes más grandes que esto no se envían (la isla las muestra pequeñas).
const TAMANO_MAXIMO_IMAGEN_BYTES: u64 = 1024 * 1024;

const SQL_NUEVAS: &str = "SELECT n.Id, n.ArrivalTime, h.PrimaryId, n.Payload \
     FROM Notification n JOIN NotificationHandler h ON h.RecordId = n.HandlerId \
     WHERE n.Type = 'toast' AND n.Id > ?1 ORDER BY n.Id";
const SQL_IDS: &str = "SELECT Id FROM Notification WHERE Type = 'toast'";
const SQL_RECIENTES: &str = "SELECT h.PrimaryId, n.Payload \
     FROM Notification n JOIN NotificationHandler h ON h.RecordId = n.HandlerId \
     WHERE n.Type = 'toast' ORDER BY n.Id DESC LIMIT ?1";
/// Cuántas de las últimas notificaciones se miran para encontrar la que llegó por el método 1.
const RECIENTES_A_MIRAR: i64 = 15;
/// Windows guarda la notificación un instante después de avisar al oyente: un reintento.
const ESPERA_GUARDADO_MS: u64 = 300;

fn carpeta() -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_default();
    base.join("Microsoft").join("Windows").join("Notifications")
}

/// Espera cambios para siempre (no vuelve salvo error al empezar).
pub fn escuchar(app: AppHandle) -> Result<(), String> {
    use windows::core::HSTRING;
    use windows::Win32::Foundation::WAIT_OBJECT_0;
    use windows::Win32::Storage::FileSystem::{
        FindFirstChangeNotificationW, FindNextChangeNotification, FILE_NOTIFY_CHANGE_LAST_WRITE, FILE_NOTIFY_CHANGE_SIZE,
    };
    use windows::Win32::System::Threading::{WaitForSingleObject, INFINITE};

    let ruta = carpeta().join("wpndatabase.db");
    let base = Base::abrir_solo_lectura(&ruta)?;
    let ids = ids_actuales(&base)?;
    let mut ultimo = ids.iter().copied().max().unwrap_or(0);
    let mut conocidos: HashSet<i64> = ids.into_iter().collect();
    registro::info(&format!("Notificaciones (método 2): leyendo la lista de Windows ({} guardadas).", conocidos.len()));

    let aviso = unsafe {
        FindFirstChangeNotificationW(&HSTRING::from(carpeta().as_os_str()), false, FILE_NOTIFY_CHANGE_LAST_WRITE | FILE_NOTIFY_CHANGE_SIZE)
    }
    .map_err(|e| format!("no se puede vigilar la carpeta: {e}"))?;

    loop {
        // Espera el aviso de Windows (sin consumir nada mientras tanto).
        if unsafe { WaitForSingleObject(aviso, INFINITE) } != WAIT_OBJECT_0 {
            return Err("la espera de cambios falló".into());
        }
        std::thread::sleep(Duration::from_millis(ESPERA_ASENTAR_MS));
        comun::protegido("notificaciones (método 2): revisar", || {
            revisar(&app, &base, &mut ultimo, &mut conocidos);
            Ok(())
        });
        if let Err(error) = unsafe { FindNextChangeNotification(aviso) } {
            return Err(format!("no se puede seguir vigilando la carpeta: {error}"));
        }
    }
}

fn ids_actuales(base: &Base) -> Result<Vec<i64>, String> {
    Ok(base.consultar(SQL_IDS, &[], &[Tipo::Entero])?.into_iter().map(|fila| fila[0].entero()).collect())
}

fn revisar(app: &AppHandle, base: &Base, ultimo: &mut i64, conocidos: &mut HashSet<i64>) {
    match base.consultar(SQL_NUEVAS, &[*ultimo], &[Tipo::Entero, Tipo::Entero, Tipo::Texto, Tipo::Bytes]) {
        Ok(filas) => {
            for fila in filas {
                let id = fila[0].entero();
                *ultimo = (*ultimo).max(id);
                conocidos.insert(id);
                let xml = fila[3].texto();
                let leido = toast::leer(&xml);
                if leido.textos.is_empty() {
                    continue;
                }
                let id_app = fila[2].texto();
                emitir(app, &Notificacion {
                    id: format!("b-{id}"),
                    nombre_app: comun::nombre_amigable(&id_app),
                    id_app,
                    textos: leido.textos,
                    origen: leido.origen,
                    imagen: leido.imagen.as_deref().and_then(imagen_como_data_url),
                    icono: None,
                    botones: leido.botones,
                    llegada_ms: ms_desde_tiempo_windows(fila[1].entero()),
                });
            }
        }
        Err(error) => registro::error("notificaciones (método 2): leer las nuevas", error),
    }
    // Las que ya no están: se cerraron.
    if let Ok(ids) = ids_actuales(base) {
        let ahora: HashSet<i64> = ids.into_iter().collect();
        for quitada in conocidos.difference(&ahora) {
            emitir_quitada(app, &format!("b-{quitada}"));
        }
        *conocidos = ahora;
    }
}

/// Lo que el método 1 no trae (la foto, la web de origen y los botones), sacado de la misma
/// notificación guardada en la lista de Windows. None si no se encuentra.
/// @param titulo - El primer texto de la notificación (para reconocerla entre las últimas).
pub fn completar(id_app: &str, titulo: &str) -> Option<toast::Toast> {
    let base = Base::abrir_solo_lectura(&carpeta().join("wpndatabase.db")).ok()?;
    for intento in 0..2 {
        if intento > 0 {
            std::thread::sleep(Duration::from_millis(ESPERA_GUARDADO_MS));
        }
        let filas = base.consultar(SQL_RECIENTES, &[RECIENTES_A_MIRAR], &[Tipo::Texto, Tipo::Bytes]).ok()?;
        let encontrada = filas.into_iter()
            .filter(|fila| fila[0].texto() == id_app)
            .map(|fila| toast::leer(&fila[1].texto()))
            .find(|leido| leido.textos.first().map(String::as_str) == Some(titulo));
        if let Some(mut leido) = encontrada {
            leido.imagen = leido.imagen.as_deref().and_then(imagen_como_data_url);
            return Some(leido);
        }
    }
    None
}

/// Lee una imagen local ("C:\...\foto.png" o "file:///C:/...") como `data:` URL.
fn imagen_como_data_url(origen: &str) -> Option<String> {
    use base64::Engine;
    let ruta = origen.strip_prefix("file:///").map(|r| r.replace('/', "\\")).unwrap_or_else(|| origen.to_string());
    let ruta = Path::new(&ruta);
    if !ruta.is_absolute() {
        return None;
    }
    let tamano = std::fs::metadata(ruta).ok()?.len();
    if tamano == 0 || tamano > TAMANO_MAXIMO_IMAGEN_BYTES {
        return None;
    }
    let bytes = std::fs::read(ruta).ok()?;
    let tipo = match ruta.extension().and_then(|e| e.to_str()).map(str::to_lowercase).as_deref() {
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("gif") => "image/gif",
        Some("webp") => "image/webp",
        Some("bmp") => "image/bmp",
        _ => "image/png",
    };
    Some(format!("data:{tipo};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}
