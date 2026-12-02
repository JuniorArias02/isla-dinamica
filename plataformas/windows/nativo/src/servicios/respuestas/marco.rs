// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Formato de los mensajes del puente: largo (4 bytes, little-endian) + JSON en UTF-8.
//!
//! Es el de native messaging del navegador (el mismo que `empaquetarMensaje` y
//! `LectorMensajes` de nucleo/dominio/respuestas.js). La isla y el puente lo usan también
//! entre ellos, así el puente solo pasa mensajes de un lado a otro.

use std::io::{self, Read, Write};

use serde_json::Value;

/// Igual que RESPUESTAS.BYTES_MAXIMOS_MENSAJE del núcleo (también es el límite del navegador).
const BYTES_MAXIMOS: usize = 1024 * 1024;

fn dato_invalido(detalle: impl Into<Box<dyn std::error::Error + Send + Sync>>) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, detalle)
}

/// Lee un mensaje. `Ok(None)`: el otro lado cerró la conexión.
pub fn leer(origen: &mut impl Read) -> io::Result<Option<Value>> {
    let mut largo = [0u8; 4];
    match origen.read_exact(&mut largo) {
        Ok(()) => {}
        Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => return Ok(None),
        Err(error) => return Err(error),
    }
    let largo = u32::from_le_bytes(largo) as usize;
    if largo > BYTES_MAXIMOS {
        return Err(dato_invalido(format!("mensaje de {largo} bytes, demasiado grande")));
    }
    let mut cuerpo = vec![0u8; largo];
    origen.read_exact(&mut cuerpo)?;
    serde_json::from_slice(&cuerpo).map(Some).map_err(dato_invalido)
}

/// Escribe un mensaje entero de una vez.
pub fn escribir(destino: &mut impl Write, mensaje: &Value) -> io::Result<()> {
    let cuerpo = serde_json::to_vec(mensaje).map_err(dato_invalido)?;
    if cuerpo.len() > BYTES_MAXIMOS {
        return Err(dato_invalido("mensaje demasiado grande"));
    }
    let mut todo = Vec::with_capacity(4 + cuerpo.len());
    todo.extend_from_slice(&(cuerpo.len() as u32).to_le_bytes());
    todo.extend_from_slice(&cuerpo);
    destino.write_all(&todo)?;
    destino.flush()
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use serde_json::json;

    #[test]
    fn ida_y_vuelta() {
        let mut bytes = Vec::new();
        escribir(&mut bytes, &json!({"id": 1, "texto": "hola ñ"})).unwrap();
        escribir(&mut bytes, &json!({"ok": true})).unwrap();
        let mut lector = bytes.as_slice();
        assert_eq!(leer(&mut lector).unwrap(), Some(json!({"id": 1, "texto": "hola ñ"})));
        assert_eq!(leer(&mut lector).unwrap(), Some(json!({"ok": true})));
        assert_eq!(leer(&mut lector).unwrap(), None);
    }

    #[test]
    fn rechaza_lo_enorme() {
        let bytes = (BYTES_MAXIMOS as u32 + 1).to_le_bytes();
        assert!(leer(&mut bytes.as_slice()).is_err());
    }
}
