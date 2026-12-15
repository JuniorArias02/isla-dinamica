// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Sistema (servicio) — los contadores de la página "Sistema". No vigila nada: la interfaz
//! pide una lectura cada MONITOR_SISTEMA.INTERVALO_MS solo mientras la página se ve
//! (excepción documentada a "nada de sondeo", igual que en Ubuntu).
//!
//! Devuelve contadores en crudo; el uso del procesador y la velocidad de la red los calcula
//! el núcleo (nucleo/dominio/sistema.js) con dos lecturas seguidas:
//!   cpu      {ocupado, total}       GetSystemTimes (en unidades de 100 ns)
//!   memoria  {usadaBytes, totalBytes} GlobalMemoryStatusEx
//!   disco    {usadoBytes, totalBytes} GetDiskFreeSpaceExW del disco de Windows (C:\)
//!   red      {recibidos, enviados}  GetIfTable2: suma de las tarjetas físicas conectadas
//!   temperatura {procesador, zonas, graficas}   °C, sin permisos de administrador:
//!     · procesador: los sensores que publica LibreHardwareMonitor (u OpenHardwareMonitor) en
//!       WMI, si está abierto. Es la única forma de tener la del procesador en una torre: ese
//!       programa sí tiene el controlador y los permisos. Si no está, se vuelve a mirar cada
//!       REINTENTO_MONITOR.
//!     · zonas: el contador "Thermal Zone Information" (PDH), las zonas térmicas ACPI. En los
//!       portátiles suelen ser las del procesador; en muchas torres no hay o dan una cifra fija.
//!     · graficas: D3DKMTQueryAdapterInfo (ADAPTERPERFDATA), la temperatura que muestra el
//!       Administrador de tareas para las tarjetas gráficas dedicadas.
//!     El núcleo elige cuál mostrar (nucleo/dominio/sistema.js).

#[cfg(not(windows))]
use serde_json::Value;

#[cfg(windows)]
pub use windows_impl::leer;

#[cfg(not(windows))]
pub fn leer() -> Value {
    Value::Null
}

#[cfg(windows)]
mod windows_impl {
    use crate::{registro, wmi};
    use serde_json::{json, Value};
    use std::time::{Duration, Instant};
    use windows::core::BSTR;
    use windows::core::HSTRING;
    use windows::Win32::Foundation::{FILETIME, NO_ERROR};
    use windows::Win32::NetworkManagement::IpHelper::{FreeMibTable, GetIfTable2, IF_TYPE_SOFTWARE_LOOPBACK, MIB_IF_TABLE2};
    use windows::Win32::NetworkManagement::Ndis::IfOperStatusUp;
    use windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    use windows::Win32::System::SystemInformation::{GetSystemWindowsDirectoryW, GlobalMemoryStatusEx, MEMORYSTATUSEX};
    use windows::Win32::System::Threading::GetSystemTimes;
    use windows::Win32::System::Performance::{
        PdhAddEnglishCounterW, PdhCloseQuery, PdhCollectQueryData, PdhGetFormattedCounterArrayW, PdhOpenQueryW,
        PDH_FMT_COUNTERVALUE_ITEM_W, PDH_FMT_DOUBLE, PDH_HCOUNTER, PDH_HQUERY, PDH_MORE_DATA,
    };
    use windows::Wdk::Graphics::Direct3D::{
        D3DKMTCloseAdapter, D3DKMTEnumAdapters2, D3DKMTQueryAdapterInfo, D3DKMT_ADAPTERINFO, D3DKMT_ADAPTER_PERFDATA,
        D3DKMT_CLOSEADAPTER, D3DKMT_ENUMADAPTERS2, D3DKMT_QUERYADAPTERINFO, KMTQAITYPE_ADAPTERPERFDATA,
    };
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Mutex;

    /// Bits de `InterfaceAndOperStatusFlags`: tarjeta de verdad y no un filtro encima de otra
    /// (Windows lista cada tarjeta varias veces, una por filtro, con los mismos contadores).
    const BIT_HARDWARE: u8 = 0b01;
    const BIT_FILTRO: u8 = 0b10;

    /// Contador de las zonas térmicas, en kelvin (nombre en inglés: vale con Windows en español).
    const CONTADOR_ZONAS: windows::core::PCWSTR = windows::core::w!("\\Thermal Zone Information(*)\\Temperature");
    const CERO_ABSOLUTO_C: f64 = 273.15;
    /// La gráfica da la temperatura en décimas de grado.
    const DECIMAS_POR_GRADO: f64 = 10.0;

    /// La consulta de las zonas, abierta una vez. `None` dentro: este equipo no tiene zonas.
    struct ConsultaZonas {
        consulta: PDH_HQUERY,
        contador: PDH_HCOUNTER,
    }
    // Los identificadores de PDH valen en cualquier hilo (se usan de uno en uno, con el candado).
    unsafe impl Send for ConsultaZonas {}
    static ZONAS: Mutex<Option<Option<ConsultaZonas>>> = Mutex::new(None);
    /// Espacios de WMI de los monitores de hardware, del más nuevo al antiguo.
    const ESPACIOS_MONITOR: [&str; 2] = ["ROOT\\LibreHardwareMonitor", "ROOT\\OpenHardwareMonitor"];
    const CONSULTA_MONITOR: &str = "SELECT Identifier, Name, Value FROM Sensor WHERE SensorType='Temperature'";
    /// Sin monitor abierto, no se vuelve a buscar hasta pasado este tiempo.
    const REINTENTO_MONITOR: Duration = Duration::from_secs(30);
    /// Cuándo se buscó el monitor sin encontrarlo.
    static SIN_MONITOR: Mutex<Option<Instant>> = Mutex::new(None);
    /// "Temperatura desde el monitor" se anota una sola vez.
    static AVISADO_MONITOR: AtomicBool = AtomicBool::new(false);

    /// Lo que dieron las gráficas se anota una sola vez (para saber por qué no sale en un PC).
    static AVISADO_GRAFICAS: AtomicBool = AtomicBool::new(false);

    fn numero(tiempo: FILETIME) -> u64 {
        (u64::from(tiempo.dwHighDateTime) << 32) | u64::from(tiempo.dwLowDateTime)
    }

    fn cpu() -> Value {
        let (mut inactivo, mut nucleo, mut usuario) = (FILETIME::default(), FILETIME::default(), FILETIME::default());
        // Win32 · kernel32 · GetSystemTimes: el tiempo del núcleo ya incluye el inactivo.
        if let Err(error) = unsafe { GetSystemTimes(Some(&mut inactivo), Some(&mut nucleo), Some(&mut usuario)) } {
            registro::error("sistema: procesador", error);
            return Value::Null;
        }
        let total = numero(nucleo) + numero(usuario);
        json!({"ocupado": total.saturating_sub(numero(inactivo)), "total": total})
    }

    fn memoria() -> Value {
        let mut estado = MEMORYSTATUSEX { dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
        // Win32 · kernel32 · GlobalMemoryStatusEx.
        if let Err(error) = unsafe { GlobalMemoryStatusEx(&mut estado) } {
            registro::error("sistema: memoria", error);
            return Value::Null;
        }
        json!({"usadaBytes": estado.ullTotalPhys.saturating_sub(estado.ullAvailPhys), "totalBytes": estado.ullTotalPhys})
    }

    /// "C:\" (la unidad donde está Windows).
    fn unidad_de_windows() -> String {
        let mut ruta = [0u16; 260];
        // Win32 · kernel32 · GetSystemWindowsDirectoryW.
        let largo = unsafe { GetSystemWindowsDirectoryW(Some(&mut ruta)) } as usize;
        let texto = String::from_utf16_lossy(&ruta[..largo.min(ruta.len())]);
        match texto.get(..3) {
            Some(unidad) if unidad.ends_with(":\\") => unidad.to_string(),
            _ => "C:\\".to_string(),
        }
    }

    fn disco() -> Value {
        let (mut total, mut libre) = (0u64, 0u64);
        // Win32 · kernel32 · GetDiskFreeSpaceExW.
        if let Err(error) = unsafe { GetDiskFreeSpaceExW(&HSTRING::from(unidad_de_windows()), None, Some(&mut total), Some(&mut libre)) } {
            registro::error("sistema: disco", error);
            return Value::Null;
        }
        if total == 0 {
            return Value::Null;
        }
        json!({"usadoBytes": total.saturating_sub(libre), "totalBytes": total})
    }

    fn red() -> Value {
        let mut tabla: *mut MIB_IF_TABLE2 = std::ptr::null_mut();
        // Win32 · iphlpapi · GetIfTable2 (la tabla se libera con FreeMibTable).
        let resultado = unsafe { GetIfTable2(&mut tabla) };
        if resultado != NO_ERROR || tabla.is_null() {
            registro::error("sistema: red", format!("GetIfTable2 = {}", resultado.0));
            return Value::Null;
        }
        let (mut recibidos, mut enviados) = (0u64, 0u64);
        unsafe {
            let filas = std::slice::from_raw_parts((*tabla).Table.as_ptr(), (*tabla).NumEntries as usize);
            for fila in filas {
                let marcas = fila.InterfaceAndOperStatusFlags._bitfield;
                if marcas & BIT_HARDWARE == 0 || marcas & BIT_FILTRO != 0
                    || fila.Type == IF_TYPE_SOFTWARE_LOOPBACK || fila.OperStatus != IfOperStatusUp {
                    continue;
                }
                recibidos += fila.InOctets;
                enviados += fila.OutOctets;
            }
            FreeMibTable(tabla as *const _);
        }
        json!({"recibidos": recibidos, "enviados": enviados})
    }

    /// Abre la consulta de las zonas (PDH). None si el equipo no tiene (pasa en muchas torres).
    fn abrir_zonas() -> Option<ConsultaZonas> {
        unsafe {
            let mut consulta = PDH_HQUERY::default();
            // Win32 · pdh · PdhOpenQueryW + PdhAddEnglishCounterW.
            let estado = PdhOpenQueryW(None, 0, &mut consulta);
            if estado != 0 {
                registro::aviso(&format!("Sistema: PdhOpenQueryW = {estado:#x}."));
                return None;
            }
            let mut contador = PDH_HCOUNTER::default();
            let estado = PdhAddEnglishCounterW(consulta, CONTADOR_ZONAS, 0, &mut contador);
            if estado != 0 {
                registro::info(&format!("Sistema: sin zonas térmicas ({estado:#x})."));
                PdhCloseQuery(consulta);
                return None;
            }
            Some(ConsultaZonas { consulta, contador })
        }
    }

    /// °C de cada zona térmica.
    fn zonas() -> Vec<f64> {
        let mut guardada = ZONAS.lock().unwrap_or_else(|v| v.into_inner());
        let Some(zonas) = guardada.get_or_insert_with(abrir_zonas) else { return Vec::new() };
        unsafe {
            // Win32 · pdh · PdhCollectQueryData + PdhGetFormattedCounterArrayW (primero el tamaño).
            if PdhCollectQueryData(zonas.consulta) != 0 {
                return Vec::new();
            }
            let (mut bytes, mut cuantos) = (0u32, 0u32);
            if PdhGetFormattedCounterArrayW(zonas.contador, PDH_FMT_DOUBLE, &mut bytes, &mut cuantos, None) != PDH_MORE_DATA {
                return Vec::new();
            }
            let tam = std::mem::size_of::<PDH_FMT_COUNTERVALUE_ITEM_W>();
            let mut lista = vec![PDH_FMT_COUNTERVALUE_ITEM_W::default(); (bytes as usize).div_ceil(tam)];
            if PdhGetFormattedCounterArrayW(zonas.contador, PDH_FMT_DOUBLE, &mut bytes, &mut cuantos, Some(lista.as_mut_ptr())) != 0 {
                return Vec::new();
            }
            lista.iter().take(cuantos as usize)
                // CStatus 0 o 1: dato válido (PDH_CSTATUS_VALID_DATA / NEW_DATA).
                .filter(|zona| zona.FmtValue.CStatus <= 1)
                .map(|zona| zona.FmtValue.Anonymous.doubleValue - CERO_ABSOLUTO_C)
                .collect()
        }
    }

    /// Sensores de temperatura de LibreHardwareMonitor u OpenHardwareMonitor (si está abierto):
    /// [{identificador, nombre, grados}]. El núcleo se queda con los del procesador.
    fn procesador() -> Vec<Value> {
        let mut buscado = SIN_MONITOR.lock().unwrap_or_else(|v| v.into_inner());
        if buscado.is_some_and(|momento| momento.elapsed() < REINTENTO_MONITOR) {
            return Vec::new();
        }
        for espacio in ESPACIOS_MONITOR {
            // Si el programa está cerrado, su espacio de WMI no existe y falla al conectar.
            let Ok(servicios) = wmi::conectar(espacio) else { continue };
            let sensores = match wmi::consultar(&servicios, CONSULTA_MONITOR) {
                Ok(sensores) => sensores,
                Err(error) => {
                    registro::error("sistema: sensores del monitor", error);
                    continue;
                }
            };
            *buscado = None;
            if !AVISADO_MONITOR.swap(true, Ordering::Relaxed) {
                registro::info(&format!("Sistema: temperatura desde {espacio} ({} sensores).", sensores.len()));
            }
            let texto = |objeto, nombre| wmi::propiedad(objeto, nombre).ok()
                .and_then(|valor| BSTR::try_from(&valor).ok()).map(|valor| valor.to_string()).unwrap_or_default();
            return sensores.iter().map(|sensor| json!({
                "identificador": texto(sensor, "Identifier"),
                "nombre": texto(sensor, "Name"),
                "grados": wmi::propiedad(sensor, "Value").ok().and_then(|valor| f64::try_from(&valor).ok()),
            })).collect();
        }
        *buscado = Some(Instant::now());
        Vec::new()
    }

    /// °C de cada tarjeta gráfica que la da (las integradas suelen dar 0: el núcleo las descarta).
    fn graficas() -> Vec<f64> {
        unsafe {
            // Win32 · gdi32 · D3DKMTEnumAdapters2: primero cuántas, luego la lista (cada una abierta).
            let mut lista = D3DKMT_ENUMADAPTERS2::default();
            if D3DKMTEnumAdapters2(&mut lista).is_err() || lista.NumAdapters == 0 {
                return Vec::new();
            }
            let mut adaptadores = vec![D3DKMT_ADAPTERINFO::default(); lista.NumAdapters as usize];
            lista.pAdapters = adaptadores.as_mut_ptr();
            if D3DKMTEnumAdapters2(&mut lista).is_err() {
                return Vec::new();
            }
            let mut grados = Vec::new();
            for adaptador in adaptadores.iter().take(lista.NumAdapters as usize) {
                let mut datos = D3DKMT_ADAPTER_PERFDATA::default();
                let mut pregunta = D3DKMT_QUERYADAPTERINFO {
                    hAdapter: adaptador.hAdapter,
                    Type: KMTQAITYPE_ADAPTERPERFDATA,
                    pPrivateDriverData: (&mut datos as *mut D3DKMT_ADAPTER_PERFDATA).cast(),
                    PrivateDriverDataSize: std::mem::size_of::<D3DKMT_ADAPTER_PERFDATA>() as u32,
                };
                // Win32 · gdi32 · D3DKMTQueryAdapterInfo(KMTQAITYPE_ADAPTERPERFDATA).
                if D3DKMTQueryAdapterInfo(&mut pregunta).is_ok() {
                    grados.push(f64::from(datos.Temperature) / DECIMAS_POR_GRADO);
                }
                // Win32 · gdi32 · D3DKMTCloseAdapter.
                let _ = D3DKMTCloseAdapter(&D3DKMT_CLOSEADAPTER { hAdapter: adaptador.hAdapter });
            }
            if !AVISADO_GRAFICAS.swap(true, Ordering::Relaxed) {
                registro::info(&format!("Sistema: {} gráficas, temperatura {grados:?} °C.", lista.NumAdapters));
            }
            grados
        }
    }

    /// Una lectura de todo (rápida: no toca el disco ni la red).
    pub fn leer() -> Value {
        json!({
            "cpu": cpu(), "memoria": memoria(), "disco": disco(), "red": red(),
            "temperatura": {"procesador": procesador(), "zonas": zonas(), "graficas": graficas()},
        })
    }
}
