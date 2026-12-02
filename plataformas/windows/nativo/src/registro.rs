// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Registro — único punto por donde pasan los mensajes y errores de la parte nativa
//! (y los de la interfaz, que llegan con el comando `registrar`).
//!
//! Archivo: `%LOCALAPPDATA%\isla-dinamica\registro.log` (el que el probador comparte si
//! algo falla). Se rota al superar TAMANO_MAXIMO_BYTES. Nunca se registra el texto de una
//! notificación ni lo copiado: solo datos técnicos (CONTRIBUIR.md, privacidad).

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

const TAMANO_MAXIMO_BYTES: u64 = 512 * 1024;

static CERROJO: Mutex<()> = Mutex::new(());

/// Carpeta de datos de la isla.
pub fn carpeta() -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    base.join("isla-dinamica")
}

/// Ruta del archivo de registro.
pub fn ruta() -> PathBuf {
    carpeta().join("registro.log")
}

/// Hora UTC "AAAA-MM-DD HH:MM:SS" sin dependencias.
fn marca_de_tiempo() -> String {
    let segundos = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) as i64;
    let dias = segundos.div_euclid(86_400);
    let resto = segundos.rem_euclid(86_400);
    // Algoritmo civil de Howard Hinnant (días → fecha).
    let z = dias + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let dia = doy - (153 * mp + 2) / 5 + 1;
    let mes = if mp < 10 { mp + 3 } else { mp - 9 };
    let anio = yoe + era * 400 + if mes <= 2 { 1 } else { 0 };
    format!(
        "{anio:04}-{mes:02}-{dia:02} {:02}:{:02}:{:02} UTC",
        resto / 3600,
        (resto % 3600) / 60,
        resto % 60
    )
}

/// Escribe una línea. Nunca falla hacia fuera: el registro no debe romper a quien lo llama.
pub fn escribir(nivel: &str, texto: &str) {
    let linea = format!("{} [{nivel}] {texto}\n", marca_de_tiempo());
    eprint!("{linea}");
    let _cerrojo = CERROJO.lock().unwrap_or_else(|envenenado| envenenado.into_inner());
    let ruta = ruta();
    if let Err(error) = fs::create_dir_all(carpeta()) {
        eprintln!("registro: no se pudo crear la carpeta: {error}");
        return;
    }
    if fs::metadata(&ruta).map(|m| m.len() > TAMANO_MAXIMO_BYTES).unwrap_or(false) {
        if let Err(error) = fs::rename(&ruta, carpeta().join("registro.anterior.log")) {
            eprintln!("registro: no se pudo rotar: {error}");
        }
    }
    match OpenOptions::new().create(true).append(true).open(&ruta) {
        Ok(mut archivo) => {
            if let Err(error) = archivo.write_all(linea.as_bytes()) {
                eprintln!("registro: no se pudo escribir: {error}");
            }
        }
        Err(error) => eprintln!("registro: no se pudo abrir {}: {error}", ruta.display()),
    }
}

pub fn info(texto: &str) {
    escribir("info", texto);
}

pub fn aviso(texto: &str) {
    escribir("aviso", texto);
}

pub fn error(contexto: &str, error: impl std::fmt::Display) {
    escribir("error", &format!("{contexto}: {error}"));
}

/// Un pánico en cualquier hilo queda en el archivo (con dónde ocurrió).
pub fn instalar_avisador_de_panicos() {
    let anterior = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |informacion| {
        escribir("panico", &informacion.to_string());
        anterior(informacion);
    }));
}
