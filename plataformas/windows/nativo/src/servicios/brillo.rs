// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Brillo (servicio) — el brillo de cada pantalla, para una barra por pantalla en el centro
//! de control:
//!
//!   · Pantalla del portátil: WMI (root\WMI · WmiMonitorBrightness / WmiSetBrightness).
//!   · Monitores externos: DDC/CI, la vía por la que el PC habla con el menú del monitor
//!     (Dxva2 · GetPhysicalMonitorsFromHMONITOR, GetMonitorBrightness, SetMonitorBrightness).
//!     Un monitor sin DDC/CI (o con DDC/CI apagado en su menú) no tiene barra.
//!   · Nombre de cada monitor e interna o externa: QueryDisplayConfig + DisplayConfigGetDeviceInfo.
//!
//! Windows no avisa cuando cambia el brillo y DDC/CI es lento (decenas de milisegundos por
//! monitor): se lee solo cuando la interfaz lo pide (al abrir la página de controles), nunca
//! en segundo plano. Las lecturas y escrituras por DDC/CI van de una en una (un candado).
//!
//! Privacidad: los nombres de los monitores no se registran.

#[cfg(windows)]
pub use windows_impl::*;

#[cfg(not(windows))]
mod sin_windows {
    use serde_json::{json, Value};

    pub fn pantallas() -> Value {
        json!([])
    }
    pub fn establecer(_id: Option<&str>, _nivel: f64) {}
}
#[cfg(not(windows))]
pub use sin_windows::*;

#[cfg(windows)]
mod windows_impl {
    use crate::{registro, wmi};
    use serde_json::{json, Value};
    use std::collections::HashMap;
    use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
    use std::sync::Mutex;
    use windows::core::{BOOL, BSTR};
    use windows::Win32::Devices::Display::{
        DestroyPhysicalMonitors, DisplayConfigGetDeviceInfo, GetDisplayConfigBufferSizes, GetMonitorBrightness,
        GetNumberOfPhysicalMonitorsFromHMONITOR, GetPhysicalMonitorsFromHMONITOR, QueryDisplayConfig, SetMonitorBrightness,
        DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME, DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME, DISPLAYCONFIG_MODE_INFO,
        DISPLAYCONFIG_OUTPUT_TECHNOLOGY_DISPLAYPORT_EMBEDDED, DISPLAYCONFIG_OUTPUT_TECHNOLOGY_INTERNAL,
        DISPLAYCONFIG_OUTPUT_TECHNOLOGY_UDI_EMBEDDED, DISPLAYCONFIG_PATH_INFO, DISPLAYCONFIG_SOURCE_DEVICE_NAME,
        DISPLAYCONFIG_TARGET_DEVICE_NAME, PHYSICAL_MONITOR, QDC_ONLY_ACTIVE_PATHS,
    };
    use windows::Win32::Foundation::{ERROR_SUCCESS, LPARAM, RECT};
    use windows::Win32::Graphics::Gdi::{EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFO, MONITORINFOEXW};
    use windows::Win32::System::Variant::{VARENUM, VARIANT, VT_I4, VT_UI1};
    use windows::Win32::System::Wmi::WBEM_GENERIC_FLAG_TYPE;

    /// Id de la pantalla del portátil (la de WMI).
    const ID_INTERNA: &str = "interna";
    /// DDC/CI a veces no contesta a la primera (el monitor está ocupado): un intento más.
    const INTENTOS_DDC: usize = 2;

    /// Una lectura o escritura por DDC/CI a la vez (el canal del monitor es uno solo).
    static DDC: Mutex<()> = Mutex::new(());
    /// Mínimo y máximo de cada monitor externo (de la última lectura), para no releerlos al ponerlo.
    static RANGOS: Mutex<Option<HashMap<String, (u32, u32)>>> = Mutex::new(None);
    /// "Sin brillo del portátil" se registra una vez (en un PC de escritorio pasa siempre).
    static AVISADO_SIN_WMI: AtomicBool = AtomicBool::new(false);
    /// Cuántas pantallas con brillo había (se registra solo cuando cambia: se lee al abrir la página).
    static ULTIMA_CUENTA: AtomicUsize = AtomicUsize::new(usize::MAX);

    // ───────────────────────── Nombres (QueryDisplayConfig) ─────────────────────────

    /// Lo que Windows sabe de cada salida activa: "\\.\DISPLAY1" → (nombre, es interna).
    fn monitores_conocidos() -> HashMap<String, (String, bool)> {
        let mut conocidos = HashMap::new();
        unsafe {
            let (mut n_caminos, mut n_modos) = (0u32, 0u32);
            // Win32 · GetDisplayConfigBufferSizes + QueryDisplayConfig: las salidas activas.
            if GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, &mut n_caminos, &mut n_modos) != ERROR_SUCCESS {
                return conocidos;
            }
            let mut caminos = vec![DISPLAYCONFIG_PATH_INFO::default(); n_caminos as usize];
            let mut modos = vec![DISPLAYCONFIG_MODE_INFO::default(); n_modos as usize];
            if QueryDisplayConfig(QDC_ONLY_ACTIVE_PATHS, &mut n_caminos, caminos.as_mut_ptr(), &mut n_modos,
                modos.as_mut_ptr(), None) != ERROR_SUCCESS {
                return conocidos;
            }
            for camino in caminos.iter().take(n_caminos as usize) {
                // Win32 · DisplayConfigGetDeviceInfo(GET_SOURCE_NAME): "\\.\DISPLAY1".
                let mut origen = DISPLAYCONFIG_SOURCE_DEVICE_NAME::default();
                origen.header.r#type = DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME;
                origen.header.size = std::mem::size_of::<DISPLAYCONFIG_SOURCE_DEVICE_NAME>() as u32;
                origen.header.adapterId = camino.sourceInfo.adapterId;
                origen.header.id = camino.sourceInfo.id;
                if DisplayConfigGetDeviceInfo(&mut origen.header) != 0 {
                    continue;
                }
                // Win32 · DisplayConfigGetDeviceInfo(GET_TARGET_NAME): nombre del monitor y conexión.
                let mut destino = DISPLAYCONFIG_TARGET_DEVICE_NAME::default();
                destino.header.r#type = DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME;
                destino.header.size = std::mem::size_of::<DISPLAYCONFIG_TARGET_DEVICE_NAME>() as u32;
                destino.header.adapterId = camino.targetInfo.adapterId;
                destino.header.id = camino.targetInfo.id;
                if DisplayConfigGetDeviceInfo(&mut destino.header) != 0 {
                    continue;
                }
                let tecnologia = destino.outputTechnology;
                let interna = tecnologia == DISPLAYCONFIG_OUTPUT_TECHNOLOGY_INTERNAL
                    || tecnologia == DISPLAYCONFIG_OUTPUT_TECHNOLOGY_DISPLAYPORT_EMBEDDED
                    || tecnologia == DISPLAYCONFIG_OUTPUT_TECHNOLOGY_UDI_EMBEDDED;
                conocidos.insert(texto(&origen.viewGdiDeviceName), (texto(&destino.monitorFriendlyDeviceName), interna));
            }
        }
        conocidos
    }

    fn texto(utf16: &[u16]) -> String {
        let fin = utf16.iter().position(|&c| c == 0).unwrap_or(utf16.len());
        String::from_utf16_lossy(&utf16[..fin]).trim().to_string()
    }

    // ───────────────────────── Monitores externos (DDC/CI) ─────────────────────────

    unsafe extern "system" fn al_enumerar(monitor: HMONITOR, _hdc: HDC, _rect: *mut RECT, datos: LPARAM) -> BOOL {
        let lista = &mut *(datos.0 as *mut Vec<HMONITOR>);
        lista.push(monitor);
        BOOL(1)
    }

    /// Las pantallas del escritorio (HMONITOR) con su nombre de GDI ("\\.\DISPLAY1").
    fn pantallas_del_escritorio() -> Vec<(HMONITOR, String)> {
        let mut monitores: Vec<HMONITOR> = Vec::new();
        unsafe {
            // Win32 · EnumDisplayMonitors: una llamada a al_enumerar por pantalla.
            let _ = EnumDisplayMonitors(None, None, Some(al_enumerar), LPARAM(&mut monitores as *mut _ as isize));
        }
        monitores.into_iter().filter_map(|monitor| {
            let mut info = MONITORINFOEXW::default();
            info.monitorInfo.cbSize = std::mem::size_of::<MONITORINFOEXW>() as u32;
            // Win32 · GetMonitorInfoW (con MONITORINFOEXW trae szDevice).
            unsafe { GetMonitorInfoW(monitor, &mut info as *mut MONITORINFOEXW as *mut MONITORINFO) }
                .as_bool()
                .then(|| (monitor, texto(&info.szDevice)))
        }).collect()
    }

    /// Los monitores físicos de una pantalla (más de uno si está duplicada). Se cierran al soltarlos.
    struct Fisicos(Vec<PHYSICAL_MONITOR>);

    impl Fisicos {
        fn de(monitor: HMONITOR) -> Option<Self> {
            unsafe {
                let mut cuantos = 0u32;
                // Dxva2 · GetNumberOfPhysicalMonitorsFromHMONITOR + GetPhysicalMonitorsFromHMONITOR.
                GetNumberOfPhysicalMonitorsFromHMONITOR(monitor, &mut cuantos).ok()?;
                if cuantos == 0 {
                    return None;
                }
                let mut fisicos = vec![PHYSICAL_MONITOR::default(); cuantos as usize];
                GetPhysicalMonitorsFromHMONITOR(monitor, &mut fisicos).ok()?;
                Some(Self(fisicos))
            }
        }
    }

    impl Drop for Fisicos {
        fn drop(&mut self) {
            // Dxva2 · DestroyPhysicalMonitors.
            if let Err(error) = unsafe { DestroyPhysicalMonitors(&self.0) } {
                registro::error("brillo: soltar los monitores", error);
            }
        }
    }

    /// (mínimo, actual, máximo) por DDC/CI, o None si el monitor no contesta.
    fn leer_ddc(fisico: &PHYSICAL_MONITOR) -> Option<(u32, u32, u32)> {
        for _ in 0..INTENTOS_DDC {
            let (mut minimo, mut actual, mut maximo) = (0u32, 0u32, 0u32);
            // Dxva2 · GetMonitorBrightness (DDC/CI, VCP 0x10).
            let bien = unsafe { GetMonitorBrightness(fisico.hPhysicalMonitor, &mut minimo, &mut actual, &mut maximo) } != 0;
            if bien && maximo > minimo {
                return Some((minimo, actual.clamp(minimo, maximo), maximo));
            }
        }
        None
    }

    /// Recorre los monitores externos: id ("\\.\DISPLAY2#0"), nombre y el monitor físico.
    fn con_externos(mut cada: impl FnMut(String, String, &PHYSICAL_MONITOR)) {
        let conocidos = monitores_conocidos();
        for (numero, (monitor, gdi)) in pantallas_del_escritorio().into_iter().enumerate() {
            let (nombre, interna) = conocidos.get(&gdi).cloned().unwrap_or_default();
            // La del portátil va por WMI (por DDC/CI casi nunca contesta).
            if interna {
                continue;
            }
            let Some(fisicos) = Fisicos::de(monitor) else { continue };
            for (indice, fisico) in fisicos.0.iter().enumerate() {
                let nombre = if nombre.is_empty() { format!("Monitor {}", numero + 1) } else { nombre.clone() };
                cada(format!("{gdi}#{indice}"), nombre, fisico);
            }
        }
    }

    // ───────────────────────── Pantalla del portátil (WMI) ─────────────────────────

    /// Brillo de la pantalla del portátil (0–100), o None si no hay (PC de escritorio).
    fn brillo_interna() -> Option<u8> {
        let leer = || -> windows::core::Result<Option<u8>> {
            let servicios = wmi::conectar("ROOT\\WMI")?;
            let Some(objeto) = wmi::primero(&servicios, "SELECT CurrentBrightness FROM WmiMonitorBrightness WHERE Active=TRUE")? else {
                return Ok(None);
            };
            let mut valor = VARIANT::default();
            // WMI · IWbemClassObject.Get("CurrentBrightness").
            unsafe { objeto.Get(windows::core::w!("CurrentBrightness"), 0, &mut valor, None, None)? };
            Ok(u32::try_from(&valor).ok().map(|n| n.min(100) as u8))
        };
        leer().unwrap_or_else(|error| {
            if !AVISADO_SIN_WMI.swap(true, Ordering::Relaxed) {
                registro::info(&format!("Brillo: sin pantalla de portátil por WMI ({error})."));
            }
            None
        })
    }

    fn variante_numero(tipo: VARENUM, numero: i32) -> VARIANT {
        let mut valor = VARIANT::default();
        unsafe {
            let interior = &mut *valor.Anonymous.Anonymous;
            interior.vt = tipo;
            if tipo == VT_UI1 {
                interior.Anonymous.bVal = numero as u8;
            } else {
                interior.Anonymous.lVal = numero;
            }
        }
        valor
    }

    fn establecer_interna(nivel: f64) -> windows::core::Result<()> {
        let servicios = wmi::conectar("ROOT\\WMI")?;
        let Some(monitor) = wmi::primero(&servicios, "SELECT * FROM WmiMonitorBrightnessMethods WHERE Active=TRUE")? else {
            return Ok(());
        };
        unsafe {
            // WMI · WmiMonitorBrightnessMethods.WmiSetBrightness(Timeout, Brightness).
            let mut ruta = VARIANT::default();
            monitor.Get(windows::core::w!("__PATH"), 0, &mut ruta, None, None)?;
            let ruta = BSTR::try_from(&ruta)?;
            let mut clase = None;
            servicios.GetObject(&BSTR::from("WmiMonitorBrightnessMethods"), WBEM_GENERIC_FLAG_TYPE(0), None,
                Some(&mut clase), None)?;
            let clase = clase.ok_or_else(|| windows::core::Error::from(windows::Win32::Foundation::E_FAIL))?;
            let mut firma = None;
            clase.GetMethod(windows::core::w!("WmiSetBrightness"), 0, &mut firma, std::ptr::null_mut())?;
            let firma = firma.ok_or_else(|| windows::core::Error::from(windows::Win32::Foundation::E_FAIL))?;
            let entrada = firma.SpawnInstance(0)?;
            let porcentaje = (nivel.clamp(0.0, 1.0) * 100.0).round() as i32;
            entrada.Put(windows::core::w!("Timeout"), 0, &variante_numero(VT_I4, 0), 0)?;
            entrada.Put(windows::core::w!("Brightness"), 0, &variante_numero(VT_UI1, porcentaje), 0)?;
            servicios.ExecMethod(&ruta, &BSTR::from("WmiSetBrightness"), WBEM_GENERIC_FLAG_TYPE(0), None, &entrada,
                None, None)?;
        }
        Ok(())
    }

    // ───────────────────────── API del servicio ─────────────────────────

    /// [{id, nombre, nivel (0–1)}]: la del portátil primero y luego cada monitor con DDC/CI.
    pub fn pantallas() -> Value {
        let mut lista = Vec::new();
        if let Some(nivel) = brillo_interna() {
            lista.push(json!({"id": ID_INTERNA, "nombre": "Pantalla del portátil", "nivel": f64::from(nivel) / 100.0}));
        }
        let _candado = DDC.lock().unwrap_or_else(|v| v.into_inner());
        let mut rangos = HashMap::new();
        con_externos(|id, nombre, fisico| {
            if let Some((minimo, actual, maximo)) = leer_ddc(fisico) {
                rangos.insert(id.clone(), (minimo, maximo));
                let nivel = f64::from(actual - minimo) / f64::from(maximo - minimo);
                lista.push(json!({"id": id, "nombre": nombre, "nivel": nivel}));
            }
        });
        let externos = rangos.len();
        *RANGOS.lock().unwrap_or_else(|v| v.into_inner()) = Some(rangos);
        if ULTIMA_CUENTA.swap(lista.len(), Ordering::Relaxed) != lista.len() {
            registro::info(&format!("Brillo: {} pantalla(s), {externos} por DDC/CI.", lista.len()));
        }
        Value::Array(lista)
    }

    /// Pone el brillo (0–1) de una pantalla (`id` de `pantallas()`; sin id, la primera).
    pub fn establecer(id: Option<&str>, nivel: f64) {
        let nivel = nivel.clamp(0.0, 1.0);
        if id.is_none_or(|id| id == ID_INTERNA) {
            match establecer_interna(nivel) {
                Ok(()) => return,
                Err(error) if id.is_some() => return registro::error("brillo: poner el del portátil", error),
                Err(_) => {}
            }
        }
        let _candado = DDC.lock().unwrap_or_else(|v| v.into_inner());
        let rango_guardado = |id: &str| RANGOS.lock().unwrap_or_else(|v| v.into_inner()).as_ref().and_then(|r| r.get(id).copied());
        let mut hecho = false;
        con_externos(|propio, _nombre, fisico| {
            if hecho || id.is_some_and(|id| id != propio) {
                return;
            }
            hecho = true;
            let Some((minimo, maximo)) = rango_guardado(&propio).or_else(|| leer_ddc(fisico).map(|(a, _, b)| (a, b))) else {
                registro::aviso("brillo: el monitor no contestó por DDC/CI");
                return;
            };
            let valor = minimo + (nivel * f64::from(maximo - minimo)).round() as u32;
            for _ in 0..INTENTOS_DDC {
                // Dxva2 · SetMonitorBrightness (DDC/CI, VCP 0x10).
                if unsafe { SetMonitorBrightness(fisico.hPhysicalMonitor, valor) } != 0 {
                    return;
                }
            }
            registro::error("brillo: poner el del monitor", windows::core::Error::from_thread());
        });
    }
}
