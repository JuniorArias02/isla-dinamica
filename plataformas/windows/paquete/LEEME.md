# Cómo probar la Isla Dinámica en Windows

Guía para quien la prueba en un PC con **Windows 11** (también vale Windows 10).

## 1. Abrirla

1. Descomprime `IslaDinamica-0.5.0-Windows.zip` y guarda `Isla Dinamica.exe` en una carpeta fija (por ejemplo, Documentos). Si activas "Iniciar con Windows", arrancará desde ahí; si luego lo mueves, la isla corrige la ruta sola la próxima vez que la abras.
2. Ábrelo con doble clic.
3. Si sale el aviso azul **"Windows protegió su PC"**: pulsa **Más información** → **Ejecutar de todas formas**. Sale porque la app no está firmada (firmarla cuesta dinero); es normal en apps nuevas.
4. Arriba, en el centro de la pantalla, aparece una cápsula negra con la hora.

El icono de la isla está junto al reloj de Windows (puede estar dentro de la flechita **^**; arrástralo a la barra para tenerlo siempre a mano):

* **Clic** en el icono: oculta o muestra la isla. Si la dejas oculta, sigue oculta al volver a abrir el PC.
* **Clic derecho** en el icono: Ocultar/Mostrar la isla, **Ajustes**, **Iniciar con Windows** (casilla), registro de errores y **Salir**.
* También: clic derecho en la isla → **Ajustes**, **Ocultar la isla** o **Salir**.

## 2. Qué probar

Marca lo que funciona y anota lo que no:

| # | Prueba | Qué debería pasar |
| :-- | :--- | :--- |
| 1 | Abrir la app | Cápsula negra arriba en el centro con la hora |
| 2 | Hacer clic en ventanas **justo al lado** de la isla | Funcionan normal (la isla no estorba fuera de su forma) |
| 3 | Poner música en Spotify, YouTube (Chrome/Edge) o el Reproductor | La cápsula muestra la portada, el título y una onda de colores |
| 4 | Clic en la cápsula con música | Se abre la isla: portada, título, artista, barra de progreso y botones |
| 5 | Botones ⏮ ⏯ ⏭ | Cambian de canción y pausan de verdad |
| 6 | Clic en la barra de progreso | Salta a esa parte de la canción |
| 7 | Clic en la portada (isla abierta) | Trae al frente la ventana del reproductor |
| 8 | Rueda del ratón sobre la isla abierta | Cambia de página: Calendario · Clima (si lo activaste) · Música · Temporizador |
| 9 | Temporizador → "1 min" | La cápsula muestra la cuenta atrás en naranja; al terminar, aviso y pitidos |
| 10 | Subir/bajar el volumen | La isla muestra una barra con el porcentaje |
| 11 | Copiar un texto (Ctrl+C) | Aviso "Copiado · Texto · (app)" |
| 12 | Desenchufar/enchufar el cargador (portátil) | Aviso con el porcentaje |
| 13 | Ver un vídeo a pantalla completa (o un juego) | La isla se esconde y vuelve al salir |
| 14 | Clic derecho en la isla → "Cambiar a vidrio" | La isla se vuelve translúcida |
| 15 | Clic fuera de la isla abierta, o Esc | Se cierra |
| 16 | Con música, pulsar ⏭ (siguiente) | Mientras carga la canción nueva se ven barras grises que laten (esqueleto); la música no desaparece |
| 17 | Clic en el icono de la isla junto al reloj | La isla se oculta; otro clic la vuelve a mostrar |
| 18 | Ocultarla, cerrar la app y abrirla otra vez | Sigue oculta hasta que la muestres desde el icono |
| 19 | Clic derecho en el icono → marcar **Iniciar con Windows** y reiniciar el PC | La isla aparece sola al entrar. También sale en Administrador de tareas → Aplicaciones de arranque |
| 20 | Desmarcar **Iniciar con Windows** y reiniciar | Ya no arranca sola |
| 21 | Que te escriban por **WhatsApp** (app de escritorio o WhatsApp Web en Chrome/Edge) | La isla muestra el aviso con el nombre, "WhatsApp · ahora" y el mensaje (con la foto si Windows la trae) |
| 22 | Que te manden **varios mensajes seguidos** del mismo chat | Un solo aviso con "3 mensajes nuevos" y los últimos mensajes, uno por línea |
| 23 | Un mensaje de **Telegram** | Aviso con "Telegram · ahora" |
| 24 | Cualquier aviso de Windows (correo, Seguridad de Windows...) | Aparece en la isla |
| 25 | Tocar el aviso en la isla | Se abre la app (o la web) del mensaje |
| 26 | Abrir la isla y pasar a la página **Notificaciones** | La lista de chats; la ✕ quita uno y "Borrar" todos |
| 27 | Clic derecho en la isla → **Ocultar el texto de los mensajes** | Los avisos dicen "Nuevo mensaje" en vez del texto |
| 28 | Clic derecho en la isla → **Ajustes (clima y más)…** | Se abre una ventana de Ajustes como la de Windows (clara u oscura según tu Windows) |
| 29 | En Ajustes → Ciudad: escribir tu ciudad y elegirla de la lista | El clima se activa solo; al abrir la isla aparece la página **Clima** con la temperatura, máx/mín y las próximas horas |
| 30 | Ajustes → Mostrar el clima → **También junto a la hora** | En reposo, la cápsula muestra el icono y la temperatura al lado de la hora |
| 31 | Cambiar °C ↔ °F, y luego poner "No" | La isla cambia al momento, sin reiniciarla; con "No" la página Clima desaparece |
| 32 | Quitar el wifi y abrir la página Clima | Sigue mostrando el último clima con "Sin conexión"; al volver internet se actualiza solo |
| 33 | Abrir la isla en el **Calendario** y tocar un día (o el **+** rojo junto al mes) | Se abre la ventana **Nuevo evento** con ese día puesto |
| 34 | Escribir un título, elegir una hora **2 o 3 minutos más tarde** y Aviso **"Al empezar"** → Guardar | La ventana se cierra; en la isla, el evento aparece en la lista de la derecha y el día lleva un punto |
| 35 | Esperar a esa hora | La isla muestra el aviso con el título y "Empieza ahora", con pitidos; **Listo** lo quita |
| 36 | Abrir otra vez Nuevo evento → abajo, **Próximos eventos** → **Borrar** | El evento desaparece de la lista y de la isla al momento |
| 37 | Crear un evento **Todo el día** para mañana | Las opciones de aviso cambian a "Ese día, 9:00" y "El día antes, 9:00"; en la isla sale bajo **MAÑANA** como "Todo el día" |
| 38 | Que te escriban por WhatsApp, **sin abrirlo**, y luego abrir WhatsApp (la app o la pestaña de WhatsApp Web) | Al abrir WhatsApp, el mensaje desaparece de la página **Notificaciones** de la isla |
| 39 | Ajustes → **Quitar las notificaciones después de** → "30 min" | Los avisos de hace más de 30 minutos salen de la lista |
| 40 | Que te escriban dos veces por WhatsApp | El primer mensaje sale en la isla **y** en Windows; el segundo, **solo en la isla** |
| 41 | Icono de la isla junto al reloj → **Salir**, y que te escriban otra vez | Vuelve a salir el aviso normal de Windows |
| 42 | Un mensaje de WhatsApp con foto de perfil | En la isla sale la **foto** del contacto, no un icono |
| 43 | Clic derecho en la isla → Ajustes → Estilo **Vidrio** | La isla se ve como un vidrio (no oscuro). Al pasar el puntero, el borde brilla cerca de él |
| 44 | Vidrio + música sonando | Solo la cápsula con la canción y la página **Música** toman el color de la portada; los avisos y las otras páginas no |
| 45 | Poner música en YouTube (Chrome, Edge o Brave) | Sale la **portada** (la miniatura del video), no el logo del navegador. Si la web no tiene portada, sale la nota musical |
| 46 | Cargar el complemento (ver "Responder WhatsApp" abajo) y que te escriban por WhatsApp | En el aviso de la isla sale el botón **↩** a la derecha (y también en la página Notificaciones) |
| 47 | Pulsar **↩**, escribir "hola" y **Enviar** (o Enter) | Se abre la ventana **Responder** con los últimos mensajes; al enviar, se cierra, el mensaje sale en WhatsApp Web **sin abrir la pestaña** y el chat sale de las notificaciones de la isla |
| 48 | Cerrar la pestaña de WhatsApp Web y probar a responder | La ventana Responder dice que abras WhatsApp Web; el texto sigue ahí |

### Responder WhatsApp (experimental)

Para contestar desde la isla sin abrir WhatsApp. Viene **apagado**: primero, Ajustes → **Responder desde la isla** → encendido. Luego, **una sola vez**:

1. Clic derecho en la isla → **Ajustes** → abajo, **Responder WhatsApp** → **Abrir la carpeta del complemento** (es la carpeta `Complemento WhatsApp` que venía en el .zip, junto al .exe: no la borres ni la muevas).
2. En el navegador donde usas WhatsApp Web (Chrome, Brave o Edge), escribe en la barra `chrome://extensions` (en Brave `brave://extensions`, en Edge `edge://extensions`).
3. Enciende **Modo de desarrollador** (arriba a la derecha; en Edge, a la izquierda).
4. Pulsa **Cargar descomprimida** y elige la carpeta `Complemento WhatsApp`. Aparece "Isla Dinámica para WhatsApp Web".
5. Cierra el navegador del todo y vuelve a abrirlo, y abre **web.whatsapp.com** (puede quedarse en segundo plano).

Si el botón ↩ no aparece, envía el registro de errores: busca las líneas que empiezan por **"Respuestas:"** y **"Puente del navegador:"**. Si sale un error al enviar, copia el texto exacto de la ventana Responder.

## 3. Si algo falla

1. Clic derecho en la isla → **Abrir el registro de errores** (o desde el icono junto al reloj).
2. Se abre un Bloc de notas: **copia todo y envíalo** junto con:
   - Qué prueba falló (el número de la tabla).
   - Una captura de pantalla (tecla **Windows + Shift + S**).
   - Si es Windows 10 u 11 (Configuración → Sistema → Información).

El archivo está en `%LOCALAPPDATA%\isla-dinamica\registro.log` (pega esa ruta en la barra del Explorador). No contiene nada privado: ni lo que copias ni el texto de tus notificaciones.

**Muy importante para las notificaciones:** al abrir la isla, Windows puede preguntar si permites que lea las notificaciones: di que **Sí**. Después, abre el registro de errores (clic derecho en la isla → Abrir el registro de errores) y busca la línea que empieza por **"Notificaciones:"**: dice qué método funcionó en tu PC (1 o 2). Envía esa línea aunque todo vaya bien.

Avisos dobles: con **Ajustes → "Avisos solo en la isla"** (encendido por defecto), la primera vez que llega un aviso de una app sale también el de Windows; desde el siguiente, solo el de la isla. Al salir de la isla (icono junto al reloj → Salir), Windows vuelve a mostrar sus avisos como antes. Si apagas el ajuste, también.

## 4. Lo que todavía NO hace (es normal)

* Llamadas (contestar desde la isla) · Batería de AirPods y auriculares Bluetooth.
* Los eventos son solo de la isla: no se ven los de Outlook o Google, ni se envían allí (Windows no deja que una app normal use su calendario). Se guardan solo en este PC.
* El aviso de un evento llega si la isla está abierta (arranca con Windows). Si el PC estaba apagado o suspendido a esa hora, solo se muestra si pasaron menos de 15 minutos.
* El recuadro de volumen de Windows sigue saliendo además de la isla.
* El vidrio no desenfoca lo que hay detrás (Windows no lo permite con esta forma): es un vidrio claro escarchado.
