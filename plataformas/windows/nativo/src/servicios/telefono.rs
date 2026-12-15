// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! El celular con KDE Connect para Windows, reducido: enviarle los archivos de la bandeja.
//!
//! En Windows, KDE Connect no se deja leer desde otra app como en Ubuntu (allí por D-Bus): la
//! única puerta es su programa de línea de comandos, `kdeconnect-cli.exe`, que viene con él.
//! Tampoco da la batería del celular en Windows. Por eso aquí solo:
//!   · `celulares()`: los celulares vinculados y al alcance (`kdeconnect-cli -a --id-name-only`),
//!     solo al abrir la página Bandeja (sin sondeo).
//!   · `enviar(id, rutas)`: `kdeconnect-cli --share <ruta> -d <id>`, uno por archivo.
//!
//! Los avisos del celular llegan igual a la isla si se usa Enlace Móvil de Windows (son avisos
//! de Windows). Ni el nombre del celular ni los archivos van al registro.

use crate::registro;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::process::Command;
use std::sync::Mutex;

/// Largo máximo de un id de KDE Connect.
const LARGO_MAXIMO_ID: usize = 64;
/// Win32 · CREATE_NO_WINDOW: el programa corre sin ventana negra.
#[cfg(windows)]
const SIN_VENTANA: u32 = 0x0800_0000;

/// Los ids de la última lectura: solo a esos se envía.
static CONOCIDOS: Mutex<Vec<String>> = Mutex::new(Vec::new());

/// Dónde lo deja el instalador de KDE Connect (o en el PATH).
fn programa() -> Option<PathBuf> {
    let mut candidatos = Vec::new();
    for variable in ["ProgramFiles", "ProgramW6432", "LOCALAPPDATA"] {
        if let Some(base) = std::env::var_os(variable) {
            let base = PathBuf::from(base);
            candidatos.push(base.join("KDE Connect").join("bin").join("kdeconnect-cli.exe"));
            candidatos.push(base.join("Programs").join("KDE Connect").join("bin").join("kdeconnect-cli.exe"));
        }
    }
    if let Some(ruta) = std::env::var_os("PATH") {
        candidatos.extend(std::env::split_paths(&ruta).map(|carpeta| carpeta.join("kdeconnect-cli.exe")));
    }
    candidatos.into_iter().find(|ruta| ruta.is_file())
}

/// Corre kdeconnect-cli sin abrir una consola. Devuelve lo que escribió si terminó bien.
fn ejecutar(argumentos: &[&str]) -> Option<String> {
    let mut comando = Command::new(programa()?);
    comando.args(argumentos);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        comando.creation_flags(SIN_VENTANA);
    }
    let salida = comando.output().ok()?;
    salida.status.success().then(|| String::from_utf8_lossy(&salida.stdout).into_owned())
}

/// Un id de KDE Connect: letras, números y guiones bajos (nada que se pueda colar al comando).
fn es_id(texto: &str) -> bool {
    !texto.is_empty() && texto.len() <= LARGO_MAXIMO_ID && texto.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

/// Las líneas "id nombre" de `--id-name-only`.
fn leer_lista(texto: &str) -> Vec<(String, String)> {
    texto.lines().filter_map(|linea| {
        let (id, nombre) = linea.trim().split_once(' ')?;
        es_id(id).then(|| (id.to_string(), nombre.trim().to_string()))
    }).collect()
}

/// {instalado, celulares: [{id, nombre}]} (los vinculados y al alcance).
pub fn celulares() -> Value {
    if programa().is_none() {
        return json!({"instalado": false, "celulares": []});
    }
    let lista = ejecutar(&["-a", "--id-name-only"]).map(|texto| leer_lista(&texto)).unwrap_or_default();
    *CONOCIDOS.lock().unwrap_or_else(|v| v.into_inner()) = lista.iter().map(|(id, _)| id.clone()).collect();
    json!({
        "instalado": true,
        "celulares": lista.into_iter().map(|(id, nombre)| json!({"id": id, "nombre": nombre})).collect::<Vec<_>>(),
    })
}

/// Envía archivos al celular. Devuelve si KDE Connect aceptó todos.
pub fn enviar(id: &str, rutas: &[String]) -> bool {
    let conocido = CONOCIDOS.lock().unwrap_or_else(|v| v.into_inner()).iter().any(|otro| otro == id);
    if !conocido || !es_id(id) {
        registro::aviso("Celular: se pidió enviar a uno que no está en la lista.");
        return false;
    }
    let mut todos = true;
    for ruta in rutas.iter().filter(|ruta| std::path::Path::new(ruta).is_file()) {
        todos &= ejecutar(&["--share", ruta, "-d", id]).is_some();
    }
    registro::info(&format!("Celular: {} archivo(s) enviados{}.", rutas.len(), if todos { "" } else { " (alguno falló)" }));
    todos
}

#[cfg(test)]
mod pruebas {
    use super::{es_id, leer_lista};

    #[test]
    fn lista_de_kdeconnect() {
        let lista = leer_lista("a1b2_c3 Mi celular\n\nmal;id Otro\n");
        assert_eq!(lista, vec![("a1b2_c3".to_string(), "Mi celular".to_string())]);
    }

    #[test]
    fn ids_sin_nada_raro() {
        assert!(es_id("0123abcd_ef"));
        assert!(!es_id("x -d otro"));
        assert!(!es_id(""));
    }
}
