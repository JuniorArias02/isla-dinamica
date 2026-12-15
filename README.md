# Isla Dinámica

Una isla dinámica para el escritorio: una cápsula arriba en el centro que muestra la hora, la música o un temporizador, y que se transforma para mostrar notificaciones, auriculares, volumen y otros avisos del sistema.

| Plataforma | Estado | Dónde |
| :--- | :--- | :--- |
| **GNOME Shell 50** (Ubuntu, Fedora…; Wayland) | Publicada | Extensión `isla-dinamica@juniorarias02` ([instalación](#instalación-en-gnome)) |
| **Windows 11 y 10** | En pruebas (0.6.12) | Programa portable ([más abajo](#windows)) |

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
| **Volumen y brillo** | Se muestran en la isla en lugar del recuadro de GNOME. En Controles, la flechita junto al volumen abre **Sonido**: una barra por cada app que suena |
| **Cargador** | Aviso al enchufar o desenchufar, con porcentaje y tiempo restante |
| **Temporizador** | Ruedas de horas, minutos y segundos para elegir cualquier duración (como en el móvil), atajos de 1, 5, 15 y 30 min, pausa, +1 min y alarma. Recuerda la última duración |
| **"Copiado"** | Aviso breve al copiar algo, sin leer lo copiado |
| **Bandeja de archivos** | Super + Alt + B guarda lo copiado (archivos, imagen o texto). Arrastra archivos a la isla: crece, los atrae y entran volando. Los guarda una hora. Arrástralos desde la isla hasta otra app, o tócalos para copiarlos |
| **Descargas** | Lo que baja el navegador se ve en el círculo de la isla y, al abrirla, cuánto lleva y a qué velocidad; al terminar, "Descarga lista" y el archivo va a la bandeja |
| **Cuenta regresiva** | Al crear un evento, "Contar días" muestra en el calendario "Faltan 12 días" para él |
| **Va a llover** | Con el clima encendido, "Va a llover · En unos 30 min" si empieza a llover en la próxima hora |
| **Apps** | Página con las apps que más usas, para abrirlas desde la isla |
| **Widget de música** | Opcional: la música en un recuadro que arrastras a cualquier parte. Pequeño muestra la canción y pausar/reanudar; al tocarlo se abre como la isla, y a los segundos vuelve a ser pequeño |
| **Descanso de la vista** | Opcional: cada 20 minutos frente a la pantalla, un aviso para mirar lejos 20 segundos |
| **Bloq Mayús** | Aviso pequeño: "Mayúsculas activadas" o "desactivadas" |
| **Pantallas** | Al conectar un monitor o proyector, su nombre con **Extender** y **Duplicar** |
| **Memoria USB** | Al conectarla, su nombre y tamaño con botón **Expulsar**; luego "Ya puedes sacarla" |
| **Internet y VPN** | "Sin internet" si se cae, "Conectado" cuando vuelve, y la VPN al conectarse o desconectarse |
| **Impresora** | "Imprimiendo…" con las páginas hechas y "Listo" al terminar |
| **Terminal** | Cuando un comando termina y no estás mirando la terminal, "Terminó" con el nombre de la pestaña |
| **Celular** | Con KDE Connect, un círculo aparte a la derecha con la batería del celular (verde si carga) y avisos de conectado y batería baja. Al tocarlo: señal, red, la música que suena en él, sus últimos SMS para responderlos y **Hacer sonar**. Suelta archivos sobre "Celular" para enviárselos. Sus llamadas salen en la isla con un botón para silenciarlas |
| **Notas rápidas** | Una página para apuntar algo sin abrir ninguna app. Tocar una nota la copia |
| **Historial del portapapeles** | Las últimas 10 copias (las imágenes, 30 min). Tocar una la vuelve a copiar. Apagado por defecto |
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
| ddcutil | 2.x (opcional: brillo de los monitores externos) |
| KDE Connect | opcional: el círculo del celular (`sudo apt install kdeconnect` y su app en el celular, en la misma red Wi-Fi) |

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
| **Super + Alt + I** | Abre y cierra la isla. Abierta así, **←** y **→** cambian de página y **Esc** la cierra |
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
- **Isla:** estilo (**Liquid Glass** o negro clásico), abrir con el puntero encima, cierre automático, ocultar el reloj de Ubuntu, widget de música, qué pasa al arrastrar la cápsula (asomarse o cambiar al instante), animar aunque las animaciones del sistema estén desactivadas.
- **Clima:** mostrarlo (no, al abrir la isla o también junto a la hora), la ciudad (buscador) y °C / °F.
- **Avisos:** volumen y brillo, cargador, "Copiado", "No molestar" y modo avión, capturas y grabaciones de pantalla, llamadas y videollamadas (y ocultar el indicador de grabación de GNOME), terminal, memorias USB, internet y VPN, impresora, Bloq Mayús, pantallas, "Va a llover", descanso de la vista, puntos de privacidad.

Los cambios se aplican al instante.

### Brillo de los monitores externos

La página Controles tiene una barra de brillo por pantalla: la del portátil (la maneja GNOME) y
cada monitor externo con **DDC/CI**, que es la vía por la que el PC habla con el menú del
monitor. Para los monitores hacen falta el programa `ddcutil` y permiso para usarlo. En
**Ajustes → Isla → Brillo de los monitores externos** la isla comprueba cada paso, dice qué
falta y da el comando para copiarlo. Los pasos son estos:

1. Instalar `ddcutil`:
   ```bash
   sudo apt install ddcutil
   ```
2. Activar el módulo `i2c-dev`, solo si la isla dice que falta (queda activado al reiniciar):
   ```bash
   sudo modprobe i2c-dev && echo i2c-dev | sudo tee /etc/modules-load.d/i2c-dev.conf
   ```
3. Dar permiso a tu usuario, solo si la isla dice que falta. Normalmente el paquete `ddcutil`
   ya lo da al usuario con la sesión abierta. Después, cierra sesión y vuelve a entrar:
   ```bash
   sudo groupadd -f i2c && sudo usermod -aG i2c $USER
   ```
4. Encender **DDC/CI** en el menú del monitor, con sus botones. Suele estar en Sistema o
   Configuración y casi siempre viene encendido.

Algunos monitores no tienen DDC/CI, y algunos adaptadores y bases USB-C no lo dejan pasar:
esos no tienen barra. El brillo de los monitores solo se lee al abrir la página Controles,
porque los monitores no avisan cuando cambia. Se puede apagar en el mismo apartado.

---

## Privacidad

- No se envía nada fuera del equipo, salvo el clima si lo activas: entonces se pide a [Open-Meteo](https://open-meteo.com) o, si no responde, a [MET Norway](https://api.met.no) (gratis, sin cuenta) con solo las coordenadas de la ciudad elegida, cada 30 minutos; y las letras de las canciones si las activas: al mirar la música se pide a [LRCLIB](https://lrclib.net) (gratis, sin cuenta) con el título, el artista, el álbum y la duración. Las letras solo se guardan en memoria. El resto de la información se obtiene por D-Bus y las APIs de GNOME.
- El registro de errores nunca guarda el texto de las notificaciones, solo datos técnicos (aplicación, tipo de imagen).
- Las respuestas desde la isla van solo a tu navegador, dentro de tu PC; él las envía en tu WhatsApp Web como si las escribieras tú. Ni el texto ni el nombre del chat se guardan en el registro.
- Los eventos del calendario solo se muestran en la isla; sus títulos nunca se escriben en el registro.
- Los eventos que creas se guardan solo en tu calendario de GNOME (en tu PC, o en tu cuenta si eliges un calendario en línea). La isla no los envía a ningún otro sitio.
- Del portapapeles solo se lee el **tipo** (texto, imagen, archivos) y la aplicación. El contenido solo se lee si enciendes **Historial del portapapeles**: se queda en memoria (nunca en disco ni en el registro), se borra al apagarlo y no se guarda lo que un gestor de contraseñas marca como privado.
- La **bandeja de archivos** solo guarda dónde está cada archivo, en memoria: no los copia, no los abre y nunca los borra. Con **Super + Alt + B**, una imagen o un texto copiados se guardan en `~/.cache/isla-dinamica/bandeja/` (lo copiado solo se lee al pulsar el atajo); ese archivo de la isla se borra cuando sale de la bandeja.
- **Memorias USB, internet, impresora y pantallas**: sus nombres, los de las redes y la VPN, los de los monitores y los de los documentos que imprimes nunca van al registro. De Bloq Mayús solo se mira si está activado, y el descanso de la vista solo sabe si usas el equipo: la isla nunca lee lo que escribes ni dónde haces clic.
- "Va a llover" usa la misma petición del clima (las mismas coordenadas): no se envía nada nuevo. El nombre del documento tampoco se muestra.
- **Descargas** solo mira los nombres de la carpeta Descargas: no habla con el navegador ni abre los archivos.
- **Celular**: la isla le pregunta a KDE Connect, dentro de tu PC, por el celular (batería, señal, música, SMS) y le pide lo que haces desde la isla (enviar, responder, silenciar). No sale nada a internet. Los SMS y los contactos solo se guardan en memoria, y ni ellos, ni el nombre del celular, ni los archivos enviados van al registro.
- Las **notas rápidas** se guardan en tu equipo (en los ajustes de la isla). Nunca salen de él ni van al registro.
- Las **cuentas regresivas** (día y título del evento) también se guardan solo en tu equipo y nunca van al registro.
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
| **Isla abierta** | Calendario (con eventos, recordatorios y cuenta regresiva), Clima, Música, Notificaciones, Controles, Sistema, Apps y Temporizador. Abierta con el atajo, ← → cambian de página |
| **Notificaciones** | WhatsApp, Telegram y los avisos de Windows, agrupados por chat; al tocarlos se abre la app, y al abrir la app salen de la isla |
| **Música** | Spotify, YouTube en Chrome/Edge/Brave, el Reproductor de Windows… con portada, barra de progreso y controles |
| **Avisos** | Volumen, cargador, "Copiado", temporizador, memorias USB (con Expulsar), sin internet y VPN, impresora, Bloq Mayús, pantalla conectada (Extender / Duplicar), "Va a llover", descanso de la vista y "Terminó" |
| **Sonido** | El volumen de cada app que suena, en Controles |
| **Widget de música** | La música en un recuadro que arrastras a donde quieras |
| **Celular** | Enviar archivos al celular con KDE Connect: soltándolos sobre "Celular" o desde la bandeja |
| **Portapapeles** | Historial de las últimas 10 copias, como en Ubuntu |
| **Bandeja de archivos** | Arrastra archivos a la isla y sácalos arrastrando, como en Ubuntu |
| **Descargas** | El avance en el círculo y, al terminar, el archivo a la bandeja |
| **Notas rápidas** | La página Notas, como en Ubuntu |
| **Ajustes** | Ventana propia (clic derecho en la isla o en su icono junto al reloj): clima, estilo, atajo de teclado, cierre automático y avisos |
| **Atajos de teclado** | **Win + Alt + I** abre y cierra la isla desde cualquier app; **Win + Alt + B** guarda lo copiado en la bandeja. Se cambian en Ajustes |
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
