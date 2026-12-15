// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Volumen (servicio) — avisos de CoreAudio de Windows, sin sondeo:
//!   · IAudioEndpointVolumeCallback::OnNotify: cambió el volumen o el silencio de la salida.
//!   · IMMNotificationClient::OnDefaultDeviceChanged: cambió la salida (p. ej. se conectaron
//!     unos auriculares): se vuelve a escuchar la nueva.
//! Cada cambio manda el evento `volumen` {nivel: 0–1, silenciado}.
//! El centro de control además lo lee y lo cambia (`estado`, `establecer`, `alternar_silencio`).

pub const EVENTO: &str = "volumen";

#[cfg(windows)]
pub use windows_impl::{alternar_silencio, establecer, estado, iniciar};

#[cfg(not(windows))]
pub fn iniciar(_app: tauri::AppHandle) {}
#[cfg(not(windows))]
pub fn estado() -> serde_json::Value {
    serde_json::Value::Null
}
#[cfg(not(windows))]
pub fn establecer(_nivel: f32) {}
#[cfg(not(windows))]
pub fn alternar_silencio() {}

#[cfg(windows)]
mod windows_impl {
    use super::EVENTO;
    use crate::registro;
    use serde_json::json;
    use std::sync::mpsc::{channel, Sender};
    use std::sync::Mutex;
    use tauri::{AppHandle, Emitter};
    use windows::core::{implement, Result, PCWSTR};
    use windows::Win32::Media::Audio::Endpoints::{
        IAudioEndpointVolume, IAudioEndpointVolumeCallback, IAudioEndpointVolumeCallback_Impl,
    };
    use windows::Win32::Media::Audio::{
        eConsole, eRender, EDataFlow, ERole, IMMDeviceEnumerator, IMMNotificationClient, IMMNotificationClient_Impl,
        MMDeviceEnumerator, AUDIO_VOLUME_NOTIFICATION_DATA, DEVICE_STATE,
    };
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};
    use windows::Win32::Foundation::PROPERTYKEY;

    #[implement(IAudioEndpointVolumeCallback)]
    struct AvisoVolumen {
        app: AppHandle,
    }

    impl IAudioEndpointVolumeCallback_Impl for AvisoVolumen_Impl {
        fn OnNotify(&self, datos: *mut AUDIO_VOLUME_NOTIFICATION_DATA) -> Result<()> {
            if datos.is_null() {
                return Ok(());
            }
            let datos = unsafe { &*datos };
            let carga = json!({"nivel": datos.fMasterVolume, "silenciado": datos.bMuted.as_bool()});
            if let Err(error) = self.app.emit(EVENTO, carga) {
                registro::error("volumen: avisar a la interfaz", error);
            }
            Ok(())
        }
    }

    #[implement(IMMNotificationClient)]
    struct AvisoDispositivo {
        cambio: Mutex<Sender<()>>,
    }

    impl IMMNotificationClient_Impl for AvisoDispositivo_Impl {
        fn OnDeviceStateChanged(&self, _id: &PCWSTR, _estado: DEVICE_STATE) -> Result<()> {
            Ok(())
        }
        fn OnDeviceAdded(&self, _id: &PCWSTR) -> Result<()> {
            Ok(())
        }
        fn OnDeviceRemoved(&self, _id: &PCWSTR) -> Result<()> {
            Ok(())
        }
        fn OnDefaultDeviceChanged(&self, flujo: EDataFlow, rol: ERole, _id: &PCWSTR) -> Result<()> {
            if flujo == eRender && rol == eConsole {
                let _ = self.cambio.lock().map(|c| c.send(()));
            }
            Ok(())
        }
        fn OnPropertyValueChanged(&self, _id: &PCWSTR, _clave: &PROPERTYKEY) -> Result<()> {
            Ok(())
        }
    }

    pub fn iniciar(app: AppHandle) {
        let resultado = std::thread::Builder::new().name("isla-volumen".into()).spawn(move || {
            if let Err(error) = escuchar(app) {
                registro::error("volumen: inicio", error);
            }
        });
        if let Err(error) = resultado {
            registro::error("volumen: crear el hilo", error);
        }
    }

    fn escuchar(app: AppHandle) -> Result<()> {
        unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.ok()?;
        let enumerador: IMMDeviceEnumerator = unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)? };
        let (avisar_cambio, cambios) = channel();
        let cliente: IMMNotificationClient = AvisoDispositivo { cambio: Mutex::new(avisar_cambio) }.into();
        unsafe { enumerador.RegisterEndpointNotificationCallback(&cliente)? };
        let aviso: IAudioEndpointVolumeCallback = AvisoVolumen { app }.into();

        loop {
            // Escuchar la salida actual hasta que cambie la salida por defecto.
            let volumen = match salida_actual(&enumerador) {
                Ok(volumen) => {
                    unsafe { volumen.RegisterControlChangeNotify(&aviso)? };
                    registro::info("Volumen: escuchando la salida de audio.");
                    Some(volumen)
                }
                Err(error) => {
                    registro::error("volumen: salida de audio", error);
                    None
                }
            };
            if cambios.recv().is_err() {
                break;
            }
            if let Some(volumen) = volumen {
                if let Err(error) = unsafe { volumen.UnregisterControlChangeNotify(&aviso) } {
                    registro::error("volumen: dejar de escuchar la salida anterior", error);
                }
            }
        }
        Ok(())
    }

    /// La salida de audio por defecto, desde cualquier hilo (los comandos van en hilos sueltos).
    fn salida_por_defecto() -> Result<IAudioEndpointVolume> {
        // Si el hilo ya tenía COM, devuelve S_FALSE o "otro modo": da igual, se puede seguir.
        let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        let enumerador: IMMDeviceEnumerator = unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)? };
        salida_actual(&enumerador)
    }

    /// {nivel: 0–1, silenciado} de la salida actual, o null si no hay.
    pub fn estado() -> serde_json::Value {
        let leer = || -> Result<serde_json::Value> {
            let volumen = salida_por_defecto()?;
            // CoreAudio · IAudioEndpointVolume · GetMasterVolumeLevelScalar / GetMute.
            let nivel = unsafe { volumen.GetMasterVolumeLevelScalar()? };
            let silenciado = unsafe { volumen.GetMute()? }.as_bool();
            Ok(json!({"nivel": nivel, "silenciado": silenciado}))
        };
        leer().unwrap_or_else(|error| {
            registro::error("volumen: leer", error);
            serde_json::Value::Null
        })
    }

    /// Pone el volumen (0–1). Windows avisa del cambio con OnNotify (y la isla lo ve).
    pub fn establecer(nivel: f32) {
        let poner = || -> Result<()> {
            let volumen = salida_por_defecto()?;
            // CoreAudio · IAudioEndpointVolume · SetMasterVolumeLevelScalar (y quita el silencio).
            unsafe {
                volumen.SetMasterVolumeLevelScalar(nivel.clamp(0.0, 1.0), std::ptr::null())?;
                if nivel > 0.0 && volumen.GetMute()?.as_bool() {
                    volumen.SetMute(false, std::ptr::null())?;
                }
            }
            Ok(())
        };
        if let Err(error) = poner() {
            registro::error("volumen: poner", error);
        }
    }

    pub fn alternar_silencio() {
        let alternar = || -> Result<()> {
            let volumen = salida_por_defecto()?;
            // CoreAudio · IAudioEndpointVolume · GetMute / SetMute.
            unsafe {
                let silenciado = volumen.GetMute()?.as_bool();
                volumen.SetMute(!silenciado, std::ptr::null())?;
            }
            Ok(())
        };
        if let Err(error) = alternar() {
            registro::error("volumen: silenciar", error);
        }
    }

    fn salida_actual(enumerador: &IMMDeviceEnumerator) -> Result<IAudioEndpointVolume> {
        unsafe {
            let dispositivo = enumerador.GetDefaultAudioEndpoint(eRender, eConsole)?;
            dispositivo.Activate(CLSCTX_ALL, None)
        }
    }
}
