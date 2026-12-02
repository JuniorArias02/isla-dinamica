// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Música (servicio) — lo que suena en Windows, con la API oficial
//! `Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager` (la misma que
//! usa el recuadro multimedia de Windows 11): Spotify, Chrome, Edge, Brave, el reproductor...
//!
//! Sin sondeo: se escuchan los eventos de Windows
//!   · gestor: CurrentSessionChanged (cambia la app que suena)
//!   · sesión: MediaPropertiesChanged, PlaybackInfoChanged, TimelinePropertiesChanged
//! y en cada uno se manda a la interfaz el evento `musica` con la pista completa.

use serde_json::Value;
use std::sync::Mutex;
#[cfg(not(windows))]
use tauri::AppHandle;

pub const EVENTO: &str = "musica";

/// Última pista enviada (para `musica_estado` al arrancar la interfaz).
static ULTIMA: Mutex<Value> = Mutex::new(Value::Null);

pub fn ultima() -> Value {
    ULTIMA.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

#[cfg(windows)]
pub use windows_impl::{accion, iniciar, ir_a_posicion, mostrar_reproductor};

#[cfg(not(windows))]
pub fn iniciar(_app: AppHandle) {}
#[cfg(not(windows))]
pub fn accion(_accion: &str) {}
#[cfg(not(windows))]
pub fn ir_a_posicion(_posicion_ms: i64) {}
#[cfg(not(windows))]
pub fn mostrar_reproductor() {}

#[cfg(windows)]
mod windows_impl {
    use super::{EVENTO, ULTIMA};
    use crate::registro;
    use crate::servicios::comun;
    use serde_json::{json, Value};
    use std::sync::{Mutex, OnceLock};
    use std::time::{SystemTime, UNIX_EPOCH};
    use tauri::{AppHandle, Emitter};
    use windows::core::Result;
    use windows::Foundation::TypedEventHandler;
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession as Sesion,
        GlobalSystemMediaTransportControlsSessionManager as Gestor,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as EstadoReproduccion,
    };

    /// Diferencia entre 1601 (FILETIME de Windows) y 1970, en unidades de 100 ns.
    const EPOCA_WINDOWS_100NS: i64 = 116_444_736_000_000_000;
    const UNIDADES_100NS_POR_MS: i64 = 10_000;

    struct Estado {
        app: AppHandle,
        gestor: Gestor,
        /// Para dejar de escuchar la sesión anterior cuando cambia la app que suena.
        quitar_suscripciones: Vec<Box<dyn FnOnce() + Send>>,
        /// Portada ya leída de la pista actual (clave: app + título + artista).
        portada: Option<(String, Option<String>)>,
    }

    static ESTADO: OnceLock<Mutex<Estado>> = OnceLock::new();

    fn estado() -> Option<std::sync::MutexGuard<'static, Estado>> {
        ESTADO.get().map(|e| e.lock().unwrap_or_else(|v| v.into_inner()))
    }

    pub fn iniciar(app: AppHandle) {
        comun::hilo_de_servicio("música", move || {
            let gestor = Gestor::RequestAsync()?.join()?;
            // Evento del gestor · CurrentSessionChanged: otra app pasa a ser la que suena.
            gestor.CurrentSessionChanged(&TypedEventHandler::new(|_, _| {
                comun::protegido("música: cambio de sesión", || {
                    suscribir_sesion_actual();
                    enviar(Portada::Releer);
                    Ok(())
                });
                Ok(())
            }))?;
            let _ = ESTADO.set(Mutex::new(Estado { app, gestor, quitar_suscripciones: Vec::new(), portada: None }));
            suscribir_sesion_actual();
            enviar(Portada::Releer);
            registro::info("Música: escuchando a Windows.");
            Ok(())
        });
    }

    /// Escucha los cambios de la sesión que suena ahora (y deja de escuchar la anterior).
    fn suscribir_sesion_actual() {
        let Some(mut estado) = estado() else { return };
        for quitar in estado.quitar_suscripciones.drain(..) {
            quitar();
        }
        let Ok(sesion) = estado.gestor.GetCurrentSession() else { return };
        let mut quitar: Vec<Box<dyn FnOnce() + Send>> = Vec::new();

        // Eventos de la sesión · MediaPropertiesChanged (pista), PlaybackInfoChanged
        // (reproduciendo/pausa, botones), TimelinePropertiesChanged (posición, duración).
        if let Ok(ficha) = sesion.MediaPropertiesChanged(&manejador_de_cambio(Portada::Releer)) {
            let s = sesion.clone();
            quitar.push(Box::new(move || {
                let _ = s.RemoveMediaPropertiesChanged(ficha);
            }));
        }
        if let Ok(ficha) = sesion.PlaybackInfoChanged(&manejador_de_cambio(Portada::LaGuardada)) {
            let s = sesion.clone();
            quitar.push(Box::new(move || {
                let _ = s.RemovePlaybackInfoChanged(ficha);
            }));
        }
        if let Ok(ficha) = sesion.TimelinePropertiesChanged(&manejador_de_cambio(Portada::LaGuardada)) {
            let s = sesion.clone();
            quitar.push(Box::new(move || {
                let _ = s.RemoveTimelinePropertiesChanged(ficha);
            }));
        }
        estado.quitar_suscripciones = quitar;
    }

    /// ¿Hay que volver a leer la portada? Solo cuando cambian los datos de la pista: el
    /// navegador publica primero su logo y, al terminar de descargarla, la portada de verdad
    /// (con el mismo título). La posición y la pausa usan la ya leída.
    #[derive(Clone, Copy, PartialEq)]
    enum Portada {
        Releer,
        LaGuardada,
    }

    /// Manejador de un evento de la sesión: vuelve a leer y mandar la pista.
    fn manejador_de_cambio<A: windows_core::RuntimeType + 'static>(portada: Portada) -> TypedEventHandler<Sesion, A> {
        TypedEventHandler::new(move |_, _| {
            comun::protegido("música: cambio en la sesión", || {
                enviar(portada);
                Ok(())
            });
            Ok(())
        })
    }

    /// Lee la pista actual y la manda a la interfaz.
    fn enviar(portada: Portada) {
        let (app, sesion) = {
            let Some(estado) = estado() else { return };
            (estado.app.clone(), estado.gestor.GetCurrentSession().ok())
        };
        let datos = match sesion {
            Some(sesion) => leer(&sesion, portada).unwrap_or_else(|error| {
                registro::error("música: leer la sesión", error);
                Value::Null
            }),
            None => Value::Null,
        };
        *ULTIMA.lock().unwrap_or_else(|e| e.into_inner()) = datos.clone();
        if let Err(error) = app.emit(EVENTO, datos) {
            registro::error("música: avisar a la interfaz", error);
        }
    }

    fn ahora_100ns() -> i64 {
        let ms = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0);
        ms * UNIDADES_100NS_POR_MS + EPOCA_WINDOWS_100NS
    }

    fn leer(sesion: &Sesion, releer: Portada) -> Result<Value> {
        let propiedades = sesion.TryGetMediaPropertiesAsync()?.join()?;
        let titulo = propiedades.Title()?.to_string();
        let artista = propiedades.Artist()?.to_string();
        let album = propiedades.AlbumTitle().map(|a| a.to_string()).unwrap_or_default();
        let id_app = sesion.SourceAppUserModelId().map(|a| a.to_string()).unwrap_or_default();

        let reproduccion = sesion.GetPlaybackInfo()?;
        let reproduciendo = reproduccion.PlaybackStatus()? == EstadoReproduccion::Playing;
        let controles = reproduccion.Controls()?;

        let linea = sesion.GetTimelineProperties()?;
        let inicio = linea.StartTime()?.Duration;
        let fin = linea.EndTime()?.Duration;
        let duracion_ms = ((fin - inicio).max(0)) / UNIDADES_100NS_POR_MS;
        let mut posicion = linea.Position()?.Duration - inicio;
        // Windows da la posición del último aviso: si suena, se le suma lo transcurrido.
        if reproduciendo {
            let actualizada = linea.LastUpdatedTime()?.UniversalTime;
            if actualizada > 0 {
                posicion += (ahora_100ns() - actualizada).max(0);
            }
        }
        let posicion_ms = (posicion / UNIDADES_100NS_POR_MS).clamp(0, duracion_ms.max(0));

        let clave = format!("{id_app}|{titulo}|{artista}");
        let portada = portada_de(&clave, &propiedades, releer);

        Ok(json!({
            "aplicacion": comun::nombre_amigable(&id_app),
            "idAplicacion": id_app,
            "titulo": titulo,
            "artista": artista,
            "album": album,
            "portada": portada,
            "duracionMs": duracion_ms,
            "posicionMs": posicion_ms,
            "reproduciendo": reproduciendo,
            "puedeSiguiente": controles.IsNextEnabled().unwrap_or(false),
            "puedeAnterior": controles.IsPreviousEnabled().unwrap_or(false),
            "puedeAlternar": controles.IsPlayPauseToggleEnabled().unwrap_or(false),
            "puedeBuscar": controles.IsPlaybackPositionEnabled().unwrap_or(false) && duracion_ms > 0,
        }))
    }

    /// Portada como `data:` URL. Se lee al cambiar los datos de la pista (es lo más costoso);
    /// con los avisos de posición o pausa se usa la ya leída.
    fn portada_de(
        clave: &str,
        propiedades: &windows::Media::Control::GlobalSystemMediaTransportControlsSessionMediaProperties,
        releer: Portada,
    ) -> Option<String> {
        if releer == Portada::LaGuardada {
            if let Some(estado) = estado() {
                if let Some((guardada, portada)) = &estado.portada {
                    if guardada == clave {
                        return portada.clone();
                    }
                }
            }
        }
        let leida = leer_portada(propiedades).unwrap_or_else(|error| {
            registro::escribir("depuracion", &format!("música: sin portada ({error})"));
            None
        });
        if let Some(mut estado) = estado() {
            estado.portada = Some((clave.to_string(), leida.clone()));
        }
        leida
    }

    fn leer_portada(propiedades: &windows::Media::Control::GlobalSystemMediaTransportControlsSessionMediaProperties) -> Result<Option<String>> {
        let Ok(referencia) = propiedades.Thumbnail() else { return Ok(None) };
        comun::flujo_como_data_url(&referencia.OpenReadAsync()?.join()?)
    }

    fn sesion_actual() -> Option<Sesion> {
        estado()?.gestor.GetCurrentSession().ok()
    }

    /// `alternar`, `siguiente` o `anterior`.
    pub fn accion(nombre: &str) {
        let Some(sesion) = sesion_actual() else { return };
        let resultado = match nombre {
            "alternar" => sesion.TryTogglePlayPauseAsync().and_then(|o| o.join()),
            "siguiente" => sesion.TrySkipNextAsync().and_then(|o| o.join()),
            "anterior" => sesion.TrySkipPreviousAsync().and_then(|o| o.join()),
            otro => {
                registro::aviso(&format!("música: acción desconocida «{otro}»"));
                return;
            }
        };
        match resultado {
            Ok(true) => {}
            Ok(false) => registro::aviso(&format!("música: la app no aceptó «{nombre}»")),
            Err(error) => registro::error(&format!("música: {nombre}"), error),
        }
    }

    pub fn ir_a_posicion(posicion_ms: i64) {
        let Some(sesion) = sesion_actual() else { return };
        let inicio = sesion.GetTimelineProperties().and_then(|l| l.StartTime()).map(|t| t.Duration).unwrap_or(0);
        let destino = inicio + posicion_ms.max(0) * UNIDADES_100NS_POR_MS;
        if let Err(error) = sesion.TryChangePlaybackPositionAsync(destino).and_then(|o| o.join()) {
            registro::error("música: ir a la posición", error);
        }
    }

    /// Trae al frente la ventana de la app que suena.
    pub fn mostrar_reproductor() {
        let Some(sesion) = sesion_actual() else { return };
        let id_app = sesion.SourceAppUserModelId().map(|a| a.to_string()).unwrap_or_default();
        if !comun::traer_ventana_de_app(&id_app) {
            registro::aviso(&format!("música: no se encontró la ventana de «{}»", comun::nombre_amigable(&id_app)));
        }
    }
}
