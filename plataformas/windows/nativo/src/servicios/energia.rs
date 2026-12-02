// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Energía (servicio) — cargador y batería, con `Windows.System.Power.PowerManager`.
//! Sin sondeo: eventos PowerSupplyStatusChanged, BatteryStatusChanged y
//! RemainingChargePercentChanged. Cada aviso manda el evento `energia` a la interfaz.
//! El tiempo hasta llenarse sale del informe de `Windows.Devices.Power.Battery`.

#[cfg(not(windows))]
use serde_json::Value;

pub const EVENTO: &str = "energia";

#[cfg(windows)]
pub use windows_impl::{estado, iniciar};

#[cfg(not(windows))]
pub fn iniciar(_app: tauri::AppHandle) {}
#[cfg(not(windows))]
pub fn estado() -> Value {
    Value::Null
}

#[cfg(windows)]
mod windows_impl {
    use super::EVENTO;
    use crate::registro;
    use crate::servicios::comun;
    use serde_json::{json, Value};
    use tauri::{AppHandle, Emitter};
    use windows::core::IInspectable;
    use windows::Devices::Power::Battery;
    use windows::Foundation::EventHandler;
    use windows::System::Power::{BatteryStatus, PowerManager, PowerSupplyStatus};

    /// Windows usa un valor enorme cuando no sabe cuánto queda: se ignora.
    const MAXIMO_MINUTOS_CREIBLES: i64 = 48 * 60;
    const UNIDADES_100NS_POR_MINUTO: i64 = 60 * 10_000_000;
    const MINUTOS_POR_HORA: f64 = 60.0;

    pub fn iniciar(app: AppHandle) {
        comun::hilo_de_servicio("energía", move || {
            let manejador = || {
                let app = app.clone();
                EventHandler::<IInspectable>::new(move |_, _| {
                    comun::protegido("energía: aviso", || {
                        if let Err(error) = app.emit(EVENTO, estado()) {
                            registro::error("energía: avisar a la interfaz", error);
                        }
                        Ok(())
                    });
                    Ok(())
                })
            };
            // Eventos estáticos de PowerManager (no se quitan: viven lo que vive la app).
            PowerManager::PowerSupplyStatusChanged(&manejador())?;
            PowerManager::BatteryStatusChanged(&manejador())?;
            PowerManager::RemainingChargePercentChanged(&manejador())?;
            registro::info(&format!("Energía: escuchando a Windows ({}).", estado()));
            Ok(())
        });
    }

    /// Estado actual: {hayBateria, enchufado, porcentaje, llena, minutosRestantes}.
    pub fn estado() -> Value {
        let bateria = PowerManager::BatteryStatus().unwrap_or(BatteryStatus::NotPresent);
        let suministro = PowerManager::PowerSupplyStatus().unwrap_or(PowerSupplyStatus::NotPresent);
        let porcentaje = PowerManager::RemainingChargePercent().unwrap_or(0);
        let enchufado = suministro != PowerSupplyStatus::NotPresent;
        let llena = enchufado && (bateria == BatteryStatus::Idle || porcentaje >= 100);
        let minutos = if enchufado {
            if llena { None } else { minutos_hasta_llenar() }
        } else {
            PowerManager::RemainingDischargeTime()
                .ok()
                .map(|t| t.Duration / UNIDADES_100NS_POR_MINUTO)
                .filter(|m| *m > 0 && *m < MAXIMO_MINUTOS_CREIBLES)
        };
        json!({
            "hayBateria": bateria != BatteryStatus::NotPresent,
            "enchufado": enchufado,
            "porcentaje": porcentaje,
            "llena": llena,
            "minutosRestantes": minutos,
        })
    }

    fn minutos_hasta_llenar() -> Option<i64> {
        let informe = Battery::AggregateBattery().ok()?.GetReport().ok()?;
        let ritmo = informe.ChargeRateInMilliwatts().ok()?.Value().ok()?;
        let restante = informe.RemainingCapacityInMilliwattHours().ok()?.Value().ok()?;
        let total = informe.FullChargeCapacityInMilliwattHours().ok()?.Value().ok()?;
        if ritmo <= 0 || total <= restante {
            return None;
        }
        let minutos = ((total - restante) as f64 / ritmo as f64 * MINUTOS_POR_HORA).round() as i64;
        (minutos > 0 && minutos < MAXIMO_MINUTOS_CREIBLES).then_some(minutos)
    }
}
