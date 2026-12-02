// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Servicios (capa 3): escuchan a Windows y mandan datos a la interfaz por eventos.
//! No saben que existe una interfaz: solo emiten eventos con nombre.

pub mod comun;
pub mod energia;
pub mod musica;
pub mod notificaciones;
pub mod portapapeles;
pub mod respuestas;
pub mod volumen;
