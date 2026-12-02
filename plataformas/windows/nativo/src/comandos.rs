// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Comandos que la interfaz puede pedir (`invocar()` en interfaz/servicios/puente.js).

use serde_json::Value;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

use crate::registro;
use crate::servicios::{energia, musica, respuestas};
use crate::ventana::{self, Zona};

/// Etiqueta de la ventana de Ajustes (también en capabilities/default.json).
pub const ETIQUETA_AJUSTES: &str = "ajustes";

/// Etiqueta de la ventana "Nuevo evento" (también en capabilities/default.json).
pub const ETIQUETA_EVENTO: &str = "evento";

/// La interfaz terminó de cargar: se muestra la ventana (así nunca se ve vacía).
#[tauri::command]
pub fn interfaz_lista(app: AppHandle) {
    if let Some(isla) = app.get_webview_window(ventana::ETIQUETA) {
        ventana::colocar(&isla);
        // Si el usuario la dejó oculta, sigue oculta (se muestra desde la bandeja).
        if ventana::oculta_por_usuario() {
            registro::info("La isla arranca oculta (el usuario la ocultó).");
            return;
        }
        if let Err(error) = isla.show() {
            registro::error("comando: mostrar la isla", error);
        }
    }
}

/// "Ocultar la isla" del menú de la isla (para volver a verla: el icono de la bandeja).
#[tauri::command]
pub fn ocultar_isla(app: AppHandle) {
    ventana::establecer_oculta(&app, true);
}

#[tauri::command]
pub fn fijar_zona(zona: Zona) {
    ventana::fijar_zona(zona);
}

#[tauri::command]
pub fn registrar(nivel: String, texto: String) {
    registro::escribir(&format!("interfaz:{nivel}"), &texto);
}

/// "Ajustes" del menú de la isla o del botón "Elegir ciudad" del clima.
/// Asíncrono: crear una ventana desde un comando síncrono puede bloquear WebView2.
#[tauri::command]
pub async fn abrir_ajustes(app: AppHandle) {
    abrir_ventana_de_ajustes(&app);
}

/// Abre la ventana de Ajustes (ajustes.html), o la trae al frente si ya está abierta.
pub fn abrir_ventana_de_ajustes(app: &AppHandle) {
    if let Some(ajustes) = app.get_webview_window(ETIQUETA_AJUSTES) {
        let _ = ajustes.unminimize();
        if let Err(error) = ajustes.show().and_then(|_| ajustes.set_focus()) {
            registro::error("ajustes: traer al frente", error);
        }
        return;
    }
    let resultado = WebviewWindowBuilder::new(app, ETIQUETA_AJUSTES, WebviewUrl::App("ajustes.html".into()))
        .title("Ajustes · Isla Dinámica")
        .inner_size(520.0, 720.0)
        .min_inner_size(380.0, 420.0)
        .center()
        .focused(true)
        .build();
    if let Err(error) = resultado {
        registro::error("ajustes: abrir la ventana", error);
    }
}

/// ¿Es una fecha "2026-11-30"? (lo único que se deja pasar a la dirección y al script).
fn es_fecha(texto: &str) -> bool {
    texto.len() == 10
        && texto.char_indices().all(|(i, c)| if i == 4 || i == 7 { c == '-' } else { c.is_ascii_digit() })
}

/// Tocar un día (o "+") en el calendario de la isla: abre "Nuevo evento" con ese día.
/// Si ya estaba abierta, la trae al frente y le cambia el día.
#[tauri::command]
pub async fn abrir_evento(app: AppHandle, dia: String) {
    if !es_fecha(&dia) {
        registro::aviso("evento: fecha no válida; se ignora");
        return;
    }
    if let Some(evento) = app.get_webview_window(ETIQUETA_EVENTO) {
        let _ = evento.unminimize();
        let _ = evento.eval(format!("window.islaElegirDia?.('{dia}')"));
        if let Err(error) = evento.show().and_then(|_| evento.set_focus()) {
            registro::error("evento: traer al frente", error);
        }
        return;
    }
    let resultado = WebviewWindowBuilder::new(
        &app,
        ETIQUETA_EVENTO,
        WebviewUrl::App(format!("evento.html?dia={dia}").into()),
    )
    .title("Nuevo evento · Isla Dinámica")
    // Oscura como la isla (también la barra de título).
    .theme(Some(tauri::Theme::Dark))
    .inner_size(460.0, 720.0)
    .min_inner_size(380.0, 480.0)
    .center()
    .focused(true)
    .build();
    if let Err(error) = resultado {
        registro::error("evento: abrir la ventana", error);
    }
}

/// "Guardar" o "Cancelar" en la ventana "Nuevo evento".
#[tauri::command]
pub fn cerrar_evento(app: AppHandle) {
    if let Some(evento) = app.get_webview_window(ETIQUETA_EVENTO) {
        if let Err(error) = evento.close() {
            registro::error("evento: cerrar la ventana", error);
        }
    }
}

#[tauri::command]
pub fn abrir_registro() {
    abrir_archivo_de_registro();
}

/// Abre el registro con el Bloc de notas (el probador lo puede copiar y enviar).
pub fn abrir_archivo_de_registro() {
    let ruta = registro::ruta();
    if !ruta.exists() {
        registro::info("Registro abierto por el usuario.");
    }
    if let Err(error) = std::process::Command::new("notepad.exe").arg(&ruta).spawn() {
        registro::error("comando: abrir el registro", error);
    }
}

#[tauri::command]
pub fn salir(app: AppHandle) {
    registro::info("Isla Dinámica cerrada por el usuario.");
    app.exit(0);
}

/// "Avisos solo en la isla": la interfaz lo dice al arrancar y cada vez que cambia.
#[tauri::command]
pub fn notificaciones_solo_isla(activo: bool) {
    crate::servicios::notificaciones::emergentes::establecer(activo);
}

#[tauri::command]
pub fn musica_estado() -> Value {
    musica::ultima()
}

#[tauri::command]
pub async fn musica_accion(accion: String) {
    // En un hilo aparte: las llamadas a Windows esperan su respuesta.
    let _ = tauri::async_runtime::spawn_blocking(move || musica::accion(&accion)).await;
}

#[tauri::command(rename_all = "camelCase")]
pub async fn musica_posicion(posicion_ms: i64) {
    let _ = tauri::async_runtime::spawn_blocking(move || musica::ir_a_posicion(posicion_ms)).await;
}

#[tauri::command]
pub async fn musica_mostrar() {
    let _ = tauri::async_runtime::spawn_blocking(musica::mostrar_reproductor).await;
}

#[tauri::command]
pub fn energia_estado() -> Value {
    energia::estado()
}

/// Tocar una notificación: abre la app que la mandó (o su web, si vino del navegador).
///   1. Una ventana cuyo título tenga el nombre de la app (WhatsApp, Telegram...).
///   2. Si vino de una web (WhatsApp Web): esa web en el navegador.
///   3. La app por su identificador de Windows.
#[tauri::command(rename_all = "camelCase")]
pub async fn notificacion_abrir(id_app: String, nombre: String, origen: Option<String>) {
    let _ = tauri::async_runtime::spawn_blocking(move || {
        #[cfg(windows)]
        {
            use crate::servicios::comun;
            if comun::traer_ventana_por_titulo(&nombre) {
                return;
            }
            if let Some(web) = origen.filter(|o| o.contains('.') && !o.contains(char::is_whitespace)) {
                comun::abrir_con_windows(&format!("https://{web}"));
                return;
            }
            if !id_app.is_empty() {
                comun::abrir_con_windows(&format!("shell:AppsFolder\\{id_app}"));
                return;
            }
            registro::aviso(&format!("notificación: no se sabe cómo abrir «{nombre}»"));
        }
        #[cfg(not(windows))]
        let _ = (id_app, nombre, origen);
    })
    .await;
}

// ───────────────────────── Responder desde la isla (experimental) ─────────────────────────

/// Etiqueta de la ventana "Responder" (también en capabilities/default.json).
pub const ETIQUETA_RESPUESTA: &str = "respuesta";

/// El chat que se va a responder (lo pide la ventana al abrirse con `respuesta_datos`).
/// Solo en memoria: trae nombres y mensajes.
static DATOS_RESPUESTA: std::sync::Mutex<Value> = std::sync::Mutex::new(Value::Null);

/// Botón ↩ de la isla: abre la ventana "Responder" con ese chat (o la trae al frente y le
/// cambia el chat). En la isla no se puede escribir: su ventana no toma el teclado.
#[tauri::command]
pub async fn abrir_respuesta(app: AppHandle, datos: Value) {
    *DATOS_RESPUESTA.lock().unwrap_or_else(|envenenado| envenenado.into_inner()) = datos;
    if let Some(ventana) = app.get_webview_window(ETIQUETA_RESPUESTA) {
        let _ = ventana.unminimize();
        let _ = ventana.eval("window.islaCargarRespuesta?.()");
        if let Err(error) = ventana.show().and_then(|_| ventana.set_focus()) {
            registro::error("responder: traer al frente", error);
        }
        return;
    }
    let resultado = WebviewWindowBuilder::new(&app, ETIQUETA_RESPUESTA, WebviewUrl::App("respuesta.html".into()))
        .title("Responder · Isla Dinámica")
        .theme(Some(tauri::Theme::Dark))
        .inner_size(440.0, 520.0)
        .min_inner_size(360.0, 380.0)
        .center()
        .always_on_top(true)
        .focused(true)
        .build();
    if let Err(error) = resultado {
        registro::error("responder: abrir la ventana", error);
    }
}

#[tauri::command]
pub fn respuesta_datos() -> Value {
    DATOS_RESPUESTA.lock().unwrap_or_else(|envenenado| envenenado.into_inner()).clone()
}

/// "Enviar" en la ventana "Responder": {ok: true} o {error: 'mensaje para el usuario'}.
#[tauri::command]
pub async fn responder(chat: String, texto: String) -> Value {
    let resultado = tauri::async_runtime::spawn_blocking(move || respuestas::responder(&chat, &texto)).await;
    match resultado {
        Ok(Ok(())) => serde_json::json!({"ok": true}),
        Ok(Err(mensaje)) => serde_json::json!({"error": mensaje}),
        Err(error) => {
            registro::error("responder: hilo", error);
            serde_json::json!({"error": "No se pudo enviar. Prueba otra vez."})
        }
    }
}

#[tauri::command]
pub fn cerrar_respuesta(app: AppHandle) {
    if let Some(ventana) = app.get_webview_window(ETIQUETA_RESPUESTA) {
        if let Err(error) = ventana.close() {
            registro::error("responder: cerrar la ventana", error);
        }
    }
}

#[tauri::command]
pub fn respuestas_listas() -> bool {
    respuestas::listas()
}

#[tauri::command]
pub fn respuestas_programa() -> Option<String> {
    respuestas::programa()
}

/// Ajuste "Responder WhatsApp desde la isla": registra el puente en los navegadores o lo quita.
#[tauri::command]
pub fn respuestas_activar(activo: bool, manifiesto: Option<Value>) -> bool {
    if !activo {
        respuestas::quitar();
        return true;
    }
    let Some(manifiesto) = manifiesto else { return false };
    match respuestas::instalar(&manifiesto) {
        Ok(()) => true,
        Err(error) => {
            registro::error("respuestas: registrar el puente", error);
            false
        }
    }
}

/// "Abrir la carpeta del complemento" en Ajustes (para cargarlo en el navegador).
#[tauri::command]
pub fn respuestas_abrir_complemento() -> bool {
    let Some(carpeta) = respuestas::carpeta_complemento() else {
        registro::aviso("respuestas: no está la carpeta del complemento junto al .exe");
        return false;
    };
    match std::process::Command::new("explorer.exe").arg(&carpeta).spawn() {
        Ok(_) => true,
        Err(error) => {
            registro::error("respuestas: abrir la carpeta del complemento", error);
            false
        }
    }
}
