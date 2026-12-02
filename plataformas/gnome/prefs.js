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

import {AJUSTES} from './modulos/ajustes.js';
import {nombreCompletoLugar} from './nucleo/dominio/clima.js';
import {textoCaducidad} from './nucleo/presentacion/formato.js';
import {CADUCIDADES_NOTIFICACIONES_MIN, CLIMA, MODOS_CLIMA} from './modulos/constantes.js';
import {instalarPuente, navegadoresConPuente, quitarPuente} from './modulos/puente/instalador.js';
import {registrarAviso} from './modulos/registro.js';
import {buscarLugares} from './modulos/servicios/clima.js';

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
            description: 'Cómo muestra la isla los mensajes (WhatsApp, Telegram, avisos del sistema).',
        });
        notificaciones.add(this._interruptor(AJUSTES.NOTIFICACIONES_PRIVADAS, 'Modo privado',
            'Muestra quién escribió, pero no el texto del mensaje. Útil al compartir pantalla.'));
        notificaciones.add(this._interruptor(AJUSTES.NOTIFICAR_EN_NO_MOLESTAR, 'Avisar con "No molestar"',
            'Con "No molestar" activado, la isla sigue avisando en silencio, con el icono de una luna.'));
        notificaciones.add(this._segundos(AJUSTES.DURACION_NOTIFICACIONES_MS, 'Duración en pantalla',
            'Segundos que se ve cada notificación.', 1.5, 15));
        notificaciones.add(this._opciones(AJUSTES.CADUCIDAD_NOTIFICACIONES_MIN, 'Quitar de la lista después de',
            'Los mensajes de WhatsApp, Telegram… también salen al abrir esa app.',
            CADUCIDADES_NOTIFICACIONES_MIN.map(minutos => [minutos, textoCaducidad(minutos)])));
        pagina.add(notificaciones);
        pagina.add(this._crearGrupoResponder());

        // Isla
        const isla = new Adw.PreferencesGroup({title: 'Isla'});
        isla.add(this._interruptor(AJUSTES.ABRIR_CON_PUNTERO, 'Abrir con el puntero encima',
            'Además del clic, la isla se abre al dejar el puntero sobre la cápsula.'));
        isla.add(this._segundos(AJUSTES.TIEMPO_CIERRE_MS, 'Cierre automático',
            'Segundos que la isla abierta sigue visible después de sacar el puntero.', 1, 15));
        isla.add(this._interruptor(AJUSTES.OCULTAR_RELOJ_GNOME, 'Ocultar el reloj de Ubuntu',
            'La isla ya muestra la hora. El botón del calendario sigue funcionando.'));
        isla.add(this._opciones(AJUSTES.ESTILO_ISLA, 'Estilo',
            'Liquid Glass: vidrio translúcido con brillo. Clásico: negro sólido.',
            [['cristal', 'Liquid Glass'], ['clasico', 'Negro clásico']]));
        isla.add(this._opciones(AJUSTES.ARRASTRE_CAPSULA, 'Al arrastrar la cápsula',
            'Asomarse sigue al puntero y cambia al soltar pasada la mitad.',
            [['asomar', 'Asomarse'], ['cambiar', 'Cambiar al instante']]));
        isla.add(this._interruptor(AJUSTES.FORZAR_ANIMACIONES, 'Animaciones siempre',
            'La isla anima aunque las animaciones del sistema estén desactivadas.'));
        pagina.add(isla);

        // Avisos
        const avisos = new Adw.PreferencesGroup({
            title: 'Avisos',
            description: 'Qué más aparece en la isla.',
        });
        avisos.add(this._interruptor(AJUSTES.MOSTRAR_VOLUMEN_BRILLO, 'Volumen y brillo',
            'En la isla, en lugar del recuadro flotante de GNOME.'));
        avisos.add(this._interruptor(AJUSTES.AVISAR_CARGADOR, 'Cargador',
            'Aviso al enchufar o desenchufar el cargador del portátil.'));
        avisos.add(this._interruptor(AJUSTES.AVISAR_COPIADO, '"Copiado"',
            'Aviso breve al copiar algo (nunca se muestra lo copiado).'));
        avisos.add(this._interruptor(AJUSTES.AVISAR_MODOS, '"No molestar" y modo avión',
            'Aviso breve al activarlos o desactivarlos.'));
        avisos.add(this._interruptor(AJUSTES.AVISAR_CAPTURAS, 'Capturas y grabaciones de pantalla',
            'Grabación en vivo en la cápsula, y avisos de captura (con miniatura) y de grabación guardada.'));
        avisos.add(this._interruptor(AJUSTES.AVISAR_LLAMADAS, 'Llamadas y videollamadas',
            'La llamada que suena (WhatsApp, Meet...) y la llamada en curso con su contador y el micrófono.'));
        avisos.add(this._interruptor(AJUSTES.OCULTAR_INDICADOR_GRABACION, 'Ocultar el indicador de grabación de GNOME',
            'Mientras se graba, la isla ya muestra el contador y el botón para detener.'));
        avisos.add(this._interruptor(AJUSTES.MOSTRAR_PRIVACIDAD, 'Puntitos de privacidad',
            'Naranja = micrófono, verde = cámara, rojo = pantalla en uso.'));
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
            description: 'El clima viene de Open-Meteo y, si no responde, de MET Norway (gratis, sin cuenta). Solo se envía la ubicación de la ciudad elegida; nada tuyo.',
        });
        mostrar.add(this._opciones(AJUSTES.CLIMA_MODO, 'Mostrar el clima',
            'Una página "Clima" en la isla abierta y, si quieres, la temperatura junto a la hora.',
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
            description: 'Contesta un chat desde la isla sin abrir WhatsApp. Funciona con WhatsApp Web ' +
                'en Brave, Chrome, Chromium, Edge o Vivaldi (no en versiones Flatpak o Snap).',
        });

        const filaPuente = new Adw.ActionRow({title: '1. Conectar la isla con el navegador'});
        const botonPuente = new Gtk.Button({valign: Gtk.Align.CENTER});
        const mostrarPuente = () => {
            const navegadores = navegadoresConPuente();
            filaPuente.subtitle = navegadores.length > 0
                ? `Conectada con ${navegadores.join(', ')}. Si ya tenías el navegador abierto, ciérralo y ábrelo otra vez.`
                : 'Deja que el navegador le pase tus respuestas a la isla.';
            botonPuente.label = navegadores.length > 0 ? 'Quitar' : 'Conectar';
        };
        botonPuente.connect('clicked', () => {
            try {
                if (navegadoresConPuente().length > 0) {
                    quitarPuente();
                } else if (instalarPuente(this.path).length === 0) {
                    filaPuente.subtitle = 'No encontré ningún navegador compatible instalado.';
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
            subtitle: 'En el navegador abre brave://extensions (o chrome://extensions), activa el «Modo de ' +
                'desarrollador», pulsa «Cargar descomprimida» y elige esta carpeta.',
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
            subtitle: 'En una pestaña, aunque esté detrás. Los chats de WhatsApp de la lista de notificaciones ' +
                'de la isla tendrán el botón para responder. Al enviar, WhatsApp Web abre ese chat por dentro.',
        }));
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
            description: 'Si algo falla, este archivo tiene los detalles (nunca el texto de tus mensajes).',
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
    _interruptor(clave, titulo, subtitulo) {
        const fila = new Adw.SwitchRow({title: titulo, subtitle: subtitulo});
        this._ajustes.bind(clave, fila, 'active', Gio.SettingsBindFlags.DEFAULT);
        return fila;
    }

    /**
     * Fila desplegable para una opción de texto con valores fijos.
     * @param {string} clave
     * @param {string} titulo
     * @param {string} subtitulo
     * @param {Array<[string, string]>} opciones - [valor guardado, texto visible].
     */
    _opciones(clave, titulo, subtitulo, opciones) {
        const fila = new Adw.ComboRow({
            title: titulo,
            subtitle: subtitulo,
            model: Gtk.StringList.new(opciones.map(([, texto]) => texto)),
        });
        const valores = opciones.map(([valor]) => valor);
        // Las opciones de texto se guardan como texto y las numéricas como entero.
        const esNumero = typeof valores[0] === 'number';
        const leer = () => (esNumero ? this._ajustes.get_int(clave) : this._ajustes.get_string(clave));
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
                this._ajustes.set_int(clave, valor);
            else
                this._ajustes.set_string(clave, valor);
        });
        // Si cambia desde otro sitio, la ventana se actualiza.
        this._ajustes.connect(`changed::${clave}`, sincronizar);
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
