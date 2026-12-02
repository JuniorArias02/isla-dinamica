// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Preferencias de la parte nativa que se recuerdan entre arranques
//! (`%LOCALAPPDATA%\isla-dinamica\preferencias.json`). Las opciones de la interfaz
//! (estilo, avisos...) viven en `interfaz/logica/ajustes.js`.

use serde::{Deserialize, Serialize};
use std::fs;

use crate::registro;

#[derive(Debug, Default, Deserialize, Serialize)]
pub struct Preferencias {
    /// El usuario ocultó la isla (desde la bandeja o el menú de la isla).
    #[serde(default)]
    pub oculta: bool,
}

fn ruta() -> std::path::PathBuf {
    registro::carpeta().join("preferencias.json")
}

/// Lee las preferencias; si no hay archivo o está dañado, las de por defecto.
pub fn cargar() -> Preferencias {
    let Ok(texto) = fs::read_to_string(ruta()) else { return Preferencias::default() };
    serde_json::from_str(&texto).unwrap_or_else(|error| {
        registro::aviso(&format!("preferencias: archivo dañado ({error}); se usan las de por defecto"));
        Preferencias::default()
    })
}

pub fn guardar(preferencias: &Preferencias) {
    let resultado = fs::create_dir_all(registro::carpeta())
        .and_then(|_| fs::write(ruta(), serde_json::to_string_pretty(preferencias).unwrap_or_default()));
    if let Err(error) = resultado {
        registro::error("preferencias: guardar", error);
    }
}
