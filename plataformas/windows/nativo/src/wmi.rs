// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! WMI — conectarse a un espacio de WMI y hacer consultas WQL. Lo usan el brillo de la
//! pantalla del portátil (ROOT\WMI) y la temperatura del procesador que publica
//! LibreHardwareMonitor si está abierto (ROOT\LibreHardwareMonitor).
//! Se llama desde hilos de fondo (spawn_blocking), nunca desde el de la interfaz.

#![cfg(windows)]

use windows::core::{BSTR, PCWSTR};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoSetProxyBlanket, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED, EOAC_NONE,
    RPC_C_AUTHN_LEVEL_CALL, RPC_C_IMP_LEVEL_IMPERSONATE,
};
use windows::Win32::System::Rpc::{RPC_C_AUTHN_WINNT, RPC_C_AUTHZ_NONE};
use windows::Win32::System::Variant::VARIANT;
use windows::Win32::System::Wmi::{
    IWbemClassObject, IWbemLocator, IWbemServices, WbemLocator, WBEM_FLAG_FORWARD_ONLY, WBEM_FLAG_RETURN_IMMEDIATELY,
    WBEM_GENERIC_FLAG_TYPE, WBEM_INFINITE,
};

/// Objetos que se piden de cada vez al recorrer una consulta.
const OBJETOS_POR_VEZ: usize = 16;

/// Conecta con un espacio de WMI ("ROOT\\WMI"). Falla si no existe (programa cerrado).
pub fn conectar(espacio: &str) -> windows::core::Result<IWbemServices> {
    // Si el hilo ya tenía COM, devuelve S_FALSE o "otro modo": da igual, se puede seguir.
    let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
    unsafe {
        // WMI · IWbemLocator.ConnectServer.
        let localizador: IWbemLocator = CoCreateInstance(&WbemLocator, None, CLSCTX_INPROC_SERVER)?;
        let servicios = localizador.ConnectServer(&BSTR::from(espacio), &BSTR::new(), &BSTR::new(), &BSTR::new(), 0,
            &BSTR::new(), None)?;
        CoSetProxyBlanket(&servicios, RPC_C_AUTHN_WINNT, RPC_C_AUTHZ_NONE, PCWSTR::null(), RPC_C_AUTHN_LEVEL_CALL,
            RPC_C_IMP_LEVEL_IMPERSONATE, None, EOAC_NONE)?;
        Ok(servicios)
    }
}

/// Todos los objetos de una consulta WQL.
pub fn consultar(servicios: &IWbemServices, consulta: &str) -> windows::core::Result<Vec<IWbemClassObject>> {
    unsafe {
        // WMI · IWbemServices.ExecQuery + IEnumWbemClassObject.Next.
        let banderas = WBEM_GENERIC_FLAG_TYPE(WBEM_FLAG_FORWARD_ONLY.0 | WBEM_FLAG_RETURN_IMMEDIATELY.0);
        let lista = servicios.ExecQuery(&BSTR::from("WQL"), &BSTR::from(consulta), banderas, None)?;
        let mut todos = Vec::new();
        loop {
            let mut objetos: [Option<IWbemClassObject>; OBJETOS_POR_VEZ] = Default::default();
            let mut devueltos = 0u32;
            lista.Next(WBEM_INFINITE, &mut objetos, &mut devueltos).ok()?;
            todos.extend(objetos.into_iter().take(devueltos as usize).flatten());
            if (devueltos as usize) < OBJETOS_POR_VEZ {
                return Ok(todos);
            }
        }
    }
}

/// El primer objeto de una consulta WQL.
pub fn primero(servicios: &IWbemServices, consulta: &str) -> windows::core::Result<Option<IWbemClassObject>> {
    Ok(consultar(servicios, consulta)?.into_iter().next())
}

/// Una propiedad de un objeto (VARIANT vacío si no la tiene).
pub fn propiedad(objeto: &IWbemClassObject, nombre: &str) -> windows::core::Result<VARIANT> {
    let mut valor = VARIANT::default();
    // WMI · IWbemClassObject.Get.
    unsafe { objeto.Get(&windows::core::HSTRING::from(nombre), 0, &mut valor, None, None)? };
    Ok(valor)
}
