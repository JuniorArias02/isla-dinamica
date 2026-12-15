// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Ventana de la isla: colocarla arriba en el centro, dejar pasar los clics fuera de la
//! isla, avisar de los clics fuera, ocultarla con apps a pantalla completa y avisar qué
//! ventana pasó al frente (al abrir WhatsApp, sus mensajes salen de la isla).
//!
//! EXCEPCIÓN DOCUMENTADA a "nada de sondeo" (CONTRIBUIR.md, rendimiento): mientras la ventana deja pasar
//! los clics no recibe ningún evento del ratón, así que la única forma de saber si el
//! puntero entra en la isla es mirar su posición. Se hace INTERVALO_PUNTERO_MS (barato:
//! GetCursorPos no toca la interfaz). La pantalla completa y la ventana en primer plano se
//! miran cada INTERVALO_PANTALLA_COMPLETA_MS dentro del mismo hilo (sin hilo propio). La
//! ventana en primer plano solo se avisa cuando cambia (ella o su título), y su título nunca
//! va al registro.
//!
//! En ese mismo hilo, sin sondeos aparte (Windows no avisa de esto a una ventana sin bucle de
//! mensajes propio):
//!   · Bloq Mayús, en cada vuelta del puntero: solo su estado (GetKeyState), nunca las teclas.
//!     Evento `mayusculas` {activas}, solo al cambiar.
//!   · Cada segundo, si el equipo lleva INACTIVO_MS sin teclado ni ratón (GetLastInputInfo: solo
//!     cuándo fue la última vez, nunca qué). Evento `inactividad` {inactivo}, para el descanso
//!     de la vista.
//!   · Cada segundo, las pantallas enchufadas y su modo (servicios/pantallas.rs). Evento
//!     `pantallas`, solo al cambiar.

use serde::Deserialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, WebviewWindow};

use crate::servicios::pantallas;
use crate::{bandeja, preferencias, registro};

pub const ETIQUETA: &str = "isla";
const INTERVALO_PUNTERO_MS: u64 = 33;
const INTERVALO_PANTALLA_COMPLETA_MS: u64 = 1000;
/// Sin teclado ni ratón este tiempo, el usuario dejó el equipo (DESCANSO_VISTA.INACTIVO_MS).
const INACTIVO_MS: u32 = 5 * 60 * 1000;

/// Zona que recibe clics, en píxeles lógicos de la ventana (la informa la interfaz).
#[derive(Clone, Copy, Debug, Deserialize, PartialEq)]
pub struct Zona {
    pub x: f64,
    pub y: f64,
    pub ancho: f64,
    pub alto: f64,
}

static ZONA: Mutex<Option<Zona>> = Mutex::new(None);

/// El usuario ocultó la isla (bandeja o menú). Manda sobre la pantalla completa.
static OCULTA_POR_USUARIO: AtomicBool = AtomicBool::new(false);

pub fn oculta_por_usuario() -> bool {
    OCULTA_POR_USUARIO.load(Ordering::Relaxed)
}

/// Al arrancar: lo que se recordó de la última vez.
pub fn iniciar_visibilidad(oculta: bool) {
    OCULTA_POR_USUARIO.store(oculta, Ordering::Relaxed);
}

/// Oculta o muestra la isla por decisión del usuario, y lo recuerda para el próximo arranque.
pub fn establecer_oculta(app: &AppHandle, oculta: bool) {
    OCULTA_POR_USUARIO.store(oculta, Ordering::Relaxed);
    preferencias::guardar(&preferencias::Preferencias { oculta });
    if let Some(isla) = app.get_webview_window(ETIQUETA) {
        let resultado = if oculta {
            isla.hide()
        } else {
            colocar(&isla);
            isla.show()
        };
        if let Err(error) = resultado {
            registro::error("ventana: ocultar o mostrar", error);
        }
    }
    bandeja::actualizar(app, oculta);
    registro::info(if oculta { "Isla oculta por el usuario." } else { "Isla visible de nuevo." });
}

pub fn alternar_oculta(app: &AppHandle) {
    establecer_oculta(app, !oculta_por_usuario());
}

pub fn fijar_zona(zona: Zona) {
    *ZONA.lock().unwrap_or_else(|e| e.into_inner()) = Some(zona);
}

fn zona_actual() -> Option<Zona> {
    *ZONA.lock().unwrap_or_else(|e| e.into_inner())
}

/// Coloca la ventana arriba, centrada en la pantalla principal.
pub fn colocar(ventana: &WebviewWindow) {
    let monitor = match ventana.primary_monitor() {
        Ok(Some(monitor)) => monitor,
        Ok(None) => {
            registro::aviso("ventana: no hay pantalla principal; se deja donde está");
            return;
        }
        Err(error) => {
            registro::error("ventana: pantalla principal", error);
            return;
        }
    };
    let tamano = match ventana.outer_size() {
        Ok(tamano) => tamano,
        Err(error) => {
            registro::error("ventana: tamaño", error);
            return;
        }
    };
    let posicion = monitor.position();
    let x = posicion.x + (monitor.size().width as i32 - tamano.width as i32) / 2;
    if let Err(error) = ventana.set_position(PhysicalPosition::new(x, posicion.y)) {
        registro::error("ventana: colocar", error);
    }
    registro::info(&format!(
        "Ventana colocada: pantalla {}x{} (escala {}), x={x}",
        monitor.size().width,
        monitor.size().height,
        monitor.scale_factor()
    ));
}

/// Quita la ventana de Alt+Tab (ventana de herramienta).
#[cfg(windows)]
pub fn ajustar_estilos(ventana: &WebviewWindow) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{GetWindowLongPtrW, SetWindowLongPtrW, GWL_EXSTYLE, WS_EX_TOOLWINDOW};
    match ventana.hwnd() {
        Ok(hwnd) => unsafe {
            let hwnd = HWND(hwnd.0);
            let estilo = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, estilo | WS_EX_TOOLWINDOW.0 as isize);
        },
        Err(error) => registro::error("ventana: hwnd", error),
    }
}

#[cfg(not(windows))]
pub fn ajustar_estilos(_ventana: &WebviewWindow) {}

/// Hilo que vigila el puntero (zona de clic, clic fuera) y la pantalla completa.
pub fn vigilar(app: AppHandle) {
    std::thread::Builder::new()
        .name("isla-puntero".into())
        .spawn(move || {
            let Some(ventana) = app.get_webview_window(ETIQUETA) else {
                registro::aviso("ventana: no existe la ventana de la isla");
                return;
            };
            let mut dejando_pasar: Option<bool> = None;
            let mut pulsado_antes = false;
            // Para el registro (por si la bandeja no recibe un arrastre): el botón se apretó
            // fuera de la isla y el puntero entró en ella sin soltarlo (una vez por arrastre).
            let mut apretado_fuera = false;
            let mut arrastre_anotado = false;
            let mut oculta_por_pantalla_completa = false;
            let mut ultima_revision = Instant::now() - Duration::from_secs(10);
            let mut al_frente_antes: Option<sistema::VentanaAlFrente> = None;
            let mut mayusculas_antes: Option<bool> = None;
            let mut inactivo_antes = false;
            let mut pantallas_antes: Option<String> = None;
            let avisar = |evento: &str, datos: serde_json::Value| {
                if let Err(error) = app.emit_to(ETIQUETA, evento, datos) {
                    registro::error(&format!("ventana: avisar {evento}"), error);
                }
            };
            loop {
                std::thread::sleep(Duration::from_millis(INTERVALO_PUNTERO_MS));

                let mayusculas = sistema::mayusculas_activas();
                if mayusculas_antes.is_some_and(|antes| antes != mayusculas) {
                    avisar("mayusculas", serde_json::json!({"activas": mayusculas}));
                }
                mayusculas_antes = Some(mayusculas);

                if ultima_revision.elapsed() >= Duration::from_millis(INTERVALO_PANTALLA_COMPLETA_MS) {
                    ultima_revision = Instant::now();

                    let inactivo = sistema::ms_sin_actividad().is_some_and(|ms| ms >= INACTIVO_MS);
                    if inactivo != inactivo_antes {
                        inactivo_antes = inactivo;
                        avisar("inactividad", serde_json::json!({"inactivo": inactivo}));
                    }

                    let firma = pantallas::firma();
                    if pantallas_antes.as_ref().is_some_and(|antes| *antes != firma) {
                        avisar("pantallas", serde_json::Value::Null);
                    }
                    pantallas_antes = Some(firma);

                    let al_frente = sistema::ventana_al_frente();
                    if al_frente.is_some() && al_frente != al_frente_antes {
                        if let Some(actual) = &al_frente {
                            let datos = serde_json::json!({"titulo": actual.titulo, "programa": actual.programa});
                            if let Err(error) = app.emit_to(ETIQUETA, "ventana-al-frente", datos) {
                                registro::error("ventana: avisar ventana al frente", error);
                            }
                        }
                        al_frente_antes = al_frente;
                    }

                    let completa = sistema::hay_pantalla_completa();
                    if completa != oculta_por_pantalla_completa {
                        oculta_por_pantalla_completa = completa;
                        // Al salir de la pantalla completa solo vuelve si el usuario no la ocultó.
                        let resultado = if completa {
                            ventana.hide()
                        } else if oculta_por_usuario() {
                            Ok(())
                        } else {
                            ventana.show()
                        };
                        if let Err(error) = resultado {
                            registro::error("ventana: pantalla completa", error);
                        }
                        crate::widget_musica::por_pantalla_completa(&app, completa);
                        registro::info(if completa { "Pantalla completa: isla oculta." } else { "Fin de la pantalla completa: isla visible." });
                    }
                }

                // Oculta: nada que vigilar (ni zona de clic ni clics fuera).
                if oculta_por_usuario() || oculta_por_pantalla_completa {
                    continue;
                }
                let Some(zona) = zona_actual() else { continue };
                let Some((px, py)) = sistema::posicion_puntero() else { continue };
                let (Ok(origen), Ok(escala)) = (ventana.inner_position(), ventana.scale_factor()) else { continue };
                let x = (px - origen.x) as f64 / escala;
                let y = (py - origen.y) as f64 / escala;
                let dentro = x >= zona.x && x <= zona.x + zona.ancho && y >= zona.y && y <= zona.y + zona.alto;

                if dejando_pasar != Some(!dentro) {
                    dejando_pasar = Some(!dentro);
                    if let Err(error) = ventana.set_ignore_cursor_events(!dentro) {
                        registro::error("ventana: dejar pasar clics", error);
                    }
                }

                let pulsado = sistema::boton_pulsado();
                if pulsado && !pulsado_antes && !dentro {
                    if let Err(error) = app.emit_to(ETIQUETA, "clic-fuera", ()) {
                        registro::error("ventana: avisar clic fuera", error);
                    }
                }
                if pulsado && !pulsado_antes {
                    apretado_fuera = !dentro;
                    arrastre_anotado = false;
                }
                if pulsado && apretado_fuera && dentro && !arrastre_anotado {
                    arrastre_anotado = true;
                    registro::info("Bandeja: el puntero entró en la isla con el botón apretado (¿un arrastre?).");
                }
                pulsado_antes = pulsado;
            }
        })
        .map(|_| ())
        .unwrap_or_else(|error| registro::error("ventana: hilo del puntero", error));
}

/// La ventana en primer plano: su identificador, su título y el .exe de su programa.
#[derive(Clone, Debug, PartialEq)]
pub struct VentanaAlFrente {
    id: isize,
    titulo: String,
    programa: String,
}

#[cfg(windows)]
mod sistema {
    pub use super::VentanaAlFrente;
    use crate::servicios::comun::ejecutable_de_proceso;
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, GetKeyState, GetLastInputInfo, LASTINPUTINFO, VK_CAPITAL, VK_LBUTTON, VK_RBUTTON,
    };
    use windows::Win32::UI::Shell::{SHQueryUserNotificationState, QUNS_BUSY, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN};
    use windows::Win32::UI::WindowsAndMessaging::{GetCursorPos, GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId};

    /// La ventana que está al frente (None si no hay ninguna, p. ej. con el escritorio bloqueado).
    pub fn ventana_al_frente() -> Option<VentanaAlFrente> {
        let hwnd = unsafe { GetForegroundWindow() };
        if hwnd.is_invalid() {
            return None;
        }
        let mut memoria = [0u16; 512];
        let largo = unsafe { GetWindowTextW(hwnd, &mut memoria) }.max(0) as usize;
        let mut pid = 0u32;
        unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
        Some(VentanaAlFrente {
            id: hwnd.0 as isize,
            titulo: String::from_utf16_lossy(&memoria[..largo]),
            programa: ejecutable_de_proceso(pid).unwrap_or_default(),
        })
    }

    pub fn posicion_puntero() -> Option<(i32, i32)> {
        let mut punto = POINT::default();
        unsafe { GetCursorPos(&mut punto) }.ok()?;
        Some((punto.x, punto.y))
    }

    pub fn boton_pulsado() -> bool {
        unsafe { GetAsyncKeyState(VK_LBUTTON.0 as i32) < 0 || GetAsyncKeyState(VK_RBUTTON.0 as i32) < 0 }
    }

    /// Bloq Mayús encendido (solo su estado: el bit de "activada", nunca las teclas).
    pub fn mayusculas_activas() -> bool {
        unsafe { GetKeyState(VK_CAPITAL.0 as i32) & 1 == 1 }
    }

    /// Milisegundos desde el último uso del teclado o el ratón (solo cuándo, nunca qué).
    pub fn ms_sin_actividad() -> Option<u32> {
        use windows::Win32::System::SystemInformation::GetTickCount;
        let mut ultima = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
        if !unsafe { GetLastInputInfo(&mut ultima) }.as_bool() {
            return None;
        }
        Some(unsafe { GetTickCount() }.wrapping_sub(ultima.dwTime))
    }

    /// Un juego, un vídeo o una presentación a pantalla completa.
    pub fn hay_pantalla_completa() -> bool {
        match unsafe { SHQueryUserNotificationState() } {
            Ok(estado) => estado == QUNS_BUSY || estado == QUNS_RUNNING_D3D_FULL_SCREEN || estado == QUNS_PRESENTATION_MODE,
            Err(_) => false,
        }
    }
}

#[cfg(not(windows))]
mod sistema {
    pub use super::VentanaAlFrente;
    pub fn ventana_al_frente() -> Option<VentanaAlFrente> {
        None
    }
    pub fn posicion_puntero() -> Option<(i32, i32)> {
        None
    }
    pub fn boton_pulsado() -> bool {
        false
    }
    pub fn hay_pantalla_completa() -> bool {
        false
    }
    pub fn mayusculas_activas() -> bool {
        false
    }
    pub fn ms_sin_actividad() -> Option<u32> {
        None
    }
}
