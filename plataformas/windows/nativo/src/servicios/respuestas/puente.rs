// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! El puente del navegador — este mismo .exe, cuando lo arranca el navegador (native messaging).
//!
//! El navegador lo arranca con el origen del complemento como argumento
//! ("chrome-extension://…/") y le habla por la entrada y la salida estándar. El puente solo
//! pasa mensajes, sin mirarlos:
//!
//!   navegador ──entrada estándar──▶ puente ──TCP local──▶ isla
//!   navegador ◀──salida estándar─── puente ◀──────────── isla
//!
//! Se conecta a la isla con el puerto y la clave de `respuestas.json`. Si la isla no está
//! abierta (o se cierra), espera la señal con la que avisa al volver (ver mod.rs). Termina
//! cuando el navegador cierra la conexión.
//!
//! Nunca escribe nada propio en la salida estándar: es del navegador.

use std::fs;
use std::io;
use std::net::{Ipv4Addr, SocketAddr, TcpStream};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use serde_json::{json, Value};

use super::{marco, ruta_enlace, sistema::Senal, tomar};
use crate::registro;

/// Una conexión que la isla corta enseguida (p. ej. una clave vieja) no se reintenta al
/// momento: se espera esto antes, para no girar en vacío.
const CONEXION_FALLIDA: Duration = Duration::from_secs(2);

const ESPERA_CONECTAR: Duration = Duration::from_secs(2);

/// ¿Lo arrancó el navegador? (main.rs lo mira antes de crear ninguna ventana)
pub fn es_modo_puente() -> bool {
    std::env::args().skip(1).any(|argumento| argumento.starts_with("chrome-extension://"))
}

pub fn ejecutar() {
    registro::info("Puente del navegador: arrancado.");
    let hacia_la_isla: Arc<Mutex<Option<TcpStream>>> = Arc::default();

    // Navegador → isla (su propio hilo: lee la entrada estándar).
    let destino = Arc::clone(&hacia_la_isla);
    let hilo = thread::Builder::new().name("puente-navegador".into()).spawn(move || {
        let mut entrada = io::stdin().lock();
        loop {
            match marco::leer(&mut entrada) {
                Ok(Some(mensaje)) => {
                    if let Some(flujo) = tomar(&destino).as_mut() {
                        if let Err(error) = marco::escribir(flujo, &mensaje) {
                            registro::error("puente: pasar el resultado a la isla", error);
                        }
                    }
                }
                Ok(None) => {
                    registro::info("Puente del navegador: el navegador cerró la conexión.");
                    std::process::exit(0);
                }
                Err(error) => {
                    registro::error("puente: leer del navegador", error);
                    std::process::exit(1);
                }
            }
        }
    });
    if let Err(error) = hilo {
        registro::error("puente: crear el hilo del navegador", error);
        return;
    }

    // Isla → navegador.
    let Some(senal) = Senal::abrir() else { return };
    loop {
        // Si no conecta, la señal pudo quedar encendida de una isla que ya no está: se apaga y
        // se prueba una vez más (por si la isla abrió justo ahora) antes de esperarla.
        let flujo = conectar().or_else(|| {
            senal.apagar();
            conectar()
        });
        let Some(mut flujo) = flujo else {
            if !senal.esperar() {
                registro::aviso("Puente del navegador: no se pudo esperar a la isla; se cierra.");
                return;
            }
            continue;
        };
        match flujo.try_clone() {
            Ok(copia) => *tomar(&hacia_la_isla) = Some(copia),
            Err(error) => {
                registro::error("puente: preparar la conexión con la isla", error);
                thread::sleep(CONEXION_FALLIDA);
                continue;
            }
        }
        registro::info("Puente del navegador: conectado a la isla.");
        let inicio = Instant::now();
        pasar_al_navegador(&mut flujo);
        *tomar(&hacia_la_isla) = None;
        registro::info("Puente del navegador: la isla cerró la conexión; espera a que vuelva.");
        if inicio.elapsed() < CONEXION_FALLIDA {
            thread::sleep(CONEXION_FALLIDA);
        }
    }
}

/// Pasa al navegador lo que mande la isla, hasta que la isla cierre.
fn pasar_al_navegador(flujo: &mut TcpStream) {
    let mut salida = io::stdout().lock();
    loop {
        match marco::leer(flujo) {
            Ok(Some(mensaje)) => {
                if let Err(error) = marco::escribir(&mut salida, &mensaje) {
                    registro::error("puente: escribir al navegador", error);
                    std::process::exit(1);
                }
            }
            Ok(None) => return,
            Err(error) => {
                registro::aviso(&format!("Puente del navegador: se cortó la conexión con la isla ({error})."));
                return;
            }
        }
    }
}

/// Se conecta a la isla abierta (si hay una) y se presenta con la clave.
fn conectar() -> Option<TcpStream> {
    let enlace: Value = serde_json::from_str(&fs::read_to_string(ruta_enlace()).ok()?).ok()?;
    let puerto = u16::try_from(enlace.get("puerto")?.as_u64()?).ok()?;
    let clave = enlace.get("clave")?.as_str()?;
    let direccion = SocketAddr::from((Ipv4Addr::LOCALHOST, puerto));
    let mut flujo = TcpStream::connect_timeout(&direccion, ESPERA_CONECTAR).ok()?;
    marco::escribir(&mut flujo, &json!({"clave": clave})).ok()?;
    Some(flujo)
}
