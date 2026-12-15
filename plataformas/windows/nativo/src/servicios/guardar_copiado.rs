// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Guardar lo copiado en la bandeja (atajo Win + Alt + B, como Super + Alt + B en Ubuntu).
//!
//!   · Archivos copiados en el Explorador: se toman tal cual (servicios/portapapeles.rs).
//!   · Un texto o una imagen: la isla los escribe en un archivo suyo, cada uno en su propia
//!     carpeta (así conserva su nombre), en `%LOCALAPPDATA%\isla-dinamica\bandeja\`, para poder
//!     arrastrarlos a otra app. El nombre lo pone la interfaz (núcleo: nombreDeTextoCopiado).
//!
//! Los archivos de la isla se borran cuando salen de la bandeja (`olvidar_salvo`), y lo que
//! quede de una vez anterior, al arrancar. Los archivos del usuario nunca se tocan. Lo copiado
//! solo se lee al pulsar el atajo; su contenido, nombres y rutas nunca van al registro.

use crate::registro;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

/// Las carpetas que creó la isla (una por archivo).
static PROPIAS: Mutex<Option<HashSet<PathBuf>>> = Mutex::new(None);
static SIGUIENTE: AtomicU64 = AtomicU64::new(1);
/// Largo máximo del nombre de un archivo de la isla (letras).
const LARGO_MAXIMO_NOMBRE: usize = 120;

fn carpeta_base() -> PathBuf {
    registro::carpeta().join("bandeja")
}

/// Borra lo que haya quedado de una vez anterior (al arrancar).
pub fn iniciar() {
    let base = carpeta_base();
    if base.exists() {
        if let Err(error) = std::fs::remove_dir_all(&base) {
            registro::aviso(&format!("Bandeja: no se pudo borrar lo copiado de antes ({:?}).", error.kind()));
        }
    }
}

/// Un nombre que Windows acepte, sin carpetas (el de la interfaz ya viene limpio).
fn nombre_seguro(nombre: &str) -> String {
    let limpio: String = nombre.chars().map(|c| if "\\/:*?\"<>|".contains(c) || c.is_control() { ' ' } else { c }).collect();
    let limpio = limpio.trim().trim_start_matches('.').trim();
    if limpio.is_empty() { "Copiado.txt".into() } else { limpio.chars().take(LARGO_MAXIMO_NOMBRE).collect() }
}

/// Escribe un archivo nuevo de la isla. Devuelve su ruta.
pub fn escribir(nombre: &str, datos: &[u8]) -> Option<String> {
    let marca = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    let carpeta = carpeta_base().join(format!("{marca}-{}", SIGUIENTE.fetch_add(1, Ordering::SeqCst)));
    let archivo = carpeta.join(nombre_seguro(nombre));
    let resultado = std::fs::create_dir_all(&carpeta).and_then(|_| std::fs::write(&archivo, datos));
    if let Err(error) = resultado {
        registro::aviso(&format!("Bandeja: no se pudo guardar lo copiado ({:?}).", error.kind()));
        return None;
    }
    PROPIAS.lock().unwrap_or_else(|v| v.into_inner()).get_or_insert_with(HashSet::new).insert(carpeta);
    Some(archivo.to_string_lossy().into_owned())
}

/// Borra los archivos de la isla que ya no están en la bandeja.
pub fn olvidar_salvo(vigentes: &[String]) {
    let vigentes: HashSet<&Path> = vigentes.iter().filter_map(|ruta| Path::new(ruta).parent()).collect();
    let mut propias = PROPIAS.lock().unwrap_or_else(|v| v.into_inner());
    let Some(propias) = propias.as_mut() else { return };
    propias.retain(|carpeta| {
        if vigentes.contains(carpeta.as_path()) {
            return true;
        }
        if let Err(error) = std::fs::remove_dir_all(carpeta) {
            if error.kind() != std::io::ErrorKind::NotFound {
                registro::aviso(&format!("Bandeja: no se pudo borrar lo copiado ({:?}).", error.kind()));
            }
        }
        false
    });
}

#[cfg(test)]
mod pruebas {
    use super::nombre_seguro;

    #[test]
    fn nombres_sin_carpetas_ni_letras_prohibidas() {
        assert_eq!(nombre_seguro("a/b\\c:d.txt"), "a b c d.txt");
        assert_eq!(nombre_seguro("..oculto.txt"), "oculto.txt");
        assert_eq!(nombre_seguro("Hola mundo.txt"), "Hola mundo.txt");
        assert_eq!(nombre_seguro("  "), "Copiado.txt");
    }
}
