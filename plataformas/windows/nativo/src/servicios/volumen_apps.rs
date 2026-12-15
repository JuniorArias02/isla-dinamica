// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! El volumen de cada app que suena (centro de control → la flecha junto al volumen), como el
//! mezclador de Windows y la lista "Sonido" de Ubuntu.
//!
//!   · Solo mientras la lista se ve (`vigilar` / `dejar_de_vigilar`), en un hilo propio:
//!     CoreAudio avisa cuando una app empieza a sonar (IAudioSessionNotification::OnSessionCreated)
//!     y cuando cambia el volumen, el silencio o el estado de cada una (IAudioSessionEvents). Sin
//!     sondeo. Cada cambio manda el evento `volumen-apps` [{id, nombre, icono, nivel, silenciado}].
//!   · `id` es el proceso; si una app tiene varias sesiones, se cambian todas a la vez.
//!   · Cambiar el volumen o silenciar: ISimpleAudioVolume de cada sesión de ese proceso.
//!
//! Los nombres de las apps nunca van al registro.

pub const EVENTO: &str = "volumen-apps";

#[cfg(windows)]
pub use windows_impl::{alternar_silencio, dejar_de_vigilar, establecer, vigilar};

#[cfg(not(windows))]
mod sin_windows {
    pub fn vigilar(_app: tauri::AppHandle) {}
    pub fn dejar_de_vigilar() {}
    pub fn establecer(_id: u32, _nivel: f32) {}
    pub fn alternar_silencio(_id: u32) {}
}
#[cfg(not(windows))]
pub use sin_windows::*;

#[cfg(windows)]
mod windows_impl {
    use super::EVENTO;
    use crate::registro;
    use crate::servicios::apps::windows_apps;
    use crate::servicios::comun;
    use serde_json::{json, Value};
    use std::collections::{HashMap, HashSet};
    use std::sync::mpsc::{channel, Receiver, Sender};
    use std::sync::Mutex;
    use tauri::{AppHandle, Emitter};
    use windows::core::{implement, Interface, Ref, Result, BOOL, GUID, PCWSTR};
    use windows::Win32::Media::Audio::{
        eConsole, eRender, AudioSessionDisconnectReason, AudioSessionState, AudioSessionStateExpired, IAudioSessionControl,
        IAudioSessionControl2, IAudioSessionEvents, IAudioSessionEvents_Impl, IAudioSessionManager2, IAudioSessionNotification,
        IAudioSessionNotification_Impl, IMMDeviceEnumerator, ISimpleAudioVolume, MMDeviceEnumerator,
    };
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};

    /// Lado del icono de cada app (píxeles).
    const LADO_ICONO: u32 = 32;

    enum Mensaje {
        Cambio,
        Detener,
    }

    /// Para despertar al hilo de la lista (None = no se está vigilando).
    static HILO: Mutex<Option<Sender<Mensaje>>> = Mutex::new(None);

    #[implement(IAudioSessionNotification)]
    struct AvisoNuevas {
        enviar: Mutex<Sender<Mensaje>>,
    }

    impl IAudioSessionNotification_Impl for AvisoNuevas_Impl {
        fn OnSessionCreated(&self, _sesion: Ref<IAudioSessionControl>) -> Result<()> {
            if let Ok(enviar) = self.enviar.lock() {
                let _ = enviar.send(Mensaje::Cambio);
            }
            Ok(())
        }
    }

    #[implement(IAudioSessionEvents)]
    struct AvisoSesion {
        enviar: Mutex<Sender<Mensaje>>,
    }

    impl AvisoSesion_Impl {
        fn avisar(&self) -> Result<()> {
            if let Ok(enviar) = self.enviar.lock() {
                let _ = enviar.send(Mensaje::Cambio);
            }
            Ok(())
        }
    }

    impl IAudioSessionEvents_Impl for AvisoSesion_Impl {
        fn OnDisplayNameChanged(&self, _nombre: &PCWSTR, _contexto: *const GUID) -> Result<()> {
            Ok(())
        }
        fn OnIconPathChanged(&self, _ruta: &PCWSTR, _contexto: *const GUID) -> Result<()> {
            Ok(())
        }
        fn OnSimpleVolumeChanged(&self, _nivel: f32, _silencio: BOOL, _contexto: *const GUID) -> Result<()> {
            self.avisar()
        }
        fn OnChannelVolumeChanged(&self, _canales: u32, _niveles: *const f32, _cambiado: u32, _contexto: *const GUID) -> Result<()> {
            Ok(())
        }
        fn OnGroupingParamChanged(&self, _grupo: *const GUID, _contexto: *const GUID) -> Result<()> {
            Ok(())
        }
        fn OnStateChanged(&self, _estado: AudioSessionState) -> Result<()> {
            self.avisar()
        }
        fn OnSessionDisconnected(&self, _motivo: AudioSessionDisconnectReason) -> Result<()> {
            self.avisar()
        }
    }

    fn administrador() -> Result<IAudioSessionManager2> {
        // Si el hilo ya tenía COM, devuelve S_FALSE o "otro modo": da igual, se puede seguir.
        let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        unsafe {
            // CoreAudio · IMMDeviceEnumerator · GetDefaultAudioEndpoint + Activate(IAudioSessionManager2).
            let enumerador: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            enumerador.GetDefaultAudioEndpoint(eRender, eConsole)?.Activate(CLSCTX_ALL, None)
        }
    }

    /// Las sesiones de las apps que suenan o sonaron y siguen abiertas: (proceso, sesión).
    fn sesiones(administrador: &IAudioSessionManager2) -> Result<Vec<(u32, IAudioSessionControl)>> {
        let propio = std::process::id();
        let mut lista = Vec::new();
        unsafe {
            // CoreAudio · IAudioSessionManager2 · GetSessionEnumerator / IAudioSessionEnumerator · GetSession.
            let enumerador = administrador.GetSessionEnumerator()?;
            for indice in 0..enumerador.GetCount()? {
                let Ok(sesion) = enumerador.GetSession(indice) else { continue };
                let Ok(sesion2) = sesion.cast::<IAudioSessionControl2>() else { continue };
                // Los sonidos del sistema ("pop" de avisos) no son una app.
                if sesion2.IsSystemSoundsSession().0 == 0 {
                    continue;
                }
                if sesion.GetState().map(|estado| estado == AudioSessionStateExpired).unwrap_or(true) {
                    continue;
                }
                let proceso = sesion2.GetProcessId().unwrap_or(0);
                if proceso == 0 || proceso == propio {
                    continue;
                }
                lista.push((proceso, sesion));
            }
        }
        Ok(lista)
    }

    /// [{id, nombre, icono, nivel, silenciado}], una por proceso.
    fn describir(lista: &[(u32, IAudioSessionControl)], iconos: &mut HashMap<String, Option<String>>) -> Value {
        let mut vistos = HashSet::new();
        let mut apps = Vec::new();
        for (proceso, sesion) in lista {
            if !vistos.insert(*proceso) {
                continue;
            }
            let Some(ruta) = comun::ejecutable_de_proceso(*proceso) else { continue };
            let Ok(volumen) = sesion.cast::<ISimpleAudioVolume>() else { continue };
            // CoreAudio · ISimpleAudioVolume · GetMasterVolume / GetMute.
            let nivel = unsafe { volumen.GetMasterVolume() }.unwrap_or(1.0);
            let silenciado = unsafe { volumen.GetMute() }.map(|s| s.as_bool()).unwrap_or(false);
            let nombre = windows_apps::descripcion_de(&ruta).unwrap_or_else(|| {
                std::path::Path::new(&ruta).file_stem().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()
            });
            let icono = iconos.entry(ruta.clone()).or_insert_with(|| windows_apps::icono_de_archivo(&ruta, LADO_ICONO)).clone();
            apps.push(json!({"id": proceso, "nombre": nombre, "icono": icono, "nivel": nivel, "silenciado": silenciado}));
        }
        Value::Array(apps)
    }

    /// El hilo de la lista: escucha las sesiones y avisa a la interfaz hasta Detener.
    fn escuchar(app: AppHandle, enviar: Sender<Mensaje>, recibir: Receiver<Mensaje>) -> Result<()> {
        let administrador = administrador()?;
        let nuevas: IAudioSessionNotification = AvisoNuevas { enviar: Mutex::new(enviar.clone()) }.into();
        // CoreAudio · IAudioSessionManager2 · RegisterSessionNotification (las apps que empiezan a sonar).
        unsafe { administrador.RegisterSessionNotification(&nuevas)? };
        let mut escuchadas: Vec<(IAudioSessionControl, IAudioSessionEvents)> = Vec::new();
        let mut iconos = HashMap::new();
        loop {
            let lista = sesiones(&administrador).unwrap_or_default();
            for (_, sesion) in &lista {
                if escuchadas.iter().any(|(otra, _)| otra == sesion) {
                    continue;
                }
                let aviso: IAudioSessionEvents = AvisoSesion { enviar: Mutex::new(enviar.clone()) }.into();
                // CoreAudio · IAudioSessionControl · RegisterAudioSessionNotification (volumen, silencio, estado).
                if unsafe { sesion.RegisterAudioSessionNotification(&aviso) }.is_ok() {
                    escuchadas.push((sesion.clone(), aviso));
                }
            }
            if let Err(error) = app.emit(EVENTO, describir(&lista, &mut iconos)) {
                registro::error("volumen de las apps: avisar a la interfaz", error);
            }
            // Espera el próximo cambio; los que lleguen juntos (al arrastrar una barra) cuentan como uno.
            let mut detener = matches!(recibir.recv(), Ok(Mensaje::Detener) | Err(_));
            while let Ok(mensaje) = recibir.try_recv() {
                detener |= matches!(mensaje, Mensaje::Detener);
            }
            if detener {
                break;
            }
        }
        unsafe {
            for (sesion, aviso) in &escuchadas {
                let _ = sesion.UnregisterAudioSessionNotification(aviso);
            }
            let _ = administrador.UnregisterSessionNotification(&nuevas);
        }
        Ok(())
    }

    pub fn vigilar(app: AppHandle) {
        dejar_de_vigilar();
        let (enviar, recibir) = channel();
        *HILO.lock().unwrap_or_else(|v| v.into_inner()) = Some(enviar.clone());
        let resultado = std::thread::Builder::new().name("isla-volumen-apps".into()).spawn(move || {
            if let Err(error) = escuchar(app, enviar, recibir) {
                registro::error("volumen de las apps: escuchar", error);
            }
        });
        if let Err(error) = resultado {
            registro::error("volumen de las apps: crear el hilo", error);
        }
    }

    pub fn dejar_de_vigilar() {
        if let Some(enviar) = HILO.lock().unwrap_or_else(|v| v.into_inner()).take() {
            let _ = enviar.send(Mensaje::Detener);
        }
    }

    /// Hace algo con el volumen de cada sesión de ese proceso.
    fn con_volumenes(id: u32, contexto: &str, cambiar: impl Fn(&ISimpleAudioVolume) -> Result<()>) {
        let hacer = || -> Result<()> {
            for (proceso, sesion) in sesiones(&administrador()?)? {
                if proceso == id {
                    cambiar(&sesion.cast::<ISimpleAudioVolume>()?)?;
                }
            }
            Ok(())
        };
        if let Err(error) = hacer() {
            registro::error(contexto, error);
        }
    }

    /// Pone el volumen de una app (0–1); en 0 la silencia, como en el resto de la isla.
    pub fn establecer(id: u32, nivel: f32) {
        let nivel = nivel.clamp(0.0, 1.0);
        con_volumenes(id, "volumen de una app: poner", |volumen| unsafe {
            // CoreAudio · ISimpleAudioVolume · SetMasterVolume / SetMute.
            volumen.SetMasterVolume(nivel, std::ptr::null())?;
            volumen.SetMute(nivel <= 0.0, std::ptr::null())
        });
    }

    pub fn alternar_silencio(id: u32) {
        con_volumenes(id, "volumen de una app: silenciar", |volumen| unsafe {
            // CoreAudio · ISimpleAudioVolume · GetMute / SetMute.
            let silenciado = volumen.GetMute()?.as_bool();
            volumen.SetMute(!silenciado, std::ptr::null())
        });
    }
}
