// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! "Pantalla conectada": las pantallas que hay y el modo de Win + P (extender, duplicar, solo una).
//!
//!   · Qué pantallas están enchufadas (activas o no) y su nombre: QueryDisplayConfig(QDC_ALL_PATHS)
//!     + DisplayConfigGetDeviceInfo(GET_TARGET_NAME).
//!   · El modo de ahora: QueryDisplayConfig(QDC_DATABASE_CURRENT), su "topología".
//!   · Cambiarlo: SetDisplayConfig(SDC_TOPOLOGY_EXTEND / SDC_TOPOLOGY_CLONE), lo mismo que Win + P.
//!
//! No escucha nada por su cuenta: el hilo de la ventana (ventana.rs) compara `firma()` una vez
//! por segundo, junto con la pantalla completa, y avisa con el evento `pantallas`. Los nombres
//! de las pantallas no van al registro.

use serde_json::{json, Value};

/// Las pantallas y el modo: {pantallas: [{id, nombre, integrada}], modo, puedeCambiar}.
pub fn leer() -> Value {
    let pantallas = sistema::pantallas();
    let puede_cambiar = pantallas.len() >= 2;
    json!({
        "pantallas": pantallas.iter().map(|p| json!({"id": p.id, "nombre": p.nombre, "integrada": p.integrada})).collect::<Vec<_>>(),
        "modo": sistema::modo(),
        "puedeCambiar": puede_cambiar,
    })
}

/// Lo que cambia si se enchufa o quita una pantalla, o si cambia el modo (sin nombres).
pub fn firma() -> String {
    let mut ids: Vec<String> = sistema::pantallas().into_iter().map(|p| p.id).collect();
    ids.sort();
    format!("{}|{}", ids.join(","), sistema::modo().unwrap_or("otro"))
}

/// Pone un modo: "extender" o "duplicar" (los de MODOS_PANTALLA en el núcleo).
pub fn cambiar_modo(modo: &str) -> bool {
    let hecho = sistema::cambiar_modo(modo);
    if !hecho {
        crate::registro::aviso(&format!("Pantallas: no se pudo poner el modo {modo}."));
    }
    hecho
}

pub struct Pantalla {
    pub id: String,
    pub nombre: String,
    pub integrada: bool,
}

#[cfg(windows)]
mod sistema {
    use super::Pantalla;
    use windows::Win32::Devices::Display::{
        DisplayConfigGetDeviceInfo, GetDisplayConfigBufferSizes, QueryDisplayConfig, SetDisplayConfig,
        DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME, DISPLAYCONFIG_MODE_INFO, DISPLAYCONFIG_OUTPUT_TECHNOLOGY_DISPLAYPORT_EMBEDDED,
        DISPLAYCONFIG_OUTPUT_TECHNOLOGY_INTERNAL, DISPLAYCONFIG_OUTPUT_TECHNOLOGY_UDI_EMBEDDED, DISPLAYCONFIG_PATH_INFO,
        DISPLAYCONFIG_TARGET_DEVICE_NAME, DISPLAYCONFIG_TOPOLOGY_CLONE, DISPLAYCONFIG_TOPOLOGY_EXTEND, DISPLAYCONFIG_TOPOLOGY_EXTERNAL,
        DISPLAYCONFIG_TOPOLOGY_ID, DISPLAYCONFIG_TOPOLOGY_INTERNAL, QDC_ALL_PATHS, QDC_DATABASE_CURRENT, QUERY_DISPLAY_CONFIG_FLAGS,
        SDC_APPLY, SDC_TOPOLOGY_CLONE, SDC_TOPOLOGY_EXTEND,
    };
    use windows::Win32::Foundation::ERROR_SUCCESS;

    fn caminos(banderas: QUERY_DISPLAY_CONFIG_FLAGS, topologia: Option<*mut DISPLAYCONFIG_TOPOLOGY_ID>) -> Option<Vec<DISPLAYCONFIG_PATH_INFO>> {
        unsafe {
            let (mut n_caminos, mut n_modos) = (0u32, 0u32);
            // Win32 · user32 · GetDisplayConfigBufferSizes + QueryDisplayConfig.
            if GetDisplayConfigBufferSizes(banderas, &mut n_caminos, &mut n_modos) != ERROR_SUCCESS {
                return None;
            }
            let mut lista = vec![DISPLAYCONFIG_PATH_INFO::default(); n_caminos as usize];
            let mut modos = vec![DISPLAYCONFIG_MODE_INFO::default(); n_modos as usize];
            if QueryDisplayConfig(banderas, &mut n_caminos, lista.as_mut_ptr(), &mut n_modos, modos.as_mut_ptr(), topologia) != ERROR_SUCCESS {
                return None;
            }
            lista.truncate(n_caminos as usize);
            Some(lista)
        }
    }

    /// Las pantallas enchufadas (una por salida, aunque no estén activas).
    pub fn pantallas() -> Vec<Pantalla> {
        let mut lista: Vec<Pantalla> = Vec::new();
        for camino in caminos(QDC_ALL_PATHS, None).unwrap_or_default() {
            let destino = camino.targetInfo;
            if !destino.targetAvailable.as_bool() {
                continue;
            }
            let id = format!("{:x}-{:x}-{}", destino.adapterId.HighPart, destino.adapterId.LowPart, destino.id);
            if lista.iter().any(|otra| otra.id == id) {
                continue;
            }
            // Win32 · user32 · DisplayConfigGetDeviceInfo(GET_TARGET_NAME): nombre y conexión.
            let mut nombre = DISPLAYCONFIG_TARGET_DEVICE_NAME::default();
            nombre.header.r#type = DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME;
            nombre.header.size = std::mem::size_of::<DISPLAYCONFIG_TARGET_DEVICE_NAME>() as u32;
            nombre.header.adapterId = destino.adapterId;
            nombre.header.id = destino.id;
            if unsafe { DisplayConfigGetDeviceInfo(&mut nombre.header) } != 0 {
                continue;
            }
            let tecnologia = nombre.outputTechnology;
            let integrada = tecnologia == DISPLAYCONFIG_OUTPUT_TECHNOLOGY_INTERNAL
                || tecnologia == DISPLAYCONFIG_OUTPUT_TECHNOLOGY_DISPLAYPORT_EMBEDDED
                || tecnologia == DISPLAYCONFIG_OUTPUT_TECHNOLOGY_UDI_EMBEDDED;
            let fin = nombre.monitorFriendlyDeviceName.iter().position(|&c| c == 0).unwrap_or(64);
            let texto = String::from_utf16_lossy(&nombre.monitorFriendlyDeviceName[..fin]).trim().to_string();
            lista.push(Pantalla { id, nombre: texto, integrada });
        }
        lista
    }

    /// El modo de Win + P (como lo llama el núcleo), o None si es otro.
    pub fn modo() -> Option<&'static str> {
        let mut topologia = DISPLAYCONFIG_TOPOLOGY_ID::default();
        caminos(QDC_DATABASE_CURRENT, Some(&mut topologia))?;
        match topologia {
            DISPLAYCONFIG_TOPOLOGY_EXTEND => Some("extender"),
            DISPLAYCONFIG_TOPOLOGY_CLONE => Some("duplicar"),
            DISPLAYCONFIG_TOPOLOGY_EXTERNAL => Some("externa"),
            DISPLAYCONFIG_TOPOLOGY_INTERNAL => Some("integrada"),
            _ => None,
        }
    }

    pub fn cambiar_modo(modo: &str) -> bool {
        let topologia = match modo {
            "extender" => SDC_TOPOLOGY_EXTEND,
            "duplicar" => SDC_TOPOLOGY_CLONE,
            _ => return false,
        };
        // Win32 · user32 · SetDisplayConfig (lo mismo que Win + P).
        unsafe { SetDisplayConfig(None, None, SDC_APPLY | topologia) == 0 }
    }
}

#[cfg(not(windows))]
mod sistema {
    use super::Pantalla;
    pub fn pantallas() -> Vec<Pantalla> {
        Vec::new()
    }
    pub fn modo() -> Option<&'static str> {
        None
    }
    pub fn cambiar_modo(_modo: &str) -> bool {
        false
    }
}
