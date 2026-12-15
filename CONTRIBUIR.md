# Cómo contribuir

Guía para quien quiera trabajar en el código: cómo está organizado, las reglas, cómo probar y
cómo publicar. Es el único documento técnico del proyecto. Si una regla no encaja con tu caso,
abre un issue y se cambia aquí; no se escribe otra regla en otro sitio.

## Empezar

Necesitas Node.js con npm y `gjs` (viene con GNOME). Para la parte de Windows, ver
[Compilar para Windows](#compilar-para-windows).

```bash
git clone https://github.com/JuniorArias02/isla-dinamica.git
cd isla-dinamica
npm install          # instala ESLint
npm run probar       # tiene que terminar con "✔ Todo correcto"
```

## Organización

```text
nucleo/               Lo común a las dos plataformas. JavaScript estándar, sin nada del sistema
├── contratos.js      Lo que el núcleo pide a cada plataforma (solo JSDoc)
├── constantes.js     Estados, prioridades, tiempos y medidas comunes
├── ajustes.js        Ajustes comunes: claves, valores y valores por defecto
├── registro.js       registrarInfo/Aviso/Error, protegido(), intentar()
├── estado/           ControladorIsla: qué se ve, en qué orden y con qué prioridad
├── dominio/          Clima, eventos, temporizador, conversaciones, respuestas, reconocedores
└── presentacion/     Cálculos sin dibujo: formato, tinte, resortes, color de la portada
recursos/iconos/      Iconos SVG compartidos (clima/ en color)
plataformas/gnome/    La extensión de GNOME Shell (GJS + St/Clutter)
plataformas/windows/  La app de Windows: nativo/ (Rust + Tauri) e interfaz/ (HTML + JS)
plataformas/navegador/ Complemento para Brave/Chrome: responder WhatsApp Web desde la isla
herramientas/         sincronizar.mjs, probar.sh, instalar-gnome.sh, empaquetarWindows.mjs
pruebas/nucleo/       Pruebas del núcleo, que corren con Node y con GJS
```

Cómo viajan los datos:

```text
sistema ──▶ servicio ──datos──▶ ControladorIsla (núcleo) ──vista──▶ ui/
                ▲                                                    │
                └──────────── acciones (creadas en la raíz) ◀────────┘
```

- La raíz de cada plataforma (`plataformas/gnome/extension.js`,
  `plataformas/windows/interfaz/principal.js`) crea todas las piezas y las conecta. Es la única
  que conoce a todas.
- Los servicios hablan con el sistema (D-Bus, MPRIS, BlueZ en GNOME; WinRT y Win32 en Windows)
  y entregan los datos con la misma forma en las dos plataformas.
- El controlador arma la `vista`, un objeto plano con todo lo que hay que dibujar.
- La interfaz (`ui/`) dibuja solo a partir de la vista. GNOME dibuja con St/Clutter y Windows
  con HTML, así que esa parte no se comparte.

Responder un chat desde la isla (experimental):

```text
GNOME:   DialogoRespuesta ──▶ ServicioRespuestas ──D-Bus──▶ puente (gjs) ──native messaging──▶ complemento
Windows: ventana Responder ──▶ servicios/respuestas.rs ──TCP local──▶ puente (el mismo .exe) ──▶ complemento
                                                                                         (plataformas/navegador/)
                                                                                         escribe y envía en WhatsApp Web
```

- WhatsApp no tiene una API para cuentas personales, y las no oficiales pueden hacer que
  bloqueen la cuenta. El complemento hace lo mismo que la persona en su pestaña de WhatsApp Web.
- `nucleo/dominio/respuestas.js` tiene el formato de los mensajes con el navegador (largo de
  4 bytes + JSON) y qué notificaciones se pueden responder.
- Ajustes → "Responder WhatsApp desde la isla" escribe el archivo `NativeMessagingHosts` de cada
  navegador (GNOME: `modulos/puente/instalador.js`; Windows: el manifiesto en
  `%LOCALAPPDATA%\isla-dinamica` y su ruta en el registro de cada navegador, en cada arranque).
- En Windows el puente es el mismo .exe: si lo arranca el navegador (argumento
  `chrome-extension://…`), `main.rs` no crea ventanas y solo pasa mensajes. La isla escucha en
  127.0.0.1 y apunta puerto y clave en `respuestas.json`; si el puente llega antes que la isla,
  espera la señal `Local\IslaDinamica-Respuestas` (sin sondeos). La isla no toma el teclado, así
  que se escribe en una ventana aparte (`respuesta.html`), como "Nuevo evento". El id del complemento es fijo (la `key` de su
  `manifest.json`); si cambia, cambia también `RESPUESTAS.ID_COMPLEMENTO`.
- `whatsapp.js` depende de cómo está hecha la página de WhatsApp Web. Si deja de encontrar el
  chat, la caja o el botón, se detiene sin enviar y la isla muestra el motivo.

### Contratos

Lo que el núcleo necesita del sistema le llega por el constructor, desde la raíz:

| Contrato | Para qué | GNOME | Windows |
| :--- | :--- | :--- | :--- |
| `Programador` | Temporizadores de una vez y reloj monotónico | `modulos/plataforma.js` | `interfaz/servicios/plataforma.js` |
| `DestinoRegistro` | Adónde va cada mensaje del registro | `modulos/registro.js` | `crearDestinoRegistro()` |
| `SonarAlarma` | Sonido del temporizador | Tema de sonidos | Pitidos con Web Audio |
| `Interfaz` | `mostrarVista(vista)` | `IslaUI` | `IslaUI` |

Ejemplo: `new ControladorIsla(interfaz, {programador})`.

### Copias del núcleo

La extensión de GNOME tiene que llevar todo su código dentro de su carpeta, y Tauri solo sirve
`interfaz/`. Por eso `npm run sincronizar` copia:

```text
nucleo/          → plataformas/gnome/nucleo/          y plataformas/windows/interfaz/nucleo/
recursos/iconos/ → plataformas/gnome/recursos/iconos/ y plataformas/windows/interfaz/iconos/
```

Las copias son de solo lectura y no van a git. Edita siempre el original. `npm run probar`
sincroniza y comprueba que estén al día.

## Reglas

ESLint (`eslint.config.js`) comprueba solo las que se pueden comprobar. Las demás se revisan a
mano en cada cambio.

### Núcleo

1. `nucleo/` no importa `gi://`, `resource://`, `node:`, el DOM ni nada de `plataformas/`.
2. Nada de `if (esWindows)`, `if (esGnome)` ni comprobar la versión de GNOME fuera de la capa
   de compatibilidad de cada plataforma.
3. Si el núcleo necesita algo del sistema, se añade un contrato pequeño en
   `nucleo/contratos.js` y cada plataforma lo cumple. Nada de un adaptador gigante.
4. Lo que una plataforma no tiene, no se conecta. Windows no tiene llamadas, modo avión, "No
   molestar" ni modo de ruido de los AirPods (no deja a otras apps): no crea esos servicios y el
   controlador simplemente no recibe esos datos. Los AirPods en Windows se leen del anuncio BLE
   (`nativo/src/servicios/audifonos.rs` + `leerAnuncioProximidad` del núcleo): modelo y batería
   de cada pieza, sin abrir su canal. La temperatura del procesador de una torre solo sale si
   LibreHardwareMonitor está abierto (su espacio de WMI); la isla no instala controladores.
   El celular en Windows es reducido: KDE Connect no se deja leer desde otra app ni da la
   batería, así que solo se usa su programa `kdeconnect-cli` para ver qué celular está al
   alcance (al abrir la bandeja o al arrastrar archivos sobre la isla) y enviarle archivos. "Terminó" solo sale con las terminales que
   mandan su aviso "Comando completado".
5. Va al núcleo lo que usan las dos plataformas: estado, lógica pura y cálculos sin dibujo. Lo
   que dibuja o habla con el sistema se queda en su plataforma.
6. Cada archivo existe una sola vez. Nada de copiar código a mano entre plataformas.

### Capas

| Módulo | Puede importar | No puede importar |
| :--- | :--- | :--- |
| `nucleo/**` | solo `nucleo/**` | nada del sistema ni de `plataformas/` |
| Raíz (`extension.js`, `principal.js`, `ventana*.js`) | todo | |
| `servicios/**` | núcleo, constantes, ajustes, registro, `compat/`, APIs del sistema | `ui/**`, el controlador |
| `ui/**` | núcleo, constantes, ajustes, registro, `compat/`, otros `ui/**` | `servicios/**`, el controlador |

- La raíz no tiene lógica propia: la lógica va al núcleo o a un servicio.
- La vista es la única fuente de verdad. `mostrarVista()` se llama muchas veces y no debe
  repetir animaciones si el dato no cambió.
- Quien crea un actor o un elemento lo destruye. Nunca se destruye contenido ajeno.
- GNOME: las partes internas de GNOME (`_clockDisplay`, `_showNotification`…) solo se usan en
  `modulos/compat/internosGnome.js`. Las diferencias entre versiones de GNOME también van ahí,
  comprobando si algo existe y no el número de versión.
- Windows: solo `interfaz/servicios/puente.js` toca Tauri.

### Dónde va cada cosa

| Necesitas | Dónde |
| :--- | :--- |
| Lógica que no depende del sistema | `nucleo/` y su prueba en `pruebas/nucleo/` |
| Algo del sistema que necesita el núcleo | Contrato en `nucleo/contratos.js` y su versión en cada plataforma |
| Escuchar algo nuevo del sistema | GNOME: `modulos/servicios/nuevo.js`. Windows: `nativo/src/servicios/nuevo.rs` (emite un evento) y `interfaz/servicios/nuevo.js`. Se conecta en la raíz |
| Un comando que pide la interfaz de Windows | `nativo/src/comandos.rs`, registrarlo en `main.rs` y llamarlo con `invocar()` desde un servicio |
| Una ventana nueva en Windows | Su etiqueta en `nativo/capabilities/default.json` |
| Un tipo de alerta nuevo | `TIPOS_ALERTA` y `PRIORIDADES` en `nucleo/constantes.js`, y su vista en `ui/vistas/` |
| Una página nueva de la isla | `ui/vistas/paginaX.js` y registrarla en `VistaExpandida` |
| Una pieza visual reutilizable | `ui/componentes/`, sin lógica de negocio |
| Un gesto | `ui/interaccion.js` |
| Un campo de texto en GNOME | `componentes/campoTexto.js`, no `St.Entry` (muchos temas le fuerzan borde y foco con `!important`) |
| Un tiempo, tamaño o umbral | `nucleo/constantes.js` si lo usan las dos plataformas; si no, el `constantes.js` de la plataforma. Nunca un número suelto |
| Un color, radio o espaciado | El CSS de la plataforma. Nada de estilos en JS salvo valores calculados (portada, tamaños medidos) |
| Un icono | `recursos/iconos/nombre-symbolic.svg` y su entrada en `ICONOS` de `ui/iconos.js` (en Windows también su clase en `interfaz/estilos/base.css`) |
| Un ajuste nuevo | Si lo tienen las dos: `AJUSTES_COMUNES` y `POR_DEFECTO_COMUNES` en `nucleo/ajustes.js`. GNOME: `<key>` en el esquema y su fila en `prefs.js`. Windows: su control en la ventana de Ajustes |
| Un estilo visual nuevo | Su entrada en `ui/estilos/estilos.js` y su hoja con todas las reglas bajo su clase |
| Algo que solo aplica a un estilo | Un campo en su definición de `estilos.js`. Nunca `if (estilo === …)` |
| Reemplazar un método de GNOME | Solo en la instancia, guardando el original. Al quitarlo, comprobar que nadie lo cambió después. Si la isla falla, se llama al original |

### Rendimiento y limpieza

La extensión corre en el mismo hilo que el compositor: un bucle o un error congela el
escritorio.

1. Nada de sondeo. Se usan señales y eventos. La E/S de archivos es asíncrona.

   Excepciones permitidas (cada una explicada en su código):

   | Dónde | Qué |
   | :--- | :--- |
   | Las dos | Temporizadores de una sola vez: expirar alertas, el siguiente minuto del reloj, el siguiente segundo del temporizador mientras corre, borrar la próxima imagen copiada a los 30 min; en GNOME, leer la última copia del historial 400 ms después de copiar (una sola lectura aunque una app copie muchas veces seguidas) y, con un archivo soltado sobre la isla, esperar a que GNOME lo acepte y a que se vea "En la bandeja" (`ui/componentes/iconoArrastre.js`); los seguros de abrir y cerrar la tarjeta, por si su animación se congela (`ui/tarjetaFlotante.js`); en GNOME, leer el celular de KDE Connect 300 ms después de su primer aviso (una lectura aunque avise de muchos cambios seguidos, `servicios/kdeConnect.js`); "Sin internet" espera 8 s antes de salir, por si la conexión vuelve sola (`ESPERA_SIN_INTERNET_MS`, en el controlador); el widget de música vuelve a ser pequeño 4 s después de quitarle el puntero (GNOME: `ui/widgetMusica.js`; Windows: `ui/widget/widgetMusica.js`); en Windows, su sitio se guarda 400 ms después de dejar de moverlo, y si la isla no contesta su pedido de letra en 12 s, se da por "sin letra"; el archivo soltado sobre la isla se desvanece si "En la bandeja" no sale en 1,2 s (`ui/componentes/vueloArchivo.js`); el descanso de la vista, cada 20 min de uso (`nucleo/dominio/descanso.js`; se para si el equipo lleva 5 min sin usarse, con `Meta.IdleMonitor`) |
   | Las dos | La barra de progreso de la música, cada segundo, solo con la isla abierta en esa página (o con el widget de música abierto) y sonando |
   | Las dos | El clima: cada 30 min (5 si falló), al volver internet y al abrir la isla con datos viejos |
   | Las dos | Reintentos acotados (GNOME: indicador del micrófono, canal de los AirPods; Windows: bloquear la memoria USB al expulsarla, 5 intentos cada 300 ms) |
   | Las dos | El monitor del sistema lee cada 2 s (la primera vez a los 0,5 s), solo mientras se ve su página (`ui/vistas/paginaSistema.js`). GNOME: `/proc`, `/sys/class/hwmon` y `/sys/class/thermal`; Windows: el comando `sistema_leer` (la gráfica solo se lee si no hay temperatura del procesador en GNOME; en Windows, siempre) |
   | Las dos | La letra de la canción: un temporizador de una sola vez hasta la línea siguiente, si llega antes de la próxima consulta de posición (Windows: del próximo refresco de la barra) |
   | Windows | La posición del puntero cada 33 ms (`nativo/src/ventana.rs`), porque la ventana deja pasar los clics. En la misma vuelta, el estado de Bloq Mayús (`GetKeyState`; Windows no avisa cuando cambia) |
   | Windows | En ese mismo hilo, cada segundo: la pantalla completa, qué ventana está al frente (para quitar los avisos de una app de chat al abrirla), si hay actividad (`GetLastInputInfo`, para el descanso de la vista) y si cambiaron las pantallas conectadas (`QueryDisplayConfig`) |
   | Windows | Los avisos de eventos se revisan con el tic del reloj, cada minuto |
   | Las dos | Descargas: un temporizador de una sola vez para quitar la que lleva 5 min sin cambiar (`nucleo/dominio/descargas.js`). GNOME mira la carpeta con `Gio.FileMonitor`; Windows, con `ReadDirectoryChangesW` en su propio hilo (`nativo/src/servicios/descargas.rs`, un aviso por segundo como mucho por archivo). Con cada aviso de un archivo que crece se lee su tamaño (sin abrirlo) para lo bajado y la velocidad |

2. Al desactivar (`disable()` en GNOME, `destruir()` en Windows) se desconecta toda señal, se
   cancela toda suscripción, se quita todo temporizador, se destruye todo actor y se restaura
   todo método reemplazado. En GNOME, preferir `connectObject(…, this)` y
   `disconnectObject(this)`.
3. Desenfoques y shaders solo en los estilos con vidrio de GNOME (Liquid Glass y Agua) y en
   elementos pasajeros.
4. Las animaciones infinitas (la onda) solo corren mientras se ven.
5. GNOME: nunca cambiar tamaños dentro de `notify::width` o `notify::allocation`. Si un hijo
   depende del tamaño del padre, se calcula en `vfunc_allocate`.
6. GNOME: las posiciones se calculan con `Main.layoutManager.primaryMonitor`.
7. Windows: las llamadas al sistema que esperan respuesta van en `spawn_blocking` o en el hilo
   del servicio. El hilo de la interfaz no se bloquea.

### Animaciones

1. Solo con el motor de cada plataforma (`ui/movimiento.js`):
   - `animar(...)` para fundidos, colores y tamaños sin rebote.
   - `animarConResorte(...)` para lo que cambia de forma o de posición.
   - GNOME: `entrarConDesenfoque` / `salirConDesenfoque` y `animarValor(...)`.

   Nunca `actor.ease()` en GNOME ni `element.animate()` o `transition` en el CSS de Windows.
   Así todas respetan el ajuste "Forzar animaciones".
2. La física de los resortes está en `nucleo/presentacion/resortes.js`. GNOME la usa con
   `Clutter.Timeline` y Windows la convierte en una curva CSS `linear(...)`.
3. Los parámetros van en `RESORTES` y `DURACION_*`. Referencia: apertura con amortiguación
   0,66–0,70, cierre ~0,86, toques ~0,52.
4. Al abrir, primero la forma y luego el contenido. Al cerrar, al revés.
5. Antes de animar algo que podría estar animándose, `remove_transition('propiedad')`. Si una
   animación interrumpe a otra, parte del valor que se ve.
6. GNOME: mira `ui/animaciones.js` antes de escribir una animación nueva.

### Estilos e iconos

- Todas las clases CSS empiezan por `isla-`.
- Nunca `!important`. Para ganarle al tema se usa un selector más específico.
- Paleta: negro `#000`, blancos con transparencia, verde `#30d158`, amarillo `#ffd60a`, rojo
  `#ff453a`, naranja `#ff9f0a`, azul `#0a84ff`.
- Todo fondo o botón nuevo se revisa con todos los estilos (Liquid Glass, negro clásico y, en
  GNOME, Sólido y Agua). En GNOME el vidrio de un botón va en `recursos/estilos/cristal.css`,
  el material Sólido en `recursos/estilos/solido.css` y lo que cambia en Agua en
  `recursos/estilos/agua.css` (Agua lleva las clases `isla-cristal isla-agua`: hereda todo lo
  del Liquid Glass). Cada vidrio tiene su receta en `RECETAS_VIDRIO` (constantes.js).
- GNOME: los temas de color (Sólido) son clases `isla-tema-<tema>` y las formas, clases
  `isla-forma-<forma>`, en las raíces. St no tiene variables CSS: cada tema repite sus reglas.
  Que un estilo admita temas o formas es un campo de su definición (`temas`, `formas`).
- Iconos: SVG `*-symbolic.svg`, solo rellenos, sin `stroke`. Toman el `color` del CSS.

### Registro y privacidad

1. Nada de `console.*` fuera de `nucleo/registro.js` y del destino de cada plataforma. Se usa
   `registrarInfo`, `registrarDepuracion`, `registrarAviso` y `registrarError(contexto, error)`.
2. Ningún `catch {}` vacío: como mínimo `registrarDepuracion`.
3. Todo callback que llama el sistema va en `protegido('contexto', fn)`. Cada paso de una
   limpieza va en `intentar('contexto', () => …)`.
4. `registrarInfo` solo para arranques y cambios poco frecuentes. Lo frecuente va con
   `registrarDepuracion` (extensions.gnome.org rechaza extensiones que llenan el journal).
5. Nunca se registra el texto de una notificación, lo copiado, la ciudad, los títulos de los
   eventos, los nombres de los calendarios, ni los nombres de las redes Wi-Fi o de los
   dispositivos Bluetooth. Las contraseñas de Wi-Fi las pide el propio GNOME Shell: la isla
   nunca las ve.
   Lo copiado solo se lee con "Historial del portapapeles" encendido (apagado por defecto):
   queda en memoria (`nucleo/dominio/portapapeles.js`), nunca en disco, y se borra al apagarlo.
   No se lee lo que un gestor de contraseñas marca como privado (GNOME:
   `x-kde-passwordManagerHint`; Windows: `ExcludeClipboardContentFromMonitorProcessing`,
   `CanIncludeInClipboardHistory` = 0 y `Clipboard Viewer Ignore`).
   Tampoco se registran los nombres ni las rutas de los archivos de la bandeja (ni el mensaje
   de un error al leerlos: suele llevar la ruta). La bandeja solo guarda dónde está cada
   archivo, en memoria (`nucleo/dominio/bandeja.js`): nunca los abre, copia ni borra. Al
   sacarlos arrastrando se ofrece copiar o enlazar, nunca mover. La única excepción es el atajo
   "Guardar lo copiado": una imagen o un texto copiados se guardan en un archivo de la
   propia isla (GNOME: `~/.cache/isla-dinamica/bandeja/`; Windows:
   `%LOCALAPPDATA%\isla-dinamica\bandeja\`), que se borra al salir de la bandeja, al
   desactivar la isla (GNOME) y al arrancarla si quedó alguno. Lo copiado solo se lee al pulsar
   el atajo.
   Tampoco se registran los nombres de las memorias USB, de las redes y la VPN, de las
   impresoras, de los documentos que se imprimen, de las pantallas ni de las apps (página Apps y
   volumen de cada app). De Bloq Mayús solo se lee su estado (GNOME: `Clutter.Keymap`; Windows:
   `GetKeyState`); nunca las teclas. El descanso de la vista solo sabe si hay actividad (GNOME:
   `Meta.IdleMonitor`; Windows: `GetLastInputInfo`), nunca cuál. La impresora se escucha en el
   bus del sistema (GNOME: señales de `org.cups.cupsd.Notifier`; Windows: los avisos de la cola,
   `FindFirstPrinterChangeNotification`); la isla no imprime ni toca la cola, y en Windows ni
   lee el nombre del documento. La página Apps de Windows lee cuántas veces se abrió cada
   programa del registro de Windows (UserAssist, en el equipo); no sale de él.
   Tampoco se registran los nombres de las descargas, el texto de las notas rápidas ni nada del
   celular de KDE Connect: su nombre, sus SMS, los números o nombres de sus contactos y los
   archivos que se le envían. La isla solo le habla a KDE Connect, dentro del equipo (en Windows,
   con su programa `kdeconnect-cli`, solo al abrir la bandeja y al enviar); los SMS y
   los contactos (de sus tarjetas en `~/.local/share/kpeoplevcard/`) quedan en memoria. Las notas
   se guardan en los ajustes (en el equipo); nunca salen de él.
6. A internet solo sale lo imprescindible: para el clima (y "Va a llover", en la misma petición), las coordenadas de la ciudad; para las
   letras (apagadas por defecto), el título, el artista, el álbum y la duración de la canción.
   Las letras solo se guardan en memoria y nunca van al registro, ni la canción ni el nombre
   de la red Wi-Fi.

### Código

- Todo en español: nombres, comentarios, registro y textos. En inglés solo lo que impone el
  sistema (`enable`, `vfunc_repaint`, `addEventListener`…).
- Clases en PascalCase, funciones en camelCase con verbo, privados con `_`, constantes en
  MAYÚSCULAS con la unidad al final (`TIEMPO_ALERTA_MS`, `ANCHO_ALERTA_PX`), archivos en
  camelCase, claves de ajustes con guiones (`tiempo-cierre-ms`), Rust en `snake_case`.
- Verbos habituales: `actualizar(datos)`, `establecerX(valor)`, `animarEntrada()`,
  `destruir()` (en GObject, `destroy()`), `_alEvento()` para manejar una señal.
- Cada archivo empieza con un comentario que dice qué hace (`/** … */` en JS, `//!` en Rust).
- Métodos públicos con `@param` / `@returns` (o `///` en Rust).
- Trampa de GJS: lo que llega a un callback como `GLib.Bytes` (ej. `St.Clipboard.get_content`)
  es prestado y se libera al volver; para guardarlo, una copia (`new GLib.Bytes(bytes.toArray())`).
  Usarlo después corrompe la memoria y el Shell se cae (pasó con el historial del portapapeles
  y las capturas de pantalla). La prueba aislada falla si GLib avisa de memoria liberada, y
  muestra la pila de JavaScript que lo provocó (`SHELL_DEBUG=backtrace-warnings`; con
  `GUARDAR_REGISTRO=archivo` se guarda el registro completo del Shell).
- Dos trampas de libnm desde GJS: `NM.Device` tiene su propio `disconnect()` (desconecta el
  Wi-Fi), así que sus señales se sueltan con `GObject.signal_handler_disconnect`; y
  `NMDevice.filter_connections` rompe la memoria si se llama varias veces (el Shell se
  cuelga): se filtra a mano con `connection_valid`.
- Cada llamada o señal del sistema lleva un comentario con servicio, interfaz y método:
  ```javascript
  // Servicio org.bluez · interfaz org.freedesktop.DBus.Properties · señal PropertiesChanged
  ```
- Todo archivo nuevo empieza con:
  ```javascript
  // SPDX-License-Identifier: GPL-2.0-or-later
  // SPDX-FileCopyrightText: 2026 JuniorArias02
  ```

### GNOME

- Solo GNOME 50 (Wayland). En versiones anteriores no carga.
- Clases visuales con `GObject.registerClass` e `_init(...)`. Limpieza con
  `this.connect('destroy', ...)`, sin sobrescribir `vfunc_destroy`.
- Clics con `Clutter.ClickGesture`, arrastres con `Clutter.PanGesture` (no tiene `pan-begin`:
  usar `recognize`). Para vetar un gesto, `may-recognize`. Un arrastre que sale del actor
  necesita `global.stage.grab(actor)`.
- `St.BoxLayout` vertical con `orientation: Clutter.Orientation.VERTICAL`.
- El UUID es `isla-dinamica@juniorarias02` y no cambia.
- Lo que la isla oculta o cambia de GNOME (el reloj, el indicador de grabación, el menú del
  sistema y el de teclado con "Ocultar el panel derecho") se restaura en `disable()`. Los
  indicadores del panel se ocultan por su `container`; GNOME los vuelve a mostrar al cambiar el
  modo de sesión, por eso se reaplica en `Main.sessionMode` `updated`.
- Un `Vidrio` que se mueve sin cambiar de tamaño (el widget de música) llama a
  `seguirPosicionDe(actor)`: Clutter no vuelve a colocar a los hijos si su caja no cambia, y la
  copia de lo de detrás se quedaría con lo del sitio anterior.
- Un deslizador dentro del carrusel usa un `Clutter.PanGesture` sin umbral
  (`set_begin_threshold(0)`): así gana al gesto de cambiar de página.
- El Shell no recibe lo que se suelta sobre él (solo sabe por dónde va un arrastre, con
  `Meta.Dnd`). La bandeja de archivos lanza un programa aparte, `modulos/ayudantes/receptorArchivos.js`
  (GTK 4, con `Meta.WaylandClient`): una ventana tipo dock, invisible y apartada del puntero
  (`Shell.util_set_hidden_from_pick`) salvo mientras se arrastra sobre la isla. Para sacar
  archivos de la bandeja hace lo contrario: con el puntero sobre una fila, la ventana se pone
  debajo de ella (la isla no lo tapa) y es ella la que empieza el arrastre; un clic sin arrastrar
  cuenta como tocar la fila. La extensión le da órdenes por su entrada estándar. Es el único
  programa aparte; se cierra en `disable()` y al apagar el ajuste. Los programas de
  `modulos/ayudantes/` no se cargan en el Shell: no siguen las capas.

## Pruebas

```bash
npm run probar           # rápido
npm run probar:todo      # además carga la extensión en un GNOME Shell aislado
```

Las dos tienen que terminar con `✔ Todo correcto`. Hacen esto:

| Paso | Qué comprueba |
| :--- | :--- |
| Copias | Que las copias del núcleo y de los iconos estén al día |
| ESLint | Las reglas que se pueden comprobar solas: capas, núcleo sin plataforma, nada de `console.*`, nada de `catch {}`, animaciones solo con el motor |
| Núcleo con Node | `pruebas/nucleo/*.prueba.js`, como corre en Windows |
| Núcleo con GJS | Las mismas pruebas, como corre en GNOME |
| GNOME | El esquema de ajustes (`glib-compile-schemas --strict`) y `plataformas/gnome/pruebas/unitarias/` |
| Windows | `plataformas/windows/pruebas/unitarias/` con Node |
| GNOME aislado | Solo con `probar:todo`. Arranca un GNOME Shell sin pantalla, activa la isla, simula estados, la desactiva y comprueba que no queda nada y que no hay errores en el registro |

Otras comprobaciones:

```bash
npm run probar:paquete     # el .zip de GNOME instalado en un GNOME aislado, tal como lo recibe el usuario
npm run capturas:windows   # capturas del diseño de Windows con datos de prueba (Chrome sin pantalla)
```

### Escribir pruebas

- Núcleo: `pruebas/nucleo/nombre.prueba.js` con `ejecutar`, `prueba`, `igual`, `verdadero` y
  `esperar` de `pruebas/utilidades.js`. Corren con Node y con GJS, así que solo JavaScript
  estándar. Para temporizadores, `programadorDePrueba`.
- GNOME: `plataformas/gnome/pruebas/unitarias/`.
- Windows: `plataformas/windows/pruebas/unitarias/`.
- Si añades algo que hay que limpiar en `disable()`, añade su comprobación en
  `plataformas/gnome/pruebas/aislado/prueba-isla@local/extension.js`.

### GNOME aislado

`plataformas/gnome/pruebas/aislado/aislado.sh` arranca `gnome-shell --headless` con su propio
bus, configuración y caché. No toca tu sesión. Desde la extensión de prueba puedes:

- llegar a la isla con `Main.extensionManager.lookup('isla-dinamica@juniorarias02').stateObj`
  y simular estados (`isla._controlador.actualizarPrivacidad({...})`);
- crear un puntero o teclado virtual con
  `Clutter.get_default_backend().get_default_seat().create_virtual_device(...)`;
- hacer capturas con `Shell.Screenshot.screenshot_area(...)`.

Límites: no hay reproductores (MPRIS), cámara, sonido ni servicio de grabación. Esas cosas se
prueban simulando el estado en el controlador. BlueZ y UPower sí están, porque usan el bus del
sistema. Para varias pantallas: `--virtual-monitor 1280x720 --virtual-monitor 1280x720`.

### Probar en tu sesión de GNOME

```bash
ln -s "$PWD/plataformas/gnome" ~/.local/share/gnome-shell/extensions/isla-dinamica@juniorarias02
npm run sincronizar
gnome-extensions enable isla-dinamica@juniorarias02
```

En Wayland, los cambios en `.js` solo se cargan al cerrar sesión y volver a entrar.
Desactivar y activar la extensión no basta (GJS guarda los módulos en caché), aunque sí recarga
`stylesheet.css`. `prefs.js` se recarga cada vez que abres los ajustes.

Para no cerrar sesión, puedes abrir un GNOME dentro de una ventana (necesita `mutter-dev-bin`):

```bash
dbus-run-session gnome-shell --devkit --wayland
```

### Probar en Windows

Lo que toca Windows (música, volumen, notificaciones…) solo se comprueba en un Windows real. La
lista de pruebas está en `plataformas/windows/paquete/LEEME.md`, que es el mismo texto que va
dentro del `.zip` como `LEEME - Como probar.txt`.

## Depurar

```bash
cat ~/.cache/isla-dinamica/registro.log                       # avisos y errores (GNOME)
journalctl -f -o cat /usr/bin/gnome-shell | grep -i isla-dinamica
journalctl -b -o cat /usr/bin/gnome-shell | grep -E "Gjs_(ui|vistas|componentes)_" | sort | uniq -c
gnome-extensions prefs isla-dinamica@juniorarias02             # abrir los ajustes
```

- `registrarDepuracion` solo se ve con `G_MESSAGES_DEBUG`.
- `Can't update stage views ... needs an allocation` en el journal: algún actor cambia de tamaño
  durante el cálculo de tamaños (ver [Rendimiento y limpieza](#rendimiento-y-limpieza), punto 5).
- En Windows el registro está en `%LOCALAPPDATA%\isla-dinamica\registro.log`.

Herramientas útiles: `playerctl metadata` (música), `bluetoothctl info <MAC>` (AirPods: buscar
el UUID `74ec2172-0bad-4d01-8f77-997b2be0722a`), `pactl list source-outputs` (quién usa el
micrófono), `dbus-monitor --session "type='method_call',interface='org.freedesktop.Notifications',member='Notify'"`
(lo que manda una app al notificar; muestra el texto de los mensajes).

## Compilar para Windows

Se compila desde Linux con `cargo-xwin`, sin Windows y sin `sudo`:

- Rust (`rustup target add x86_64-pc-windows-msvc`) y `cargo install cargo-xwin`.
- LLVM con `clang-cl`, `lld-link` y `llvm-rc` en el `PATH`.

```bash
npm run empaquetar:windows
# → dist/windows/IslaDinamica-<versión>-Windows.zip (el .exe portable y el LEEME)
```

Para compilar solo el `.exe`:

```bash
npm run sincronizar
cd plataformas/windows/nativo
cargo xwin build --release --target x86_64-pc-windows-msvc
```

- La librería `windows` tiene que ser la misma versión que usa Tauri; si no, se compilan dos
  copias.
- Los avisos `LNK4099` del enlazador son inofensivos.
- La versión está en `plataformas/windows/nativo/tauri.conf.json`.

## Publicar

### GNOME

1. Sube `version-name` en `plataformas/gnome/metadata.json` y añade la versión en
   `NOVEDADES.md`.
2. `npm run probar:todo` y `npm run probar:paquete`, sin ningún `✘`.
3. El paquete queda en `dist/gnome/isla-dinamica@juniorarias02.shell-extension.zip`.
4. GitHub: etiqueta (`git tag -a v1.2 -m "Isla Dinámica 1.2"`), una release con la sección de
   NOVEDADES y el `.zip` adjunto.
5. extensions.gnome.org: subir el `.zip` en <https://extensions.gnome.org/upload/>. Cada
   versión pasa por revisión manual
   ([normas](https://gjs.guide/extensions/review-guidelines/review-guidelines.html)).

El esquema va sin compilar en el `.zip`: lo compila `gnome-extensions install` o
extensions.gnome.org. Si se descomprime a mano hay que ejecutar `glib-compile-schemas schemas/`.

Qué suele preguntar el revisor y la respuesta:

- Partes internas de GNOME (`_showNotification`, `osdWindowManager`, `_clockDisplay`, el
  indicador del micrófono): no hay API pública equivalente; todas están en
  `compat/internosGnome.js`, se restauran en `disable()` y si algo falla se usa lo de GNOME.
- Icono del arrastre (`MetaDnDActor`): GNOME lo dibuja por debajo de la isla. Al pasar sobre
  ella, la isla muestra la misma imagen en un actor propio encima y solo baja la opacidad del
  de GNOME (nunca lo mueve ni lo destruye); al salir o al acabar, la devuelve.
- Perfil Bluetooth propio: `org.bluez.Profile1`, solo para auriculares con el UUID de Apple
  (AAP), para leer la batería de cada auricular. Se retira en `disable()`.
- Micrófono: solo se mira qué app tiene un flujo de grabación. No se escucha ni se graba nada.
- `ddcutil` (brillo de los monitores externos, `modulos/servicios/ddc.js`): se lanza con
  `Gio.Subprocess` asíncrono, solo al abrir la página Controles, al conectar un monitor o al
  mover una barra; de uno en uno y cortado a los 6 s. Se puede apagar en Ajustes. Mutter no
  tiene DDC/CI: solo maneja la pantalla del portátil.
- Liquid Glass y Agua: copian el fondo y, con la isla abierta, las ventanas (Agua casi sin
  desenfocar). Se puede apagar eligiendo el estilo "Negro clásico" o "Sólido".

Al salir una versión nueva de GNOME: `npm run probar:todo` en esa versión, revisar el registro,
arreglar lo que cambie en `compat/internosGnome.js` y añadirla a `shell-version` en
`metadata.json`.

### Windows

Sube `version` en `plataformas/windows/nativo/tauri.conf.json` (y en `Cargo.toml`), ejecuta
`npm run empaquetar:windows` y adjunta el `.zip` de `dist/windows/` a la release.

## Antes de enviar un cambio

- [ ] `npm run probar:todo` termina con `✔ Todo correcto`.
- [ ] La lógica nueva tiene sus pruebas.
- [ ] Lo nuevo en `disable()` está comprobado en la prueba aislada.
- [ ] Los cambios visuales se ven bien con los dos estilos (en Windows, `npm run capturas:windows`).
- [ ] Si tocaste Rust, `cargo xwin build` compila sin avisos nuevos.
- [ ] Si cambiaste reglas, capas, contratos o ajustes, actualizaste esta guía en el mismo cambio.
