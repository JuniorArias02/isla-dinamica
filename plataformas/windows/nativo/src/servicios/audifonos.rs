// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Audífonos (servicio) — los audífonos Bluetooth conectados y, si son AirPods o Beats, su
//! modelo y la batería de cada pieza. Sin sondeo:
//!
//!   · Conectados: DeviceWatcher de Windows.Devices.Enumeration sobre los emparejados por
//!     Bluetooth clásico que son de audio (clase "Audio/Video"). Cada cambio manda el evento
//!     `audifonos` [{ruta, nombre}] (solo los conectados).
//!   · AirPods: en Windows no se puede abrir su canal (L2CAP) sin un controlador, así que se
//!     escucha el anuncio BLE que mandan para el iPhone ("proximity pairing", fabricante
//!     0x004C, tipo 0x07) con BluetoothLEAdvertisementWatcher, solo mientras hay audífonos
//!     conectados. Los de otras personas también anuncian: solo cuentan los que están muy
//!     cerca (señal fuerte). Manda el evento `airpods-anuncio` {bytes} solo si cambió; lo lee
//!     el núcleo (leerAnuncioProximidad en nucleo/dominio/airpods.js).
//!
//! Privacidad: nunca se registran nombres ni direcciones de los dispositivos.

pub const EVENTO: &str = "audifonos";
pub const EVENTO_ANUNCIO: &str = "airpods-anuncio";

#[cfg(windows)]
pub use windows_impl::{conectados, iniciar};

#[cfg(not(windows))]
pub fn iniciar(_app: tauri::AppHandle) {}
#[cfg(not(windows))]
pub fn conectados() -> serde_json::Value {
    serde_json::Value::Array(Vec::new())
}

#[cfg(windows)]
mod windows_impl {
    use super::{EVENTO, EVENTO_ANUNCIO};
    use crate::registro;
    use crate::servicios::comun;
    use serde_json::{json, Value};
    use std::collections::HashMap;
    use std::sync::Mutex;
    use std::time::{Duration, Instant};
    use tauri::{AppHandle, Emitter};
    use windows::core::{IInspectable, Interface, HSTRING};
    use windows::Devices::Bluetooth::Advertisement::{
        BluetoothLEAdvertisementReceivedEventArgs, BluetoothLEAdvertisementWatcher, BluetoothLEScanningMode,
    };
    use windows::Devices::Enumeration::{DeviceInformation, DeviceInformationKind, DeviceInformationUpdate, DeviceWatcher};
    use windows::Foundation::{IReference, TypedEventHandler};
    use windows::Storage::Streams::DataReader;

    const CONSULTA: &str = "System.Devices.Aep.ProtocolId:=\"{e0cbf06c-cd8b-4647-bb8a-263b43f0f974}\" \
        AND System.Devices.Aep.IsPaired:=System.StructuredQueryType.Boolean#True";
    const CONECTADO: &str = "System.Devices.Aep.IsConnected";
    const CLASE_MAYOR: &str = "System.Devices.Aep.Bluetooth.Cod.Major";
    const SERVICIO_AUDIO: &str = "System.Devices.Aep.Bluetooth.Cod.Services.Audio";
    /// Clase mayor "Audio/Video" del Bluetooth clásico.
    const CLASE_AUDIO: u32 = 4;

    const FABRICANTE_APPLE: u16 = 0x004C;
    const TIPO_PROXIMIDAD: u8 = 0x07;
    /// Más débil que esto, son de otra persona (los propios, puestos, dan unos −40 a −55 dBm).
    const SENAL_MINIMA_DBM: i16 = -60;
    /// Aunque no cambie, se vuelve a mandar de vez en cuando (por si la isla se reinició).
    const REPETIR_CADA: Duration = Duration::from_secs(30);

    struct Estado {
        app: AppHandle,
        dispositivos: HashMap<String, DeviceInformation>,
        enumerado: bool,
        /// Mientras hay audífonos conectados.
        anuncios: Option<BluetoothLEAdvertisementWatcher>,
        ultimo: Option<(Vec<u8>, Instant)>,
    }
    // Los objetos WinRT de Enumeration y Advertisement son ágiles.
    unsafe impl Send for Estado {}

    static ESTADO: Mutex<Option<Estado>> = Mutex::new(None);

    fn propiedad(dispositivo: &DeviceInformation, nombre: &str) -> Option<IInspectable> {
        dispositivo.Properties().ok()?.Lookup(&HSTRING::from(nombre)).ok()
    }

    fn booleano(valor: Option<IInspectable>) -> Option<bool> {
        valor?.cast::<IReference<bool>>().ok()?.Value().ok()
    }

    fn numero(valor: Option<IInspectable>) -> Option<u32> {
        let valor = valor?;
        if let Ok(n) = valor.cast::<IReference<u32>>().and_then(|r| r.Value()) {
            return Some(n);
        }
        if let Ok(n) = valor.cast::<IReference<u16>>().and_then(|r| r.Value()) {
            return Some(u32::from(n));
        }
        valor.cast::<IReference<u8>>().and_then(|r| r.Value()).ok().map(u32::from)
    }

    /// Audífonos o parlante. Si Windows no dice la clase, se cuenta (mejor de más que de menos).
    fn es_audio(dispositivo: &DeviceInformation) -> bool {
        let mayor = numero(propiedad(dispositivo, CLASE_MAYOR));
        let audio = booleano(propiedad(dispositivo, SERVICIO_AUDIO));
        match (mayor, audio) {
            (None, None) => true,
            _ => mayor == Some(CLASE_AUDIO) || audio == Some(true),
        }
    }

    fn lista(estado: &Estado) -> Vec<Value> {
        estado.dispositivos.iter()
            .filter(|(_, d)| booleano(propiedad(d, CONECTADO)) == Some(true) && es_audio(d))
            .map(|(ruta, d)| json!({"ruta": ruta, "nombre": d.Name().map(|n| n.to_string()).unwrap_or_default()}))
            .collect()
    }

    /// Los audífonos conectados ahora (al arrancar la interfaz).
    pub fn conectados() -> Value {
        let guarda = ESTADO.lock().unwrap_or_else(|v| v.into_inner());
        Value::Array(guarda.as_ref().filter(|e| e.enumerado).map(lista).unwrap_or_default())
    }

    /// Manda los conectados y enciende o apaga la escucha de anuncios según haga falta.
    fn actualizar() {
        let mut guarda = ESTADO.lock().unwrap_or_else(|v| v.into_inner());
        let Some(estado) = guarda.as_mut() else { return };
        if !estado.enumerado {
            return;
        }
        let conectados = lista(estado);
        let hay = !conectados.is_empty();
        if hay && estado.anuncios.is_none() {
            estado.anuncios = escuchar_anuncios();
        } else if !hay {
            if let Some(observador) = estado.anuncios.take() {
                // WinRT · BluetoothLEAdvertisementWatcher.Stop.
                if let Err(error) = observador.Stop() {
                    registro::error("audífonos: dejar de escuchar anuncios", error);
                }
            }
            estado.ultimo = None;
        }
        let app = estado.app.clone();
        drop(guarda);
        if let Err(error) = app.emit(EVENTO, conectados) {
            registro::error("audífonos: avisar a la interfaz", error);
        }
    }

    fn con_estado(cambio: impl FnOnce(&mut Estado)) {
        if let Some(estado) = ESTADO.lock().unwrap_or_else(|v| v.into_inner()).as_mut() {
            cambio(estado);
        }
        actualizar();
    }

    /// Un anuncio BLE de Apple "proximity pairing" de unos audífonos cercanos.
    fn al_recibir_anuncio(argumentos: &BluetoothLEAdvertisementReceivedEventArgs) -> windows::core::Result<()> {
        if argumentos.RawSignalStrengthInDBm()? < SENAL_MINIMA_DBM {
            return Ok(());
        }
        for datos in argumentos.Advertisement()?.ManufacturerData()? {
            if datos.CompanyId()? != FABRICANTE_APPLE {
                continue;
            }
            let buffer = datos.Data()?;
            let mut bytes = vec![0u8; buffer.Length()? as usize];
            DataReader::FromBuffer(&buffer)?.ReadBytes(&mut bytes)?;
            if bytes.first() != Some(&TIPO_PROXIMIDAD) {
                continue;
            }
            let mut guarda = ESTADO.lock().unwrap_or_else(|v| v.into_inner());
            let Some(estado) = guarda.as_mut() else { return Ok(()) };
            let repetido = estado.ultimo.as_ref()
                .is_some_and(|(anterior, cuando)| *anterior == bytes && cuando.elapsed() < REPETIR_CADA);
            if repetido {
                return Ok(());
            }
            estado.ultimo = Some((bytes.clone(), Instant::now()));
            let app = estado.app.clone();
            drop(guarda);
            if let Err(error) = app.emit(EVENTO_ANUNCIO, json!({"bytes": bytes})) {
                registro::error("audífonos: avisar el anuncio", error);
            }
        }
        Ok(())
    }

    fn escuchar_anuncios() -> Option<BluetoothLEAdvertisementWatcher> {
        let crear = || -> windows::core::Result<BluetoothLEAdvertisementWatcher> {
            // WinRT · BluetoothLEAdvertisementWatcher (pasivo: solo escucha).
            let observador = BluetoothLEAdvertisementWatcher::new()?;
            observador.SetScanningMode(BluetoothLEScanningMode::Passive)?;
            observador.Received(&TypedEventHandler::<BluetoothLEAdvertisementWatcher, BluetoothLEAdvertisementReceivedEventArgs>::new(
                |_, argumentos| {
                    if let Some(argumentos) = argumentos.as_ref() {
                        let argumentos = argumentos.clone();
                        comun::protegido("audífonos: anuncio", move || al_recibir_anuncio(&argumentos));
                    }
                    Ok(())
                }))?;
            observador.Start()?;
            Ok(observador)
        };
        match crear() {
            Ok(observador) => {
                registro::info("Audífonos: escuchando los anuncios de los AirPods cercanos.");
                Some(observador)
            }
            Err(error) => {
                registro::error("audífonos: escuchar anuncios", error);
                None
            }
        }
    }

    pub fn iniciar(app: AppHandle) {
        comun::hilo_de_servicio("audífonos", move || {
            let propiedades: windows_collections::IIterable<HSTRING> =
                vec![HSTRING::from(CONECTADO), HSTRING::from(CLASE_MAYOR), HSTRING::from(SERVICIO_AUDIO)].into();
            // WinRT · DeviceInformation.CreateWatcher (emparejados por Bluetooth clásico).
            let observador = DeviceInformation::CreateWatcherWithKindAqsFilterAndAdditionalProperties(
                &HSTRING::from(CONSULTA), &propiedades, DeviceInformationKind::AssociationEndpoint)?;
            observador.Added(&TypedEventHandler::<DeviceWatcher, DeviceInformation>::new(|_, dispositivo| {
                if let Some(dispositivo) = dispositivo.as_ref() {
                    let dispositivo = dispositivo.clone();
                    let _ = std::panic::catch_unwind(move || con_estado(|e| {
                        if let Ok(id) = dispositivo.Id() {
                            e.dispositivos.insert(id.to_string(), dispositivo);
                        }
                    }));
                }
                Ok(())
            }))?;
            observador.Updated(&TypedEventHandler::<DeviceWatcher, DeviceInformationUpdate>::new(|_, cambio| {
                if let Some(cambio) = cambio.as_ref() {
                    let cambio = cambio.clone();
                    let _ = std::panic::catch_unwind(move || con_estado(|e| {
                        if let Some(d) = cambio.Id().ok().and_then(|id| e.dispositivos.get(&id.to_string())) {
                            let _ = d.Update(&cambio);
                        }
                    }));
                }
                Ok(())
            }))?;
            observador.Removed(&TypedEventHandler::<DeviceWatcher, DeviceInformationUpdate>::new(|_, cambio| {
                if let Some(cambio) = cambio.as_ref() {
                    let cambio = cambio.clone();
                    let _ = std::panic::catch_unwind(move || con_estado(|e| {
                        if let Ok(id) = cambio.Id() {
                            e.dispositivos.remove(&id.to_string());
                        }
                    }));
                }
                Ok(())
            }))?;
            observador.EnumerationCompleted(&TypedEventHandler::<DeviceWatcher, IInspectable>::new(|_, _| {
                let _ = std::panic::catch_unwind(|| con_estado(|e| e.enumerado = true));
                Ok(())
            }))?;
            *ESTADO.lock().unwrap_or_else(|v| v.into_inner()) =
                Some(Estado { app, dispositivos: HashMap::new(), enumerado: false, anuncios: None, ultimo: None });
            observador.Start()?;
            // El observador vive lo que vive la app (se queda en este hilo de servicio).
            std::mem::forget(observador);
            registro::info("Audífonos: vigilando los Bluetooth emparejados.");
            Ok(())
        });
    }
}
