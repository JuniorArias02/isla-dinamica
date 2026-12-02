// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Responder un chat desde la isla (experimental) — lado de la isla.
//!
//!   ventana "Responder" ──responder()──▶ aquí ──TCP local──▶ puente ──native messaging──▶ complemento
//!                                                            (este mismo .exe,           del navegador
//!                                                             arrancado por el navegador)  └─ WhatsApp Web
//!
//! Cómo se encuentran, sin sondeos:
//!   1. La isla escucha en 127.0.0.1 (un puerto libre) y apunta el puerto y una clave al azar en
//!      `respuestas.json` (en su carpeta de datos, que solo ve este usuario).
//!   2. Enciende la señal "Local\IslaDinamica-Respuestas" (un evento de Windows).
//!   3. El puente lee el archivo, se conecta y manda la clave. Si la isla no estaba, espera la
//!      señal y entonces se conecta.
//!
//! Mientras hay un puente conectado, la interfaz recibe `respuestas-listas` = true y muestra el
//! botón ↩. Si se conecta otro (otro navegador), el último manda.
//!
//! Privacidad: ni el chat ni el texto se escriben en el registro.

pub mod marco;
pub mod puente;
mod sistema;

use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::net::{Ipv4Addr, Shutdown, TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{mpsc, Mutex, MutexGuard, OnceLock};
use std::thread;
use std::time::Duration;

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};

use crate::registro;

/// Evento para la interfaz: true si se puede responder (hay un complemento conectado).
pub const EVENTO: &str = "respuestas-listas";

/// Nombre del puente para el navegador (RESPUESTAS.NOMBRE_PUENTE del núcleo).
pub const NOMBRE_PUENTE: &str = "io.github.juniorarias02.isla_dinamica";

/// Cuánto se espera a que WhatsApp Web envíe (RESPUESTAS.TIEMPO_MAXIMO_MS del núcleo).
const TIEMPO_MAXIMO: Duration = Duration::from_millis(25_000);

/// Lo que tiene un puente para presentarse con la clave.
const ESPERA_CLAVE: Duration = Duration::from_secs(5);

/// Largo máximo del texto (RESPUESTAS.LARGO_MAXIMO del núcleo; la interfaz ya lo recorta).
const LARGO_MAXIMO: usize = 1000;

const SIN_PUENTE: &str = "La isla no está conectada al navegador. Abre WhatsApp Web en el navegador con el complemento de la isla.";

/// Dónde apunta la isla su puerto y su clave (lo lee el puente).
fn ruta_enlace() -> PathBuf {
    registro::carpeta().join("respuestas.json")
}

/// El archivo que le dice al navegador dónde está el puente.
fn ruta_manifiesto() -> PathBuf {
    registro::carpeta().join("puente-navegador.json")
}

struct Conexion {
    numero: u64,
    flujo: TcpStream,
}

struct Pendiente {
    conexion: u64,
    avisar: mpsc::Sender<Result<(), String>>,
}

static APP: OnceLock<AppHandle> = OnceLock::new();
static CONEXION: Mutex<Option<Conexion>> = Mutex::new(None);
static PENDIENTES: Mutex<BTreeMap<u64, Pendiente>> = Mutex::new(BTreeMap::new());
static CONTADOR: AtomicU64 = AtomicU64::new(1);

/// Un cerrojo envenenado (un hilo cayó con él tomado) se sigue usando: los datos son simples.
fn tomar<T>(cerrojo: &Mutex<T>) -> MutexGuard<'_, T> {
    cerrojo.lock().unwrap_or_else(|envenenado| envenenado.into_inner())
}

/// Arranca la espera del puente en su propio hilo.
pub fn iniciar(app: AppHandle) {
    let _ = APP.set(app);
    let resultado = thread::Builder::new().name("isla-respuestas".into()).spawn(|| {
        if let Err(error) = escuchar() {
            registro::error("respuestas: esperar al complemento del navegador", error);
        }
    });
    if let Err(error) = resultado {
        registro::error("respuestas: crear el hilo", error);
    }
}

/// ¿Hay un complemento conectado? (la interfaz lo pregunta al arrancar)
pub fn listas() -> bool {
    tomar(&CONEXION).is_some()
}

fn avisar_interfaz(listas: bool) {
    if let Some(app) = APP.get() {
        if let Err(error) = app.emit(EVENTO, listas) {
            registro::error("respuestas: avisar a la interfaz", error);
        }
    }
}

/// Clave al azar (las semillas de RandomState las pone el sistema).
fn clave_nueva() -> String {
    use std::collections::hash_map::RandomState;
    use std::hash::{BuildHasher, Hasher};
    (0..2)
        .map(|parte| {
            let mut mezcla = RandomState::new().build_hasher();
            mezcla.write_u64(parte);
            mezcla.write_u128(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0));
            format!("{:016x}", mezcla.finish())
        })
        .collect()
}

fn escuchar() -> io::Result<()> {
    let oyente = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
    let clave = clave_nueva();
    fs::create_dir_all(registro::carpeta())?;
    fs::write(ruta_enlace(), json!({"puerto": oyente.local_addr()?.port(), "clave": clave}).to_string())?;
    sistema::avisar_que_escucha();
    registro::info("Respuestas: esperando al complemento del navegador.");
    for entrante in oyente.incoming() {
        match entrante {
            Ok(flujo) => {
                let clave = clave.clone();
                let hilo = thread::Builder::new().name("isla-respuestas-puente".into()).spawn(move || atender(flujo, &clave));
                if let Err(error) = hilo {
                    registro::error("respuestas: crear el hilo del puente", error);
                }
            }
            Err(error) => registro::error("respuestas: aceptar al puente", error),
        }
    }
    Ok(())
}

/// Un puente se conectó: si trae la clave, pasa a ser el actual hasta que se cierre.
fn atender(mut flujo: TcpStream, clave: &str) {
    let _ = flujo.set_read_timeout(Some(ESPERA_CLAVE));
    let saludo = marco::leer(&mut flujo);
    if !matches!(&saludo, Ok(Some(mensaje)) if mensaje.get("clave").and_then(Value::as_str) == Some(clave)) {
        registro::aviso("Respuestas: una conexión sin la clave del puente; se cierra.");
        return;
    }
    let _ = flujo.set_read_timeout(None);
    let escritor = match flujo.try_clone() {
        Ok(escritor) => escritor,
        Err(error) => {
            registro::error("respuestas: preparar la conexión", error);
            return;
        }
    };
    let numero = CONTADOR.fetch_add(1, Ordering::Relaxed);
    let anterior = tomar(&CONEXION).replace(Conexion { numero, flujo: escritor });
    if let Some(anterior) = anterior {
        // El puente anterior (otro navegador) deja de usarse.
        let _ = anterior.flujo.shutdown(Shutdown::Both);
    }
    registro::info("Respuestas: complemento del navegador conectado.");
    avisar_interfaz(true);

    loop {
        match marco::leer(&mut flujo) {
            Ok(Some(mensaje)) => entregar(&mensaje),
            Ok(None) => break,
            Err(error) => {
                registro::aviso(&format!("Respuestas: se cortó la conexión con el puente ({error})."));
                break;
            }
        }
    }

    let era_la_actual = {
        let mut actual = tomar(&CONEXION);
        let es = actual.as_ref().map(|conexion| conexion.numero) == Some(numero);
        if es {
            *actual = None;
        }
        es
    };
    fallar_pendientes(numero);
    if era_la_actual {
        registro::info("Respuestas: el complemento del navegador se desconectó.");
        avisar_interfaz(false);
    }
}

/// Llegó el resultado de una respuesta: {id, ok: true} o {id, error: '...'}.
fn entregar(mensaje: &Value) {
    let Some(id) = mensaje.get("id").and_then(Value::as_u64) else {
        registro::aviso("Respuestas: el puente mandó un mensaje sin id; se ignora.");
        return;
    };
    let Some(pendiente) = tomar(&PENDIENTES).remove(&id) else { return };
    let resultado = if mensaje.get("ok").and_then(Value::as_bool) == Some(true) {
        Ok(())
    } else {
        Err(mensaje.get("error").and_then(Value::as_str).unwrap_or("WhatsApp Web no respondió.").to_string())
    };
    let _ = pendiente.avisar.send(resultado);
}

fn fallar_pendientes(conexion: u64) {
    let mut pendientes = tomar(&PENDIENTES);
    let ids: Vec<u64> = pendientes.iter().filter(|(_, p)| p.conexion == conexion).map(|(id, _)| *id).collect();
    for id in ids {
        if let Some(pendiente) = pendientes.remove(&id) {
            let _ = pendiente.avisar.send(Err("Se cerró la conexión con el navegador. Prueba otra vez.".into()));
        }
    }
}

/// Envía `texto` al chat `chat` y espera a que WhatsApp Web lo envíe. Bloquea (llamarla
/// fuera del hilo de la interfaz). El error es un mensaje para el usuario.
pub fn responder(chat: &str, texto: &str) -> Result<(), String> {
    let texto = texto.trim();
    if chat.trim().is_empty() || texto.is_empty() {
        return Err("Escribe algo para enviar.".into());
    }
    let texto: String = texto.chars().take(LARGO_MAXIMO).collect();
    let (avisar, esperar) = mpsc::channel();
    let id = CONTADOR.fetch_add(1, Ordering::Relaxed);
    {
        let mut actual = tomar(&CONEXION);
        let Some(conexion) = actual.as_mut() else { return Err(SIN_PUENTE.into()) };
        tomar(&PENDIENTES).insert(id, Pendiente { conexion: conexion.numero, avisar });
        let pedido = json!({"id": id, "tipo": "responder", "chat": chat, "texto": texto});
        if let Err(error) = marco::escribir(&mut conexion.flujo, &pedido) {
            tomar(&PENDIENTES).remove(&id);
            registro::error("respuestas: pasar la respuesta al puente", error);
            return Err(SIN_PUENTE.into());
        }
    }
    match esperar.recv_timeout(TIEMPO_MAXIMO) {
        Ok(resultado) => resultado,
        Err(_) => {
            tomar(&PENDIENTES).remove(&id);
            registro::aviso("Respuestas: WhatsApp Web no contestó a tiempo.");
            Err("WhatsApp Web tardó demasiado. Mira allí si el mensaje salió.".into())
        }
    }
}

/// Ruta de este .exe (va en el manifiesto del puente: el navegador lo arranca).
pub fn programa() -> Option<String> {
    std::env::current_exe().ok().map(|ruta| ruta.display().to_string())
}

/// Le dice a los navegadores dónde está el puente (manifiesto hecho con `manifiestoPuente`
/// del núcleo). Se repite en cada arranque: si la carpeta de la isla se movió, se corrige.
pub fn instalar(manifiesto: &Value) -> Result<(), String> {
    let ruta = ruta_manifiesto();
    fs::create_dir_all(registro::carpeta())
        .and_then(|_| fs::write(&ruta, serde_json::to_string_pretty(manifiesto).unwrap_or_default()))
        .map_err(|error| error.to_string())?;
    sistema::registrar_en_navegadores(&ruta).map_err(|error| error.to_string())?;
    registro::info("Respuestas: puente del navegador registrado.");
    Ok(())
}

/// Quita el puente de los navegadores (ajuste apagado).
pub fn quitar() {
    sistema::quitar_de_navegadores();
    if let Err(error) = fs::remove_file(ruta_manifiesto()) {
        if error.kind() != io::ErrorKind::NotFound {
            registro::error("respuestas: borrar el manifiesto", error);
        }
    }
    registro::info("Respuestas: puente del navegador quitado.");
}

/// Carpeta del complemento, junto al .exe (la trae el .zip).
pub fn carpeta_complemento() -> Option<PathBuf> {
    let carpeta = std::env::current_exe().ok()?.parent()?.join("Complemento WhatsApp");
    carpeta.is_dir().then_some(carpeta)
}
