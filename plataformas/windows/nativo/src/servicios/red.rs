// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! "Sin internet" / "Conectado" y la VPN (como en Ubuntu, nucleo/dominio/red.js).
//!
//!   · Si hay internet y por dónde: `NetworkInformation.GetInternetConnectionProfile` y su nivel
//!     de conexión (evento NetworkStatusChanged, sin sondeo).
//!   · Si el usuario lo quiso (Wi-Fi apagado o modo avión): la radio Wi-Fi (`Windows.Devices.Radios`).
//!   · La VPN: los adaptadores encendidos que son de VPN (GetAdaptersAddresses: túnel, PPP o su
//!     descripción).
//!
//! Evento `red` {enLinea, propio, tipo, red, vpn} con cada cambio. Los nombres de las redes y de
//! la VPN nunca van al registro.

use serde_json::Value;

/// El estado de ahora (también lo pide la interfaz al encender el aviso).
pub fn estado() -> Value {
    sistema::estado()
}

pub fn iniciar(app: tauri::AppHandle) {
    sistema::iniciar(app);
}

/// ¿Este adaptador es una VPN? Por su tipo (PPP 23, túnel 131, virtual 53) o su descripción.
pub fn es_vpn(tipo: u32, descripcion: &str) -> bool {
    if matches!(tipo, 23 | 131) {
        return true;
    }
    let descripcion = descripcion.to_lowercase();
    ["vpn", "wireguard", "wintun", "openvpn", "tap-windows", "nordlynx", "anyconnect", "fortinet", "globalprotect", "tailscale"]
        .iter()
        .any(|parte| descripcion.contains(parte))
        || (tipo == 53 && descripcion.contains("virtual private"))
}

#[cfg(windows)]
mod sistema {
    use crate::registro;
    use crate::servicios::comun;
    use serde_json::{json, Value};
    use tauri::{AppHandle, Emitter};
    use windows::Devices::Radios::{Radio, RadioKind, RadioState};
    use windows::Networking::Connectivity::{NetworkConnectivityLevel, NetworkInformation, NetworkStatusChangedEventHandler};

    const EVENTO: &str = "red";

    fn wifi_apagado() -> bool {
        // WinRT · Radio.GetRadiosAsync: ¿la radio Wi-Fi está apagada (o en modo avión)?
        let Ok(radios) = Radio::GetRadiosAsync().and_then(|op| op.join()) else { return false };
        radios.into_iter().any(|radio| radio.Kind().ok() == Some(RadioKind::WiFi) && radio.State().ok() != Some(RadioState::On))
    }

    pub fn estado() -> Value {
        // WinRT · NetworkInformation.GetInternetConnectionProfile + GetNetworkConnectivityLevel.
        let perfil = NetworkInformation::GetInternetConnectionProfile().ok();
        let en_linea = perfil
            .as_ref()
            .and_then(|p| p.GetNetworkConnectivityLevel().ok())
            .is_some_and(|nivel| nivel == NetworkConnectivityLevel::InternetAccess);
        let es_wifi = perfil.as_ref().and_then(|p| p.IsWlanConnectionProfile().ok()).unwrap_or(false);
        let nombre = perfil.as_ref().and_then(|p| {
            if es_wifi {
                p.WlanConnectionProfileDetails().ok()?.GetConnectedSsid().ok().map(|t| t.to_string())
            } else {
                p.ProfileName().ok().map(|t| t.to_string())
            }
        });
        let tipo = perfil.as_ref().map(|_| if es_wifi { "wifi" } else { "cable" });
        json!({
            "enLinea": en_linea,
            "propio": !en_linea && wifi_apagado(),
            "tipo": tipo,
            "red": nombre.filter(|n| !n.is_empty()),
            "vpn": vpn_activa(),
        })
    }

    /// El nombre del primer adaptador de VPN encendido.
    fn vpn_activa() -> Option<String> {
        use windows::Win32::NetworkManagement::IpHelper::{GetAdaptersAddresses, GAA_FLAG_SKIP_ANYCAST, GAA_FLAG_SKIP_MULTICAST, IP_ADAPTER_ADDRESSES_LH};
        use windows::Win32::NetworkManagement::Ndis::IfOperStatusUp;
        let mut tamano = 16 * 1024u32;
        let mut memoria = vec![0u8; tamano as usize];
        // Win32 · iphlpapi · GetAdaptersAddresses (dos intentos si falta memoria).
        for _ in 0..2 {
            let resultado = unsafe {
                GetAdaptersAddresses(0 /* AF_UNSPEC: IPv4 e IPv6 */, GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST, None,
                    Some(memoria.as_mut_ptr() as *mut IP_ADAPTER_ADDRESSES_LH), &mut tamano)
            };
            if resultado == 111 {
                memoria = vec![0u8; tamano as usize];
                continue;
            }
            if resultado != 0 {
                return None;
            }
            let mut actual = memoria.as_ptr() as *const IP_ADAPTER_ADDRESSES_LH;
            while !actual.is_null() {
                let adaptador = unsafe { &*actual };
                if adaptador.OperStatus == IfOperStatusUp {
                    let descripcion = unsafe { adaptador.Description.to_string() }.unwrap_or_default();
                    if super::es_vpn(adaptador.IfType, &descripcion) {
                        let nombre = unsafe { adaptador.FriendlyName.to_string() }.unwrap_or_default();
                        return Some(if nombre.is_empty() { descripcion } else { nombre });
                    }
                }
                actual = adaptador.Next;
            }
            return None;
        }
        None
    }

    pub fn iniciar(app: AppHandle) {
        comun::hilo_de_servicio("red", move || {
            // WinRT · NetworkInformation.NetworkStatusChanged (evento estático: vive lo que la app).
            NetworkInformation::NetworkStatusChanged(&NetworkStatusChangedEventHandler::new(move |_| {
                comun::protegido("red: cambió", || {
                    if let Err(error) = app.emit(EVENTO, estado()) {
                        registro::error("red: avisar a la interfaz", error);
                    }
                    Ok(())
                });
                Ok(())
            }))?;
            registro::info("Red: escuchando internet y la VPN.");
            Ok(())
        });
    }
}

#[cfg(not(windows))]
mod sistema {
    use serde_json::Value;
    pub fn estado() -> Value {
        Value::Null
    }
    pub fn iniciar(_app: tauri::AppHandle) {}
}

#[cfg(test)]
mod pruebas {
    use super::es_vpn;

    #[test]
    fn adaptadores_de_vpn() {
        assert!(es_vpn(23, "WAN Miniport (PPTP)"));
        assert!(es_vpn(53, "WireGuard Tunnel"));
        assert!(es_vpn(6, "TAP-Windows Adapter V9"));
        assert!(!es_vpn(6, "Intel(R) Ethernet Connection"));
        assert!(!es_vpn(71, "Intel(R) Wi-Fi 6 AX201"));
    }
}
