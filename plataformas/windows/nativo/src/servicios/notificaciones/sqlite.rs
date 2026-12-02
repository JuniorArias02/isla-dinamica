// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Acceso mínimo a SQLite con la copia que trae Windows (`winsqlite3.dll`, desde Windows 10):
//! sin descargar ni compilar SQLite. Solo lectura, solo lo que usa `base_de_datos`.

#![cfg(windows)]

use std::ffi::{c_char, c_int, c_void, CStr, CString};

const SQLITE_OK: c_int = 0;
const SQLITE_ROW: c_int = 100;
const SQLITE_DONE: c_int = 101;
const SQLITE_OPEN_READONLY: c_int = 0x0000_0001;
const SQLITE_OPEN_URI: c_int = 0x0000_0040;
/// Si Windows está escribiendo justo en ese momento, se espera hasta esto.
const ESPERA_SI_OCUPADA_MS: c_int = 1000;

#[link(name = "winsqlite3")]
extern "system" {
    fn sqlite3_open_v2(nombre: *const c_char, base: *mut *mut c_void, banderas: c_int, vfs: *const c_char) -> c_int;
    fn sqlite3_close(base: *mut c_void) -> c_int;
    fn sqlite3_busy_timeout(base: *mut c_void, ms: c_int) -> c_int;
    fn sqlite3_errmsg(base: *mut c_void) -> *const c_char;
    fn sqlite3_prepare_v2(base: *mut c_void, sql: *const c_char, largo: c_int, orden: *mut *mut c_void, resto: *mut *const c_char) -> c_int;
    fn sqlite3_bind_int64(orden: *mut c_void, indice: c_int, valor: i64) -> c_int;
    fn sqlite3_step(orden: *mut c_void) -> c_int;
    fn sqlite3_column_int64(orden: *mut c_void, columna: c_int) -> i64;
    fn sqlite3_column_text(orden: *mut c_void, columna: c_int) -> *const u8;
    fn sqlite3_column_blob(orden: *mut c_void, columna: c_int) -> *const c_void;
    fn sqlite3_column_bytes(orden: *mut c_void, columna: c_int) -> c_int;
    fn sqlite3_finalize(orden: *mut c_void) -> c_int;
}

/// Un valor de una columna.
#[derive(Debug)]
pub enum Valor {
    Entero(i64),
    Texto(String),
    Bytes(Vec<u8>),
}

impl Valor {
    pub fn entero(&self) -> i64 {
        match self {
            Valor::Entero(n) => *n,
            Valor::Texto(t) => t.parse().unwrap_or(0),
            Valor::Bytes(_) => 0,
        }
    }

    pub fn texto(&self) -> String {
        match self {
            Valor::Entero(n) => n.to_string(),
            Valor::Texto(t) => t.clone(),
            Valor::Bytes(b) => String::from_utf8_lossy(b).into_owned(),
        }
    }
}

/// Qué se lee de cada columna.
#[derive(Clone, Copy)]
pub enum Tipo {
    Entero,
    Texto,
    Bytes,
}

pub struct Base {
    manejador: *mut c_void,
}

// El manejador solo se usa desde el hilo que lo abrió.
unsafe impl Send for Base {}

impl Base {
    /// Abre en solo lectura (no bloquea a Windows, que sigue escribiendo).
    pub fn abrir_solo_lectura(ruta: &std::path::Path) -> Result<Base, String> {
        let uri = format!("file:{}?mode=ro", ruta.display().to_string().replace('\\', "/"));
        let nombre = CString::new(uri).map_err(|e| e.to_string())?;
        let mut manejador = std::ptr::null_mut();
        let codigo = unsafe { sqlite3_open_v2(nombre.as_ptr(), &mut manejador, SQLITE_OPEN_READONLY | SQLITE_OPEN_URI, std::ptr::null()) };
        let base = Base { manejador };
        if codigo != SQLITE_OK {
            return Err(format!("no se pudo abrir ({codigo}): {}", base.ultimo_error()));
        }
        unsafe { sqlite3_busy_timeout(manejador, ESPERA_SI_OCUPADA_MS) };
        Ok(base)
    }

    fn ultimo_error(&self) -> String {
        if self.manejador.is_null() {
            return "sin conexión".into();
        }
        unsafe { CStr::from_ptr(sqlite3_errmsg(self.manejador)) }.to_string_lossy().into_owned()
    }

    /// Ejecuta una consulta con parámetros enteros y devuelve las filas.
    pub fn consultar(&self, sql: &str, parametros: &[i64], tipos: &[Tipo]) -> Result<Vec<Vec<Valor>>, String> {
        let texto = CString::new(sql).map_err(|e| e.to_string())?;
        let mut orden = std::ptr::null_mut();
        let codigo = unsafe { sqlite3_prepare_v2(self.manejador, texto.as_ptr(), -1, &mut orden, std::ptr::null_mut()) };
        if codigo != SQLITE_OK {
            return Err(format!("consulta inválida ({codigo}): {}", self.ultimo_error()));
        }
        let mut filas = Vec::new();
        let resultado = (|| {
            for (indice, valor) in parametros.iter().enumerate() {
                unsafe { sqlite3_bind_int64(orden, indice as c_int + 1, *valor) };
            }
            loop {
                match unsafe { sqlite3_step(orden) } {
                    SQLITE_ROW => {
                        let fila = tipos
                            .iter()
                            .enumerate()
                            .map(|(columna, tipo)| unsafe { leer_columna(orden, columna as c_int, *tipo) })
                            .collect();
                        filas.push(fila);
                    }
                    SQLITE_DONE => return Ok(()),
                    otro => return Err(format!("error al leer ({otro}): {}", self.ultimo_error())),
                }
            }
        })();
        unsafe { sqlite3_finalize(orden) };
        resultado.map(|()| filas)
    }
}

unsafe fn leer_columna(orden: *mut c_void, columna: c_int, tipo: Tipo) -> Valor {
    unsafe {
        match tipo {
            Tipo::Entero => Valor::Entero(sqlite3_column_int64(orden, columna)),
            Tipo::Texto => {
                let puntero = sqlite3_column_text(orden, columna);
                let largo = sqlite3_column_bytes(orden, columna) as usize;
                if puntero.is_null() {
                    Valor::Texto(String::new())
                } else {
                    Valor::Texto(String::from_utf8_lossy(std::slice::from_raw_parts(puntero, largo)).into_owned())
                }
            }
            Tipo::Bytes => {
                let puntero = sqlite3_column_blob(orden, columna) as *const u8;
                let largo = sqlite3_column_bytes(orden, columna) as usize;
                if puntero.is_null() || largo == 0 {
                    Valor::Bytes(Vec::new())
                } else {
                    Valor::Bytes(std::slice::from_raw_parts(puntero, largo).to_vec())
                }
            }
        }
    }
}

impl Drop for Base {
    fn drop(&mut self) {
        if !self.manejador.is_null() {
            unsafe { sqlite3_close(self.manejador) };
        }
    }
}
