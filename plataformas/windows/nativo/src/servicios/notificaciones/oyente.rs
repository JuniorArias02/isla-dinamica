// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Método 1: `Windows.UI.Notifications.Management.UserNotificationListener`, la API oficial
//! para leer las notificaciones. Windows pide permiso al usuario una vez.
//!
//! Escucha el evento NotificationChanged (añadida / quitada). Si Windows no deja usar el
//! evento desde esta app, EXCEPCIÓN DOCUMENTADA a "nada de sondeo": se revisa la lista cada
//! INTERVALO_REVISION_MS (solo en ese caso, y queda anotado en el registro).

#![cfg(windows)]

use std::collections::HashSet;
use std::time::Duration;
use tauri::AppHandle;
use windows::core::{Error, Result, HRESULT};
use windows::Foundation::{Size, TypedEventHandler};
use windows::UI::Notifications::Management::{UserNotificationListener as Oyente, UserNotificationListenerAccessStatus as Acceso};
use windows::UI::Notifications::{
    KnownNotificationBindings, NotificationKinds, UserNotification, UserNotificationChangedEventArgs, UserNotificationChangedKind,
};

use super::{emitir, emitir_quitada, ms_desde_tiempo_windows, Notificacion};
use crate::registro;
use crate::servicios::comun;

const INTERVALO_REVISION_MS: u64 = 1500;
const LADO_ICONO_PX: f32 = 64.0;
/// E_ACCESSDENIED: el usuario no dio permiso.
const ACCESO_DENEGADO: HRESULT = HRESULT(0x8007_0005_u32 as i32);

/// Prueba el oyente. Devuelve error si no se puede usar (y entonces se usa el método 2).
pub fn iniciar(app: AppHandle) -> Result<()> {
    let oyente = Oyente::Current()?;
    let mut acceso = oyente.GetAccessStatus()?;
    if acceso == Acceso::Unspecified {
        acceso = oyente.RequestAccessAsync()?.join()?;
    }
    if acceso != Acceso::Allowed {
        return Err(Error::new(ACCESO_DENEGADO, "no hay permiso para leer las notificaciones"));
    }

    // Las que ya estaban al arrancar no se avisan.
    let mut conocidas = ids_actuales(&oyente)?;

    let oyente_evento = oyente.clone();
    let app_evento = app.clone();
    // Evento NotificationChanged: una notificación se añadió o se quitó.
    let resultado = oyente.NotificationChanged(&TypedEventHandler::<Oyente, UserNotificationChangedEventArgs>::new(move |_, argumentos| {
        comun::protegido("notificaciones (método 1): cambio", || {
            let argumentos = argumentos.ok()?;
            let id = argumentos.UserNotificationId()?;
            if argumentos.ChangeKind()? == UserNotificationChangedKind::Added {
                let notificacion = oyente_evento.GetNotification(id)?;
                emitir(&app_evento, &convertir(&notificacion)?);
            } else {
                emitir_quitada(&app_evento, &format!("o-{id}"));
            }
            Ok(())
        });
        Ok(())
    }));
    if resultado.is_ok() {
        return Ok(());
    }

    registro::aviso("Notificaciones (método 1): Windows no deja usar el aviso de cambios; se revisa la lista cada poco.");
    std::thread::Builder::new()
        .name("isla-notificaciones-revision".into())
        .spawn(move || loop {
            std::thread::sleep(Duration::from_millis(INTERVALO_REVISION_MS));
            comun::protegido("notificaciones (método 1): revisar", || {
                let lista = oyente.GetNotificationsAsync(NotificationKinds::Toast)?.join()?;
                let mut ahora = HashSet::new();
                for notificacion in lista {
                    let id = notificacion.Id()?;
                    ahora.insert(id);
                    if !conocidas.contains(&id) {
                        emitir(&app, &convertir(&notificacion)?);
                    }
                }
                for quitada in conocidas.difference(&ahora) {
                    emitir_quitada(&app, &format!("o-{quitada}"));
                }
                conocidas = ahora;
                Ok(())
            });
        })
        .map_err(|error| Error::new(HRESULT(-1), error.to_string()))?;
    Ok(())
}

fn ids_actuales(oyente: &Oyente) -> Result<HashSet<u32>> {
    let lista = oyente.GetNotificationsAsync(NotificationKinds::Toast)?.join()?;
    let mut ids = HashSet::new();
    for notificacion in lista {
        ids.insert(notificacion.Id()?);
    }
    Ok(ids)
}

fn convertir(notificacion: &UserNotification) -> Result<Notificacion> {
    let (id_app, nombre_app, icono) = match notificacion.AppInfo() {
        Ok(info) => {
            let id_app = info.AppUserModelId().map(|t| t.to_string()).unwrap_or_default();
            let pantalla = info.DisplayInfo().ok();
            let nombre = pantalla
                .as_ref()
                .and_then(|p| p.DisplayName().ok())
                .map(|t| t.to_string())
                .filter(|t| !t.is_empty())
                .unwrap_or_else(|| comun::nombre_amigable(&id_app));
            let icono = pantalla.and_then(|p| {
                let logo = p.GetLogo(Size { Width: LADO_ICONO_PX, Height: LADO_ICONO_PX }).ok()?;
                let flujo = logo.OpenReadAsync().ok()?.join().ok()?;
                comun::flujo_como_data_url(&flujo).ok().flatten()
            });
            (id_app, nombre, icono)
        }
        Err(_) => (String::new(), "Windows".to_string(), None),
    };

    let mut textos = Vec::new();
    let visual = notificacion.Notification()?.Visual()?;
    if let Ok(enlace) = visual.GetBinding(&KnownNotificationBindings::ToastGeneric()?) {
        for elemento in enlace.GetTextElements()? {
            let texto = elemento.Text()?.to_string();
            if !texto.trim().is_empty() {
                textos.push(texto.trim().to_string());
            }
        }
    }

    // Este método no trae la foto, la web de origen ni los botones: se buscan en la lista que
    // Windows guarda (la misma notificación). Si no aparece, la interfaz busca el origen en los textos.
    let extra = textos.first().and_then(|titulo| super::base_de_datos::completar(&id_app, titulo));
    if extra.is_none() {
        registro::escribir("depuracion", "notificaciones (método 1): sin foto en la lista de Windows");
    }
    let extra = extra.unwrap_or_default();

    Ok(Notificacion {
        id: format!("o-{}", notificacion.Id()?),
        id_app,
        nombre_app,
        textos,
        origen: extra.origen,
        imagen: extra.imagen,
        icono,
        botones: extra.botones,
        llegada_ms: ms_desde_tiempo_windows(notificacion.CreationTime()?.UniversalTime),
    })
}
