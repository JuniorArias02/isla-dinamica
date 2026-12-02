// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

//! Lectura del XML de un "toast" de Windows (el contenido de una notificación). Puro:
//! sin Windows, con pruebas. Ejemplo de lo que guarda Windows:
//!
//! ```xml
//! <toast><visual><binding template="ToastGeneric">
//!   <text>Juan</text><text>Hola, ¿cómo vas?</text>
//!   <text placement="attribution">web.whatsapp.com</text>
//!   <image placement="appLogoOverride" hint-crop="circle" src="C:\...\foto.png"/>
//! </binding></visual><actions><action content="Responder" arguments="..."/></actions></toast>
//! ```

/// Lo que interesa de un toast.
#[derive(Debug, Default, PartialEq)]
pub struct Toast {
    pub textos: Vec<String>,
    pub origen: Option<String>,
    /// Ruta o URL de la imagen principal (foto del contacto o del mensaje).
    pub imagen: Option<String>,
    pub botones: Vec<String>,
}

/// Decodifica las entidades XML (&amp; &lt; &#233; &#xE9;...).
fn decodificar(texto: &str) -> String {
    let mut resultado = String::with_capacity(texto.len());
    let mut resto = texto;
    while let Some(inicio) = resto.find('&') {
        resultado.push_str(&resto[..inicio]);
        let despues = &resto[inicio..];
        let Some(fin) = despues.find(';') else {
            resultado.push_str(despues);
            return resultado;
        };
        let entidad = &despues[1..fin];
        let caracter = match entidad {
            "amp" => Some('&'),
            "lt" => Some('<'),
            "gt" => Some('>'),
            "quot" => Some('"'),
            "apos" => Some('\''),
            _ if entidad.starts_with("#x") || entidad.starts_with("#X") => {
                u32::from_str_radix(&entidad[2..], 16).ok().and_then(char::from_u32)
            }
            _ if entidad.starts_with('#') => entidad[1..].parse::<u32>().ok().and_then(char::from_u32),
            _ => None,
        };
        match caracter {
            Some(c) => resultado.push(c),
            None => resultado.push_str(&despues[..=fin]),
        }
        resto = &despues[fin + 1..];
    }
    resultado.push_str(resto);
    resultado
}

/// Valor de un atributo dentro de la etiqueta de apertura (`<text placement="x" ...>`).
fn atributo(etiqueta: &str, nombre: &str) -> Option<String> {
    for comilla in ['"', '\''] {
        let patron = format!("{nombre}={comilla}");
        let mut desde = 0;
        while let Some(posicion) = etiqueta[desde..].find(&patron) {
            let inicio = desde + posicion;
            // Que sea el atributo completo ("src", no "hint-src").
            let previo = etiqueta[..inicio].chars().last();
            if previo.is_none_or(|c| c.is_whitespace()) {
                let valor_desde = inicio + patron.len();
                let fin = etiqueta[valor_desde..].find(comilla)?;
                return Some(decodificar(&etiqueta[valor_desde..valor_desde + fin]));
            }
            desde = inicio + patron.len();
        }
    }
    None
}

/// Todas las etiquetas `<nombre ...>` con su contenido (vacío si se cierran solas).
fn etiquetas<'a>(xml: &'a str, nombre: &str) -> Vec<(&'a str, &'a str)> {
    let apertura = format!("<{nombre}");
    let cierre = format!("</{nombre}>");
    let mut encontradas = Vec::new();
    let mut desde = 0;
    while let Some(posicion) = xml[desde..].find(&apertura) {
        let inicio = desde + posicion;
        let tras_nombre = inicio + apertura.len();
        // `<text` no debe confundirse con `<textbox`.
        if !xml[tras_nombre..].starts_with(|c: char| c.is_whitespace() || c == '>' || c == '/') {
            desde = tras_nombre;
            continue;
        }
        let Some(fin_etiqueta) = xml[tras_nombre..].find('>') else { break };
        let fin_etiqueta = tras_nombre + fin_etiqueta;
        let etiqueta = &xml[tras_nombre..fin_etiqueta];
        if etiqueta.ends_with('/') {
            encontradas.push((etiqueta, ""));
            desde = fin_etiqueta + 1;
            continue;
        }
        let contenido_desde = fin_etiqueta + 1;
        match xml[contenido_desde..].find(&cierre) {
            Some(fin) => {
                encontradas.push((etiqueta, &xml[contenido_desde..contenido_desde + fin]));
                desde = contenido_desde + fin + cierre.len();
            }
            None => {
                encontradas.push((etiqueta, ""));
                desde = contenido_desde;
            }
        }
    }
    encontradas
}

/// Lee un toast. Nunca falla: lo que no entiende lo deja fuera.
pub fn leer(xml: &str) -> Toast {
    let mut toast = Toast::default();
    for (etiqueta, contenido) in etiquetas(xml, "text") {
        let texto = decodificar(contenido).trim().to_string();
        if texto.is_empty() {
            continue;
        }
        if atributo(etiqueta, "placement").as_deref() == Some("attribution") {
            toast.origen = Some(texto);
        } else {
            toast.textos.push(texto);
        }
    }
    // La foto del contacto suele ser el "appLogoOverride"; si no, la primera imagen.
    let imagenes: Vec<(Option<String>, Option<String>)> = etiquetas(xml, "image")
        .into_iter()
        .map(|(etiqueta, _)| (atributo(etiqueta, "placement"), atributo(etiqueta, "src")))
        .collect();
    toast.imagen = imagenes
        .iter()
        .find(|(lugar, _)| lugar.as_deref() == Some("appLogoOverride"))
        .or_else(|| imagenes.first())
        .and_then(|(_, src)| src.clone());
    toast.botones = etiquetas(xml, "action")
        .into_iter()
        .filter_map(|(etiqueta, _)| atributo(etiqueta, "content"))
        .filter(|texto| !texto.trim().is_empty())
        .collect();
    toast
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn toast_de_whatsapp_web() {
        let xml = r#"<toast launch="x"><visual><binding template="ToastGeneric"><text hint-maxLines="1">Juan &amp; Ana</text><text>Hola, ¿cómo vas? &#128512;</text><text placement="attribution">web.whatsapp.com</text><image placement="appLogoOverride" hint-crop="circle" src="C:\Temp\foto.png"/></binding></visual><actions><action content="Responder" arguments="r"/></actions></toast>"#;
        let toast = leer(xml);
        assert_eq!(toast.textos, vec!["Juan & Ana".to_string(), "Hola, ¿cómo vas? 😀".to_string()]);
        assert_eq!(toast.origen.as_deref(), Some("web.whatsapp.com"));
        assert_eq!(toast.imagen.as_deref(), Some("C:\\Temp\\foto.png"));
        assert_eq!(toast.botones, vec!["Responder".to_string()]);
    }

    #[test]
    fn plantilla_antigua_y_textos_vacios() {
        let xml = "<toast><visual><binding template='ToastText02'><text id='1'>Telegram</text><text id='2'></text></binding></visual></toast>";
        let toast = leer(xml);
        assert_eq!(toast.textos, vec!["Telegram".to_string()]);
        assert_eq!(toast.imagen, None);
    }

    #[test]
    fn xml_roto_no_rompe() {
        assert_eq!(leer("<toast><text>sin cerrar").textos, Vec::<String>::new());
        assert_eq!(leer("").textos.len(), 0);
        assert_eq!(decodificar("a &desconocida; b"), "a &desconocida; b");
    }
}
