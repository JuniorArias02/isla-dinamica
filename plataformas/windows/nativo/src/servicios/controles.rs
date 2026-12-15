// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Controles (servicio) — el centro de control de la isla en Windows, sin sondeo:
//!
//!   · Wi-Fi y Bluetooth encendidos: `Windows.Devices.Radios` (evento Radio.StateChanged).
//!   · Red conectada: `NetworkInformation` (evento NetworkStatusChanged).
//!     Cada cambio manda el evento `controles` {wifi, bluetooth, brillo, sistema}.
//!   · Lista de redes (solo mientras se ve): la API Wi-Fi nativa (wlanapi). Windows avisa
//!     al terminar de buscar o al conectarse (WlanRegisterNotification) → evento `controles-redes`.
//!     Conectar a una red guardada: WlanConnect con su perfil. A una nueva: se abre la lista
//!     de redes de Windows, que pide la contraseña (la isla nunca la ve).
//!   · Lista de dispositivos Bluetooth emparejados (solo mientras se ve): DeviceWatcher de
//!     Windows.Devices.Enumeration → evento `controles-dispositivos`. Windows no deja
//!     conectar unos audífonos desde otra app: tocar uno abre los ajustes de Bluetooth.
//!   · Brillo de cada pantalla: servicios/brillo.rs (portátil por WMI, monitores por DDC/CI).
//!     Windows no avisa sus cambios: se lee solo al pedir el estado (al abrir la página).
//!   · Bloquear (LockWorkStation), suspender (SetSuspendState) y apagar (el cuadro "Apagar
//!     Windows" del propio Windows, donde también se elige reiniciar).
//!
//! Privacidad: nunca se registran nombres de redes ni de dispositivos.

pub const EVENTO: &str = "controles";
pub const EVENTO_REDES: &str = "controles-redes";
pub const EVENTO_DISPOSITIVOS: &str = "controles-dispositivos";

#[cfg(windows)]
pub use windows_impl::*;

#[cfg(not(windows))]
mod sin_windows {
    use serde_json::Value;
    use tauri::AppHandle;
    pub fn iniciar(_app: AppHandle) {}
    pub fn estado() -> Value {
        Value::Null
    }
    pub fn alternar_radio(_tipo: &str) {}
    pub fn vigilar_redes(_app: AppHandle) {}
    pub fn dejar_de_vigilar_redes() {}
    pub fn conectar_red(_nombre: &str) {}
    pub fn vigilar_dispositivos(_app: AppHandle) {}
    pub fn dejar_de_vigilar_dispositivos() {}
    pub fn bloquear() {}
    pub fn suspender() {}
    pub fn apagar() {}
}
#[cfg(not(windows))]
pub use sin_windows::*;

#[cfg(windows)]
mod windows_impl {
    use super::{EVENTO, EVENTO_DISPOSITIVOS, EVENTO_REDES};
    use crate::registro;
    use crate::servicios::{brillo, comun};
    use serde_json::{json, Value};
    use std::collections::HashMap;
    use std::sync::Mutex;
    use tauri::{AppHandle, Emitter};
    use windows::core::{IInspectable, Interface, GUID, HSTRING, PCWSTR};
    use windows::Devices::Enumeration::{DeviceInformation, DeviceInformationKind, DeviceInformationUpdate, DeviceWatcher};
    use windows::Devices::Radios::{Radio, RadioKind, RadioState};
    use windows::Foundation::{IReference, TypedEventHandler};
    use windows::Networking::Connectivity::{NetworkInformation, NetworkStatusChangedEventHandler};
    use windows::Win32::Foundation::{ERROR_ACCESS_DENIED, HANDLE, LUID};
    use windows::Win32::NetworkManagement::WiFi::{
        wlan_connection_mode_profile, wlan_notification_acm_connection_complete, wlan_notification_acm_disconnected,
        wlan_notification_acm_scan_complete, wlan_notification_acm_scan_fail, wlan_notification_acm_scan_list_refresh,
        dot11_BSS_type_any, WlanCloseHandle, WlanConnect, WlanEnumInterfaces, WlanFreeMemory, WlanGetAvailableNetworkList,
        WlanOpenHandle, WlanRegisterNotification, WlanScan, L2_NOTIFICATION_DATA, WLAN_AVAILABLE_NETWORK_CONNECTED,
        WLAN_AVAILABLE_NETWORK_HAS_PROFILE, WLAN_AVAILABLE_NETWORK_LIST, WLAN_CONNECTION_PARAMETERS,
        WLAN_INTERFACE_INFO_LIST, WLAN_NOTIFICATION_SOURCE_ACM,
    };
    use windows::Win32::Security::{
        AdjustTokenPrivileges, LookupPrivilegeValueW, LUID_AND_ATTRIBUTES, SE_PRIVILEGE_ENABLED, SE_SHUTDOWN_NAME,
        TOKEN_ADJUST_PRIVILEGES, TOKEN_PRIVILEGES, TOKEN_QUERY,
    };
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};
    use windows::Win32::System::Power::SetSuspendState;
    use windows::Win32::System::Shutdown::LockWorkStation;
    use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};
    use windows::Win32::UI::Shell::{IShellDispatch, Shell};

    /// Versión 2 de la API Wi-Fi (Windows Vista en adelante).
    const VERSION_WLAN: u32 = 2;
    /// Redes que se muestran como mucho.
    const MAXIMO_REDES: usize = 20;
    /// Protocolo Bluetooth clásico (audífonos, teclados…) en las consultas de Windows.
    const CONSULTA_BLUETOOTH: &str = "System.Devices.Aep.ProtocolId:=\"{e0cbf06c-cd8b-4647-bb8a-263b43f0f974}\" \
        AND System.Devices.Aep.IsPaired:=System.StructuredQueryType.Boolean#True";
    const PROPIEDAD_CONECTADO: &str = "System.Devices.Aep.IsConnected";

    // ───────────────────────── Estado (Wi-Fi, Bluetooth, brillo) ─────────────────────────

    /// Las radios de Wi-Fi y Bluetooth (se buscan una vez al arrancar).
    static RADIOS: Mutex<Vec<Radio>> = Mutex::new(Vec::new());

    fn radio(tipo: RadioKind) -> Option<Radio> {
        let radios = RADIOS.lock().unwrap_or_else(|v| v.into_inner());
        radios.iter().find(|r| r.Kind().ok() == Some(tipo)).cloned()
    }

    fn encendida(radio: &Radio) -> bool {
        radio.State().ok() == Some(RadioState::On)
    }

    /// Nombre de la red Wi-Fi conectada (no se registra nunca).
    fn red_conectada() -> Option<String> {
        // WinRT · NetworkInformation.GetInternetConnectionProfile → WlanConnectionProfileDetails.
        let perfil = NetworkInformation::GetInternetConnectionProfile().ok()?;
        if !perfil.IsWlanConnectionProfile().ok()? {
            return None;
        }
        let nombre = perfil.WlanConnectionProfileDetails().ok()?.GetConnectedSsid().ok()?.to_string();
        (!nombre.is_empty()).then_some(nombre)
    }

    /// {wifi: {activo, red}|null, bluetooth: {activo}|null, sistema}: lo que Windows avisa al cambiar.
    fn estado_radios() -> Value {
        let wifi = radio(RadioKind::WiFi).map(|r| {
            let activo = encendida(&r);
            json!({"activo": activo, "red": if activo { red_conectada() } else { None }})
        });
        let bluetooth = radio(RadioKind::Bluetooth).map(|r| json!({"activo": encendida(&r)}));
        json!({
            "wifi": wifi,
            "bluetooth": bluetooth,
            "sistema": {"bloquear": true, "suspender": true, "apagar": true},
        })
    }

    /// Todo, con el brillo de cada pantalla: {…, brillo: {pantallas: [{id, nombre, nivel}]}|null}.
    /// Lento si hay monitores por DDC/CI: solo al pedirlo la interfaz.
    pub fn estado() -> Value {
        let mut estado = estado_radios();
        let pantallas = brillo::pantallas();
        let brillo = (pantallas.as_array().is_some_and(|lista| !lista.is_empty())).then(|| json!({"pantallas": pantallas}));
        if let Some(objeto) = estado.as_object_mut() {
            objeto.insert("brillo".into(), brillo.unwrap_or(Value::Null));
        }
        estado
    }

    /// Los cambios de radio o de red no tocan el brillo: no se relee (DDC/CI es lento).
    fn avisar(app: &AppHandle) {
        if let Err(error) = app.emit(EVENTO, estado_radios()) {
            registro::error("controles: avisar a la interfaz", error);
        }
    }

    pub fn iniciar(app: AppHandle) {
        comun::hilo_de_servicio("controles", move || {
            // WinRT · Radio.GetRadiosAsync: las radios del equipo (Wi-Fi, Bluetooth, móvil…).
            let radios = Radio::GetRadiosAsync()?.join()?;
            let mut propias = Vec::new();
            for radio in radios {
                if !matches!(radio.Kind(), Ok(RadioKind::WiFi) | Ok(RadioKind::Bluetooth)) {
                    continue;
                }
                let app = app.clone();
                // WinRT · Radio.StateChanged: se encendió o se apagó.
                radio.StateChanged(&TypedEventHandler::<Radio, IInspectable>::new(move |_, _| {
                    comun::protegido("controles: radio cambió", || {
                        avisar(&app);
                        Ok(())
                    });
                    Ok(())
                }))?;
                propias.push(radio);
            }
            *RADIOS.lock().unwrap_or_else(|v| v.into_inner()) = propias;

            // WinRT · NetworkInformation.NetworkStatusChanged (evento estático: vive lo que la app).
            let app_red = app.clone();
            NetworkInformation::NetworkStatusChanged(&NetworkStatusChangedEventHandler::new(move |_| {
                comun::protegido("controles: red cambió", || {
                    avisar(&app_red);
                    Ok(())
                });
                Ok(())
            }))?;
            registro::info("Controles: escuchando las radios y la red.");
            avisar(&app);
            Ok(())
        });
    }

    /// Enciende o apaga el Wi-Fi ("wifi") o el Bluetooth ("bluetooth").
    pub fn alternar_radio(tipo: &str) {
        let tipo = if tipo == "wifi" { RadioKind::WiFi } else { RadioKind::Bluetooth };
        let Some(radio) = radio(tipo) else { return };
        let cambiar = || -> windows::core::Result<()> {
            // WinRT · Radio.RequestAccessAsync + SetStateAsync.
            Radio::RequestAccessAsync()?.join()?;
            let nuevo = if encendida(&radio) { RadioState::Off } else { RadioState::On };
            radio.SetStateAsync(nuevo)?.join()?;
            Ok(())
        };
        if let Err(error) = cambiar() {
            registro::error("controles: cambiar la radio", error);
        }
    }

    // ───────────────────────── Lista de redes Wi-Fi ─────────────────────────

    struct Wlan {
        manejador: HANDLE,
        interfaz: GUID,
        app: AppHandle,
        /// Nombre de red → perfil guardado de Windows (para conectar sin contraseña).
        perfiles: HashMap<String, String>,
    }
    // El manejador de wlanapi se puede usar desde cualquier hilo.
    unsafe impl Send for Wlan {}

    static WLAN: Mutex<Option<Wlan>> = Mutex::new(None);

    fn texto_utf16(texto: &[u16]) -> String {
        let fin = texto.iter().position(|&c| c == 0).unwrap_or(texto.len());
        String::from_utf16_lossy(&texto[..fin])
    }

    /// Las redes que se ven ahora: {redes: [{nombre, senal, segura, conectada, guardada}], bloqueado}.
    fn leer_redes(wlan: &mut Wlan) -> Value {
        let mut lista: *mut WLAN_AVAILABLE_NETWORK_LIST = std::ptr::null_mut();
        // wlanapi · WlanGetAvailableNetworkList (se libera con WlanFreeMemory).
        let resultado = unsafe { WlanGetAvailableNetworkList(wlan.manejador, &wlan.interfaz, 0, None, &mut lista) };
        if resultado != 0 || lista.is_null() {
            // Windows 11 pide permiso de ubicación para ver las redes.
            let bloqueado = resultado == ERROR_ACCESS_DENIED.0;
            if !bloqueado {
                registro::error("controles: lista de redes", format!("WlanGetAvailableNetworkList = {resultado}"));
            }
            return json!({"redes": [], "bloqueado": bloqueado});
        }
        let mut redes: HashMap<String, (u32, bool, bool, bool)> = HashMap::new();
        wlan.perfiles.clear();
        unsafe {
            let filas = std::slice::from_raw_parts((*lista).Network.as_ptr(), (*lista).dwNumberOfItems as usize);
            for red in filas {
                let largo = (red.dot11Ssid.uSSIDLength as usize).min(red.dot11Ssid.ucSSID.len());
                let nombre = String::from_utf8_lossy(&red.dot11Ssid.ucSSID[..largo]).to_string();
                if nombre.is_empty() {
                    continue;
                }
                let guardada = red.dwFlags & WLAN_AVAILABLE_NETWORK_HAS_PROFILE != 0;
                if guardada {
                    wlan.perfiles.insert(nombre.clone(), texto_utf16(&red.strProfileName));
                }
                let entrada = redes.entry(nombre).or_insert((0, false, false, false));
                entrada.0 = entrada.0.max(red.wlanSignalQuality);
                entrada.1 |= red.bSecurityEnabled.as_bool();
                entrada.2 |= red.dwFlags & WLAN_AVAILABLE_NETWORK_CONNECTED != 0;
                entrada.3 |= guardada;
            }
            WlanFreeMemory(lista as *const _);
        }
        let mut redes: Vec<_> = redes.into_iter().collect();
        // Primero la conectada, después las guardadas y luego por señal.
        redes.sort_by(|a, b| (b.1 .2, b.1 .3, b.1 .0).cmp(&(a.1 .2, a.1 .3, a.1 .0)));
        let redes: Vec<Value> = redes.into_iter().take(MAXIMO_REDES).map(|(nombre, (senal, segura, conectada, guardada))| {
            json!({"nombre": nombre, "senal": senal, "segura": segura, "conectada": conectada, "guardada": guardada})
        }).collect();
        json!({"redes": redes, "bloqueado": false})
    }

    fn emitir_redes() {
        let mut guarda = WLAN.lock().unwrap_or_else(|v| v.into_inner());
        let Some(wlan) = guarda.as_mut() else { return };
        let datos = leer_redes(wlan);
        let app = wlan.app.clone();
        drop(guarda);
        if let Err(error) = app.emit(EVENTO_REDES, datos) {
            registro::error("controles: avisar las redes", error);
        }
    }

    /// wlanapi llama aquí (en su propio hilo) al terminar de buscar o al conectarse.
    unsafe extern "system" fn al_avisar_wlan(datos: *mut L2_NOTIFICATION_DATA, _contexto: *mut core::ffi::c_void) {
        if datos.is_null() || (*datos).NotificationSource != WLAN_NOTIFICATION_SOURCE_ACM {
            return;
        }
        let codigo = (*datos).NotificationCode as i32;
        let cambio_lista = [wlan_notification_acm_scan_complete, wlan_notification_acm_scan_fail,
            wlan_notification_acm_scan_list_refresh].iter().any(|c| c.0 == codigo);
        let cambio_conexion = [wlan_notification_acm_connection_complete, wlan_notification_acm_disconnected]
            .iter().any(|c| c.0 == codigo);
        if cambio_lista || cambio_conexion {
            let _ = std::panic::catch_unwind(emitir_redes);
        }
    }

    /// Empieza a vigilar las redes: busca y avisa cada vez que Windows termina de buscar.
    pub fn vigilar_redes(app: AppHandle) {
        dejar_de_vigilar_redes();
        let abrir = || -> Result<Wlan, String> {
            let mut version = 0u32;
            let mut manejador = HANDLE::default();
            // wlanapi · WlanOpenHandle / WlanEnumInterfaces.
            let resultado = unsafe { WlanOpenHandle(VERSION_WLAN, None, &mut version, &mut manejador) };
            if resultado != 0 {
                return Err(format!("WlanOpenHandle = {resultado}"));
            }
            let mut interfaces: *mut WLAN_INTERFACE_INFO_LIST = std::ptr::null_mut();
            let resultado = unsafe { WlanEnumInterfaces(manejador, None, &mut interfaces) };
            let interfaz = unsafe {
                if resultado != 0 || interfaces.is_null() || (*interfaces).dwNumberOfItems == 0 {
                    None
                } else {
                    Some((*interfaces).InterfaceInfo[0].InterfaceGuid)
                }
            };
            if !interfaces.is_null() {
                unsafe { WlanFreeMemory(interfaces as *const _) };
            }
            let Some(interfaz) = interfaz else {
                unsafe { WlanCloseHandle(manejador, None) };
                return Err("sin tarjeta Wi-Fi".into());
            };
            // wlanapi · WlanRegisterNotification (ACM: búsquedas y conexiones) + WlanScan.
            unsafe {
                WlanRegisterNotification(manejador, WLAN_NOTIFICATION_SOURCE_ACM, true, Some(al_avisar_wlan), None, None, None);
                WlanScan(manejador, &interfaz, None, None, None);
            }
            Ok(Wlan { manejador, interfaz, app, perfiles: HashMap::new() })
        };
        match abrir() {
            Ok(wlan) => {
                *WLAN.lock().unwrap_or_else(|v| v.into_inner()) = Some(wlan);
                // Lo que ya se conoce, sin esperar a que termine la búsqueda.
                emitir_redes();
            }
            Err(error) => registro::error("controles: vigilar las redes", error),
        }
    }

    pub fn dejar_de_vigilar_redes() {
        let anterior = WLAN.lock().unwrap_or_else(|v| v.into_inner()).take();
        if let Some(wlan) = anterior {
            // wlanapi · WlanCloseHandle (también quita el aviso).
            unsafe { WlanCloseHandle(wlan.manejador, None) };
        }
    }

    /// Conecta a una red guardada; si no está guardada, abre la lista de Windows (pide la clave).
    pub fn conectar_red(nombre: &str) {
        let guarda = WLAN.lock().unwrap_or_else(|v| v.into_inner());
        let datos = guarda.as_ref().and_then(|w| w.perfiles.get(nombre).map(|p| (w.manejador, w.interfaz, p.clone())));
        drop(guarda);
        let Some((manejador, interfaz, perfil)) = datos else {
            comun::abrir_con_windows("ms-availablenetworks:");
            return;
        };
        let perfil = HSTRING::from(perfil);
        let parametros = WLAN_CONNECTION_PARAMETERS {
            wlanConnectionMode: wlan_connection_mode_profile,
            strProfile: PCWSTR(perfil.as_ptr()),
            pDot11Ssid: std::ptr::null_mut(),
            pDesiredBssidList: std::ptr::null_mut(),
            dot11BssType: dot11_BSS_type_any,
            dwFlags: 0,
        };
        // wlanapi · WlanConnect con el perfil guardado.
        let resultado = unsafe { WlanConnect(manejador, &interfaz, &parametros, None) };
        if resultado != 0 {
            registro::error("controles: conectar a la red", format!("WlanConnect = {resultado}"));
        }
    }

    // ───────────────────────── Lista de dispositivos Bluetooth ─────────────────────────

    struct Vigia {
        observador: DeviceWatcher,
        dispositivos: HashMap<String, DeviceInformation>,
        enumerado: bool,
        app: AppHandle,
    }
    // Los objetos WinRT de Windows.Devices.Enumeration son ágiles.
    unsafe impl Send for Vigia {}

    static VIGIA: Mutex<Option<Vigia>> = Mutex::new(None);

    fn conectado(dispositivo: &DeviceInformation) -> bool {
        dispositivo.Properties().ok()
            .and_then(|p| p.Lookup(&HSTRING::from(PROPIEDAD_CONECTADO)).ok())
            .and_then(|valor| valor.cast::<IReference<bool>>().ok())
            .and_then(|valor| valor.Value().ok())
            .unwrap_or(false)
    }

    /// Avisa la lista (cuando Windows ya terminó de dar la primera).
    fn emitir_dispositivos() {
        let guarda = VIGIA.lock().unwrap_or_else(|v| v.into_inner());
        let Some(vigia) = guarda.as_ref() else { return };
        if !vigia.enumerado {
            return;
        }
        let mut lista: Vec<Value> = vigia.dispositivos.iter().map(|(id, d)| json!({
            "ruta": id,
            "nombre": d.Name().map(|n| n.to_string()).unwrap_or_default(),
            "conectado": conectado(d),
            "emparejado": true,
        })).collect();
        lista.sort_by_key(|d| (!d["conectado"].as_bool().unwrap_or(false), d["nombre"].as_str().unwrap_or("").to_lowercase()));
        let app = vigia.app.clone();
        drop(guarda);
        if let Err(error) = app.emit(EVENTO_DISPOSITIVOS, lista) {
            registro::error("controles: avisar los dispositivos", error);
        }
    }

    fn con_vigia(cambio: impl FnOnce(&mut Vigia)) {
        if let Some(vigia) = VIGIA.lock().unwrap_or_else(|v| v.into_inner()).as_mut() {
            cambio(vigia);
        }
        emitir_dispositivos();
    }

    pub fn vigilar_dispositivos(app: AppHandle) {
        dejar_de_vigilar_dispositivos();
        let crear = || -> windows::core::Result<()> {
            let propiedades: windows_collections::IIterable<HSTRING> = vec![HSTRING::from(PROPIEDAD_CONECTADO)].into();
            // WinRT · DeviceInformation.CreateWatcher (emparejados por Bluetooth clásico).
            let observador = DeviceInformation::CreateWatcherWithKindAqsFilterAndAdditionalProperties(
                &HSTRING::from(CONSULTA_BLUETOOTH), &propiedades, DeviceInformationKind::AssociationEndpoint)?;
            observador.Added(&TypedEventHandler::<DeviceWatcher, DeviceInformation>::new(|_, dispositivo| {
                if let Some(dispositivo) = dispositivo.as_ref() {
                    let dispositivo = dispositivo.clone();
                    let _ = std::panic::catch_unwind(move || con_vigia(|v| {
                        if let Ok(id) = dispositivo.Id() {
                            v.dispositivos.insert(id.to_string(), dispositivo);
                        }
                    }));
                }
                Ok(())
            }))?;
            observador.Updated(&TypedEventHandler::<DeviceWatcher, DeviceInformationUpdate>::new(|_, cambio| {
                if let Some(cambio) = cambio.as_ref() {
                    let cambio = cambio.clone();
                    let _ = std::panic::catch_unwind(move || con_vigia(|v| {
                        if let Some(d) = cambio.Id().ok().and_then(|id| v.dispositivos.get(&id.to_string())) {
                            let _ = d.Update(&cambio);
                        }
                    }));
                }
                Ok(())
            }))?;
            observador.Removed(&TypedEventHandler::<DeviceWatcher, DeviceInformationUpdate>::new(|_, cambio| {
                if let Some(cambio) = cambio.as_ref() {
                    let cambio = cambio.clone();
                    let _ = std::panic::catch_unwind(move || con_vigia(|v| {
                        if let Ok(id) = cambio.Id() {
                            v.dispositivos.remove(&id.to_string());
                        }
                    }));
                }
                Ok(())
            }))?;
            observador.EnumerationCompleted(&TypedEventHandler::<DeviceWatcher, IInspectable>::new(|_, _| {
                let _ = std::panic::catch_unwind(|| con_vigia(|v| v.enumerado = true));
                Ok(())
            }))?;
            *VIGIA.lock().unwrap_or_else(|v| v.into_inner()) =
                Some(Vigia { observador: observador.clone(), dispositivos: HashMap::new(), enumerado: false, app });
            observador.Start()?;
            Ok(())
        };
        if let Err(error) = crear() {
            registro::error("controles: vigilar los dispositivos", error);
        }
    }

    pub fn dejar_de_vigilar_dispositivos() {
        let anterior = VIGIA.lock().unwrap_or_else(|v| v.into_inner()).take();
        if let Some(vigia) = anterior {
            if let Err(error) = vigia.observador.Stop() {
                registro::error("controles: dejar de vigilar los dispositivos", error);
            }
        }
    }

    // ───────────────────────── Bloquear, suspender, apagar ─────────────────────────

    pub fn bloquear() {
        // Win32 · user32 · LockWorkStation.
        if let Err(error) = unsafe { LockWorkStation() } {
            registro::error("controles: bloquear", error);
        }
    }

    /// Suspender pide el permiso de apagado del propio proceso (lo tiene todo usuario, apagado).
    fn permitir_apagado() -> windows::core::Result<()> {
        unsafe {
            // advapi32 · OpenProcessToken + LookupPrivilegeValueW + AdjustTokenPrivileges.
            let mut ficha = HANDLE::default();
            OpenProcessToken(GetCurrentProcess(), TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY, &mut ficha)?;
            let mut luid = LUID::default();
            LookupPrivilegeValueW(PCWSTR::null(), SE_SHUTDOWN_NAME, &mut luid)?;
            let permisos = TOKEN_PRIVILEGES {
                PrivilegeCount: 1,
                Privileges: [LUID_AND_ATTRIBUTES { Luid: luid, Attributes: SE_PRIVILEGE_ENABLED }],
            };
            let resultado = AdjustTokenPrivileges(ficha, false, Some(&permisos), 0, None, None);
            let _ = windows::Win32::Foundation::CloseHandle(ficha);
            resultado
        }
    }

    pub fn suspender() {
        if let Err(error) = permitir_apagado() {
            registro::error("controles: permiso para suspender", error);
        }
        // powrprof · SetSuspendState(no hibernar, sin forzar, con eventos de despertar).
        if !unsafe { SetSuspendState(false, false, false) } {
            registro::error("controles: suspender", windows::core::Error::from_thread());
        }
    }

    /// El cuadro "Apagar Windows" de siempre: ahí se elige apagar, reiniciar o suspender.
    pub fn apagar() {
        let abrir = || -> windows::core::Result<()> {
            let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
            // Shell · IShellDispatch.ShutdownWindows (Shell.Application).
            let shell: IShellDispatch = unsafe { CoCreateInstance(&Shell, None, CLSCTX_ALL)? };
            unsafe { shell.ShutdownWindows() }
        };
        if let Err(error) = abrir() {
            registro::error("controles: apagar", error);
        }
    }
}
