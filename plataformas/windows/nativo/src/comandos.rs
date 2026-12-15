// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Comandos que la interfaz puede pedir (`invocar()` en interfaz/servicios/puente.js).

use serde_json::Value;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

use crate::registro;
use crate::servicios::{apps, atajo, audifonos, bandeja_archivos, brillo, comun, controles, energia, musica, pantallas, portapapeles, red, respuestas, sistema, telefono, usb, volumen, volumen_apps, guardar_copiado};
use crate::ventana::{self, Zona};

/// Etiqueta de la ventana de Ajustes (también en capabilities/default.json).
pub const ETIQUETA_AJUSTES: &str = "ajustes";

/// Etiqueta de la ventana "Nuevo evento" (también en capabilities/default.json).
pub const ETIQUETA_EVENTO: &str = "evento";

/// La interfaz terminó de cargar: se muestra la ventana (así nunca se ve vacía).
#[tauri::command]
pub fn interfaz_lista(app: AppHandle) {
    crate::servicios::receptor_archivos::instalar(&app);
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

/// Notas rápidas: la isla toma el teclado para escribir (su ventana no lo toma sola al abrirse).
#[tauri::command]
pub fn isla_tomar_teclado(app: AppHandle) {
    if let Some(isla) = app.get_webview_window(ventana::ETIQUETA) {
        if let Err(error) = isla.set_focus() {
            registro::error("ventana: tomar el teclado", error);
        }
    }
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

/// Muestra otro reproductor en la isla (su id de la lista `fuentes`).
#[tauri::command]
pub async fn musica_elegir_fuente(id: String) {
    let _ = tauri::async_runtime::spawn_blocking(move || musica::elegir_fuente(id)).await;
}

#[tauri::command]
pub fn energia_estado() -> Value {
    energia::estado()
}

/// Pone el atajo que abre y cierra la isla. `modificadores`: suma de MOD_ALT (1), MOD_CONTROL
/// (2), MOD_SHIFT (4) y MOD_WIN (8); `tecla`: código de tecla virtual de Windows. Sin tecla,
/// se quita el atajo. Devuelve si Windows lo aceptó (otra app puede estar usándolo).
#[tauri::command]
pub async fn atajo_establecer(modificadores: Option<u32>, tecla: Option<u32>, cual: Option<String>) -> bool {
    let combinacion = tecla.map(|tecla| (modificadores.unwrap_or(0), tecla));
    let cual = cual.unwrap_or_else(|| "abrir".into());
    tauri::async_runtime::spawn_blocking(move || atajo::establecer(&cual, combinacion)).await.unwrap_or(false)
}

/// Centro de control: Wi-Fi, Bluetooth, brillo y volumen de ahora.
#[tauri::command]
pub async fn controles_estado() -> Value {
    tauri::async_runtime::spawn_blocking(|| {
        let mut estado = controles::estado();
        if let Some(objeto) = estado.as_object_mut() {
            objeto.insert("volumen".into(), volumen::estado());
        }
        estado
    }).await.unwrap_or(Value::Null)
}

/// Una acción del centro de control. `accion`: alternar-wifi, alternar-bluetooth, volumen,
/// silenciar, brillo, bloquear, suspender, apagar, abrir (con `destino`: configuracion, wifi,
/// bluetooth). `valor`: el nivel (0–1) del volumen o del brillo; con el brillo, `destino` es
/// el id de la pantalla (de `controles_estado`).
#[tauri::command]
pub async fn controles_accion(accion: String, valor: Option<f64>, destino: Option<String>) {
    let _ = tauri::async_runtime::spawn_blocking(move || match accion.as_str() {
        "alternar-wifi" => controles::alternar_radio("wifi"),
        "alternar-bluetooth" => controles::alternar_radio("bluetooth"),
        "volumen" => volumen::establecer(valor.unwrap_or(0.0) as f32),
        "silenciar" => volumen::alternar_silencio(),
        "brillo" => brillo::establecer(destino.as_deref(), valor.unwrap_or(1.0)),
        "bloquear" => controles::bloquear(),
        "suspender" => controles::suspender(),
        "apagar" => controles::apagar(),
        "abrir" => {
            let direccion = match destino.as_deref() {
                Some("wifi") => "ms-settings:network-wifi",
                Some("bluetooth") => "ms-settings:bluetooth",
                // El mezclador de volumen de Windows.
                Some("sonido") => "ms-settings:apps-volume",
                _ => "ms-settings:",
            };
            comun::abrir_con_windows(direccion);
        }
        otra => registro::aviso(&format!("controles: acción desconocida ({otra})")),
    }).await;
}

/// Empieza (o deja) de vigilar la lista de redes Wi-Fi o de dispositivos Bluetooth.
#[tauri::command]
pub async fn controles_vigilar(app: AppHandle, lista: String, activa: bool) {
    let _ = tauri::async_runtime::spawn_blocking(move || match (lista.as_str(), activa) {
        ("redes", true) => controles::vigilar_redes(app),
        ("redes", false) => controles::dejar_de_vigilar_redes(),
        ("dispositivos", true) => controles::vigilar_dispositivos(app),
        ("apps", true) => volumen_apps::vigilar(app),
        ("apps", false) => volumen_apps::dejar_de_vigilar(),
        _ => controles::dejar_de_vigilar_dispositivos(),
    }).await;
}

/// El volumen de una app de la lista "Sonido" (0–1; en 0 se silencia).
#[tauri::command]
pub async fn volumen_app_establecer(id: u32, nivel: f32) {
    let _ = tauri::async_runtime::spawn_blocking(move || volumen_apps::establecer(id, nivel)).await;
}

/// Silencia una app de la lista "Sonido" o le quita el silencio.
#[tauri::command]
pub async fn volumen_app_silenciar(id: u32) {
    let _ = tauri::async_runtime::spawn_blocking(move || volumen_apps::alternar_silencio(id)).await;
}

/// Conecta a una red (guardada: directo; nueva: Windows pide la contraseña).
#[tauri::command]
pub async fn controles_conectar_red(nombre: String) {
    let _ = tauri::async_runtime::spawn_blocking(move || controles::conectar_red(&nombre)).await;
}

/// Los audífonos Bluetooth conectados ahora (los cambios llegan con el evento `audifonos`).
#[tauri::command]
pub fn audifonos_conectados() -> Value {
    audifonos::conectados()
}

/// Una lectura de la página Sistema (contadores en crudo; ver servicios/sistema.rs).
#[tauri::command]
pub async fn sistema_leer() -> Value {
    tauri::async_runtime::spawn_blocking(sistema::leer).await.unwrap_or(Value::Null)
}

/// Lo copiado, para el historial del portapapeles (solo si el usuario lo encendió; ver
/// servicios/portapapeles.rs).
#[tauri::command]
pub async fn portapapeles_leer() -> Value {
    tauri::async_runtime::spawn_blocking(portapapeles::leer).await.unwrap_or(Value::Null)
}

/// Bandeja de archivos: nombre, si es carpeta y miniatura de lo que se soltó en la isla.
#[tauri::command]
pub async fn bandeja_archivos_describir(rutas: Vec<String>) -> Value {
    tauri::async_runtime::spawn_blocking(move || bandeja_archivos::describir(&rutas)).await.unwrap_or(Value::Null)
}

/// Bandeja de archivos: abre la carpeta de un archivo, con él seleccionado.
#[tauri::command]
pub fn bandeja_archivos_mostrar(ruta: String) -> bool {
    bandeja_archivos::mostrar_en_carpeta(&ruta)
}

/// Bandeja de archivos: saca archivos arrastrándolos hasta otra app (el botón del ratón sigue
/// apretado). Corre en el hilo de la ventana, que es el de OLE; responde al soltar.
#[tauri::command]
pub async fn bandeja_archivos_sacar(app: AppHandle, rutas: Vec<String>) -> bool {
    let (enviar, recibir) = std::sync::mpsc::channel();
    let aplicacion = app.clone();
    let programado = app.run_on_main_thread(move || {
        let recibido = aplicacion.get_webview_window(ventana::ETIQUETA)
            .map(|isla| bandeja_archivos::sacar(&isla, &rutas))
            .unwrap_or(false);
        let _ = enviar.send(recibido);
    });
    if let Err(error) = programado {
        registro::error("bandeja: sacar archivos", error);
        return false;
    }
    tauri::async_runtime::spawn_blocking(move || recibir.recv().unwrap_or(false)).await.unwrap_or(false)
}

/// Guardar lo copiado en la bandeja: los archivos copiados en el Explorador (solo al pulsar
/// su atajo). Null si no hay.
#[tauri::command]
pub async fn portapapeles_archivos() -> Option<Vec<String>> {
    tauri::async_runtime::spawn_blocking(portapapeles::archivos_copiados).await.unwrap_or(None)
}

/// Guardar lo copiado en la bandeja: escribe el texto o la imagen (bmp en base64) copiados en
/// un archivo de la isla. Devuelve su ruta.
#[tauri::command]
pub async fn bandeja_escribir_copiado(nombre: String, texto: Option<String>, bmp: Option<String>) -> Option<String> {
    use base64::Engine;
    tauri::async_runtime::spawn_blocking(move || {
        let datos = match (texto, bmp) {
            (Some(texto), _) => texto.into_bytes(),
            (None, Some(bmp)) => base64::engine::general_purpose::STANDARD.decode(bmp).ok()?,
            (None, None) => return None,
        };
        guardar_copiado::escribir(&nombre, &datos)
    }).await.unwrap_or(None)
}

/// Borra los archivos que escribió la isla y ya no están en la bandeja.
#[tauri::command]
pub async fn bandeja_olvidar_copiado(vigentes: Vec<String>) {
    let _ = tauri::async_runtime::spawn_blocking(move || guardar_copiado::olvidar_salvo(&vigentes)).await;
}

/// Vuelve a poner una copia del historial en el portapapeles.
#[tauri::command]
pub async fn portapapeles_escribir(entrada: Value) -> bool {
    tauri::async_runtime::spawn_blocking(move || portapapeles::escribir(&entrada)).await.unwrap_or(false)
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

/// Página Apps: las más usadas (UserAssist) y las fijadas en la barra de tareas.
#[tauri::command]
pub async fn apps_leer() -> Value {
    tauri::async_runtime::spawn_blocking(apps::leer).await.unwrap_or(Value::Null)
}

/// Página Apps: abre una de la última lectura.
#[tauri::command]
pub fn apps_abrir(id: String) -> bool {
    apps::abrir(&id)
}

/// "Pantalla conectada": las pantallas enchufadas y el modo de Win + P.
#[tauri::command]
pub async fn pantallas_leer() -> Value {
    tauri::async_runtime::spawn_blocking(pantallas::leer).await.unwrap_or(Value::Null)
}

/// "Pantalla conectada": Extender o Duplicar.
#[tauri::command]
pub async fn pantallas_cambiar_modo(modo: String) -> bool {
    tauri::async_runtime::spawn_blocking(move || pantallas::cambiar_modo(&modo)).await.unwrap_or(false)
}

/// "Sin internet" / VPN: cómo está la red ahora (luego llega con el evento `red`).
#[tauri::command]
pub async fn red_estado() -> Value {
    tauri::async_runtime::spawn_blocking(red::estado).await.unwrap_or(Value::Null)
}

/// Memoria USB: "Expulsar". Devuelve 'expulsada', 'en-uso' o 'fallo'.
#[tauri::command]
pub async fn usb_expulsar(id: String) -> String {
    tauri::async_runtime::spawn_blocking(move || usb::expulsar(&id).to_string()).await.unwrap_or_else(|_| "fallo".into())
}

/// Memoria USB: abrirla en el Explorador.
#[tauri::command]
pub fn usb_abrir(id: String) -> bool {
    usb::abrir(&id)
}

/// Widget de música: mostrarlo (donde lo dejó el usuario, si se sabe). Asíncrono: crear una
/// ventana desde un comando síncrono puede bloquear WebView2.
#[tauri::command]
pub async fn widget_musica_mostrar(app: AppHandle, x: Option<i32>, y: Option<i32>) {
    crate::widget_musica::mostrar(&app, x.zip(y));
}

#[tauri::command]
pub async fn widget_musica_ocultar(app: AppHandle) {
    crate::widget_musica::ocultar(&app);
}

/// Widget de música: empezar a arrastrarlo.
#[tauri::command]
pub async fn widget_musica_arrastrar(app: AppHandle) {
    crate::widget_musica::arrastrar(&app);
}

/// Widget de música: su tamaño (pequeño o abierto), en píxeles lógicos.
#[tauri::command]
pub async fn widget_musica_tamano(app: AppHandle, ancho: f64, alto: f64) -> Value {
    crate::widget_musica::ajustar_tamano(&app, ancho, alto)
}

/// El celular de KDE Connect: los vinculados y al alcance (solo al abrir la bandeja).
#[tauri::command]
pub async fn telefono_celulares() -> Value {
    tauri::async_runtime::spawn_blocking(telefono::celulares).await.unwrap_or(Value::Null)
}

/// Envía archivos de la bandeja al celular. Devuelve si KDE Connect los aceptó.
#[tauri::command]
pub async fn telefono_enviar(id: String, rutas: Vec<String>) -> bool {
    tauri::async_runtime::spawn_blocking(move || telefono::enviar(&id, &rutas)).await.unwrap_or(false)
}
