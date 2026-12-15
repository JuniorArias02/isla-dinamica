// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Servicios (capa 3): escuchan a Windows y mandan datos a la interfaz por eventos.
//! No saben que existe una interfaz: solo emiten eventos con nombre.

pub mod apps;
pub mod atajo;
pub mod audifonos;
pub mod bandeja_archivos;
pub mod descargas;
pub mod brillo;
pub mod comun;
pub mod controles;
pub mod energia;
pub mod guardar_copiado;
pub mod impresion;
pub mod musica;
pub mod pantallas;
pub mod notificaciones;
pub mod portapapeles;
pub mod receptor_archivos;
pub mod red;
pub mod respuestas;
pub mod sistema;
pub mod telefono;
pub mod usb;
pub mod volumen;
pub mod volumen_apps;
