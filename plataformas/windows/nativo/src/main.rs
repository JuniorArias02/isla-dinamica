// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Isla Dinámica para Windows — raíz de la parte nativa (equivale a `extension.js`):
//! crea la ventana, el icono de la bandeja y arranca los servicios. Sin lógica propia.

// Sin consola negra al abrir la app en Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod aviso;
mod bandeja;
mod comandos;
mod inicio;
mod preferencias;
mod registro;
mod servicios;
mod ventana;
mod widget_musica;
mod wmi;

use tauri::Manager;

fn main() {
    registro::instalar_avisador_de_panicos();
    // Arrancado por el navegador (responder desde la isla): solo hace de puente, sin ventanas.
    if servicios::respuestas::puente::es_modo_puente() {
        servicios::respuestas::puente::ejecutar();
        return;
    }
    aviso::instalar();
    registro::info(&format!("Isla Dinámica {} arrancando.", env!("CARGO_PKG_VERSION")));

    let resultado = tauri::Builder::default()
        // Una sola isla: abrir la app otra vez no crea una segunda.
        .plugin(tauri_plugin_single_instance::init(|_app, _argumentos, _carpeta| {
            registro::info("Se intentó abrir una segunda isla: se ignora.");
        }))
        .invoke_handler(tauri::generate_handler![
            comandos::interfaz_lista,
            comandos::fijar_zona,
            comandos::registrar,
            comandos::abrir_ajustes,
            comandos::abrir_evento,
            comandos::cerrar_evento,
            comandos::salir,
            comandos::ocultar_isla,
            comandos::musica_estado,
            comandos::musica_accion,
            comandos::musica_posicion,
            comandos::musica_mostrar,
            comandos::musica_elegir_fuente,
            comandos::energia_estado,
            comandos::sistema_leer,
            comandos::portapapeles_leer,
            comandos::portapapeles_escribir,
            comandos::portapapeles_archivos,
            comandos::bandeja_escribir_copiado,
            comandos::bandeja_olvidar_copiado,
            comandos::bandeja_archivos_describir,
            comandos::bandeja_archivos_mostrar,
            comandos::bandeja_archivos_sacar,
            comandos::isla_tomar_teclado,
            comandos::atajo_establecer,
            comandos::controles_estado,
            comandos::audifonos_conectados,
            comandos::controles_accion,
            comandos::controles_vigilar,
            comandos::controles_conectar_red,
            comandos::notificacion_abrir,
            comandos::notificaciones_solo_isla,
            comandos::abrir_respuesta,
            comandos::respuesta_datos,
            comandos::responder,
            comandos::cerrar_respuesta,
            comandos::respuestas_listas,
            comandos::respuestas_programa,
            comandos::respuestas_activar,
            comandos::respuestas_abrir_complemento,
            comandos::apps_leer,
            comandos::apps_abrir,
            comandos::pantallas_leer,
            comandos::pantallas_cambiar_modo,
            comandos::red_estado,
            comandos::usb_expulsar,
            comandos::telefono_celulares,
            comandos::telefono_enviar,
            comandos::widget_musica_mostrar,
            comandos::widget_musica_ocultar,
            comandos::widget_musica_arrastrar,
            comandos::widget_musica_tamano,
            comandos::volumen_app_establecer,
            comandos::volumen_app_silenciar,
            comandos::usb_abrir,
        ])
        .setup(|app| {
            let manejador = app.handle().clone();
            ventana::iniciar_visibilidad(preferencias::cargar().oculta);
            inicio::corregir_ruta();
            if let Some(isla) = app.get_webview_window(ventana::ETIQUETA) {
                ventana::ajustar_estilos(&isla);
                ventana::colocar(&isla);
            }
            if let Err(error) = bandeja::crear(&manejador) {
                registro::error("bandeja", error);
            }
            // Cada servicio en su hilo: si uno falla en este equipo, los demás siguen.
            servicios::atajo::iniciar(manejador.clone());
            servicios::musica::iniciar(manejador.clone());
            servicios::energia::iniciar(manejador.clone());
            servicios::controles::iniciar(manejador.clone());
            servicios::audifonos::iniciar(manejador.clone());
            servicios::volumen::iniciar(manejador.clone());
            servicios::portapapeles::iniciar(manejador.clone());
            servicios::descargas::iniciar(manejador.clone());
            servicios::notificaciones::iniciar(manejador.clone());
            servicios::respuestas::iniciar(manejador.clone());
            servicios::red::iniciar(manejador.clone());
            servicios::usb::iniciar(manejador.clone());
            servicios::guardar_copiado::iniciar();
            servicios::impresion::iniciar(manejador.clone());
            ventana::vigilar(manejador);
            Ok(())
        })
        .build(tauri::generate_context!());

    match resultado {
        Ok(app) => app.run(|_app, evento| {
            // Al salir (bandeja, menú o cierre de sesión), Windows vuelve a mostrar sus avisos.
            if let tauri::RunEvent::Exit = evento {
                servicios::notificaciones::emergentes::restaurar_todo();
            }
        }),
        Err(error) => registro::error("la app no pudo arrancar", error),
    }
}
