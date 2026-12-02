// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Aviso al usuario cuando la isla no puede seguir (un pánico en el hilo principal):
//! en vez de cerrarse en silencio, una ventanita en español dice qué pasó y qué hacer.
//! Los fallos de un servicio (otros hilos) solo van al registro: la isla sigue.

use crate::registro;

const URL_WEBVIEW2: &str = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";

/// Instala el aviso. Debe llamarse DESPUÉS de `registro::instalar_avisador_de_panicos`
/// (así el pánico ya está en el archivo cuando sale el mensaje).
pub fn instalar() {
    let anterior = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |informacion| {
        anterior(informacion);
        if std::thread::current().name() != Some("main") {
            return;
        }
        let texto = informacion.to_string();
        let mensaje = if texto.to_lowercase().contains("webview") {
            format!(
                "Falta el componente WebView2 de Microsoft, que la Isla Dinámica necesita para dibujarse.\n\n\
                 Descárgalo gratis desde:\n{URL_WEBVIEW2}\n\ny vuelve a abrir la isla."
            )
        } else {
            format!(
                "La Isla Dinámica tuvo un error y se cerró.\n\nEnvía este archivo a quien te pasó la app:\n{}",
                registro::ruta().display()
            )
        };
        mostrar(&mensaje);
    }));
}

#[cfg(windows)]
fn mostrar(mensaje: &str) {
    use windows::core::HSTRING;
    use windows::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR, MB_OK};
    unsafe {
        MessageBoxW(None, &HSTRING::from(mensaje), &HSTRING::from("Isla Dinámica"), MB_OK | MB_ICONERROR);
    }
}

#[cfg(not(windows))]
fn mostrar(mensaje: &str) {
    eprintln!("{mensaje}");
}
