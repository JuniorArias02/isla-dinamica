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
4. Lo que una plataforma no tiene, no se conecta. Windows no tiene Bluetooth ni llamadas: no
   crea esos servicios y el controlador simplemente no recibe esos datos.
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
   | Las dos | Temporizadores de una sola vez: expirar alertas, el siguiente minuto del reloj, el siguiente segundo del temporizador mientras corre |
   | Las dos | La barra de progreso de la música, cada segundo, solo con la isla abierta en esa página y sonando |
   | Las dos | El clima: cada 30 min (5 si falló), al volver internet y al abrir la isla con datos viejos |
   | GNOME | Reintentos acotados (indicador del micrófono, canal de los AirPods) |
   | Windows | La posición del puntero cada 33 ms (`nativo/src/ventana.rs`), porque la ventana deja pasar los clics |
   | Windows | En ese mismo hilo, cada segundo: la pantalla completa y qué ventana está al frente (para quitar los avisos de una app de chat al abrirla) |
   | Windows | Los avisos de eventos se revisan con el tic del reloj, cada minuto |

2. Al desactivar (`disable()` en GNOME, `destruir()` en Windows) se desconecta toda señal, se
   cancela toda suscripción, se quita todo temporizador, se destruye todo actor y se restaura
   todo método reemplazado. En GNOME, preferir `connectObject(…, this)` y
   `disconnectObject(this)`.
3. Desenfoques y shaders solo en el estilo Liquid Glass de GNOME y en elementos pasajeros.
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
- Todo fondo o botón nuevo se revisa con los dos estilos (Liquid Glass y negro clásico). En
  GNOME el vidrio de un botón va en `recursos/estilos/cristal.css`.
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
   eventos ni los nombres de los calendarios.
6. A internet solo sale lo imprescindible: para el clima, las coordenadas de la ciudad.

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
- Perfil Bluetooth propio: `org.bluez.Profile1`, solo para auriculares con el UUID de Apple
  (AAP), para leer la batería de cada auricular. Se retira en `disable()`.
- Micrófono: solo se mira qué app tiene un flujo de grabación. No se escucha ni se graba nada.
- Liquid Glass: copia el fondo y, con la isla abierta, las ventanas, y las desenfoca. Se puede
  apagar eligiendo el estilo "Negro clásico".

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
