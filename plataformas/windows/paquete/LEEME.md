# Cómo probar la Isla Dinámica en Windows

Guía para quien la prueba en un PC con **Windows 11** (también vale Windows 10).

## 1. Abrirla

1. Descomprime `IslaDinamica-0.6.12-Windows.zip` y guarda `Isla Dinamica.exe` en una carpeta fija (por ejemplo, Documentos). Si activas "Iniciar con Windows", arrancará desde ahí; si luego lo mueves, la isla corrige la ruta sola la próxima vez que la abras.
2. Ábrelo con doble clic.
3. Si sale el aviso azul **"Windows protegió su PC"**: pulsa **Más información** → **Ejecutar de todas formas**. Sale porque la app no está firmada (firmarla cuesta dinero); es normal en apps nuevas.
4. Arriba, en el centro de la pantalla, aparece una cápsula negra con la hora.

El icono de la isla está junto al reloj de Windows (puede estar dentro de la flechita **^**; arrástralo a la barra para tenerlo siempre a mano):

* **Clic** en el icono: oculta o muestra la isla. Si la dejas oculta, sigue oculta al volver a abrir el PC.
* **Clic derecho** en el icono: Ocultar/Mostrar la isla, **Ajustes**, **Iniciar con Windows** (casilla), **Registro de errores** y **Salir**.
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
| 8 | Rueda del ratón sobre la isla abierta | Cambia de página: Calendario · Clima (si lo activaste) · Música · Notificaciones · Dispositivos (con audífonos) · **Controles** · Sistema · **Apps** · Temporizador |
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
| 27 | Ajustes → apagar **Mostrar el texto de los mensajes** | Los avisos dicen "Nuevo mensaje" en vez del texto |
| 28 | Clic derecho en la isla | Solo tres opciones: **Ajustes**, **Ocultar la isla** y **Salir**. Ajustes abre una ventana como la de Windows (clara u oscura según tu Windows) |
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
| 49 | Abrir la isla y pasar a la página **Controles** (el centro de control) | Wi-Fi y Bluetooth (con el nombre de la red), volumen, brillo, batería y los botones bloquear, suspender, apagar y Configuración |
| 50 | Controles → tocar **Wi-Fi** y luego **Bluetooth** | Se apagan y se encienden de verdad |
| 51 | Controles → **mantener pulsado** Wi-Fi | Sale la lista de redes cercanas; tocar una guardada la conecta, una nueva abre Windows para la contraseña. Si dice que falta permiso, enciende Configuración → Privacidad → **Ubicación** |
| 52 | Controles → mover **volumen** y **brillo** | Cambian al momento. Hay una barra de brillo por pantalla: la del portátil y cada monitor externo con **DDC/CI** (con varias, el nombre va dentro de la barra). Si un monitor no sale, busca "DDC/CI" en el menú del monitor y enciéndelo |
| 53 | Controles → **Apagar** | Sale el cuadro de Windows para apagar o reiniciar (puedes cancelar) |
| 54 | Página **Sistema** | Procesador, memoria, temperatura, disco, subida y bajada, que cambian cada 2 segundos |
| 55 | Temporizador → pestaña **Enfoque** → empezar | Cuenta 25 minutos con "ENFOQUE · RONDA 1" y la hora de fin |
| 56 | Ajustes → **Letras de las canciones** encendido y poner una canción conocida en Spotify | En la página Música, sobre la barra, sale la línea que suena y cambia con la canción. Si la canción no tiene letra, dice "Sin letra para esta canción" |
| 57 | Conectar unos **AirPods** (ya emparejados) y tenerlos cerca del PC con el estuche abierto | Aviso con el modelo ("AirPods 3", "AirPods Pro 2"…) y la batería de cada auricular y del estuche. Otros audífonos: aviso con su nombre |
| 58 | Con audífonos conectados, tocar el circulito de la cápsula | Se abre la página **Dispositivos** |
| 59 | Con un monitor externo, cambiar su brillo con los botones del propio monitor y volver a abrir Controles | La barra muestra el brillo nuevo |
| 60 | Desde cualquier app, pulsar **Win + Alt + I**; otra vez | La isla se abre; la segunda vez se cierra. Con la isla oculta desde el icono, aparece y se abre |
| 61 | Ajustes → **Atajo de teclado** → pulsar el botón y luego **Ctrl + Alt + K** | El botón dice "Ctrl + Alt + K" y ahora ese atajo abre la isla (Win + Alt + I ya no) |
| 62 | Ajustes → **Cierre automático** → **10 s**; abrir la isla y sacar el puntero | Se cierra a los 10 segundos (con **1 s**, casi al momento) |
| 63 | Con los AirPods puestos, quitarte uno y dejarlo fuera del estuche hasta que se apague (o uno sin batería) | En la página **Dispositivos** ese anillo queda en gris con su última carga; el otro sigue en color. Al volver, se llena otra vez |
| 64 | Página **Sistema** en un PC de torre | Con tarjeta gráfica dedicada sale **TEMP. GRÁFICA** (la misma cifra que el Administrador de tareas). En un portátil sale **TEMPERATURA**. Si no sale ninguna, envía la línea del registro que empieza por **"Sistema:"** |
| 65 | Instalar **LibreHardwareMonitor** (gratis: github.com/LibreHardwareMonitor/LibreHardwareMonitor → Releases), abrirlo y dejarlo abierto; mirar la página **Sistema** | En menos de un minuto sale **TEMPERATURA** con la del procesador, igual a "CPU Package" en LibreHardwareMonitor |
| 66 | Ajustes → Isla → **Historial del portapapeles** encendido; copiar tres textos y una imagen (por ejemplo, Win + Mayús + S); abrir la isla | Página **Portapapeles** con lo copiado, lo último arriba; la imagen con su miniatura y "Imagen · 30 min" |
| 67 | En esa página, tocar un texto viejo y pegar con **Ctrl + V** en el Bloc de notas; lo mismo con la imagen en Paint | Se pega lo que tocaste; la isla se cierra y esa copia sube arriba sin repetirse |
| 68 | Copiar 11 cosas distintas; luego tocar la ✕ de una y **Borrar** | Solo quedan las 10 últimas; la ✕ quita una y Borrar, todas (la página desaparece) |
| 69 | Apagar **Historial del portapapeles** y volver a encenderlo | El historial queda vacío |
| 70 | Arrastrar un archivo desde el Explorador hasta la isla (sin soltar) | La isla crece y dice **"Suéltalo aquí"**; al alejarlo, vuelve a su tamaño |
| 71 | Soltar sobre la isla una foto y un PDF a la vez | Dice **"En la bandeja"** con la miniatura de la foto; al abrir la isla sale la página **Bandeja** con "foto.jpg y 1 más · 2 archivos" |
| 72 | En la página **Bandeja**, tocar la fila y pegar con **Ctrl + V** en el Escritorio; luego en WhatsApp Web | Se pegan copias de los archivos (los originales siguen donde estaban) |
| 73 | Tocar el botón de carpeta de una fila; luego la ✕ y **Borrar** | Se abre su carpeta con el archivo marcado; la ✕ quita la fila y Borrar, todas |
| 74 | Ajustes → Isla → apagar **Bandeja de archivos** y arrastrar algo a la isla | La isla no crece y la bandeja queda vacía |
| 75 | En la página **Bandeja**, arrastrar una fila hasta el Escritorio; luego hasta un chat de WhatsApp Web | Se copian ahí (el original sigue en su sitio) y la isla se cierra |
| 76 | Descargar un archivo grande con Edge o Chrome | Mientras baja, el círculo junto a la isla muestra una flecha azul con un trozo de aro que gira |
| 77 | Esperar a que termine | Sale **"Descarga lista"** con su nombre; el archivo está en la página **Bandeja** |
| 78 | Empezar otra descarga y cancelarla | La flecha se va del círculo y no sale ningún aviso |
| 79 | Abrir la isla en la página **Notas**, tocar el campo, escribir "Comprar pan" y pulsar Enter | La nota sale en la lista y el campo queda vacío; la isla no se cierra mientras escribes |
| 80 | Tocar la nota y pegar con **Ctrl + V** en el Bloc de notas; luego borrarla con la ✕ | Se pega el texto; la nota desaparece |
| 81 | Cerrar la isla y volver a abrir Notas (o reiniciar la isla) | Las notas siguen ahí |
| 82 | Mientras baja un archivo grande, tocar el círculo de la descarga | Se abre la página **Bandeja** con la descarga arriba: su nombre, lo que lleva y la velocidad, que cambian cada segundo |
| 83 | Conectar una **memoria USB** | Aviso con su nombre, tamaño y lo libre, con **Expulsar**. Tocar el aviso la abre en el Explorador |
| 84 | Pulsar **Expulsar** (sin nada abierto de la memoria) | "Ya puedes sacarla". Con un archivo de la memoria abierto: "Está en uso" |
| 85 | Desconectar el cable de red o el Wi-Fi del router (no apagar el Wi-Fi del PC) y esperar 10 segundos; luego volver a conectar | "Sin internet"; al volver, "Conectado". Si apagas el Wi-Fi tú, no avisa |
| 86 | Conectar y desconectar una **VPN** | "VPN conectada" y "VPN desconectada" |
| 87 | Imprimir algo (una hoja de prueba sirve) | "Imprimiendo…" y al terminar "Listo · Impreso en (impresora)" |
| 88 | Pulsar **Bloq Mayús** dos veces | "Mayúsculas · Activadas" y luego "Desactivadas" |
| 89 | Conectar un monitor o un proyector | Aviso con su nombre y **Extender** / **Duplicar** (el modo de ahora, marcado); tocar uno lo cambia, como Win + P |
| 90 | Con el clima encendido, un día que vaya a llover | "Va a llover · En unos 30 min" (una vez cada 2 horas como mucho) |
| 91 | Ajustes → Avisos → **Descanso de la vista** encendido y usar el PC 20 minutos | "Descansa la vista · Mira algo lejos 20 segundos" |
| 92 | Abrir la isla y pasar a la página **Apps** | Las apps que más usas, con su icono; tocar una la abre y la isla se cierra |
| 93 | Con la isla abierta por **Win + Alt + I**, pulsar **←** y **→**; luego **Esc** | Cambian de página; Esc la cierra |
| 94 | Copiar un texto, pulsar **Win + Alt + B** y abrir la página **Bandeja** | Sale un archivo .txt con las primeras palabras del texto. Lo mismo con una imagen copiada o con archivos copiados en el Explorador |
| 95 | Controles → la flechita **›** junto al volumen, con Spotify y YouTube sonando | Lista **Sonido** con una barra por app; moverla cambia solo esa app y tocar el altavoz la silencia. "Mezclador de Windows" abre el de Windows |
| 96 | Ajustes → Música → **Widget de música** encendido, con música | Sale un recuadro con la portada, la canción y pausar; se arrastra a cualquier sitio y ahí se queda (también al reiniciar la isla). Tiene el mismo estilo que la isla (negro, vidrio, Sólido con su color, Agua) y cambia al cambiarlo en Ajustes. Tocarlo lo abre como la página **Música**: barra, botones y, con **Letras de las canciones** encendido, la letra. A los 4 s sin el puntero vuelve a ser pequeño. Se esconde con un vídeo a pantalla completa |
| 97 | Crear un evento con **Contar días → En la isla** | En el Calendario de la isla sale "Faltan N días" con su título; la × lo quita |
| 98 | Instalar **KDE Connect** (kdeconnect.org) en el PC y en el celular, vincularlos, y abrir la página **Bandeja** con algún archivo | Cada fila tiene un botón de celular; al tocarlo, "Enviado al celular" y el archivo llega al celular |
| 99 | Terminar un comando largo en una terminal que avise al terminar | "Terminó" con el nombre de la pestaña (la Terminal de Windows normalmente no avisa: si no sale, es normal) |
| 100 | Arrastrar una foto sobre la isla, moverla un poco y soltarla | Mientras la tienes encima, la foto se ve sobre la isla, sigue al puntero y se acerca al círculo. Al soltarla, vuela hasta "En la bandeja" y su miniatura rebota al llegar |
| 101 | Con KDE Connect y el celular vinculado, arrastrar un archivo sobre la isla y pasar a la derecha | Salen dos círculos, **Bandeja** y **Celular**; se ilumina el que tienes debajo. Soltado en Celular: "Enviado al celular" y el archivo llega |

### Responder WhatsApp (experimental)

Para contestar desde la isla sin abrir WhatsApp. Viene **apagado**: primero, Ajustes → **Responder desde la isla** → encendido. Luego, **una sola vez**:

1. Clic derecho en la isla → **Ajustes** → abajo, **Responder WhatsApp** → **Abrir la carpeta del complemento** (es la carpeta `Complemento WhatsApp` que venía en el .zip, junto al .exe: no la borres ni la muevas).
2. En el navegador donde usas WhatsApp Web (Chrome, Brave o Edge), escribe en la barra `chrome://extensions` (en Brave `brave://extensions`, en Edge `edge://extensions`).
3. Enciende **Modo de desarrollador** (arriba a la derecha; en Edge, a la izquierda).
4. Pulsa **Cargar descomprimida** y elige la carpeta `Complemento WhatsApp`. Aparece "Isla Dinámica para WhatsApp Web".
5. Cierra el navegador del todo y vuelve a abrirlo, y abre **web.whatsapp.com** (puede quedarse en segundo plano).

Si al arrastrar un archivo la isla no crece ("Suéltalo aquí"), envía las líneas del registro de errores que empiezan por **"Bandeja:"** (dicen en qué paso se quedó; no llevan nombres de archivos).

Si el botón ↩ no aparece, envía el registro de errores: busca las líneas que empiezan por **"Respuestas:"** y **"Puente del navegador:"**. Si sale un error al enviar, copia el texto exacto de la ventana Responder.

## 3. Si algo falla

1. Clic derecho en el icono de la isla junto al reloj → **Registro de errores**.
2. Se abre un Bloc de notas: **copia todo y envíalo** junto con:
   - Qué prueba falló (el número de la tabla).
   - Una captura de pantalla (tecla **Windows + Shift + S**).
   - Si es Windows 10 u 11 (Configuración → Sistema → Información).

El archivo está en `%LOCALAPPDATA%\isla-dinamica\registro.log` (pega esa ruta en la barra del Explorador). No contiene nada privado: ni lo que copias ni el texto de tus notificaciones.

**Muy importante para las notificaciones:** al abrir la isla, Windows puede preguntar si permites que lea las notificaciones: di que **Sí**. Después, abre el registro de errores (clic derecho en la isla → Abrir el registro de errores) y busca la línea que empieza por **"Notificaciones:"**: dice qué método funcionó en tu PC (1 o 2). Envía esa línea aunque todo vaya bien.

Avisos dobles: con **Ajustes → "Avisos solo en la isla"** (encendido por defecto), la primera vez que llega un aviso de una app sale también el de Windows; desde el siguiente, solo el de la isla. Al salir de la isla (icono junto al reloj → Salir), Windows vuelve a mostrar sus avisos como antes. Si apagas el ajuste, también.

## 4. Lo que todavía NO hace (es normal)

* Llamadas (contestar desde la isla).
* El celular de KDE Connect solo sirve para enviarle archivos: en Windows, KDE Connect no da la batería ni deja leer sus SMS, su música o sus llamadas desde otra app. Los avisos del celular sí llegan a la isla si usas **Enlace Móvil** de Windows (son avisos de Windows).
* "Terminó" solo sale con terminales que avisan al terminar un comando; la Terminal de Windows no lo hace sola.
* Modo avión, "No molestar" y el modo de ruido de los AirPods: Windows no deja que otra app los cambie.
* Tocar unos audífonos en la lista de Bluetooth abre los ajustes de Windows (Windows no deja conectarlos desde otra app).
* La temperatura del procesador en un PC de torre sin LibreHardwareMonitor abierto: Windows solo la da a programas de administrador con su propio controlador. Sin él, se muestra la de la tarjeta gráfica dedicada, si hay.
* La batería de audífonos que no son AirPods ni Beats.
* Los eventos son solo de la isla: no se ven los de Outlook o Google, ni se envían allí (Windows no deja que una app normal use su calendario). Se guardan solo en este PC.
* El aviso de un evento llega si la isla está abierta (arranca con Windows). Si el PC estaba apagado o suspendido a esa hora, solo se muestra si pasaron menos de 15 minutos.
* El recuadro de volumen de Windows sigue saliendo además de la isla.
* El vidrio no desenfoca lo que hay detrás (Windows no lo permite con esta forma): es un vidrio claro escarchado.
