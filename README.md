# Isla Dinámica

Una isla dinámica para el escritorio: una cápsula arriba en el centro que muestra la hora, la música o un temporizador, y que se transforma para mostrar notificaciones, auriculares, volumen y otros avisos del sistema.

| Plataforma | Estado | Dónde |
| :--- | :--- | :--- |
| **GNOME Shell 50** (Ubuntu, Fedora…; Wayland) | Publicada | Extensión `isla-dinamica@juniorarias02` ([instalación](#instalación-en-gnome)) |
| **Windows 11 y 10** | En pruebas (0.5.0) | Programa portable ([más abajo](#windows)) |

Las dos comparten el mismo **núcleo** (estado, lógica y reglas de la isla); cada una pone lo que depende de su sistema.

<p align="center">
  <img src="capturas/airpods.png" alt="Isla abierta en estilo Liquid Glass: batería de los AirPods y modo de ruido" width="460">
</p>

| Hora y clima | Música | Windows |
| :-: | :-: | :-: |
| <img src="capturas/capsula-hora.png" alt="Cápsula con el clima y la hora, y el círculo con la música" height="47"> | <img src="capturas/capsula-musica.png" alt="Cápsula con la canción que suena y el círculo con los auriculares" height="48"> | <img src="capturas/windows-capsula.png" alt="Cápsula en Windows con el clima, la hora y el temporizador" height="48"> |

**Autor:** JuniorArias02 · **Licencia:** GPL-2.0-or-later

---

## Funciones (GNOME)

| | |
| :--- | :--- |
| **Cápsula** | Hora, música (portada, título y onda), audio de WhatsApp (vista y página propias, aparte de la música: logo, duración y solo reproducir/pausa) o cuenta atrás. Al arrastrarla se asoma la vista de al lado, siguiendo al puntero, y al soltar pasada la mitad se queda; en los ajustes se puede elegir que cambie al instante. También se cambia deslizando con dos dedos |
| **Círculo** | Segunda actividad junto a la cápsula: batería de los auriculares, música o temporizador |
| **Isla abierta** | Con un clic: páginas de Calendario, Clima, Música, Notificaciones, Dispositivos y Temporizador |
| **Calendario** | El mes actual y los próximos eventos de tu calendario de GNOME (Google y demás cuentas en línea). Es la página de la hora |
| **Eventos y recordatorios** | Toca un día (o el "+") para crear un evento con aviso. Se guarda en el calendario de GNOME y GNOME avisa a su hora |
| **Clima** | Opcional (apagado por defecto): página con la temperatura, máxima y mínima y las próximas horas, con iconos en color; si se quiere, también junto a la hora. La ciudad se elige en los ajustes (pestaña Clima) |
| **Notificaciones** | WhatsApp Web, Telegram y todos los avisos del sistema (también los urgentes) con foto del contacto. Los mensajes del mismo chat se agrupan y al tocarlos se abre la conversación. Al abrir WhatsApp o Telegram, sus avisos salen de la isla |
| **Llamadas** | La llamada que suena (WhatsApp, Meet, Telegram, Teams...) con botón rojo y verde: si la app lo permite, se contesta o se rechaza desde la isla; si no, el verde abre la app. Si la ocultas, queda como un círculo verde junto a la cápsula hasta que deja de sonar. Durante la llamada o videollamada (en Chrome, Brave, Firefox... o en Zoom, Teams, Discord), la cápsula se pone verde con el contador; al tocarla, botones para silenciar el micrófono e ir a la llamada |
| **"No molestar"** | Silencia también la isla. Opcionalmente, la isla puede seguir avisando en silencio |
| **AirPods** | Batería de cada auricular y del estuche, detección de oído y modo de ruido (cancelación, normal, transparencia). Funciona con originales y con clones compatibles |
| **Otros auriculares Bluetooth** | Aviso al conectar con su batería |
| **Volumen y brillo** | Se muestran en la isla en lugar del recuadro de GNOME |
| **Cargador** | Aviso al enchufar o desenchufar, con porcentaje y tiempo restante |
| **Temporizador** | Ruedas de horas, minutos y segundos para elegir cualquier duración (como en el móvil), atajos de 1, 5, 15 y 30 min, pausa, +1 min y alarma. Recuerda la última duración |
| **"Copiado"** | Aviso breve al copiar algo. Nunca se lee lo copiado |
| **No molestar y modo avión** | Aviso al activarlos o desactivarlos |
| **Grabación de pantalla** | La cápsula se pone roja con el contador mientras grabas; al tocarla, botón para detener. Al terminar, aviso con la duración que abre el vídeo |
| **Capturas de pantalla** | Aviso con la miniatura de la captura; al tocarlo se abre la imagen |
| **Menú rápido** | Clic derecho en la isla: No molestar, capturar y grabar la pantalla, ajustes y registro de errores |
| **Privacidad** | Puntos de color cuando se usa el micrófono (naranja), la cámara (verde) o se graba la pantalla (rojo) |

Dos estilos a elegir en los ajustes: **Liquid Glass** (por defecto: vidrio de verdad, que desenfoca el fondo de pantalla y las ventanas de detrás, con esquinas redondeadas, el canto refractado como una lente, borde de luz y brillo especular) o **negro clásico**, como la Dynamic Island original. Con Liquid Glass, la isla se tiñe con el color de la portada de la canción que suena, como el reproductor del iPhone, y el canto del vidrio brilla cerca del puntero, como el reflejo de iOS al inclinar el teléfono.

Todas las transiciones usan resortes: la isla crece desde la cápsula, el contenido aparece después de la forma y al cerrar la cápsula aterriza con un pequeño rebote. Al cambiar de actividad (deslizar, empezar la música, una grabación...), la cápsula se cierra hasta un círculo y renace con el contenido nuevo.

---

## Requisitos

| Componente | Versión |
| :--- | :--- |
| GNOME Shell | **50.x** |
| Sesión | Wayland |
| BlueZ | 5.x (para AirPods) |

```bash
gnome-shell --version     # GNOME Shell 50.x
echo $XDG_SESSION_TYPE    # wayland
```

En GNOME 49 o anteriores no carga: usa APIs que cambiaron en GNOME 50 (gestos de Clutter, `addTopChrome`, `St.BoxLayout.orientation`).

---

## Instalación en GNOME

### Desde una versión publicada (recomendado)

Descarga `isla-dinamica@juniorarias02.shell-extension.zip` de la página de [versiones](https://github.com/JuniorArias02/isla-dinamica/releases) e instálalo:

```bash
gnome-extensions install isla-dinamica@juniorarias02.shell-extension.zip
```

### Desde el código

La extensión está en `plataformas/gnome/` y necesita el núcleo compartido dentro; este script la arma y la instala (no hace falta Node):

```bash
git clone https://github.com/JuniorArias02/isla-dinamica.git
cd isla-dinamica
./herramientas/instalar-gnome.sh
```

En cualquiera de los dos casos: en Wayland, GNOME solo detecta extensiones nuevas al iniciar sesión. Cierra sesión, vuelve a entrar y actívala:

```bash
gnome-extensions enable isla-dinamica@juniorarias02
```

### Actualizar

```bash
cd isla-dinamica
git pull
./herramientas/instalar-gnome.sh
```

Los cambios de código se cargan al volver a iniciar sesión.

---

## Uso

| Acción | Resultado |
| :--- | :--- |
| Clic en la cápsula | Abre la isla en la página de lo que muestra la cápsula (con la hora: el calendario) |
| Clic en un día del calendario (o en "+") | Abre "Nuevo evento" con ese día |
| Clic en la lista de eventos | Abre la app Calendario |
| Arrastrar la cápsula a los lados | Se asoma la vista de al lado (hora ↔ música ↔ temporizador). Volver sin soltar deja todo igual; soltar pasada la mitad la cambia. Con el ajuste "Cambiar al instante", al soltar cambia directamente con la transición por el círculo |
| Dos dedos a los lados sobre la cápsula | Cambia la vista directamente |
| Clic en el círculo | Intercambia la actividad del círculo con la de la cápsula |
| **Clic derecho** en la isla | Menú: No molestar, Ajustes de la isla, Registro de errores |
| Deslizar a los lados con la isla abierta | Cambia de página |
| Deslizar hacia arriba / rueda del ratón | Cierra la isla o descarta la alerta |
| Clic en una notificación | Abre la app o el chat |
| Botón verde / rojo de una llamada que suena | Contesta / rechaza (si la app lo permite; si no, el verde abre la app) |
| Clic en la cápsula durante una llamada | Contador, silenciar el micrófono e ir a la llamada |
| Clic en la portada o el título de la canción | Lleva a la ventana donde suena (la pestaña de YouTube en Brave, Spotify…) |
| Clic en la barra de progreso | Salta a ese punto de la canción |

---

## Ajustes

**Clic derecho en la isla → Ajustes de la isla**, o:

```bash
gnome-extensions prefs isla-dinamica@juniorarias02
```

- **Notificaciones:** modo privado (oculta el texto de los mensajes), avisar con "No molestar", duración en pantalla y cuánto tiempo siguen en la lista (30 min, 1 h, 3 h, 12 h o nunca).
- **Responder WhatsApp desde la isla (experimental):** conecta la isla con Brave o Chrome y añade su complemento. Con WhatsApp Web abierto en una pestaña, los chats de la lista de notificaciones tienen un botón para responder sin abrir WhatsApp.
- **Isla:** estilo (**Liquid Glass** o negro clásico), abrir con el puntero encima, cierre automático, ocultar el reloj de Ubuntu, qué pasa al arrastrar la cápsula (asomarse o cambiar al instante), animar aunque las animaciones del sistema estén desactivadas.
- **Clima:** mostrarlo (no, al abrir la isla o también junto a la hora), la ciudad (buscador) y °C / °F.
- **Avisos:** volumen y brillo, cargador, "Copiado", "No molestar" y modo avión, capturas y grabaciones de pantalla, llamadas y videollamadas (y ocultar el indicador de grabación de GNOME), puntos de privacidad.

Los cambios se aplican al instante.

---

## Privacidad

- No se envía nada fuera del equipo, salvo el clima si lo activas: entonces se pide a [Open-Meteo](https://open-meteo.com) o, si no responde, a [MET Norway](https://api.met.no) (gratis, sin cuenta) con solo las coordenadas de la ciudad elegida, cada 30 minutos. El resto de la información se obtiene por D-Bus y las APIs de GNOME.
- El registro de errores nunca guarda el texto de las notificaciones, solo datos técnicos (aplicación, tipo de imagen).
- Las respuestas desde la isla van solo a tu navegador, dentro de tu PC; él las envía en tu WhatsApp Web como si las escribieras tú. Ni el texto ni el nombre del chat se guardan en el registro.
- Los eventos del calendario solo se muestran en la isla; sus títulos nunca se escriben en el registro.
- Los eventos que creas se guardan solo en tu calendario de GNOME (en tu PC, o en tu cuenta si eliges un calendario en línea). La isla no los envía a ningún otro sitio.
- Del portapapeles solo se lee el **tipo** (texto, imagen, archivos) y la aplicación, nunca el contenido.
- Para las llamadas solo se mira **qué app** usa el micrófono y el título de las ventanas. Nunca se escucha ni se graba sonido.
- Las fotos de los contactos se copian a `~/.cache/isla-dinamica/fotos/` para poder mostrarlas, y la carpeta se vacía en cada inicio.

---

## Registro de errores

Los avisos y errores, con su contexto y pila de llamadas, se guardan en:

```bash
cat ~/.cache/isla-dinamica/registro.log
```

En vivo:

```bash
journalctl -f -o cat /usr/bin/gnome-shell | grep -i isla-dinamica
```

También se puede abrir con **clic derecho en la isla → Registro de errores**.

---

## Windows

Versión para **Windows 11** (y 10), en pruebas. Es un programa portable (un solo `.exe`) que se compila desde Ubuntu; cómo probarlo, en [plataformas/windows/paquete/LEEME.md](plataformas/windows/paquete/LEEME.md).

| | |
| :--- | :--- |
| **Cápsula y círculo** | Hora, música (portada, título y onda del color de la portada) o cuenta atrás. Con la rueda del ratón o arrastrando se cambia de vista |
| **Isla abierta** | Calendario (con eventos y recordatorios propios), Clima, Música, Notificaciones y Temporizador |
| **Notificaciones** | WhatsApp, Telegram y los avisos de Windows, agrupados por chat; al tocarlos se abre la app, y al abrir la app salen de la isla |
| **Música** | Spotify, YouTube en Chrome/Edge/Brave, el Reproductor de Windows… con portada, barra de progreso y controles |
| **Avisos** | Volumen, cargador, "Copiado" (nunca se lee lo copiado) y temporizador |
| **Ajustes** | Ventana propia (clic derecho en la isla o en su icono junto al reloj): clima, estilo y avisos |
| **Pantalla completa** | Se esconde con vídeos y juegos a pantalla completa |

Fuera de su forma, la isla deja pasar los clics. Los eventos se guardan solo en el PC (Windows no deja que una app normal use su calendario). El registro de errores está en `%LOCALAPPDATA%\isla-dinamica\registro.log`.

---

## Colaborar

Cómo está organizado el código, las reglas, cómo probar, compilar y publicar: [CONTRIBUIR.md](CONTRIBUIR.md).

```bash
npm install
npm run probar:todo    # tiene que terminar con "✔ Todo correcto"
```

Qué trae cada versión: [NOVEDADES.md](NOVEDADES.md).

---

## Licencia

Copyright © 2026 JuniorArias02.

Este programa es software libre: puedes redistribuirlo y modificarlo bajo los términos de la **Licencia Pública General de GNU, versión 2 o posterior** (GPL-2.0-or-later). El texto completo está en [LICENSE](LICENSE).

---

## Autor

Desarrollado por **JuniorArias02**.
