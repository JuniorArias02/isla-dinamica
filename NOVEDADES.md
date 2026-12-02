# Novedades

## 1.3

### Proyecto multiplataforma
- El repositorio tiene ahora las dos versiones: GNOME (`plataformas/gnome/`) y Windows (`plataformas/windows/`), con un **núcleo común** (`nucleo/`) que tiene la lógica, el estado y las reglas de la isla. Las dos se comportan igual y un arreglo en el núcleo llega a las dos.
- Una sola guía para colaborar (reglas, pruebas, compilar y publicar): `CONTRIBUIR.md`.
- Para instalar la extensión desde el código: `./herramientas/instalar-gnome.sh`.


### Notificaciones
- Al abrir WhatsApp, Telegram u otra app de chat, sus mensajes salen de la lista de la isla: ya los viste allí.
- Nuevo ajuste "Quitar de la lista después de": 30 minutos, 1 hora (por defecto), 3 horas, 12 horas o nunca.
- Windows: "Avisos solo en la isla" (encendido por defecto). Mientras la isla está abierta, Windows no repite el aviso de las apps que ya salen en la isla; al salir, todo vuelve como estaba.
- Windows: la foto del contacto también sale cuando Windows deja leer las notificaciones con su método oficial.
- Windows: el estilo vidrio ahora es claro, como en Ubuntu (antes se veía como un cristal oscuro). Como en Ubuntu, el color de la canción solo tiñe la cápsula con la música y la página Música, y el borde brilla cerca del puntero.
- Windows: con música del navegador (YouTube en Chrome, Edge o Brave) sale la portada de verdad; el logo que pone el navegador mientras no la tiene ya no se muestra ni tiñe la isla.
- Responder WhatsApp desde la isla (experimental, Ubuntu): en el aviso o en la lista de notificaciones, el botón ↩ abre una ventanita con los últimos mensajes; escribes y se envía sin abrir WhatsApp. Necesita WhatsApp Web abierto en Brave, Chrome o Edge y su complemento (Ajustes → "Responder WhatsApp desde la isla"). En Windows está, apagado por defecto, a la espera de pruebas.
- Windows: el menú del clic derecho, en estilo vidrio, usa el mismo vidrio que la isla.

### Clima
- Página "Clima" en la isla abierta: temperatura, cómo está el cielo, máxima y mínima y las próximas horas, con iconos en color.
- Si quieres, el icono y la temperatura junto a la hora en la cápsula.
- Se elige la ciudad en los ajustes (pestaña Clima), con buscador. Apagado por defecto: solo consulta internet si lo activas, y solo envía las coordenadas de la ciudad (Open-Meteo, sin cuenta).
- Si Open-Meteo no responde, el clima se pide a MET Norway (el instituto de meteorología de Noruega) sin que tengas que hacer nada.
- Sin internet se queda el último clima con "Sin conexión"; al volver la red se actualiza solo.

### Eventos y recordatorios
- Toca un día del calendario de la isla (o el "+" junto al mes) para crear un evento: título, día, hora con ruedas, duración o "Todo el día", y cuándo avisar (al empezar, 5, 15 o 30 minutos antes, 1 hora o 1 día antes; en los de todo el día, ese día o el día antes a las 9:00).
- Se guarda en el calendario de GNOME ("Personal", o el que elijas si tienes más, como Google): aparece en la isla, en el reloj del panel y en la app Calendario.
- El aviso lo da GNOME a su hora, aunque la isla esté apagada, y la isla lo muestra como una notificación.

## 1.2

### Llamadas y videollamadas
- La llamada que suena (WhatsApp, Meet, Telegram, Teams...) aparece en la isla con quién llama y dos botones. Si la app ofrece contestar y rechazar desde su aviso, como WhatsApp Web, se hace desde la isla; si no, el botón verde abre la app.
- Si la ocultas mientras suena, queda como un círculo verde junto a la cápsula; al tocarlo vuelve el aviso.
- Durante la llamada (Meet, WhatsApp, Zoom, Teams, Discord... en Chrome, Brave, Firefox o en su app), la cápsula se pone verde con el contador. Al tocarla: silenciar el micrófono e ir a la llamada.

### Audio de WhatsApp
- Los audios de WhatsApp Web ya no se muestran como si fueran una canción: tienen su vista y su página propias, con el logo, la duración y solo reproducir/pausa.
- Mientras suena un audio, la canción que estaba no desaparece: queda en espera y vuelve al terminar.

### Liquid Glass
- Nuevo estilo de vidrio, el predeterminado: la isla desenfoca de verdad el fondo de pantalla y las ventanas que tiene detrás, con esquinas redondeadas, el canto refractado como una lente, borde de luz y brillo.
- Botones de vidrio: claro para reproducir y pausar, verde para contestar, rojo para colgar, naranja para el temporizador.
- La isla toma el color de la portada de la canción. Al cambiar de canción el color pasa del anterior al nuevo con un destello suave.
- El canto del vidrio brilla cerca del puntero.
- El negro clásico sigue disponible en los ajustes (Isla → Estilo).

### Cápsula
- Arrastrar la cápsula deja asomarse a la vista de al lado siguiendo el puntero; al soltar pasada la mitad, se queda. Volver sin soltar la deja como estaba. El cambio al instante de la 1.0 sigue disponible en los ajustes.
- Al cambiar de actividad, la cápsula se cierra hasta un círculo y renace con el contenido nuevo.

### Más
- Página de calendario con el mes y los próximos eventos.
- Temporizador con ruedas para elegir cualquier duración y atajos de 1, 5, 15 y 30 minutos.
- Grabación de pantalla en vivo en la cápsula, y avisos de captura y de grabación terminada.
- Tocar la portada o el título de la canción lleva a la ventana donde suena.
- Esqueleto de carga al pasar de canción.
- Todas las notificaciones pasan por la isla, también las urgentes.
- "No molestar" también silencia la isla.

### Arreglos
- La isla ya no muestra el logo del navegador como portada al pasar de canción.
- Arrastrar la cápsula sobre el reloj ya no abre el menú del calendario.

## 1.0

Primera versión: hora, música, temporizador, notificaciones de WhatsApp y Telegram con foto, AirPods con batería por pieza, volumen y brillo, cargador, "Copiado", puntos de privacidad, menú con clic derecho y ventana de ajustes.
