// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Ventana de ajustes de la Isla Dinámica (Autor: JuniorArias02).
 *
 * Se abre con clic derecho en la isla → "Ajustes de la isla", desde la app Extensiones
 * o con `gnome-extensions prefs isla-dinamica@juniorarias02`. Corre en un proceso aparte (GTK 4 + libadwaita),
 * sin acceso al Shell: solo escribe en GSettings. La isla lee cada opción en el
 * momento de usarla, así que los cambios se ven al instante.
 */

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    AJUSTES, ESTILOS_BARRA_MUSICA, ESTILOS_ISLA, FORMAS_ISLA, MODOS_RESPUESTA, MOVIMIENTOS, TEMAS_ISLA, VELOCIDAD_MOVIMIENTO,
} from './modulos/ajustes.js';
import {nombreCompletoLugar} from './nucleo/dominio/clima.js';
import {textoCaducidad} from './nucleo/presentacion/formato.js';
import {CADUCIDADES_NOTIFICACIONES_MIN, CLIMA, MODOS_CLIMA} from './modulos/constantes.js';
import {instalarPuente, navegadoresConPuente, quitarPuente} from './modulos/puente/instalador.js';
import {registrarAviso} from './modulos/registro.js';
import {buscarLugares} from './modulos/servicios/clima.js';
import {MonitoresDdc, comprobarAcceso} from './modulos/servicios/ddc.js';

/** Comandos para dar los permisos del brillo de los monitores (se copian con un botón). */
const COMANDOS_DDC = Object.freeze({
    INSTALAR: 'sudo apt install ddcutil',
    MODULO: 'sudo modprobe i2c-dev && echo i2c-dev | sudo tee /etc/modules-load.d/i2c-dev.conf',
    GRUPO: 'sudo groupadd -f i2c && sudo usermod -aG i2c $USER',
});

const RUTA_REGISTRO = GLib.build_filenamev([GLib.get_user_cache_dir(), 'isla-dinamica', 'registro.log']);

export default class PreferenciasIslaDinamica extends ExtensionPreferences {
    /**
     * @param {Adw.PreferencesWindow} ventana
     */
    fillPreferencesWindow(ventana) {
        this._ajustes = this.getSettings();
        ventana.set_default_size(560, 720);
        ventana.search_enabled = true;

        ventana.add(this._crearPaginaIsla());
        ventana.add(this._crearPaginaClima(ventana));
        ventana.add(this._crearPaginaAcercaDe(ventana));
    }

    // ───────────────────────── Página principal ─────────────────────────

    _crearPaginaIsla() {
        const pagina = new Adw.PreferencesPage({
            title: 'Isla',
            icon_name: 'preferences-system-symbolic',
        });

        // Notificaciones
        const notificaciones = new Adw.PreferencesGroup({
            title: 'Notificaciones',
        });
        notificaciones.add(this._interruptor(AJUSTES.NOTIFICACIONES_PRIVADAS, 'Modo privado',
            'Solo dice quién escribió, sin el mensaje.'));
        notificaciones.add(this._interruptor(AJUSTES.NOTIFICAR_EN_NO_MOLESTAR, 'Avisar con "No molestar"',
            'Sigue avisando en silencio, con una luna.'));
        notificaciones.add(this._segundos(AJUSTES.DURACION_NOTIFICACIONES_MS, 'Duración en pantalla',
            'Segundos que se ve cada aviso.', 1.5, 15));
        notificaciones.add(this._opciones(AJUSTES.CADUCIDAD_NOTIFICACIONES_MIN, 'Quitar de la lista después de',
            'También se van al abrir la app.',
            CADUCIDADES_NOTIFICACIONES_MIN.map(minutos => [minutos, textoCaducidad(minutos)])));
        pagina.add(notificaciones);
        pagina.add(this._crearGrupoResponder());

        // Isla
        const isla = new Adw.PreferencesGroup({title: 'Isla'});
        isla.add(this._interruptor(AJUSTES.ABRIR_CON_PUNTERO, 'Abrir con el puntero encima',
            'Además del clic.'));
        isla.add(this._segundos(AJUSTES.TIEMPO_CIERRE_MS, 'Cierre automático',
            'Lo que sigue abierta al sacar el puntero.', 1, 15));
        isla.add(this._interruptor(AJUSTES.OCULTAR_RELOJ_GNOME, 'Ocultar el reloj de Ubuntu',
            'La isla ya la muestra.'));
        isla.add(this._interruptor(AJUSTES.PAGINA_SISTEMA, 'Página Sistema',
            'Procesador, memoria, disco y red.'));
        isla.add(this._interruptor(AJUSTES.WIDGET_MUSICA, 'Widget de música',
            'La música en un recuadro que arrastras a donde quieras. Tócalo para verlo entero.'));
        isla.add(this._interruptor(AJUSTES.PAGINA_APPS, 'Página Apps',
            'Las que más usas, para abrirlas desde la isla.'));
        isla.add(this._interruptor(AJUSTES.NOTAS_RAPIDAS, 'Notas rápidas',
            'Una página para apuntar algo sin abrir ninguna app.'));
        isla.add(this._interruptor(AJUSTES.OCULTAR_PANEL_DERECHO, 'Ocultar el panel derecho de Ubuntu',
            'Todo queda en la página Controles.'));
        isla.add(this._opciones(AJUSTES.ESTILO_ISLA, 'Estilo',
            '',
            [[ESTILOS_ISLA.CRISTAL, 'Liquid Glass'], [ESTILOS_ISLA.AGUA, 'Agua'], [ESTILOS_ISLA.CLASICO, 'Negro clásico'],
                [ESTILOS_ISLA.SOLIDO, 'Sólido']]));
        const filaTema = this._opciones(AJUSTES.TEMA_ISLA, 'Tema de color', 'Solo en Sólido.', [
            [TEMAS_ISLA.OBSIDIANA, 'Obsidiana (negro)'],
            [TEMAS_ISLA.GRAFITO, 'Grafito (gris)'],
            [TEMAS_ISLA.PIZARRA, 'Pizarra (gris azulado)'],
            [TEMAS_ISLA.NORD, 'Nord (azul noche)'],
            [TEMAS_ISLA.BOSQUE, 'Bosque (verde)'],
            [TEMAS_ISLA.ESPRESSO, 'Espresso (marrón)'],
            [TEMAS_ISLA.CIRUELA, 'Ciruela (malva)'],
        ]);
        // El tema solo cuenta con el estilo Sólido.
        const sincronizarTema = () => {
            filaTema.sensitive = this._ajustes.get_string(AJUSTES.ESTILO_ISLA) === ESTILOS_ISLA.SOLIDO;
        };
        sincronizarTema();
        this._ajustes.connect(`changed::${AJUSTES.ESTILO_ISLA}`, sincronizarTema);
        isla.add(filaTema);
        const filaForma = this._opciones(AJUSTES.FORMA_ISLA, 'Forma',
            'Solo en Negro clásico y Sólido.', [
                [FORMAS_ISLA.CAPSULA, 'Cápsula'],
                [FORMAS_ISLA.REDONDEADA, 'Redondeada'],
                [FORMAS_ISLA.CUADRADA, 'Casi cuadrada'],
            ]);
        const sincronizarForma = () => {
            const estilo = this._ajustes.get_string(AJUSTES.ESTILO_ISLA);
            filaForma.sensitive = estilo !== ESTILOS_ISLA.CRISTAL && estilo !== ESTILOS_ISLA.AGUA;
        };
        sincronizarForma();
        this._ajustes.connect(`changed::${AJUSTES.ESTILO_ISLA}`, sincronizarForma);
        isla.add(filaForma);
        isla.add(this._opciones(AJUSTES.MOVIMIENTO_ISLA, 'Movimiento',
            '', [
                [MOVIMIENTOS.SUAVE, 'Suave (sin rebote)'],
                [MOVIMIENTOS.EQUILIBRADO, 'Equilibrado'],
                [MOVIMIENTOS.REBOTE, 'Con rebote'],
                [MOVIMIENTOS.RAPIDO, 'Rápido'],
            ]));
        isla.add(this._porcentaje(AJUSTES.VELOCIDAD_MOVIMIENTO, 'Velocidad de las animaciones',
            '100 % es lo normal.', VELOCIDAD_MOVIMIENTO.MINIMA, VELOCIDAD_MOVIMIENTO.MAXIMA));
        isla.add(this._opciones(AJUSTES.ARRASTRE_CAPSULA, 'Al arrastrar la cápsula',
            '',
            [['asomar', 'Asomarse'], ['cambiar', 'Cambiar al instante']]));
        isla.add(this._interruptor(AJUSTES.FORZAR_ANIMACIONES, 'Animaciones siempre',
            'Aunque el sistema las tenga apagadas.'));
        pagina.add(isla);

        const musica = new Adw.PreferencesGroup({title: 'Música'});
        musica.add(this._opciones(AJUSTES.ESTILO_BARRA_MUSICA, 'Barra de la canción', '',
            [[ESTILOS_BARRA_MUSICA.FINA, 'Fina'], [ESTILOS_BARRA_MUSICA.GRUESA, 'Gruesa'], [ESTILOS_BARRA_MUSICA.PERILLA, 'Con punto']]));
        musica.add(this._interruptor(AJUSTES.LETRAS_CANCIONES, 'Letras de las canciones',
            'Vienen de LRCLIB. Solo se envían el título, el artista, el álbum y la duración.'));
        pagina.add(musica);

        pagina.add(this._crearGrupoBrilloMonitores());

        // La hora: son los ajustes del reloj de GNOME (la isla usa el mismo reloj).
        const reloj = new Adw.PreferencesGroup({
            title: 'Hora',
            description: 'Es el mismo de Configuración.',
        });
        const interfaz = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        reloj.add(this._opciones('clock-format', 'Formato', '', [['24h', '24 horas'], ['12h', '12 horas (a. m. / p. m.)']], interfaz));
        reloj.add(this._interruptor('clock-show-seconds', 'Mostrar los segundos', '', interfaz));
        pagina.add(reloj);

        const teclado = new Adw.PreferencesGroup({title: 'Pantalla completa y teclado'});
        teclado.add(this._interruptor(AJUSTES.OCULTAR_EN_PANTALLA_COMPLETA, 'No tapar la pantalla completa',
            'Con una película o un juego, los avisos esperan. Las llamadas no.'));
        teclado.add(new Adw.ActionRow({
            title: 'Atajo de teclado',
            subtitle: 'Super + Alt + I abre y cierra la isla; abierta así, ← y → cambian de página y Esc la cierra. Super + Alt + B guarda lo copiado en la bandeja.',
        }));
        pagina.add(teclado);

        // Avisos
        const avisos = new Adw.PreferencesGroup({
            title: 'Avisos',
        });
        avisos.add(this._interruptor(AJUSTES.MOSTRAR_VOLUMEN_BRILLO, 'Volumen y brillo',
            'En lugar del recuadro de GNOME.'));
        avisos.add(this._interruptor(AJUSTES.AVISAR_CARGADOR, 'Cargador',
            'Al conectarlo o quitarlo.'));
        avisos.add(this._interruptor(AJUSTES.AVISAR_COPIADO, '"Copiado"',
            'Sin mostrar lo copiado.'));
        avisos.add(this._interruptor(AJUSTES.BANDEJA_ARCHIVOS, 'Bandeja de archivos',
            'Arrastra archivos a la isla para tenerlos a mano una hora.'));
        avisos.add(this._interruptor(AJUSTES.DESCARGAS, 'Descargas',
            'Su avance en el círculo y, al terminar, el archivo a la bandeja.'));
        avisos.add(this._interruptor(AJUSTES.CELULAR, 'Celular',
            'Su batería y su señal en un círculo aparte. Necesita KDE Connect.'));
        avisos.add(this._interruptor(AJUSTES.HISTORIAL_PORTAPAPELES, 'Historial del portapapeles',
            'Las últimas 10 copias. Las imágenes duran 30 min. Solo en memoria; no guarda contraseñas.'));
        avisos.add(this._interruptor(AJUSTES.AVISAR_MODOS, '"No molestar" y modo avión',
            'Al activarlos o desactivarlos.'));
        avisos.add(this._interruptor(AJUSTES.AVISAR_CAPTURAS, 'Capturas y grabaciones de pantalla',
            'Con miniatura y contador de grabación.'));
        avisos.add(this._interruptor(AJUSTES.AVISAR_LLAMADAS, 'Llamadas y videollamadas',
            'La que suena y la que está en curso.'));
        avisos.add(this._interruptor(AJUSTES.AVISAR_TERMINAL, 'Terminal',
            'Cuando termina un comando y no la estás mirando.'));
        avisos.add(this._interruptor(AJUSTES.AVISAR_USB, 'Memorias USB',
            'Al conectarlas, con un botón para expulsarlas.'));
        avisos.add(this._interruptor(AJUSTES.AVISAR_RED, 'Internet y VPN',
            'Si se cae internet, cuando vuelve y la VPN.'));
        avisos.add(this._interruptor(AJUSTES.AVISAR_IMPRESION, 'Impresora',
            'Mientras imprime y al terminar.'));
        avisos.add(this._interruptor(AJUSTES.AVISAR_MAYUSCULAS, 'Bloq Mayús',
            'Al activarlo o desactivarlo.'));
        avisos.add(this._interruptor(AJUSTES.AVISAR_PANTALLAS, 'Pantallas',
            'Al conectar un monitor o un proyector, para extender o duplicar.'));
        avisos.add(this._interruptor(AJUSTES.AVISAR_LLUVIA, 'Va a llover',
            'Con el clima encendido, si empieza a llover en la próxima hora.'));
        avisos.add(this._interruptor(AJUSTES.DESCANSO_VISTA, 'Descanso de la vista',
            'Cada 20 minutos, mirar algo lejos 20 segundos.'));
        avisos.add(this._interruptor(AJUSTES.OCULTAR_INDICADOR_GRABACION, 'Ocultar el indicador de grabación de GNOME',
            'La isla ya muestra el contador.'));
        avisos.add(this._interruptor(AJUSTES.MOSTRAR_PRIVACIDAD, 'Puntitos de privacidad',
            'Naranja micrófono, verde cámara, rojo pantalla.'));
        pagina.add(avisos);

        return pagina;
    }

    // ───────────────────────── Clima ─────────────────────────

    _crearPaginaClima(ventana) {
        const pagina = new Adw.PreferencesPage({
            title: 'Clima',
            icon_name: 'weather-few-clouds-symbolic',
        });

        const mostrar = new Adw.PreferencesGroup({
            title: 'Clima',
            description: 'Datos de Open-Meteo o MET Norway. Solo se envía la ciudad elegida.',
        });
        mostrar.add(this._opciones(AJUSTES.CLIMA_MODO, 'Mostrar el clima',
            '',
            [[MODOS_CLIMA.APAGADO, 'No'], [MODOS_CLIMA.ABIERTA, 'Al abrir la isla'], [MODOS_CLIMA.REPOSO, 'También junto a la hora']]));
        mostrar.add(this._opciones(AJUSTES.CLIMA_UNIDAD, 'Unidad', '',
            [['celsius', 'Celsius (°C)'], ['fahrenheit', 'Fahrenheit (°F)']]));
        pagina.add(mostrar);

        // Ciudad: la elegida y un buscador con la lista de resultados debajo.
        const ciudad = new Adw.PreferencesGroup({title: 'Ciudad'});
        const filaActual = new Adw.ActionRow({title: 'Ciudad elegida'});
        const pintarActual = () => {
            let lugar = null;
            try {
                lugar = JSON.parse(this._ajustes.get_string(AJUSTES.CLIMA_LUGAR) || 'null');
            } catch (error) {
                registrarAviso(`Ajustes: ciudad del clima dañada (${error.message})`);
            }
            filaActual.subtitle = lugar ? nombreCompletoLugar(lugar) : 'Todavía no has elegido una ciudad.';
        };
        pintarActual();
        this._ajustes.connect(`changed::${AJUSTES.CLIMA_LUGAR}`, pintarActual);
        ciudad.add(filaActual);

        const entrada = new Adw.EntryRow({title: 'Buscar ciudad (p. ej. Medellín)'});
        ciudad.add(entrada);
        const filaEstado = new Adw.ActionRow({title: '', visible: false});
        ciudad.add(filaEstado);
        pagina.add(ciudad);

        let resultados = [];
        let idEspera = 0;
        let cancelable = null;
        const mostrarEstado = texto => {
            filaEstado.title = texto;
            filaEstado.visible = Boolean(texto);
        };
        const limpiarResultados = () => {
            resultados.forEach(fila => ciudad.remove(fila));
            resultados = [];
        };
        const elegir = lugar => {
            this._ajustes.set_string(AJUSTES.CLIMA_LUGAR, JSON.stringify(lugar));
            // Quien elige ciudad quiere ver el clima: si estaba apagado, se enciende.
            if (this._ajustes.get_string(AJUSTES.CLIMA_MODO) === MODOS_CLIMA.APAGADO)
                this._ajustes.set_string(AJUSTES.CLIMA_MODO, MODOS_CLIMA.ABIERTA);
            entrada.text = '';
            limpiarResultados();
            mostrarEstado('');
        };
        const buscar = async texto => {
            cancelable?.cancel();
            const propio = new Gio.Cancellable();
            cancelable = propio;
            mostrarEstado('Buscando…');
            try {
                const lugares = await buscarLugares(texto, propio);
                if (propio.is_cancelled())
                    return;
                limpiarResultados();
                mostrarEstado(lugares.length ? '' : 'No se encontró ninguna ciudad con ese nombre.');
                for (const lugar of lugares) {
                    const fila = new Adw.ActionRow({
                        title: lugar.nombre,
                        subtitle: [lugar.region, lugar.pais].filter(Boolean).join(', '),
                        activatable: true,
                    });
                    fila.add_suffix(new Gtk.Image({icon_name: 'go-next-symbolic'}));
                    fila.connect('activated', () => elegir(lugar));
                    ciudad.add(fila);
                    resultados.push(fila);
                }
            } catch (error) {
                if (propio.is_cancelled())
                    return;
                registrarAviso(`Ajustes: búsqueda de ciudad falló (${error.message})`);
                limpiarResultados();
                mostrarEstado('No se pudo buscar. Revisa tu conexión a internet.');
            }
        };
        const cancelarEspera = () => {
            if (idEspera)
                GLib.source_remove(idEspera);
            idEspera = 0;
        };
        entrada.connect('changed', () => {
            cancelarEspera();
            cancelable?.cancel();
            const texto = entrada.text.trim();
            if (texto.length < CLIMA.MINIMO_LETRAS_BUSQUEDA) {
                limpiarResultados();
                mostrarEstado('');
                return;
            }
            // Temporizador de una sola vez: se busca cuando el usuario deja de escribir.
            idEspera = GLib.timeout_add(GLib.PRIORITY_DEFAULT, CLIMA.ESPERA_ESCRIBIR_MS, () => {
                idEspera = 0;
                buscar(texto);
                return GLib.SOURCE_REMOVE;
            });
        });
        // Enter elige el primer resultado.
        entrada.connect('entry-activated', () => resultados[0]?.emit('activated'));
        ventana.connect('close-request', () => {
            cancelarEspera();
            cancelable?.cancel();
            return false;
        });

        return pagina;
    }

    // ───────────────────────── Acerca de ─────────────────────────

    // ───────────────────────── Responder desde la isla ─────────────────────────

    /** Los pasos para responder WhatsApp desde la isla (complemento del navegador + puente). */
    _crearGrupoResponder() {
        const grupo = new Adw.PreferencesGroup({
            title: 'Responder WhatsApp desde la isla (experimental)',
            description: 'Con WhatsApp Web en Brave, Chrome, Chromium, Edge o Vivaldi (no Flatpak ni Snap).',
        });

        const filaPuente = new Adw.ActionRow({title: '1. Conectar la isla con el navegador'});
        const botonPuente = new Gtk.Button({valign: Gtk.Align.CENTER});
        const mostrarPuente = () => {
            const navegadores = navegadoresConPuente();
            filaPuente.subtitle = navegadores.length > 0
                ? `Conectada con ${navegadores.join(', ')}. Si estaba abierto, reinícialo.`
                : 'Para que el navegador envíe tus respuestas.';
            botonPuente.label = navegadores.length > 0 ? 'Quitar' : 'Conectar';
        };
        botonPuente.connect('clicked', () => {
            try {
                if (navegadoresConPuente().length > 0) {
                    quitarPuente();
                } else if (instalarPuente(this.path).length === 0) {
                    filaPuente.subtitle = 'No hay ningún navegador compatible.';
                    return;
                }
            } catch (error) {
                registrarAviso(`Ajustes: no se pudo conectar el navegador: ${error.message}`);
                filaPuente.subtitle = `No se pudo: ${error.message}`;
                return;
            }
            mostrarPuente();
        });
        mostrarPuente();
        filaPuente.add_suffix(botonPuente);
        grupo.add(filaPuente);

        const carpeta = GLib.build_filenamev([this.path, 'navegador']);
        const filaComplemento = new Adw.ActionRow({
            title: '2. Añadir el complemento al navegador',
            subtitle: 'En chrome://extensions: «Modo de desarrollador» → «Cargar descomprimida» → esta carpeta.',
        });
        const botonCopiar = new Gtk.Button({label: 'Copiar ruta', valign: Gtk.Align.CENTER});
        botonCopiar.connect('clicked', () => {
            botonCopiar.get_clipboard().set(carpeta);
            botonCopiar.label = 'Copiada';
        });
        const botonCarpeta = new Gtk.Button({label: 'Abrir carpeta', valign: Gtk.Align.CENTER});
        botonCarpeta.connect('clicked', () => {
            const lanzador = new Gtk.FileLauncher({file: Gio.File.new_for_path(carpeta)});
            lanzador.launch(botonCarpeta.get_root(), null, (_fuente, resultado) => {
                try {
                    lanzador.launch_finish(resultado);
                } catch (error) {
                    registrarAviso(`Ajustes: no se pudo abrir la carpeta del complemento: ${error.message}`);
                }
            });
        });
        filaComplemento.add_suffix(botonCopiar);
        filaComplemento.add_suffix(botonCarpeta);
        grupo.add(filaComplemento);

        grupo.add(new Adw.ActionRow({
            title: '3. Dejar WhatsApp Web abierto',
            subtitle: 'En cualquier pestaña. Los chats de la isla tendrán el botón ↩.',
        }));
        grupo.add(this._opciones(AJUSTES.MODO_RESPUESTA, 'Responder en', '',
            [[MODOS_RESPUESTA.VENTANA, 'Una ventana'], [MODOS_RESPUESTA.ISLA, 'La isla (discreto)']]));
        return grupo;
    }

    /**
     * Brillo de los monitores externos (DDC/CI): el interruptor y qué permisos faltan, paso a
     * paso, con el comando de cada uno para copiarlo. Se comprueba al abrir y con un botón.
     */
    _crearGrupoBrilloMonitores() {
        const grupo = new Adw.PreferencesGroup({
            title: 'Brillo de los monitores externos',
            description: 'Una barra por monitor en Controles. Necesita DDC/CI y ddcutil. ' +
                'Los comandos van en una Terminal (Ctrl + Alt + T).',
        });
        grupo.add(this._interruptor(AJUSTES.BRILLO_MONITORES, 'Activar', ''));

        /** Una fila de paso: icono de estado y, si hace falta, el botón para copiar su comando. */
        const crearPaso = titulo => {
            // Sin markup: los comandos llevan "&&", que el markup no admite.
            const fila = new Adw.ActionRow({title: titulo, subtitle_selectable: true, use_markup: false});
            let comandoActual = null;
            const estado = new Gtk.Image({valign: Gtk.Align.CENTER});
            const copiar = new Gtk.Button({label: 'Copiar', valign: Gtk.Align.CENTER, visible: false});
            copiar.connect('clicked', () => {
                copiar.get_clipboard().set(comandoActual);
                copiar.label = 'Copiado';
            });
            fila.add_prefix(estado);
            fila.add_suffix(copiar);
            grupo.add(fila);
            return {
                pintar: (listo, texto, comando = null) => {
                    estado.icon_name = listo ? 'object-select-symbolic' : 'dialog-warning-symbolic';
                    estado.css_classes = [listo ? 'success' : 'warning'];
                    fila.subtitle = comando ? `${texto}\n${comando}` : texto;
                    comandoActual = comando;
                    copiar.label = 'Copiar';
                    copiar.visible = Boolean(comando);
                },
            };
        };
        const programa = crearPaso('1. Programa ddcutil');
        const permiso = crearPaso('2. Permiso');
        const monitores = crearPaso('3. DDC/CI en el monitor');

        const comprobar = new Gtk.Button({label: 'Comprobar otra vez', valign: Gtk.Align.CENTER});
        const filaComprobar = new Adw.ActionRow({title: 'Tras dar un permiso, cierra sesión y vuelve a entrar.'});
        filaComprobar.add_suffix(comprobar);
        grupo.add(filaComprobar);

        const revisar = async () => {
            comprobar.sensitive = false;
            const {ddcutil, buses, acceso} = await comprobarAcceso();
            programa.pintar(ddcutil, ddcutil ? 'Instalado.' : 'Falta instalarlo. En Ubuntu:', ddcutil ? null : COMANDOS_DDC.INSTALAR);
            if (buses === 0)
                permiso.pintar(false, 'Falta el módulo i2c-dev:', COMANDOS_DDC.MODULO);
            else if (!acceso)
                permiso.pintar(false, 'Falta el permiso de tu usuario:', COMANDOS_DDC.GRUPO);
            else
                permiso.pintar(true, 'Listo.');
            if (!ddcutil || !acceso) {
                monitores.pintar(false, 'Primero los pasos de arriba.');
            } else {
                monitores.pintar(false, 'Buscando monitores…');
                const ddc = new MonitoresDdc();
                const leidos = await ddc.leer();
                ddc.destruir();
                monitores.pintar(leidos.length > 0, leidos.length > 0
                    ? `Encontrados: ${leidos.map(monitor => `${monitor.modelo || 'Monitor'} (${Math.round(monitor.nivel * 100)} %)`).join(', ')}.`
                    : 'Ningún monitor contesta. Enciende «DDC/CI» en el menú del monitor. ' +
                      'Algunos monitores y adaptadores USB-C no lo tienen.');
            }
            comprobar.sensitive = true;
        };
        comprobar.connect('clicked', () => revisar().catch(error => {
            registrarAviso(`Ajustes: no se pudo comprobar el brillo de los monitores: ${error.message}`);
            comprobar.sensitive = true;
        }));
        revisar().catch(error => registrarAviso(`Ajustes: no se pudo comprobar el brillo de los monitores: ${error.message}`));
        return grupo;
    }

    _crearPaginaAcercaDe(ventana) {
        const pagina = new Adw.PreferencesPage({
            title: 'Acerca de',
            icon_name: 'help-about-symbolic',
        });

        const proyecto = new Adw.PreferencesGroup({title: 'Isla Dinámica'});
        proyecto.add(new Adw.ActionRow({title: 'Autor', subtitle: 'JuniorArias02'}));
        proyecto.add(new Adw.ActionRow({title: 'Versión', subtitle: `${this.metadata.version}`}));
        proyecto.add(new Adw.ActionRow({title: 'Compatible con', subtitle: 'GNOME Shell 50 · Wayland'}));
        pagina.add(proyecto);

        const diagnostico = new Adw.PreferencesGroup({
            title: 'Diagnóstico',
            description: 'Si algo falla, envía este archivo. No guarda tus mensajes.',
        });
        const filaRegistro = new Adw.ActionRow({title: 'Registro de errores', subtitle: RUTA_REGISTRO});
        const botonAbrir = new Gtk.Button({label: 'Abrir', valign: Gtk.Align.CENTER});
        botonAbrir.connect('clicked', () => {
            const lanzador = new Gtk.FileLauncher({file: Gio.File.new_for_path(RUTA_REGISTRO)});
            lanzador.launch(ventana, null, (fuente, resultado) => {
                try {
                    lanzador.launch_finish(resultado);
                } catch (error) {
                    registrarAviso(`Ajustes: no se pudo abrir el registro: ${error.message}`);
                }
            });
        });
        filaRegistro.add_suffix(botonAbrir);
        diagnostico.add(filaRegistro);
        pagina.add(diagnostico);

        return pagina;
    }

    // ───────────────────────── Filas reutilizables ─────────────────────────

    /** Fila con interruptor enlazada a una opción booleana. */
    _interruptor(clave, titulo, subtitulo, configuracion = this._ajustes) {
        const fila = new Adw.SwitchRow({title: titulo, subtitle: subtitulo});
        configuracion.bind(clave, fila, 'active', Gio.SettingsBindFlags.DEFAULT);
        return fila;
    }

    /**
     * Fila desplegable para una opción de texto con valores fijos.
     * @param {string} clave
     * @param {string} titulo
     * @param {string} subtitulo
     * @param {Array<[string, string]>} opciones - [valor guardado, texto visible].
     */
    _opciones(clave, titulo, subtitulo, opciones, configuracion = this._ajustes) {
        const fila = new Adw.ComboRow({
            title: titulo,
            subtitle: subtitulo,
            model: Gtk.StringList.new(opciones.map(([, texto]) => texto)),
        });
        const valores = opciones.map(([valor]) => valor);
        // Las opciones de texto se guardan como texto y las numéricas como entero.
        const esNumero = typeof valores[0] === 'number';
        const leer = () => (esNumero ? configuracion.get_int(clave) : configuracion.get_string(clave));
        const sincronizar = () => {
            const indice = valores.indexOf(leer());
            if (indice >= 0 && indice !== fila.selected)
                fila.selected = indice;
        };
        sincronizar();
        fila.connect('notify::selected', () => {
            const valor = valores[fila.selected];
            if (valor === undefined || valor === leer())
                return;
            if (esNumero)
                configuracion.set_int(clave, valor);
            else
                configuracion.set_string(clave, valor);
        });
        // Si cambia desde otro sitio, la ventana se actualiza.
        configuracion.connect(`changed::${clave}`, sincronizar);
        return fila;
    }

    /**
     * Fila numérica en porcentaje (opción entera).
     * @param {string} clave
     * @param {string} titulo
     * @param {string} subtitulo
     * @param {number} minimo
     * @param {number} maximo
     */
    _porcentaje(clave, titulo, subtitulo, minimo, maximo) {
        const fila = new Adw.SpinRow({
            title: titulo,
            subtitle: subtitulo,
            adjustment: new Gtk.Adjustment({lower: minimo, upper: maximo, step_increment: 10, page_increment: 25}),
        });
        this._ajustes.bind(clave, fila, 'value', Gio.SettingsBindFlags.DEFAULT);
        return fila;
    }

    /**
     * Fila numérica en SEGUNDOS para una opción guardada en milisegundos.
     * @param {string} clave
     * @param {string} titulo
     * @param {string} subtitulo
     * @param {number} minimo - Segundos.
     * @param {number} maximo - Segundos.
     */
    _segundos(clave, titulo, subtitulo, minimo, maximo) {
        const fila = new Adw.SpinRow({
            title: titulo,
            subtitle: subtitulo,
            digits: 1,
            adjustment: new Gtk.Adjustment({lower: minimo, upper: maximo, step_increment: 0.5, page_increment: 1}),
        });
        fila.value = this._ajustes.get_int(clave) / 1000;
        fila.connect('notify::value', () => {
            const milisegundos = Math.round(fila.value * 1000);
            if (milisegundos !== this._ajustes.get_int(clave))
                this._ajustes.set_int(clave, milisegundos);
        });
        // Si cambia desde otro sitio, la ventana se actualiza.
        this._ajustes.connect(`changed::${clave}`, () => {
            const segundos = this._ajustes.get_int(clave) / 1000;
            if (Math.abs(segundos - fila.value) > 0.001)
                fila.value = segundos;
        });
        return fila;
    }
}
