// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Piezas comunes de los servicios: hilos con COM/WinRT iniciado, callbacks protegidos
//! (un error queda en el registro y no tumba la isla) y nombres de apps.

use crate::registro;

/// Callback protegido: si devuelve error o entra en pánico, se registra con su contexto.
#[cfg(windows)]
pub fn protegido(contexto: &str, cuerpo: impl FnOnce() -> windows::core::Result<()>) {
    match std::panic::catch_unwind(std::panic::AssertUnwindSafe(cuerpo)) {
        Ok(Ok(())) => {}
        Ok(Err(error)) => registro::error(contexto, error),
        Err(_) => registro::escribir("error", &format!("{contexto}: pánico (ver la línea anterior)")),
    }
}

/// Arranca un servicio en su propio hilo, con COM/WinRT iniciado (multihilo). Si falla,
/// queda en el registro y el resto de la isla sigue. El hilo no termina: mantiene vivo
/// el apartamento COM y las suscripciones a eventos de Windows.
#[cfg(windows)]
pub fn hilo_de_servicio(nombre: &'static str, cuerpo: impl FnOnce() -> windows::core::Result<()> + Send + 'static) {
    use windows::Win32::System::WinRT::{RoInitialize, RO_INIT_MULTITHREADED};
    let resultado = std::thread::Builder::new().name(format!("isla-{nombre}")).spawn(move || {
        if let Err(error) = unsafe { RoInitialize(RO_INIT_MULTITHREADED) } {
            registro::error(&format!("{nombre}: iniciar WinRT"), error);
        }
        protegido(&format!("{nombre}: inicio"), cuerpo);
        loop {
            std::thread::park();
        }
    });
    if let Err(error) = resultado {
        registro::error(&format!("{nombre}: crear el hilo"), error);
    }
}

/// Nombre legible de una app a partir de su identificador de Windows (AUMID o .exe).
///   "Spotify.exe" → "Spotify" · "SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify" → "Spotify"
///   "MSEdge" → "Edge" · "Chrome" → "Chrome"
///   "5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App" → "WhatsApp" (cuando tras "!" solo dice "App")
pub fn nombre_amigable(id: &str) -> String {
    let mut base = id.rsplit('!').next().unwrap_or(id);
    // Apps de la Tienda: "Paquete_firma!App" → el nombre está en el paquete.
    if base.eq_ignore_ascii_case("app") || base.is_empty() {
        let paquete = id.split('!').next().unwrap_or(id);
        let paquete = paquete.split('_').next().unwrap_or(paquete);
        base = paquete.rsplit('.').next().unwrap_or(paquete);
    }
    let base = base.rsplit(['\\', '/']).next().unwrap_or(base);
    let base = base.strip_suffix(".exe").or_else(|| base.strip_suffix(".EXE")).unwrap_or(base);
    // "Telegram.TelegramDesktop.Store": si una de las partes es una app conocida, vale esa.
    if let Some(parte) = base.split('.').find(|parte| nombre_conocido(parte, id).is_some()) {
        return nombre_conocido(parte, id).unwrap_or_default().to_string();
    }
    let conocido = nombre_conocido(base, id);
    match conocido {
        Some(nombre) => nombre.to_string(),
        None => {
            let mut letras = base.chars();
            match letras.next() {
                Some(primera) => primera.to_uppercase().collect::<String>() + letras.as_str(),
                None => String::new(),
            }
        }
    }
}

/// Nombre conocido de una app por una parte de su identificador.
fn nombre_conocido(base: &str, id: &str) -> Option<&'static str> {
    match base.to_lowercase().as_str() {
        "msedge" | "microsoftedge" => Some("Edge"),
        "chrome" => Some("Chrome"),
        "brave" => Some("Brave"),
        "firefox" => Some("Firefox"),
        "opera" => Some("Opera"),
        "spotify" => Some("Spotify"),
        "vlc" => Some("VLC"),
        "microsoft.zunemusic" | "zunemusic" | "app" if id.contains("ZuneMusic") => Some("Reproductor multimedia"),
        "whatsapp" | "whatsappdesktop" => Some("WhatsApp"),
        "telegram" | "telegramdesktop" => Some("Telegram"),
        "outlook" | "olk" => Some("Outlook"),
        "teams" | "msteams" => Some("Teams"),
        "discord" => Some("Discord"),
        "explorer" => Some("Explorador"),
        _ => None,
    }
}

/// Lee un flujo de imagen de Windows (portada, logo de una app) como `data:` URL.
/// Devuelve None si está vacío o es más grande que TAMANO_MAXIMO_IMAGEN_BYTES.
#[cfg(windows)]
pub fn flujo_como_data_url(flujo: &windows::Storage::Streams::IRandomAccessStreamWithContentType) -> windows::core::Result<Option<String>> {
    use base64::Engine;
    use windows::Storage::Streams::DataReader;
    const TAMANO_MAXIMO_IMAGEN_BYTES: u32 = 2 * 1024 * 1024;
    let tamano = flujo.Size()? as u32;
    if tamano == 0 || tamano > TAMANO_MAXIMO_IMAGEN_BYTES {
        return Ok(None);
    }
    let tipo = flujo.ContentType().map(|t| t.to_string()).unwrap_or_default();
    let lector = DataReader::CreateDataReader(&flujo.GetInputStreamAt(0)?)?;
    lector.LoadAsync(tamano)?.join()?;
    let mut bytes = vec![0u8; tamano as usize];
    lector.ReadBytes(&mut bytes)?;
    let tipo = if tipo.starts_with("image/") { tipo } else { "image/png".to_string() };
    Ok(Some(format!("data:{tipo};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes))))
}

/// Trae al frente la primera ventana visible cuyo título contenga `nombre`
/// ("WhatsApp" encuentra la app y también la pestaña de WhatsApp Web si está activa).
#[cfg(windows)]
pub fn traer_ventana_por_titulo(nombre: &str) -> bool {
    use windows::core::BOOL;
    use windows::Win32::Foundation::{HWND, LPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowTextW, IsIconic, IsWindowVisible, SetForegroundWindow, ShowWindow, SW_RESTORE,
    };
    let buscado = nombre.trim().to_lowercase();
    if buscado.is_empty() {
        return false;
    }
    struct Busqueda {
        buscado: String,
        propia: u32,
        encontrada: Option<HWND>,
    }
    unsafe extern "system" fn revisar(hwnd: HWND, datos: LPARAM) -> BOOL {
        use windows::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId;
        let busqueda = &mut *(datos.0 as *mut Busqueda);
        if !IsWindowVisible(hwnd).as_bool() {
            return BOOL(1);
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == busqueda.propia {
            return BOOL(1);
        }
        let mut memoria = [0u16; 512];
        let largo = GetWindowTextW(hwnd, &mut memoria) as usize;
        let titulo = String::from_utf16_lossy(&memoria[..largo]).to_lowercase();
        if titulo.contains(&busqueda.buscado) {
            busqueda.encontrada = Some(hwnd);
            return BOOL(0);
        }
        BOOL(1)
    }
    let mut busqueda = Busqueda { buscado, propia: std::process::id(), encontrada: None };
    unsafe {
        let _ = EnumWindows(Some(revisar), LPARAM(&mut busqueda as *mut Busqueda as isize));
        match busqueda.encontrada {
            Some(hwnd) => {
                if IsIconic(hwnd).as_bool() {
                    let _ = ShowWindow(hwnd, SW_RESTORE);
                }
                SetForegroundWindow(hwnd).as_bool()
            }
            None => false,
        }
    }
}

/// Abre algo con el Explorador de Windows: una app por su AUMID ("shell:AppsFolder\...")
/// o una web ("https://..."). Como hacer doble clic: Windows decide con qué se abre.
pub fn abrir_con_windows(destino: &str) -> bool {
    match std::process::Command::new("explorer.exe").arg(destino).spawn() {
        Ok(_) => true,
        Err(error) => {
            registro::error("abrir con Windows", error);
            false
        }
    }
}

/// Nombre del ejecutable de un proceso ("chrome.exe").
#[cfg(windows)]
pub fn ejecutable_de_proceso(pid: u32) -> Option<String> {
    use windows::core::PWSTR;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION};
    unsafe {
        let proceso = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut memoria = [0u16; 1024];
        let mut largo = memoria.len() as u32;
        let resultado = QueryFullProcessImageNameW(proceso, PROCESS_NAME_WIN32, PWSTR(memoria.as_mut_ptr()), &mut largo);
        let _ = CloseHandle(proceso);
        resultado.ok()?;
        let ruta = String::from_utf16_lossy(&memoria[..largo as usize]);
        ruta.rsplit('\\').next().map(str::to_string)
    }
}

/// Busca una ventana visible de la app y la trae al frente. Devuelve si la encontró.
#[cfg(windows)]
pub fn traer_ventana_de_app(id_app: &str) -> bool {
    use windows::core::BOOL;
    use windows::Win32::Foundation::{HWND, LPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowTextLengthW, GetWindowThreadProcessId, IsIconic, IsWindowVisible, SetForegroundWindow,
        ShowWindow, SW_RESTORE,
    };

    let buscado = nombre_amigable(id_app).to_lowercase();
    if buscado.is_empty() {
        return false;
    }
    struct Busqueda {
        buscado: String,
        encontrada: Option<HWND>,
    }
    unsafe extern "system" fn revisar(hwnd: HWND, datos: LPARAM) -> BOOL {
        let busqueda = &mut *(datos.0 as *mut Busqueda);
        if !IsWindowVisible(hwnd).as_bool() || GetWindowTextLengthW(hwnd) == 0 {
            return BOOL(1);
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        let coincide = ejecutable_de_proceso(pid)
            .map(|exe| nombre_amigable(&exe).to_lowercase() == busqueda.buscado)
            .unwrap_or(false);
        if coincide {
            busqueda.encontrada = Some(hwnd);
            return BOOL(0);
        }
        BOOL(1)
    }
    let mut busqueda = Busqueda { buscado, encontrada: None };
    unsafe {
        let _ = EnumWindows(Some(revisar), LPARAM(&mut busqueda as *mut Busqueda as isize));
        match busqueda.encontrada {
            Some(hwnd) => {
                if IsIconic(hwnd).as_bool() {
                    let _ = ShowWindow(hwnd, SW_RESTORE);
                }
                SetForegroundWindow(hwnd).as_bool()
            }
            None => false,
        }
    }
}

#[cfg(test)]
mod pruebas {
    use super::nombre_amigable;

    #[test]
    fn nombres_de_apps() {
        assert_eq!(nombre_amigable("Spotify.exe"), "Spotify");
        assert_eq!(nombre_amigable("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify"), "Spotify");
        assert_eq!(nombre_amigable("MSEdge"), "Edge");
        assert_eq!(nombre_amigable("Chrome"), "Chrome");
        assert_eq!(nombre_amigable("C:\\Programas\\brave.exe"), "Brave");
        assert_eq!(nombre_amigable("foobar2000.exe"), "Foobar2000");
        assert_eq!(nombre_amigable(""), "");
        assert_eq!(nombre_amigable("5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App"), "WhatsApp");
        assert_eq!(nombre_amigable("TelegramMessengerLLP.TelegramDesktop_t4vj0pshhgkwm!Telegram.TelegramDesktop.Store"), "Telegram");
    }
}
