// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Extensión SOLO DE PRUEBA. La carga aislado.sh junto a la Isla Dinámica en un
 * GNOME Shell sin pantalla y comprueba que la isla se activa, funciona y se
 * desactiva sin dejar nada atrás. Escribe sus resultados con el prefijo [prueba].
 */

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import System from 'system';
import Meta from 'gi://Meta';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';

const UUID_ISLA = 'isla-dinamica@juniorarias02';
const ESTADO_ACTIVA = 1;

const esperar = ms => new Promise(resolver => {
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolver();
        return GLib.SOURCE_REMOVE;
    });
});

/**
 * GNOME reinicia esta extensión cuando la prueba desactiva y reactiva la isla
 * (reinicia las que se activaron después). La prueba debe correr una sola vez.
 */
let yaEjecutada = false;

const anotar = mensaje => console.log(`[prueba] ${mensaje}`);
const comprobar = (condicion, descripcion) => anotar(`${condicion ? '✔' : '✘'} ${descripcion}`);

/** Actores de la isla que siguen en pantalla (por su clase CSS). */
function actoresDeLaIsla() {
    const encontrados = [];
    const recorrer = actor => {
        if (actor.style_class?.split(' ').some(clase => clase.startsWith('isla-')))
            encontrados.push(actor.style_class);
        actor.get_children().forEach(recorrer);
    };
    recorrer(global.stage);
    return encontrados;
}

export default class PruebaIsla extends Extension {
    enable() {
        if (yaEjecutada)
            return;
        yaEjecutada = true;
        this._ejecutar()
            .catch(error => anotar(`✘ Error inesperado: ${error}\n${error.stack}`))
            .finally(() => anotar('FIN'));
    }

    disable() {}

    async _ejecutar() {
        await esperar(2500);
        const relojGnome = Main.panel.statusArea.dateMenu._clockDisplay;

        // ───── Activación ─────
        const info = Main.extensionManager.lookup(UUID_ISLA);
        comprobar(info?.state === ESTADO_ACTIVA, 'la isla se activa');
        const isla = info.stateObj;
        comprobar(Boolean(Main.panel.statusArea[UUID_ISLA]), 'la cápsula está en el panel');
        comprobar(!relojGnome.visible, 'el texto del reloj de Ubuntu está oculto');

        // ───── Funcionamiento ─────
        isla._controlador.agregarAlerta({
            tipo: 'notificacion',
            clave: 'prueba',
            duracionMs: 5000,
            datos: {titulo: 'Prueba', detalle: 'Mensaje de prueba', aplicacion: null},
        });
        await esperar(800);
        comprobar(isla._isla._tarjeta.visible, 'una alerta abre la tarjeta flotante');
        isla._controlador.descartarAlerta('prueba');
        await esperar(1000);

        // Morfosis con contenido que cambia de tamaño: volumen y la página de música.
        // aislado.sh revisa después que GNOME no avise de actores sin tamaño válido.
        isla._controlador.agregarAlerta({
            tipo: 'indicador',
            clave: 'indicador',
            duracionMs: 1500,
            sinCola: true,
            datos: {tipo: 'volumen', gicon: new Gio.ThemedIcon({name: 'audio-volume-high-symbolic'}), nivel: 0.6, maximo: 1},
        });
        await esperar(2500);
        comprobar(!isla._isla._tarjeta.visible, 'la alerta de volumen se abre y se cierra');

        isla._controlador.actualizarPista({
            titulo: 'Canción de prueba', artista: 'Artista', album: '', aplicacion: 'Reproductor',
            reproduciendo: true, duracionUs: 200_000_000, puedeBuscar: true, puedeAlternar: true,
            puedeSiguiente: true, puedeAnterior: true, puedeMostrar: false, urlCaratula: null,
            nombreBus: 'org.mpris.MediaPlayer2.prueba', entradaEscritorio: null,
        });
        isla._controlador.establecerActividadPreferida('musica');
        // Como el usuario: clic con la música en la cápsula → la isla se abre en Música.
        isla._isla._abrir();
        await esperar(1500);
        // Al pasar de canción, Brave vacía los datos un momento: la página de música no debe desaparecer.
        const pistaPrueba = isla._controlador._pista;
        isla._controlador.actualizarPista({...pistaPrueba, cargando: true, duracionUs: 0});
        await esperar(400);
        comprobar(isla._isla._expandida.paginaVisible === 'musica', 'al pasar de canción se queda en Música (esqueleto)');
        isla._controlador.actualizarPista(pistaPrueba);
        await esperar(400);
        isla._controlador.establecerExpandido(false);
        await esperar(1500);
        comprobar(!isla._isla._tarjeta.visible, 'la isla abierta en Música se cierra del todo');

        // Con la cápsula en la hora, la isla se abre en el calendario.
        isla._controlador.actualizarPista(null);
        isla._isla._abrir();
        await esperar(1200);
        comprobar(isla._isla._expandida.paginaVisible === 'calendario', 'desde la hora, la isla se abre en el calendario');

        // Tocar un día abre "Nuevo evento" (y cierra la isla); sin título no se guarda; Cancelar lo cierra.
        isla._isla._acciones.calendario.nuevoEvento(new Date());
        await esperar(1200);
        const dialogo = isla._isla._dialogo;
        comprobar(dialogo?.visible && !isla._isla._tarjeta.visible, 'tocar un día del calendario abre "Nuevo evento"');
        await dialogo?._guardar();
        comprobar(isla._isla._dialogo && dialogo._mensaje.visible, '"Nuevo evento" sin título pide el título y no se cierra');
        comprobar(dialogo?._cuentaRegresiva?.valor === false, '"Nuevo evento" ofrece la cuenta regresiva (apagada)');
        dialogo._cuentaRegresiva._mover(1);
        dialogo._titulo.texto.text = 'Navidad';
        if (dialogo) {
            const [x, y] = dialogo._botonGuardar.get_parent().get_parent().get_transformed_position();
            const panel = dialogo._botonGuardar.get_parent().get_parent();
            await this._capturar(isla, 'nuevo-evento', {x: x - 10, y: y - 10, ancho: panel.width + 20, alto: panel.height + 20});
        }
        dialogo?.close();
        await esperar(800);
        comprobar(!isla._isla._dialogo, 'Cancelar cierra "Nuevo evento"');

        // Cuenta regresiva en la página Calendario: "Faltan 12 días", y la × la quita.
        const hoy = new Date();
        const enDoce = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 12);
        const dos = numero => String(numero).padStart(2, '0');
        const linea = `${enDoce.getFullYear()}-${dos(enDoce.getMonth() + 1)}-${dos(enDoce.getDate())}|Navidad`;
        isla.getSettings().set_strv('cuentas-regresivas', [linea, '2000-01-01|Pasada']);
        isla._isla._paginaSolicitada = 'calendario';
        isla._controlador.establecerExpandido(true);
        await esperar(1200);
        const paginaCalendario = isla._isla._expandida._paginaCalendario;
        comprobar(paginaCalendario._cuenta.visible && paginaCalendario._cuentaDias.text === 'Faltan 12 días' &&
            paginaCalendario._cuentaTitulo.text === 'Navidad', 'la página Calendario muestra "Faltan 12 días · Navidad"');
        await this._capturar(isla, 'cuenta-regresiva');
        paginaCalendario._cuenta.get_child_at_index(1).emit('clicked', 1);
        await esperar(500);
        comprobar(isla.getSettings().get_strv('cuentas-regresivas').length === 0 && !paginaCalendario._cuenta.visible,
            'la × quita la cuenta regresiva');
        isla.getSettings().reset('cuentas-regresivas');
        isla._controlador.establecerExpandido(false);
        await esperar(1200);

        // Temporizador: arrastrar una rueda con el ratón la mueve y NO cierra la isla.
        isla._isla._paginaSolicitada = 'temporizador';
        isla._controlador.establecerExpandido(true);
        await esperar(1200);
        const selector = isla._isla._expandida._paginaTemporizador._selector;
        const raton = Clutter.get_default_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        const ahora = () => GLib.get_monotonic_time();
        raton.notify_absolute_motion(ahora(), 640, 500);
        await esperar(600);
        const [rx, ry] = selector._minutos.get_transformed_position();
        const [cx, cy] = [rx + selector._minutos.width / 2, ry + selector._minutos.height / 2];
        const minutosAntes = selector._minutos.valor;
        raton.notify_absolute_motion(ahora(), cx, cy);
        await esperar(200);
        raton.notify_button(ahora(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        for (let paso = 1; paso <= 8; paso++) {
            await esperar(20);
            raton.notify_absolute_motion(ahora(), cx, cy - paso * 8);
        }
        raton.notify_button(ahora(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        await esperar(900);
        comprobar(isla._controlador.estado === 'expandido' && selector._minutos.valor !== minutosAntes,
            'arrastrar una rueda del temporizador la mueve sin cerrar la isla');
        const elegidos = selector.segundos;
        isla._isla._expandida._paginaTemporizador._botonIniciar.emit('clicked', 1);
        await esperar(400);
        comprobar(isla._temporizador.resumen.totalMs === elegidos * 1000, '"Iniciar" usa la duración de las ruedas');
        isla._temporizador.cancelar();
        isla._controlador.establecerExpandido(false);
        await esperar(1200);

        // Grabación de pantalla: la cápsula muestra el contador y el indicador de GNOME se oculta.
        // (Aquí no existe el servicio de grabación real: sin la marca "arrancando", GNOME la
        // daría por fallida al instante.)
        Main.screenshotUI._screencastStarting = true;
        Main.screenshotUI._setScreencastInProgress(true);
        await esperar(1300);
        const pildora = isla._isla._boton.pildora;
        comprobar(pildora._grabacion.visible && pildora._tiempoGrabacion.text === '0:01',
            'grabando la pantalla, la cápsula muestra el contador');
        comprobar(!Main.panel.statusArea.screenRecording.container.visible, 'el indicador de grabación de GNOME se oculta');
        delete Main.screenshotUI._screencastStarting;
        isla._grabacion.detener();
        await esperar(800);
        comprobar(!pildora._grabacion.visible && Main.panel.statusArea.screenRecording.container.visible,
            'al detener, la cápsula vuelve y el indicador de GNOME también');

        // Aviso de la herramienta de captura (misma fuente que GNOME): alerta propia, no notificación.
        const fuenteCapturas = new MessageTray.Source({title: 'Captura de pantalla', iconName: 'screenshooter-symbolic'});
        Main.messageTray.add(fuenteCapturas);
        fuenteCapturas.addNotification(new MessageTray.Notification({
            source: fuenteCapturas, title: 'Grabación de pantalla guardada', isTransient: true,
        }));
        await esperar(800);
        comprobar(isla._controlador.alertaActual?.tipo === 'grabacion', 'el aviso de GNOME de grabación guardada se muestra como alerta propia');
        isla._controlador.descartarAlerta('grabacion');
        await esperar(1200);

        // Cambio de vista en la cápsula: morfosis contraer → círculo → florecer.
        const capsula = isla._isla._boton.pildora;
        isla._controlador.establecerActividadPreferida('hora');
        isla._controlador.actualizarPista({...pistaPrueba, reproduciendo: true});
        await esperar(1000);
        isla._isla._cambiarVista(+1);
        let anchoMinimo = Infinity;
        for (let paso = 0; paso < 12; paso++) {
            await esperar(25);
            anchoMinimo = Math.min(anchoMinimo, capsula.width);
        }
        await esperar(900);
        comprobar(anchoMinimo <= capsula.height + 6 && capsula._modo === 'musica' &&
            capsula._hijosDeContenido().every(hijo => hijo.opacity === 255 && hijo.scale_x === 1),
        'al deslizar, la cápsula pasa por un círculo y florece con el contenido nuevo nítido');

        // Arrastrar la cápsula: la vista de al lado se asoma siguiendo al puntero y solo se queda al soltar.
        const boton = isla._isla._boton;
        const [qx, qy] = capsula.get_transformed_position();
        const [ax, ay] = [qx + capsula.width / 2, qy + capsula.height / 2];
        const arrastrar = async (desde, hasta) => {
            for (let paso = 1; paso <= 8; paso++) {
                raton.notify_absolute_motion(ahora(), ax + desde + (hasta - desde) * paso / 8, ay);
                await esperar(20);
            }
        };
        const principal = () => isla._controlador._calcularActividades().principal;
        const vistaAntes = principal();
        raton.notify_absolute_motion(ahora(), ax, ay);
        await esperar(200);
        raton.notify_button(ahora(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        await arrastrar(0, 60);
        const progresoIda = boton.progresoAsomo;
        const vistaDeAlLado = boton.objetivoAsomo;
        await arrastrar(60, -20);
        const progresoVuelta = boton.progresoAsomo;
        raton.notify_button(ahora(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        await esperar(900);
        comprobar(progresoIda > 0.3 && progresoIda < 0.7 && progresoVuelta === 0 &&
            principal() === vistaAntes && !boton.asomoActivo,
        'arrastrar la cápsula asoma la vista de al lado y, al volver sin soltar, no cambia');

        raton.notify_absolute_motion(ahora(), ax, ay);
        await esperar(200);
        raton.notify_button(ahora(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        await arrastrar(0, 160);
        raton.notify_button(ahora(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        await esperar(1200);
        comprobar(Boolean(vistaDeAlLado) && principal() === vistaDeAlLado && !boton.asomoActivo &&
            boton._caja.visible && !Main.panel.statusArea.dateMenu.menu.isOpen,
        'al soltar pasada la mitad se queda la vista de al lado (aunque el puntero salga de la cápsula)');

        // Estilo: Liquid Glass por defecto; "Negro clásico" quita el vidrio al instante.
        const conVidrio = () => isla._isla._boton.has_style_class_name('isla-cristal') &&
            isla._isla._tarjeta.has_style_class_name('isla-cristal') &&
            isla._isla._boton._raiz.capas[0].vidrio.visible && isla._isla._tarjeta._vidrio.visible &&
            isla._isla._boton._raiz.capas[0].luz.visible && isla._isla._tarjeta._luz.visible;
        const vidrioAlEmpezar = conVidrio();
        isla.getSettings().set_string('estilo-isla', 'clasico');
        await esperar(300);
        const sinVidrio = !isla._isla._boton.has_style_class_name('isla-cristal') &&
            !isla._isla._boton._raiz.capas[0].vidrio.visible && !isla._isla._tarjeta._vidrio.visible &&
            !isla._isla._boton._raiz.capas[0].luz.visible && !isla._isla._tarjeta._luz.visible;
        isla.getSettings().set_string('estilo-isla', 'cristal');
        await esperar(300);
        comprobar(vidrioAlEmpezar && sinVidrio && conVidrio(), 'el estilo Liquid Glass se aplica por defecto y se puede cambiar a negro clásico');

        // Luz que sigue al puntero: se enciende con el puntero encima de la cápsula y se apaga al salir.
        const luzCapsula = isla._isla._boton._raiz.capas[0].luz;
        const [luzX, luzY] = capsula.get_transformed_position();
        raton.notify_absolute_motion(ahora(), luzX + 12, luzY + capsula.height / 2);
        await esperar(500);
        const encendida = luzCapsula._intensidad > 0.9;
        raton.notify_absolute_motion(ahora(), 640, 500);
        await esperar(900);
        comprobar(encendida && luzCapsula._intensidad < 0.05, 'la luz del vidrio se enciende con el puntero encima y se apaga al salir');

        // Color de la canción: con Liquid Glass la cápsula se tiñe; con negro clásico, no.
        const tinteCapsula = isla._isla._boton._raiz.capas[0].tinte;
        isla._controlador.establecerActividadPreferida('musica');
        isla._controlador.actualizarPista({...pistaPrueba, reproduciendo: true, colorPortada: {r: 160, g: 100, b: 40}});
        await esperar(900);
        const teñida = tinteCapsula.color !== null;
        isla.getSettings().set_string('estilo-isla', 'clasico');
        await esperar(900);
        const sinTinte = tinteCapsula.color === null;
        isla.getSettings().set_string('estilo-isla', 'cristal');
        isla._controlador.actualizarPista({...pistaPrueba, reproduciendo: true});
        await esperar(900);
        comprobar(teñida && sinTinte, 'con Liquid Glass la cápsula toma el color de la canción; con negro clásico, no');

        // Ajuste "Cambiar al instante" (el arrastre de la 1.0): sin asomo; al soltar cambia por el círculo.
        const configuracion = isla.getSettings();
        configuracion.set_string('arrastre-capsula', 'cambiar');
        await esperar(300);
        const {vistas} = isla._controlador._calcularActividades();
        const vistaAntesDirecto = principal();
        const esperada = vistas[vistas.indexOf(vistaAntesDirecto) - 1] ?? vistaAntesDirecto;
        const [bx, by] = capsula.get_transformed_position();
        const [mx, my] = [bx + capsula.width / 2, by + capsula.height / 2];
        raton.notify_absolute_motion(ahora(), mx, my);
        await esperar(200);
        raton.notify_button(ahora(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        for (let paso = 1; paso <= 8; paso++) {
            raton.notify_absolute_motion(ahora(), mx + paso * 7, my);
            await esperar(20);
        }
        const sinAsomo = !boton.asomoActivo && capsula.translation_x > 0;
        raton.notify_button(ahora(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        await esperar(1200);
        comprobar(sinAsomo && principal() === esperada && capsula.translation_x === 0,
            'con "Cambiar al instante", arrastrar estira la cápsula y al soltar cambia de vista como en la 1.0');
        configuracion.set_string('arrastre-capsula', 'asomar');

        // Llamada sonando (WhatsApp con botones): alerta propia; el botón verde pulsa "Contestar".
        let botonPulsado = null;
        const fuenteLlamada = new MessageTray.Source({title: 'WhatsApp Web', iconName: 'call-start-symbolic'});
        Main.messageTray.add(fuenteLlamada);
        const avisoLlamada = new MessageTray.Notification({
            source: fuenteLlamada, title: 'Ana', body: 'web.whatsapp.com\nLlamada de voz entrante',
        });
        avisoLlamada.addAction('Rechazar', () => {
            botonPulsado = 'rechazar';
        });
        avisoLlamada.addAction('Contestar', () => {
            botonPulsado = 'contestar';
        });
        fuenteLlamada.addNotification(avisoLlamada);
        await esperar(1200);
        comprobar(isla._controlador.alertaActual?.tipo === 'llamada', 'una llamada de WhatsApp sale como llamada entrante');
        const botonContestar = isla._isla._alertas.llamada.vista._botonContestar;
        const [lx, ly] = botonContestar.get_transformed_position();
        raton.notify_absolute_motion(ahora(), lx + botonContestar.width / 2, ly + botonContestar.height / 2);
        await esperar(200);
        raton.notify_button(ahora(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        await esperar(80);
        raton.notify_button(ahora(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        await esperar(800);
        comprobar(botonPulsado === 'contestar' && isla._controlador.alertaActual?.tipo !== 'llamada',
            'el botón verde de la isla contesta con el botón del aviso');
        raton.notify_absolute_motion(ahora(), 640, 500);

        // Llamada en curso: la cápsula la muestra y al tocarla se abre su página.
        isla._controlador.actualizarLlamada({enLlamada: true, id: 'meet', nombre: 'Google Meet', transcurridoMs: 5000, silenciado: false});
        await esperar(1000);
        isla._isla._abrir();
        await esperar(1200);
        comprobar(capsula.modo === 'llamada' && isla._isla._expandida.paginaVisible === 'llamada',
            'en llamada, la cápsula muestra el contador y abre la página de la llamada');
        isla._controlador.establecerExpandido(false);
        isla._controlador.actualizarLlamada({enLlamada: false, id: null, nombre: '', transcurridoMs: 0, silenciado: false});
        await esperar(1200);

        // Audio de WhatsApp (como lo manda Brave): vista y página propias, solo reproducir/pausa.
        isla._controlador.actualizarAudio({
            ...pistaPrueba, reproduciendo: true, titulo: 'web.whatsapp.com', artista: '', duracionUs: 30000000,
            tipo: 'audio', appAudio: {id: 'whatsapp', nombre: 'WhatsApp', entradasEscritorio: []},
        });
        await esperar(1200);
        // (Con notificaciones sin ver, la isla se abriría en ellas: se pide la página directamente.)
        isla._isla._paginaSolicitada = 'audio';
        isla._controlador.establecerExpandido(true);
        await esperar(1200);
        const paginaAudio = isla._isla._expandida._paginaAudio;
        comprobar(capsula.modo === 'audio' && isla._isla._expandida.paginaVisible === 'audio' &&
            !paginaAudio._botonSiguiente.visible && paginaAudio._titulo.text === 'Audio de WhatsApp',
        'un audio de WhatsApp tiene su propia vista y página (sin anterior ni siguiente), aparte de la música');
        isla._controlador.establecerExpandido(false);
        isla._controlador.actualizarAudio(null);
        await esperar(1200);

        // Una llamada que suena y se oculta queda en el círculo; al tocarlo, vuelve.
        isla._controlador.registrarLlamadaEntrante({clave: 'llamada-prueba', datos: {
            titulo: 'Ana', aplicacion: {id: 'whatsapp', nombre: 'WhatsApp'}, llamada: {esVideo: false, contestar: null, rechazar: null},
        }});
        await esperar(1000);
        isla._isla._descartarDeslizando();
        await esperar(1200);
        const enCirculo = isla._isla._boton.burbuja.tipo === 'llamada-entrante';
        isla._controlador.mostrarLlamadaEntrante();
        await esperar(800);
        comprobar(enCirculo && isla._controlador.alertaActual?.clave === 'llamada-prueba',
            'una llamada que suena y se oculta queda en el círculo, y vuelve al tocarlo');
        isla._controlador.quitarLlamadaEntrante('llamada-prueba');
        await esperar(1200);

        // "No molestar" por la vía real (lo mismo que el interruptor de Ajustes rápidos).
        const notificaciones = new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'});
        notificaciones.set_boolean('show-banners', false);
        await esperar(800);
        const alerta = isla._controlador.alertaActual;
        comprobar(alerta?.tipo === 'modo' && alerta.datos.activo, 'activar "No molestar" muestra su aviso');
        await esperar(2500);
        // Por defecto, "No molestar" también silencia la isla.
        GLib.spawn_async(null, ['notify-send', '-a', 'Brave Web Browser', 'Ana', 'web.whatsapp.com\nHola'],
            null, GLib.SpawnFlags.SEARCH_PATH, null);
        await esperar(1200);
        comprobar(isla._controlador.alertaActual?.tipo !== 'notificacion', 'con "No molestar", un mensaje no aparece en la isla');
        notificaciones.set_boolean('show-banners', true);
        await esperar(3000);

        // Un mensaje de WhatsApp (por la vía real) y después el usuario abre WhatsApp: sale de la isla.
        GLib.spawn_async(null, ['notify-send', '-a', 'Brave Web Browser', 'Luis', 'web.whatsapp.com\nHola'],
            null, GLib.SpawnFlags.SEARCH_PATH, null);
        await esperar(1200);
        const deWhatsapp = () => isla._controlador.notificacionesRecientes.filter(n => n.aplicacion?.id === 'whatsapp');
        comprobar(deWhatsapp().length > 0, 'un mensaje de WhatsApp queda en la lista de notificaciones');
        isla._alCambiarVentanaActiva({titulo: 'Archivos', idApp: 'org.gnome.Nautilus.desktop'});
        isla._alCambiarVentanaActiva({titulo: '(1) WhatsApp - Brave', idApp: 'brave-browser.desktop'});
        await esperar(300);
        comprobar(deWhatsapp().length === 0, 'al abrir WhatsApp, sus mensajes salen de la isla');

        // Responder desde la isla: un puente falso en el bus (en lugar del navegador) recibe la respuesta.
        const recibidas = [];
        const puenteFalso = Gio.DBusExportedObject.wrapJSObject(`<node>
            <interface name="io.github.juniorarias02.IslaDinamica.Respuestas">
              <method name="Responder"><arg type="s" direction="in"/><arg type="s" direction="in"/></method>
            </interface></node>`, {Responder: (chat, texto) => recibidas.push([chat, texto])});
        puenteFalso.export(Gio.DBus.session, '/io/github/juniorarias02/IslaDinamica/Respuestas');
        const idPuente = Gio.bus_own_name_on_connection(Gio.DBus.session,
            'io.github.juniorarias02.IslaDinamica.Respuestas', Gio.BusNameOwnerFlags.NONE, null, null);
        GLib.spawn_async(null, ['notify-send', '-a', 'Brave Web Browser', 'Luis', 'web.whatsapp.com\n¿Vienes?'],
            null, GLib.SpawnFlags.SEARCH_PATH, null);
        await esperar(1500);
        const alertaMensaje = Object.values(isla._isla._alertas).find(({vista}) => vista._botonResponder)?.vista;
        comprobar(isla._controlador.alertaActual?.tipo === 'notificacion' && alertaMensaje?._botonResponder.visible === true,
            'el aviso de un mensaje de WhatsApp también tiene el botón para responder');
        const filaWhatsapp = () => isla._isla._expandida._paginaNotificaciones._filas
            .find(fila => fila.visible && fila._grupo?.ultima.aplicacion?.id === 'whatsapp');
        comprobar(filaWhatsapp()?._botonResponder.visible === true,
            'con el navegador conectado, los chats de WhatsApp tienen el botón para responder');
        filaWhatsapp()?._botonResponder.emit('clicked', 1);
        await esperar(500);
        const dialogoRespuesta = isla._isla._dialogo;
        comprobar(dialogoRespuesta?._campo !== undefined, 'el botón abre la ventanita para responder');
        if (dialogoRespuesta?._campo) {
            await dialogoRespuesta._enviar();
            comprobar(dialogoRespuesta._mensaje.visible, 'responder vacío pide el texto');
            dialogoRespuesta._campo.texto.text = '  Ya voy  ';
            await dialogoRespuesta._enviar();
            await esperar(800);
        }
        comprobar(recibidas.length === 1 && recibidas[0][0] === 'Luis' && recibidas[0][1] === 'Ya voy' &&
            !isla._isla._dialogo && deWhatsapp().length === 0,
            'la respuesta llega al navegador, la ventanita se cierra y el chat sale de la lista');
        // Responder dentro de la isla (ajuste "Responder en" → "La isla").
        isla.getSettings().set_string('modo-respuesta', 'isla');
        GLib.spawn_async(null, ['notify-send', '-a', 'Brave Web Browser', 'Ana', 'web.whatsapp.com\n¿Comemos?'],
            null, GLib.SpawnFlags.SEARCH_PATH, null);
        await esperar(1500);
        const filaAna = () => isla._isla._expandida._paginaNotificaciones._filas
            .find(fila => fila.visible && fila._grupo?.ultima.titulo === 'Ana');
        filaAna()?._botonResponder.emit('clicked', 1);
        await esperar(900);
        const enIsla = isla._isla._vistaRespuesta;
        const tarjeta = isla._isla._tarjeta;
        comprobar(isla._isla._respondiendo && tarjeta._contenido === enIsla && !isla._isla._dialogo &&
            global.stage.key_focus === enIsla.foco, 'en modo discreto se escribe dentro de la isla, sin ventana');
        const altoUnaLinea = tarjeta.height;
        enIsla._campo.texto.text = 'Sí, a las dos en el sitio de siempre, pero llego un poco tarde porque salgo de una reunión larga';
        await esperar(900);
        comprobar(tarjeta.height > altoUnaLinea + 10, 'con mucho texto, la isla crece hacia abajo');
        await enIsla._enviar();
        await esperar(900);
        comprobar(recibidas.length === 2 && recibidas[1][0] === 'Ana' && !isla._isla._respondiendo &&
            !isla._isla._agarreRespuesta.grabbed && !tarjeta.visible,
            'enviar desde la isla manda la respuesta, suelta el teclado y cierra la isla');
        isla.getSettings().reset('modo-respuesta');

        // Historial del portapapeles: apagado no guarda nada; encendido, las últimas 10 copias.
        const {default: St} = await import('gi://St');
        const {default: Cairo} = await import('cairo');
        const portapapelesGnome = St.Clipboard.get_default();
        const copiarTexto = async texto => {
            portapapelesGnome.set_text(St.ClipboardType.CLIPBOARD, texto);
            await esperar(500);
        };
        await copiarTexto('sin historial');
        comprobar(isla._historialPortapapeles.entradas.length === 0, 'con el historial apagado, lo copiado no se guarda');
        isla.getSettings().set_boolean('historial-portapapeles', true);
        for (let i = 1; i <= 11; i++)
            await copiarTexto(`copia ${i}`);
        const superficie = new Cairo.ImageSurface(Cairo.Format.ARGB32, 64, 40);
        const pincel = new Cairo.Context(superficie);
        pincel.setSourceRGB(0.2, 0.6, 1);
        pincel.paint();
        pincel.$dispose();
        const rutaPng = GLib.build_filenamev([GLib.get_tmp_dir(), `isla-prueba-${GLib.get_monotonic_time()}.png`]);
        superficie.writeToPNG(rutaPng);
        const [, bytesPng] = GLib.file_get_contents(rutaPng);
        GLib.unlink(rutaPng);
        portapapelesGnome.set_content(St.ClipboardType.CLIPBOARD, 'image/png', new GLib.Bytes(bytesPng));
        await esperar(600);
        const historialCopias = isla._historialPortapapeles.entradas;
        comprobar(historialCopias.length === 10 && historialCopias[0].tipo === 'imagen' && historialCopias[1].texto === 'copia 11' &&
            !historialCopias.some(entrada => entrada.texto === 'copia 2'),
        'el historial guarda las últimas 10 copias, la imagen también, y se va la más vieja');
        // Los bytes de la imagen siguen válidos aunque GNOME suelte los suyos (se llena la memoria
        // liberada con otros datos y se compara).
        for (let i = 0; i < 200; i++)
            new GLib.Bytes(new Uint8Array(bytesPng.length).fill(7)).get_size();
        System.gc();
        await esperar(100);
        const guardada = historialCopias[0].imagen?.bytes?.toArray?.() ?? new Uint8Array();
        comprobar(guardada.length === bytesPng.length && guardada.every((byte, i) => byte === bytesPng[i]),
            'la imagen guardada sigue intacta después');
        isla._isla._paginaSolicitada = 'portapapeles';
        isla._controlador.establecerExpandido(true);
        await esperar(900);
        comprobar(isla._isla._expandida.paginaVisible === 'portapapeles' &&
            isla._isla._expandida._paginaPortapapeles._filas.filter(fila => fila.visible).length === 10,
        'la página Portapapeles muestra las copias');
        const filaCopia5 = isla._isla._expandida._paginaPortapapeles._filas.find(fila => fila._entrada?.texto === 'copia 5');
        filaCopia5?.get_child_at_index(0).emit('clicked', 1);
        await esperar(600);
        const pegado = await new Promise(listo => portapapelesGnome.get_text(St.ClipboardType.CLIPBOARD, (_p, texto) => listo(texto)));
        comprobar(pegado === 'copia 5' && isla._historialPortapapeles.entradas[0].texto === 'copia 5' &&
            isla._historialPortapapeles.entradas.length === 10 && isla._controlador.estado !== 'expandido',
        'tocar una copia la vuelve a poner para pegar, sin repetirla, y la isla se cierra');
        // Una app que copia muy seguido y se cierra a media copia (el aviso de memoria, si lo
        // hubiera, lo detecta aislado.sh al final).
        for (let ronda = 0; ronda < 3; ronda++) {
            const copiona = Meta.WaylandClient.new_subprocess(global.context, new Gio.SubprocessLauncher({flags: Gio.SubprocessFlags.NONE}),
                ['gjs', '-m', GLib.build_filenamev([this.path, 'copiaRapida.js'])]);
            await new Promise(listo => copiona.get_subprocess().wait_async(null, () => listo()));
            await esperar(500);
        }
        comprobar(isla._historialPortapapeles.entradas.length > 0, 'una app que copia muy seguido y se cierra de golpe no rompe el historial');
        isla.getSettings().reset('historial-portapapeles');
        await esperar(300);
        comprobar(isla._historialPortapapeles.entradas.length === 0, 'apagar el historial borra lo guardado');

        await this._probarBandeja(isla, portapapelesGnome);
        await this._probarNotas(isla, portapapelesGnome);
        await this._probarDescargas(isla);
        await this._probarSeguroApertura(isla);
        await this._probarCelular(isla);
        await this._probarTerminalYSonido(isla);
        await this._probarAvisosEquipo(isla);
        await this._probarFlechas(isla);
        await this._probarWidgetMusica(isla);
        await this._probarCapturas(isla);

        Gio.bus_unown_name(idPuente);
        puenteFalso.unexport();
        await esperar(500);
        comprobar(!isla._controlador._respuestasListas, 'sin el navegador, el botón para responder se va');

        // Caducidad: con "1 hora", un aviso de hace 2 horas sale al momento.
        configuracion.set_int('caducidad-notificaciones-min', 0);
        await esperar(200);
        isla._controlador.registrarNotificacion({
            id: 'vieja', titulo: 'Vieja', detalle: '', aplicacion: {id: null, nombre: 'Prueba', esChat: false},
            claveConversacion: 'Prueba|Vieja', marcaTiempoMs: Date.now() - 2 * 60 * 60 * 1000,
        });
        configuracion.set_int('caducidad-notificaciones-min', 60);
        await esperar(300);
        comprobar(!isla._controlador.notificacionesRecientes.some(n => n.id === 'vieja'),
            'el ajuste "Quitar de la lista después de" quita los avisos viejos');

        // Menú del clic derecho y ventana de ajustes.
        isla._isla._abrirMenu();
        await esperar(400);
        comprobar(isla._isla._menu.abierto, 'el clic derecho abre el menú');
        isla._isla._menu.alternar();
        await esperar(400);
        isla._isla._acciones.abrirAjustes();
        let ventanaAjustes = false;
        for (let intento = 0; intento < 20 && !ventanaAjustes; intento++) {
            await esperar(500);
            ventanaAjustes = global.get_window_actors().some(a => a.meta_window.get_title() === 'Isla Dinámica');
        }
        comprobar(ventanaAjustes, '"Ajustes de la isla" abre la ventana de ajustes');

        isla._controlador.actualizarPrivacidad({microfono: true, camara: false, pantalla: false});
        await esperar(300);
        comprobar(isla._isla._boton.pildora._puntosPrivacidad.microfono.visible, 'se ve el punto del micrófono');

        // Brillo: una barra por monitor externo (como si ddcutil hubiera encontrado dos).
        isla._controles._ponerExternas([
            {id: 'ddc-91', nombre: 'Monitor A', nivel: 0.4},
            {id: 'ddc-92', nombre: 'Monitor B', nivel: 0.8},
        ]);
        await esperar(300);
        const brillos = isla._isla._expandida._paginaControles._brillos;
        comprobar(brillos.has('ddc-91') && brillos.has('ddc-92'), 'cada monitor externo tiene su barra de brillo');
        const monitoresDdc = isla._monitoresDdc;

        // AirPods: el derecho se queda sin batería. Paquete AAP de batería con el izquierdo al 80 %
        // y el derecho "desconectado": se queda con su último nivel (30 %), en gris.
        const rutaAirpods = '/prueba/airpods';
        const bateria = (...piezas) => Uint8Array.from([0x04, 0x00, 0x04, 0x00, 0x04, 0x00, piezas.length, ...piezas.flat()]);
        isla._airpods._procesar(rutaAirpods, bateria([0x04, 0x01, 80, 0x02, 0x01], [0x02, 0x01, 30, 0x02, 0x01]));
        isla._airpods._procesar(rutaAirpods, bateria([0x04, 0x01, 80, 0x02, 0x01], [0x02, 0x01, 0xFF, 0x04, 0x01]));
        const estadoAirpods = isla._airpods.estado(rutaAirpods);
        comprobar(estadoAirpods?.derecho?.conectada === false && estadoAirpods.derecho.nivel === 30 &&
            estadoAirpods.izquierdo?.conectada === true, 'un auricular apagado guarda su último nivel, sin conexión');
        const {BateriasAirPods} = await import(`file://${Main.extensionManager.lookup(UUID_ISLA).path}/modulos/ui/componentes/bateriasAirpods.js`);
        const anillos = new BateriasAirPods();
        Main.layoutManager.uiGroup.add_child(anillos);
        anillos.actualizar(estadoAirpods);
        await esperar(600);
        const [izquierdo, derecho] = anillos.get_children();
        comprobar(izquierdo.opacity === 255 && derecho.visible && derecho.opacity < 128,
            'el auricular sin conexión se ve apagado y el otro normal');
        anillos.destroy();
        isla._airpods._estados.delete(rutaAirpods);

        // ───── Desactivación: no debe quedar nada ─────
        Main.extensionManager.disableExtension(UUID_ISLA);
        await esperar(800);
        comprobar(Boolean(monitoresDdc?._cancelable.is_cancelled()) && !isla._monitoresDdc && !monitoresDdc._proceso,
            'al desactivar, el brillo de los monitores se suelta (sin ddcutil corriendo)');
        comprobar(!Main.panel.statusArea[UUID_ISLA], 'al desactivar, la cápsula sale del panel');
        const receptorAbierto = () => global.get_window_actors().some(a => a.meta_window.get_title() === 'Isla Dinámica · bandeja');
        for (let intento = 0; intento < 10 && receptorAbierto(); intento++)
            await esperar(300);
        comprobar(!isla._receptor && !receptorAbierto(), 'al desactivar, el receptor de la bandeja se cierra');
        comprobar(relojGnome.visible, 'al desactivar, el reloj de Ubuntu vuelve');
        comprobar(!Object.prototype.hasOwnProperty.call(Main.messageTray, '_showNotification'),
            'al desactivar, las notificaciones vuelven a GNOME');
        comprobar(!Object.prototype.hasOwnProperty.call(Main.osdWindowManager, 'show') &&
            !Object.prototype.hasOwnProperty.call(Main.osdWindowManager, 'showAll'),
        'al desactivar, el volumen y el brillo vuelven a GNOME');
        const restos = actoresDeLaIsla();
        comprobar(restos.length === 0, `al desactivar no quedan actores de la isla${restos.length ? `: ${restos.join(', ')}` : ''}`);

        // ───── Reactivación ─────
        Main.extensionManager.enableExtension(UUID_ISLA);
        await esperar(1000);
        comprobar(Main.extensionManager.lookup(UUID_ISLA)?.state === ESTADO_ACTIVA, 'se vuelve a activar sin errores');
    }

    /**
     * Bandeja de archivos, de punta a punta: una ventana GTK arrastra un archivo con un ratón
     * simulado hasta la isla, que crece, lo recibe y lo guarda; tocarlo lo copia.
     */
    async _probarBandeja(isla, portapapelesGnome) {
        const {default: St} = await import('gi://St');
        Main.overview.hide();
        let receptorListo = false;
        for (let intento = 0; intento < 20 && !receptorListo; intento++) {
            await esperar(300);
            receptorListo = Boolean(isla._receptor?._ventana?.get_compositor_private());
        }
        comprobar(receptorListo && isla._receptor._ventana.get_window_type() === Meta.WindowType.DOCK &&
            isla._receptor._ventana.get_compositor_private().opacity === 0,
        'la bandeja tiene su receptor (invisible y sin foco)');

        const rutaArchivo = GLib.build_filenamev([GLib.get_tmp_dir(), `isla-bandeja-${GLib.get_monotonic_time()}.txt`]);
        GLib.file_set_contents(rutaArchivo, 'hola');
        const uri = Gio.File.new_for_path(rutaArchivo).get_uri();
        const lanzador = new Gio.SubprocessLauncher({flags: Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE});
        const cliente = Meta.WaylandClient.new_subprocess(global.context, lanzador,
            ['gjs', '-m', GLib.build_filenamev([this.path, 'origenArrastre.js']), uri]);
        // Lo que la ventana de prueba recibe al sacar archivos de la bandeja.
        const recibidos = [];
        const lector = new Gio.DataInputStream({base_stream: cliente.get_subprocess().get_stdout_pipe()});
        const leer = () => lector.read_line_async(GLib.PRIORITY_DEFAULT, null, (_l, resultado) => {
            try {
                const [linea] = lector.read_line_finish_utf8(resultado);
                if (linea === null)
                    return;
                recibidos.push(linea);
                leer();
            } catch {
                // La ventana de prueba se cerró.
            }
        });
        leer();
        let origen = null;
        for (let intento = 0; intento < 20 && !origen; intento++) {
            await esperar(300);
            origen = global.get_window_actors().map(a => a.meta_window)
                .find(v => cliente.owns_window(v) && v.get_frame_rect().width > 0) ?? null;
        }
        if (!origen) {
            comprobar(false, 'la ventana de prueba para arrastrar se abre');
            return;
        }
        await esperar(600);

        const puntero = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        const ahora = () => GLib.get_monotonic_time();
        const mover = async (x, y, ms = 30) => {
            puntero.notify_absolute_motion(ahora(), x, y);
            await esperar(ms);
        };
        const boton = async estado => {
            puntero.notify_button(ahora(), Clutter.BUTTON_PRIMARY, estado);
            await esperar(150);
        };
        const marco = origen.get_frame_rect();
        const desdeX = marco.x + marco.width / 2, desdeY = marco.y + marco.height / 2;
        // Un clic primero: la ventana pasa al frente (como al ir a buscar el archivo).
        await mover(desdeX - 5, desdeY, 300);
        await mover(desdeX, desdeY, 300);
        await boton(Clutter.ButtonState.PRESSED);
        await boton(Clutter.ButtonState.RELEASED);
        await esperar(300);

        const capsula = isla._isla._boton.pildora.obtenerRectangulo();
        const hastaX = capsula.x + capsula.ancho / 2, hastaY = capsula.y + capsula.alto / 2;
        await boton(Clutter.ButtonState.PRESSED);
        for (let paso = 1; paso <= 30; paso++)
            await mover(desdeX + (hastaX - desdeX) * paso / 30, desdeY + (hastaY - desdeY) * paso / 30);
        for (let paso = 0; paso < 6; paso++)
            await mover(hastaX + (paso % 2 ? 2 : -2), hastaY, 80);
        await esperar(700);
        const alertaSoltar = isla._controlador._alertaActual;
        const altoCapsula = capsula.alto;
        comprobar(alertaSoltar?.tipo === 'bandeja' && alertaSoltar.datos.fase === 'soltar' &&
            isla._isla._tarjeta.visible && isla._isla._tarjeta.height > altoCapsula * 2,
        'con un archivo encima, la isla crece: "Suéltalo aquí"');
        await this._capturar(isla, 'bandeja-soltar');

        // El icono del arrastre se ve encima de la isla (GNOME lo dibuja por debajo).
        const icono = isla._isla._iconoArrastre;
        const capa = Main.layoutManager.uiGroup.get_children();
        const original = icono._original;
        comprobar(icono._copia && capa.indexOf(icono._copia) > capa.indexOf(isla._isla._tarjeta) &&
            original?.opacity === 0 && icono._atraccion > 0.99,
        'el icono del archivo se ve encima de la isla (no detrás), atraído hacia ella');
        // Fuera de la isla, sin soltar: vuelve el icono de GNOME.
        await mover(hastaX, hastaY + 260, 60);
        await mover(hastaX, hastaY + 300, 400);
        comprobar(!icono._copia && original?.opacity === 255, 'al salir de la isla sin soltar, vuelve el icono de siempre');
        for (let paso = 1; paso <= 6; paso++)
            await mover(hastaX, hastaY + 300 - 50 * paso, 40);
        for (let paso = 0; paso < 4; paso++)
            await mover(hastaX + (paso % 2 ? 2 : -2), hastaY, 80);
        await esperar(300);
        comprobar(Boolean(icono._copia), 'y al volver, otra vez encima');

        const fotos = GLib.getenv('CAPTURAS_BANDEJA') ? [0, 60, 120, 200, 320, 600] : [];
        // Durante el vuelo, dónde está el centro del icono en cada fotograma (con x/y, que se
        // ponen al instante; la posición transformada se actualiza al dibujar).
        const recorrido = [];
        const copiaEnVuelo = icono._copia;
        const idFotograma = copiaEnVuelo.connect('notify::x', () => recorrido.push(
            [copiaEnVuelo.x + copiaEnVuelo.width / 2, copiaEnVuelo.y + copiaEnVuelo.height / 2]));
        // Al llegar, la copia se destruye (y con ella su señal).
        let copiaDestruida = false;
        copiaEnVuelo.connect('destroy', () => {
            copiaDestruida = true;
        });
        await boton(Clutter.ButtonState.RELEASED);
        let antes = 0;
        for (const [numero, ms] of fotos.entries()) {
            await esperar(ms - antes);
            antes = ms;
            await this._capturar(isla, `bandeja-vuelo-${numero}`, {x: hastaX - 220, y: 0, ancho: 440, alto: 220});
        }
        await esperar(900 - antes);
        if (!copiaDestruida)
            copiaEnVuelo.disconnect(idFotograma);
        const vistaBandeja = isla._isla._alertas.bandeja.vista;
        {
            const [mx, my] = vistaBandeja.miniatura.get_transformed_position();
            const [ma, mal] = vistaBandeja.miniatura.get_transformed_size();
            const llegada = recorrido.at(-1) ?? [Infinity, Infinity];
            const distancia = Math.hypot(llegada[0] - (mx + ma / 2), llegada[1] - (my + mal / 2));
            comprobar(recorrido.length >= 8 && recorrido.every(([x, y]) => Number.isFinite(x + y) && x > 1 && y > 1) &&
                distancia < 6,
            `el vuelo pasa por ${recorrido.length} fotogramas, sin saltos, y acaba sobre la miniatura (a ${distancia.toFixed(1)} px)`);
        }
        comprobar(!icono._copia && !icono.esperando && vistaBandeja.miniatura.opacity === 255 && !icono._original,
            'al soltar, el icono vuela hasta la miniatura de "En la bandeja" y se funde con ella');
        const grupo = isla._bandeja.entradas[0];
        comprobar(grupo?.archivos.length === 1 && grupo.archivos[0].ruta === uri &&
            grupo.archivos[0].nombre === GLib.path_get_basename(rutaArchivo),
        'al soltarlo, la bandeja lo guarda');
        comprobar(isla._controlador._alertaActual?.datos?.fase === 'guardado', 'y la isla dice "En la bandeja"');
        await this._capturar(isla, 'bandeja-guardado');
        comprobar(!islaApartada(isla), 'después, la isla y el panel vuelven a recibir clics');

        isla._controlador.descartarAlerta('bandeja');
        isla._isla._paginaSolicitada = 'bandeja';
        isla._controlador.establecerExpandido(true);
        await esperar(900);
        comprobar(isla._isla._expandida.paginaVisible === 'bandeja', 'la página Bandeja muestra lo guardado');
        await this._capturar(isla, 'bandeja-pagina');

        // Sacarlo arrastrando: con el puntero en la fila, el receptor se pone debajo y la
        // arrastra hasta la ventana de prueba.
        const filaDe = () => isla._isla._expandida._paginaBandeja._filas[0].get_child_at_index(0);
        const centroDeFila = () => {
            const [x, y] = filaDe().get_transformed_position();
            const [ancho, alto] = filaDe().get_transformed_size();
            return [x + ancho / 3, y + alto / 2];
        };
        let [filaX, filaY] = centroDeFila();
        await mover(filaX - 4, filaY - 30, 200);
        await mover(filaX - 2, filaY, 200);
        await mover(filaX, filaY, 500);
        comprobar(isla._receptor?._ofreciendo && islaApartada(isla), 'con el puntero en una fila, se puede arrastrar');
        await esperar(isla.getSettings().get_int('tiempo-cierre-ms') + 500);
        comprobar(isla._controlador.estado === 'expandido', 'y la isla no se cierra mientras el puntero está en ella');
        await boton(Clutter.ButtonState.PRESSED);
        const marcoDestino = origen.get_frame_rect();
        const destinoX = marcoDestino.x + marcoDestino.width / 2, destinoY = marcoDestino.y + marcoDestino.height / 2;
        for (let paso = 1; paso <= 30; paso++)
            await mover(filaX + (destinoX - filaX) * paso / 30, filaY + (destinoY - filaY) * paso / 30);
        for (let paso = 0; paso < 6; paso++)
            await mover(destinoX + (paso % 2 ? 2 : -2), destinoY, 80);
        comprobar(isla._receptor?._sacando && isla._controlador.estado !== 'expandido' &&
            isla._controlador._alertaActual?.datos?.fase !== 'soltar',
        'al arrastrarla, la isla se cierra (y no se recibe a sí misma)');
        await boton(Clutter.ButtonState.RELEASED);
        await esperar(900);
        comprobar(recibidos.includes(`recibido ${uri}`) && !isla._receptor?._sacando && !islaApartada(isla),
            'al soltarla en otra app, el archivo llega allí');
        comprobar(isla._bandeja.entradas.length === 1, 'y sigue en la bandeja');

        // Un clic en la fila (sin arrastrar) la copia.
        isla._isla._paginaSolicitada = 'bandeja';
        isla._controlador.establecerExpandido(true);
        await esperar(900);
        [filaX, filaY] = centroDeFila();
        await mover(filaX - 2, filaY - 30, 200);
        await mover(filaX, filaY, 500);
        await boton(Clutter.ButtonState.PRESSED);
        await boton(Clutter.ButtonState.RELEASED);
        await esperar(500);
        const copiado = await new Promise(listo => portapapelesGnome.get_content(St.ClipboardType.CLIPBOARD, 'text/uri-list',
            (_p, bytes) => listo(new TextDecoder().decode(bytes?.get_data() ?? new Uint8Array()))));
        comprobar(copiado.trim() === uri && isla._controlador.estado !== 'expandido',
            'tocarlo lo copia para pegarlo en otro sitio y la isla se cierra');
        comprobar(!isla._receptor?._ofreciendo && !islaApartada(isla), 'con la isla cerrada, la fila ya no se ofrece');

        isla.getSettings().set_boolean('bandeja-archivos', false);
        await esperar(500);
        comprobar(!isla._receptor && isla._bandeja.entradas.length === 0, 'apagar la bandeja la vacía y cierra su receptor');
        isla.getSettings().reset('bandeja-archivos');
        await esperar(800);

        intentarCerrar(cliente);
        puntero.run_dispose?.();
        GLib.unlink(rutaArchivo);
    }

    /**
     * Notas rápidas: tocar el campo da el teclado a la isla; Enter guarda; Esc lo suelta; tocar
     * una nota la copia; ✕ la borra.
     */
    async _probarNotas(isla, portapapelesGnome) {
        const {default: St} = await import('gi://St');
        const ajustes = isla.getSettings();
        ajustes.reset('notas');
        isla._isla._paginaSolicitada = 'notas';
        isla._controlador.establecerExpandido(true);
        await esperar(900);
        comprobar(isla._isla._expandida.paginaVisible === 'notas', 'la página Notas está siempre a mano');
        const pagina = isla._isla._expandida._paginaNotas;

        pagina._campo.texto.grab_key_focus();
        await esperar(300);
        comprobar(isla._isla._escribiendoNota && global.stage.get_key_focus() === pagina._campo.texto,
            'al tocar el campo, la isla toma el teclado');
        pagina._campo.valor = '  Comprar   pan ';
        pagina._campo.texto.emit('activate');
        await esperar(300);
        comprobar(JSON.stringify(ajustes.get_strv('notas')) === '["Comprar pan"]' && pagina._campo.valor === '' &&
            pagina._filas[0].visible, 'Enter guarda la nota (en el equipo) y deja el campo listo para otra');
        if (GLib.getenv('CAPTURAS_BANDEJA')) {
            ajustes.set_strv('notas', ['Llamar a Ana a las 5', 'Comprar pan', 'Contraseña del wifi en la nevera, junto a la lista de la compra']);
            for (const estilo of ['cristal', 'agua', 'clasico', 'solido']) {
                ajustes.set_string('estilo-isla', estilo);
                await esperar(900);
                await this._capturar(isla, `notas-${estilo}`);
            }
            ajustes.reset('estilo-isla');
            ajustes.set_strv('notas', ['Comprar pan']);
        }
        await esperar(ajustes.get_int('tiempo-cierre-ms') + 500);
        comprobar(isla._controlador.estado === 'expandido', 'mientras se escribe, la isla no se cierra sola');

        const teclado = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        await esperar(500);
        teclado.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Escape, Clutter.KeyState.PRESSED);
        teclado.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Escape, Clutter.KeyState.RELEASED);
        await esperar(400);
        comprobar(!isla._isla._escribiendoNota && global.stage.get_key_focus() !== pagina._campo.texto,
            'Esc suelta el teclado');

        pagina._filas[0].get_child_at_index(0).emit('clicked', 1);
        await esperar(500);
        const copiado = await new Promise(listo => portapapelesGnome.get_text(St.ClipboardType.CLIPBOARD, (_p, texto) => listo(texto)));
        comprobar(copiado === 'Comprar pan' && isla._controlador.estado !== 'expandido',
            'tocar una nota la copia y la isla se cierra');

        isla._isla._paginaSolicitada = 'notas';
        isla._controlador.establecerExpandido(true);
        await esperar(900);
        pagina._filas[0].get_child_at_index(1).emit('clicked', 1);
        await esperar(300);
        comprobar(ajustes.get_strv('notas').length === 0 && !pagina._filas[0].visible, '✕ borra la nota');

        ajustes.set_boolean('notas-rapidas', false);
        await esperar(500);
        comprobar(isla._isla._expandida.paginaVisible !== 'notas', 'con "Notas rápidas" apagado, la página se va');
        ajustes.reset('notas-rapidas');
        isla._controlador.establecerExpandido(false);
        await esperar(500);
        teclado.run_dispose?.();
    }

    /**
     * Descargas: un archivo .part (como Firefox) en la carpeta Descargas sale en el círculo; al
     * renombrarlo, "Descarga lista" y va a la bandeja.
     */
    async _probarDescargas(isla) {
        const carpeta = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOWNLOAD);
        if (!carpeta) {
            comprobar(false, 'la prueba tiene una carpeta Descargas');
            return;
        }
        isla._bandeja.limpiar();
        isla._controlador.establecerExpandido(false);
        // Sin música (iría en el círculo antes que la descarga).
        const pistaAntes = isla._controlador._pista;
        isla._controlador.actualizarPista(null);
        await esperar(500);
        const temporal = GLib.build_filenamev([carpeta, 'informe.pdf.part']);
        const final = GLib.build_filenamev([carpeta, 'informe.pdf']);
        GLib.file_set_contents(temporal, 'medio');
        await esperar(1200);
        comprobar(isla._isla._vistaCompleta?.descargas?.[0]?.nombre === 'informe.pdf' &&
            isla._isla._boton.burbuja.tipo === 'descarga', 'una descarga en curso sale en el círculo');
        // El navegador escribe: el temporal crece (como Brave en Ubuntu, sin decir el porcentaje).
        const flujo = Gio.File.new_for_path(temporal).append_to(Gio.FileCreateFlags.NONE, null);
        const trozo = new Uint8Array(256 * 1024);
        for (let vuelta = 0; vuelta < 4; vuelta++) {
            flujo.write_all(trozo, null);
            flujo.flush(null);
            await esperar(1100);
        }
        flujo.close(null);
        await esperar(600);
        const enCurso = isla._isla._vistaCompleta?.descargas?.[0];
        const burbuja = isla._isla._boton.burbuja;
        comprobar(enCurso?.bytes === 5 + 4 * trozo.length && enCurso.velocidad > 100 * 1024 &&
            burbuja._aroGirando && burbuja._anilloDescarga.get_transition('rotation-angle-z') !== null,
        `sin porcentaje, se mide lo bajado y la velocidad (${enCurso?.bytes} B a ${Math.round(enCurso?.velocidad ?? 0)} B/s) y el aro gira`);
        await this._capturar(isla, 'descarga-circulo');
        isla._isla._paginaSolicitada = 'bandeja';
        isla._controlador.establecerExpandido(true);
        await esperar(900);
        const filaDescarga = isla._isla._expandida._paginaBandeja._filasDescarga[0];
        comprobar(isla._isla._expandida.paginaVisible === 'bandeja' && filaDescarga.visible &&
            filaDescarga._nombre.text === 'informe.pdf' && /\/s$/.test(filaDescarga._meta.text) && !filaDescarga._barra.visible,
        `al abrir la isla, la página Bandeja muestra la descarga en vivo ("${filaDescarga._meta.text}")`);
        await this._capturar(isla, 'descarga-pagina');
        isla._seguidorDescargas.establecerProgreso(0.6);
        await esperar(500);
        comprobar(filaDescarga._barra.visible && filaDescarga._meta.text.startsWith('60 %'),
            'con el porcentaje del navegador, la fila lleva su barra');
        await this._capturar(isla, 'descarga-pagina-porcentaje');
        isla._controlador.establecerExpandido(false);
        await esperar(700);
        comprobar(burbuja._progresoDescarga === 0.6 && !burbuja._aroGirando, 'y el aro se llena (ya no gira)');
        GLib.file_set_contents(temporal, 'completo');
        Gio.File.new_for_path(temporal).move(Gio.File.new_for_path(final), Gio.FileCopyFlags.OVERWRITE, null, null);
        await esperar(1200);
        const alerta = isla._controlador._alertaActual;
        comprobar(alerta?.datos?.fase === 'descargado' && isla._isla._boton.burbuja.tipo !== 'descarga',
            'al terminar, la isla dice "Descarga lista"');
        await this._capturar(isla, 'descarga-lista');
        comprobar(isla._bandeja.entradas[0]?.archivos[0]?.nombre === 'informe.pdf', 'y el archivo queda en la bandeja');

        GLib.file_set_contents(GLib.build_filenamev([carpeta, 'cancelada.zip.crdownload']), 'x');
        await esperar(800);
        GLib.unlink(GLib.build_filenamev([carpeta, 'cancelada.zip.crdownload']));
        await esperar(800);
        comprobar((isla._isla._vistaCompleta?.descargas ?? []).length === 0, 'una descarga cancelada se va del círculo');

        isla.getSettings().set_boolean('descargas', false);
        await esperar(300);
        comprobar(!isla._monitorDescargas, 'apagar "Descargas" deja de mirar la carpeta');
        isla.getSettings().reset('descargas');
        isla._controlador.descartarAlerta('descarga');
        isla._controlador.actualizarPista(pistaAntes);
        isla._bandeja.limpiar();
        GLib.unlink(final);
        await esperar(500);
    }

    /**
     * El celular de KDE Connect: la prueba se hace pasar por KDE Connect (en este bus de sesión
     * aislado) con un celular falso, y mira el círculo aparte, los avisos, su página (música,
     * SMS, "Hacer sonar"), enviarle un archivo soltándolo encima y una llamada suya.
     */
    async _probarCelular(isla) {
        const boton = isla._isla._boton;
        const circulo = boton.burbujaTelefono;
        comprobar(!circulo.visible && !isla._isla._vistaCompleta?.telefono, 'sin KDE Connect, no sale el círculo del celular');

        // Sus contactos, como los deja KDE Connect (la carpeta de datos es la de esta prueba).
        const carpetaContactos = GLib.build_filenamev([GLib.get_user_data_dir(), 'kpeoplevcard', 'kdeconnect-cel1']);
        GLib.mkdir_with_parents(carpetaContactos, 0o700);
        GLib.file_set_contents(GLib.build_filenamev([carpetaContactos, 'ana.vcf']),
            'BEGIN:VCARD\r\nVERSION:2.1\r\nFN:Ana Prueba\r\nTEL;CELL:+57 300 111 2233\r\nEND:VCARD\r\n');

        const conexion = Gio.DBus.session;
        const interfaz = (nombre, cuerpo) => `<node><interface name="${nombre}">${cuerpo}</interface></node>`;
        const celular = {visibles: ['cel1'], sonó: 0, musica: [], compartidos: [], respuestas: [], silenciado: 0, pidioSms: 0};
        const daemon = Gio.DBusExportedObject.wrapJSObject(interfaz('org.kde.kdeconnect.daemon', `
            <method name="devices"><arg type="b" direction="in"/><arg type="b" direction="in"/><arg type="as" direction="out"/></method>
            <signal name="deviceVisibilityChanged"><arg type="s"/><arg type="b"/></signal>`), {
            devices: () => celular.visibles,
        });
        const dispositivo = Gio.DBusExportedObject.wrapJSObject(interfaz('org.kde.kdeconnect.device', `
            <property name="name" type="s" access="read"/><property name="type" type="s" access="read"/>
            <property name="isReachable" type="b" access="read"/>`), {name: 'Celular de prueba', type: 'phone', isReachable: true});
        // Un SMS como lo da KDE Connect: (evento, texto, [[número]], fecha, tipo, leído, conversación, id, línea, adjuntos).
        const sms = (conversacion, texto, numero, fecha, tipo, leido) =>
            new GLib.Variant('(isa(s)xiixixa(xsss))', [1, texto, [[numero]], fecha, tipo, leido, conversacion, 1, 1, []]);
        const conversaciones = Gio.DBusExportedObject.wrapJSObject(interfaz('org.kde.kdeconnect.device.conversations', `
            <method name="activeConversations"><arg type="av" direction="out"/></method>
            <method name="requestAllConversationThreads"/>
            <method name="replyToConversation"><arg type="x" direction="in"/><arg type="s" direction="in"/><arg type="av" direction="in"/></method>
            <signal name="conversationCreated"><arg type="v"/></signal>`), {
            activeConversations: () => [sms(7, 'Hola, ¿vienes hoy?', '3001112233', 2000, 1, 0), sms(9, 'Listo', '+1 555 0100', 1000, 2, 1)],
            requestAllConversationThreads: () => celular.pidioSms++,
            replyToConversation: (conversacion, texto) => celular.respuestas.push([conversacion, texto]),
        });
        const bateria = {charge: 64, isCharging: false};
        const objetoBateria = Gio.DBusExportedObject.wrapJSObject(interfaz('org.kde.kdeconnect.device.battery', `
            <property name="charge" type="i" access="read"/><property name="isCharging" type="b" access="read"/>
            <signal name="refreshed"><arg type="b"/><arg type="i"/></signal>`), {
            get charge() {
                return bateria.charge;
            },
            get isCharging() {
                return bateria.isCharging;
            },
        });
        const cobertura = Gio.DBusExportedObject.wrapJSObject(interfaz('org.kde.kdeconnect.device.connectivity_report', `
            <property name="cellularNetworkType" type="s" access="read"/><property name="cellularNetworkStrength" type="i" access="read"/>`),
        {cellularNetworkType: 'LTE', cellularNetworkStrength: 3});
        const buscar = Gio.DBusExportedObject.wrapJSObject(interfaz('org.kde.kdeconnect.device.findmyphone',
            '<method name="ring"/>'), {ring: () => celular.sonó++});
        const compartir = Gio.DBusExportedObject.wrapJSObject(interfaz('org.kde.kdeconnect.device.share',
            '<method name="shareUrls"><arg type="as" direction="in"/></method>'), {
            shareUrls: enlaces => celular.compartidos.push(...enlaces),
        });
        const musica = Gio.DBusExportedObject.wrapJSObject(interfaz('org.kde.kdeconnect.device.mprisremote', `
            <property name="title" type="s" access="read"/><property name="artist" type="s" access="read"/>
            <property name="isPlaying" type="b" access="read"/><property name="player" type="s" access="readwrite"/>
            <property name="playerList" type="as" access="read"/>
            <method name="sendAction"><arg type="s" direction="in"/></method><method name="requestPlayerList"/>`), {
            title: 'Canción del celular', artist: 'Grupo', isPlaying: true, player: 'Spotify', playerList: ['Spotify'],
            sendAction: accion => celular.musica.push(accion),
            requestPlayerList: () => {},
        });
        const llamadas = Gio.DBusExportedObject.wrapJSObject(interfaz('org.kde.kdeconnect.device.telephony',
            '<method name="sendMutePacket"/>'), {sendMutePacket: () => celular.silenciado++});
        const base = '/modules/kdeconnect/devices/cel1';
        const objetos = [[daemon, '/modules/kdeconnect'], [dispositivo, base], [conversaciones, base],
            [objetoBateria, `${base}/battery`], [cobertura, `${base}/connectivity_report`], [buscar, `${base}/findmyphone`],
            [compartir, `${base}/share`], [musica, `${base}/mprisremote`], [llamadas, `${base}/telephony`]];
        objetos.forEach(([objeto, ruta]) => objeto.export(conexion, ruta));
        const idNombre = Gio.bus_own_name_on_connection(conexion, 'org.kde.kdeconnect', Gio.BusNameOwnerFlags.NONE, null, null);
        const vistaTelefono = () => isla._isla._vistaCompleta?.telefono;
        try {
            await esperar(1500);
            const aviso = isla._controlador._alertaActual;
            comprobar(aviso?.tipo === 'telefono' && aviso.datos.detalle === 'Conectado' && aviso.datos.bateria === 64,
                'al llegar el celular, la isla avisa: "Conectado", con su batería');
            await this._capturar(isla, 'celular-aviso');
            isla._controlador.descartarAlerta('telefono');
            await esperar(800);

            const telefono = vistaTelefono();
            const [xCapsula] = boton.pildora.get_transformed_position();
            const [xCirculo] = circulo.get_transformed_position();
            comprobar(telefono?.bateria === 64 && telefono.red === '4G' && telefono.senal === 3 && circulo.visible &&
                circulo.tipo === 'telefono' && xCirculo > xCapsula + boton.pildora.width,
            'con KDE Connect y el celular cerca, sale su círculo aparte, a la derecha, con la batería');
            comprobar(boton.burbuja.tipo !== 'telefono', 'el círculo de siempre sigue con lo suyo');
            comprobar(celular.pidioSms === 1 && telefono.musica?.titulo === 'Canción del celular' &&
                telefono.conversaciones.map(c => c.contacto).join('|') === 'Ana Prueba|+1 555 0100',
            'lee la música del celular y sus SMS (con el nombre de sus contactos)');
            await this._capturar(isla, 'celular-circulo');

            bateria.charge = 21;
            objetoBateria.emit_signal('refreshed', new GLib.Variant('(bi)', [false, 21]));
            await esperar(900);
            bateria.charge = 19;
            objetoBateria.emit_signal('refreshed', new GLib.Variant('(bi)', [false, 19]));
            await esperar(900);
            comprobar(isla._controlador._alertaActual?.datos?.detalle === 'Batería baja', 'al bajar del 20 %, avisa "Batería baja"');
            await this._capturar(isla, 'celular-bateria-baja');
            isla._controlador.descartarAlerta('telefono');
            bateria.charge = 65;
            bateria.isCharging = true;
            objetoBateria.emit_signal('refreshed', new GLib.Variant('(bi)', [true, 65]));
            await esperar(900);
            const cargando = vistaTelefono();
            comprobar(cargando?.bateria === 65 && cargando.cargando, 'al avisar KDE Connect, la batería se actualiza (y carga)');

            isla._isla._paginaSolicitada = 'telefono';
            isla._controlador.establecerExpandido(true);
            await esperar(1000);
            const pagina = isla._isla._expandida._paginaTelefono;
            comprobar(isla._isla._expandida.paginaVisible === 'telefono' && pagina._nombre.text === 'Celular de prueba' &&
                pagina._estado.text === '65 % · Cargando' && pagina._red.text === '4G' &&
                pagina._barras.filter(barra => barra.has_style_class_name('activa')).length === 3,
            'la página Celular muestra nombre, batería y señal');
            comprobar(pagina._musica.visible && pagina._cancion.text === 'Canción del celular' && pagina._filas[0].visible &&
                pagina._filas[0]._contacto.text === 'Ana Prueba' && pagina._filas[1]._texto.text === 'Tú: Listo',
            'y lo que suena en el celular y sus últimas conversaciones');
            pagina._filas[0].emit('clicked', 1);
            await esperar(600);
            await this._capturar(isla, 'celular-pagina');
            comprobar(pagina._filaRespuesta.visible && isla._isla._escribiendoNota,
                'al tocar una conversación sale el campo para responder (y la isla toma el teclado)');
            pagina._campo.valor = 'Sí, voy';
            await pagina._enviar();
            await esperar(400);
            comprobar(celular.respuestas.length === 1 && celular.respuestas[0][0] === 7 && celular.respuestas[0][1] === 'Sí, voy' &&
                !pagina._filaRespuesta.visible && !isla._isla._escribiendoNota,
            'la respuesta sale por el celular y el campo se cierra');
            pagina._musica.get_child_at_index(3).emit('clicked', 1);
            await esperar(400);
            comprobar(celular.musica.join() === 'Next', 'los botones controlan la música del celular');
            pagina._botonSonar.emit('clicked', 1);
            await esperar(500);
            comprobar(celular.sonó === 1, '"Hacer sonar" lo hace sonar');
            isla._controlador.establecerExpandido(false);
            await esperar(800);

            // Soltar un archivo sobre "Celular" (el arrastre de verdad se prueba en la bandeja).
            const rutaArchivo = GLib.build_filenamev([GLib.get_tmp_dir(), `isla-celular-${GLib.get_monotonic_time()}.txt`]);
            GLib.file_set_contents(rutaArchivo, 'hola');
            const uri = Gio.File.new_for_path(rutaArchivo).get_uri();
            isla._alArrastrarArchivos(true);
            await esperar(900);
            const alertaBandeja = isla._isla._alertas.bandeja.vista;
            const centroCelular = alertaBandeja._centroDe(alertaBandeja._circuloCelular);
            alertaBandeja.elegirDestino(centroCelular[0]);
            comprobar(alertaBandeja._columnaCelular.visible && alertaBandeja.destino === 'celular' &&
                alertaBandeja._circuloCelular.has_style_class_name('activo') && !alertaBandeja._circulo.has_style_class_name('activo'),
            'con el celular cerca, al arrastrar sale también "Celular", y se ilumina bajo el puntero');
            await this._capturar(isla, 'celular-soltar');
            const enBandeja = isla._bandeja?.entradas.length ?? 0;
            isla._alSoltarArchivos([{ruta: uri, nombre: GLib.path_get_basename(rutaArchivo), icono: null}]);
            await esperar(700);
            comprobar(celular.compartidos.join() === uri && isla._controlador._alertaActual?.datos?.fase === 'enviado' &&
                (isla._bandeja?.entradas.length ?? 0) === enBandeja,
            'al soltarlo sobre "Celular", se envía al celular (no a la bandeja): "Enviado al celular"');
            await this._capturar(isla, 'celular-enviado');
            isla._controlador.descartarAlerta('bandeja');
            GLib.unlink(rutaArchivo);
            await esperar(800);

            // Una llamada en el celular: KDE Connect la avisa con "Silenciar llamada".
            let silenciadaConBoton = false;
            const fuente = new MessageTray.Source({title: 'KDE Connect', iconName: 'call-start-symbolic'});
            Main.messageTray.add(fuente);
            const avisoLlamada = new MessageTray.Notification({source: fuente, title: 'Ana Prueba', body: 'Llamada entrante de Ana Prueba'});
            avisoLlamada.addAction('Silenciar llamada', () => {
                silenciadaConBoton = true;
            });
            let llamadaCerrada = false;
            avisoLlamada.connect('destroy', () => {
                llamadaCerrada = true;
            });
            fuente.addNotification(avisoLlamada);
            await esperar(1200);
            const vistaLlamada = isla._isla._alertas.llamada.vista;
            comprobar(isla._controlador.alertaActual?.tipo === 'llamada' && vistaLlamada._detalle.text === 'Celular · Llamada' &&
                !vistaLlamada._botonContestar.visible && vistaLlamada._botonRechazar.accessible_name === 'Silenciar',
            'una llamada del celular sale como llamada, sin "Contestar" y con "Silenciar"');
            await this._capturar(isla, 'celular-llamada');
            vistaLlamada._botonRechazar.emit('clicked', 1);
            await esperar(600);
            comprobar(silenciadaConBoton && isla._controlador.alertaActual?.tipo !== 'llamada',
                '"Silenciar" calla el timbre del celular');
            // Al pulsar su botón, GNOME ya cierra el aviso.
            if (!llamadaCerrada)
                avisoLlamada.destroy();
            await esperar(600);

            celular.visibles = [];
            daemon.emit_signal('deviceVisibilityChanged', new GLib.Variant('(sb)', ['cel1', false]));
            await esperar(1200);
            comprobar(!vistaTelefono() && !circulo.visible, 'si el celular se va, su círculo también');

            celular.visibles = ['cel1'];
            daemon.emit_signal('deviceVisibilityChanged', new GLib.Variant('(sb)', ['cel1', true]));
            await esperar(1200);
            comprobar(vistaTelefono() && isla._controlador._alertaActual?.tipo !== 'telefono',
                'si vuelve enseguida, no avisa "Conectado" otra vez');
            isla.getSettings().set_boolean('celular', false);
            await esperar(1200);
            comprobar(!isla._monitorTelefono && !circulo.visible, 'apagar "Celular" quita el círculo y deja de mirar KDE Connect');
            isla.getSettings().reset('celular');
        } finally {
            Gio.bus_unown_name(idNombre);
            objetos.forEach(([objeto]) => objeto.unexport());
            await esperar(800);
        }
        comprobar(!circulo.visible, 'si KDE Connect se cierra, el círculo se va');
    }

    /**
     * "Terminó" (el aviso de la terminal al acabar un comando) y la lista "Sonido" de Controles
     * (el volumen de cada app).
     */
    async _probarTerminalYSonido(isla) {
        const fuente = new MessageTray.Source({title: 'Ptyxis', iconName: 'utilities-terminal-symbolic'});
        Main.messageTray.add(fuente);
        const aviso = new MessageTray.Notification({source: fuente, title: 'Comando completado', body: 'junior@pc: ~/proyecto'});
        fuente.addNotification(aviso);
        await esperar(1200);
        const vistaTerminal = isla._isla._alertas.terminal.vista;
        comprobar(isla._controlador.alertaActual?.tipo === 'terminal' && vistaTerminal._titulo.text === 'Terminó' &&
            vistaTerminal._detalle.text === 'junior@pc: ~/proyecto',
        'cuando la terminal termina un comando, la isla dice "Terminó" con la pestaña');
        await this._capturar(isla, 'terminal-aviso');
        isla._controlador.descartarAlerta(isla._controlador.alertaActual?.clave);
        aviso.destroy();
        await esperar(800);

        isla._isla._paginaSolicitada = 'controles';
        isla._controlador.establecerExpandido(true);
        await esperar(1000);
        const controles = isla._isla._expandida._paginaControles;
        // Este GNOME de prueba no tiene salida de sonido: se le da una para ver la página.
        if (!controles._controles?.volumen)
            controles.actualizar({...controles._controles, volumen: {nivel: 0.5, silenciado: false}}, controles._modos);
        comprobar(controles._filaVolumen.visible, 'junto al volumen está la flechita de "Sonido"');
        await esperar(400);
        await this._capturar(isla, 'controles-flecha');
        controles._abrirLista('sonido');
        await esperar(600);
        comprobar(controles._lista === 'sonido' && controles._tituloDetalle.text === 'Sonido' && !controles._conmutador.visible &&
            (controles._filas.get_n_children() > 0 || controles._vacia.text === 'Ninguna app suena'),
        'la lista "Sonido" se abre (con las apps que suenan, o "Ninguna app suena")');
        // Dos apps de ejemplo (en esta prueba no suena ninguna de verdad).
        const apps = [
            {id: 90001, nombre: 'Brave', icono: 'brave-browser', nivel: 0.6, silenciado: false},
            {id: 90002, nombre: 'Spotify', icono: null, nivel: 0, silenciado: true},
        ];
        // Con una sola app, su barra no se estira a todo lo alto.
        controles._mostrarApps([apps[0]]);
        await esperar(500);
        const altoUna = controles._barrasApps.get(90001)?.height ?? 0;
        comprobar(altoUna > 0 && altoUna <= 34, `con una sola app, su barra es delgada (${Math.round(altoUna)} px)`);
        await this._capturar(isla, 'controles-sonido-una');
        controles._mostrarApps(apps);
        await esperar(500);
        const barra = controles._barrasApps.get(90001);
        controles._mostrarApps([{...apps[0], nivel: 0.3}, apps[1]]);
        comprobar(controles._filas.get_n_children() === 2 && controles._barrasApps.get(90001) === barra && !controles._vacia.visible,
            'una barra por app; si solo cambia el volumen, la barra no se rehace');
        await this._capturar(isla, 'controles-sonido');
        controles._cerrarLista();
        comprobar(controles._lista === null && controles._principal.visible && !controles._detalle.visible,
            'al volver, la página Controles de siempre');
        isla._controlador.establecerExpandido(false);
        await esperar(800);
    }

    /**
     * Memoria USB, internet / VPN, impresora y el atajo que guarda lo copiado en la bandeja.
     */
    async _probarAvisosEquipo(isla) {
        const {default: St} = await import('gi://St');
        const controlador = isla._controlador;
        const vistaDe = tipo => isla._isla._alertas[tipo].vista;

        // USB: su nombre y tamaño, con "Expulsar".
        comprobar(Boolean(isla._usb && isla._red && isla._impresion), 'los avisos de USB, internet e impresora están encendidos');
        controlador.avisarUsb({tipo: 'conectada', id: '77', nombre: 'KINGSTON', tamanoBytes: 32e9, libreBytes: 12e9});
        await esperar(900);
        const vistaUsb = vistaDe('usb');
        comprobar(controlador.alertaActual?.tipo === 'usb' && vistaUsb._titulo.text === 'KINGSTON' &&
            vistaUsb._detalle.text === '32 GB · 12 GB libres' && vistaUsb._botones.visible &&
            vistaUsb._botones.get_n_children() === 1 && vistaUsb._botones.get_child_at_index(0).label === 'Expulsar',
        'al conectar una memoria USB: su nombre, su tamaño y "Expulsar"');
        await this._capturar(isla, 'usb-conectada');
        let expulsada = null;
        isla._usb.expulsar = id => {
            expulsada = id;
        };
        vistaUsb._botones.get_child_at_index(0).emit('clicked', 1);
        await esperar(300);
        delete isla._usb.expulsar;
        comprobar(expulsada === '77' && controlador.alertaActual?.clave !== 'usb-77', '"Expulsar" la expulsa y el aviso se va');
        controlador.avisarUsb({tipo: 'expulsada', id: '77', nombre: 'KINGSTON'});
        await esperar(700);
        comprobar(vistaUsb._titulo.text === 'Ya puedes sacarla' && !vistaUsb._botones.visible, 'luego: "Ya puedes sacarla"');
        await this._capturar(isla, 'usb-expulsada');
        controlador.descartarAlerta('usb-77');
        await esperar(500);

        // El aviso de GNOME "«X» conectado" no sale repetido.
        const sistema = MessageTray.getSystemSource();
        const avisoGnome = new MessageTray.Notification({source: sistema, title: '«KINGSTON» conectado', body: 'Ya se puede usar el disco'});
        sistema.addNotification(avisoGnome);
        await esperar(800);
        comprobar(controlador.alertaActual?.tipo !== 'notificacion', 'el aviso de GNOME de la memoria no sale repetido');
        avisoGnome.destroy();

        // Internet y VPN.
        const enLinea = {enLinea: true, propio: false, tipo: 'wifi', red: 'Casa', vpn: null};
        controlador.actualizarRed(enLinea);
        controlador.actualizarRed({...enLinea, vpn: 'Trabajo'});
        await esperar(800);
        const vistaRed = vistaDe('red');
        comprobar(controlador.alertaActual?.tipo === 'red' && vistaRed._titulo.text === 'VPN conectada' && vistaRed._detalle.text === 'Trabajo',
            'al conectar la VPN: "VPN conectada"');
        controlador.descartarAlerta('vpn');
        await esperar(400);
        controlador._avisarRed({tipo: 'sin-internet', nombre: 'Casa'});
        await esperar(700);
        comprobar(vistaRed._titulo.text === 'Sin internet', 'sin internet: "Sin internet"');
        await this._capturar(isla, 'red-sin-internet');
        controlador.descartarAlerta('red');
        controlador.descartarAlerta('vpn');
        controlador._red = null;
        await esperar(500);

        // Impresora: lo que manda CUPS.
        const senal = (estado, paginas) => ['', 'ipp://localhost/printers/Oficina', 'Oficina', 3, 'none', true, 41, estado, 'none', 'informe.pdf', paginas];
        isla._impresion.recibir('JobState', senal(5, 2));
        await esperar(800);
        const vistaImpresion = vistaDe('impresion');
        comprobar(controlador.alertaActual?.tipo === 'impresion' && vistaImpresion._titulo.text === 'Imprimiendo…' &&
            vistaImpresion._detalle.text === '2 páginas · Oficina', 'al imprimir: "Imprimiendo…" con las páginas hechas');
        await this._capturar(isla, 'impresion-imprimiendo');
        isla._impresion.recibir('JobCompleted', senal(9, 3));
        await esperar(700);
        comprobar(vistaImpresion._titulo.text === 'Listo' && vistaImpresion._detalle.text === 'Impreso en Oficina',
            'al terminar: "Listo"');
        await this._capturar(isla, 'impresion-lista');
        controlador.descartarAlerta('impresion-41');
        await esperar(500);
        const fuenteImpresoras = new MessageTray.Source({title: 'Impresoras', iconName: 'printer-symbolic'});
        Main.messageTray.add(fuenteImpresoras);
        const avisoImpresion = new MessageTray.Notification({source: fuenteImpresoras, title: 'Impresión completa', body: '«informe.pdf» en Oficina'});
        fuenteImpresoras.addNotification(avisoImpresion);
        await esperar(800);
        comprobar(controlador.alertaActual?.tipo !== 'notificacion', 'el aviso de GNOME de la impresora no sale repetido');
        avisoImpresion.destroy();

        // Atajo de la bandeja: un texto copiado entra como archivo, que se borra al salir de ella.
        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, 'Reunión del lunes');
        await esperar(500);
        await isla._guardarCopiadoEnBandeja();
        await esperar(600);
        const entrada = isla._bandeja.entradas[0];
        const archivo = entrada ? Gio.File.new_for_uri(entrada.archivos[0].ruta) : null;
        comprobar(entrada?.archivos[0]?.nombre === 'Reunión del lunes.txt' && archivo?.query_exists(null) &&
            controlador.alertaActual?.tipo === 'bandeja',
        'el atajo guarda lo copiado en la bandeja, como archivo ("Reunión del lunes.txt")');
        await this._capturar(isla, 'bandeja-atajo');
        isla._bandeja.quitar(entrada.id);
        await esperar(600);
        comprobar(!archivo.query_exists(null) && !archivo.get_parent().query_exists(null),
            'al quitarlo de la bandeja, su archivo se borra');
        controlador.descartarAlerta('bandeja');
        await esperar(500);

        // Bloq Mayús, con un teclado virtual.
        const asiento = Clutter.get_default_backend().get_default_seat();
        const teclado = asiento.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        const pulsarMayusculas = async () => {
            const ahora = GLib.get_monotonic_time();
            teclado.notify_keyval(ahora, Clutter.KEY_Caps_Lock, Clutter.KeyState.PRESSED);
            teclado.notify_keyval(ahora + 1000, Clutter.KEY_Caps_Lock, Clutter.KeyState.RELEASED);
            await esperar(700);
        };
        const mayusculasAntes = asiento.get_keymap().get_caps_lock_state();
        await pulsarMayusculas();
        const vistaModo = vistaDe('modo');
        comprobar(controlador.alertaActual?.tipo === 'modo' && controlador.alertaActual.datos.modo === 'mayusculas' &&
            vistaModo._titulo.text === 'Mayúsculas' && vistaModo._estado.text === (mayusculasAntes ? 'Desactivadas' : 'Activadas'),
        'Bloq Mayús: "Mayúsculas activadas"');
        await this._capturar(isla, 'mayusculas');
        await pulsarMayusculas();
        comprobar(vistaModo._estado.text === (mayusculasAntes ? 'Activadas' : 'Desactivadas'), 'y al quitarlo, "Desactivadas"');
        teclado.run_dispose();
        controlador.descartarAlerta('modo');
        await esperar(500);

        // Pantalla conectada (en esta prueba hay una sola: se simula otra).
        const reales = controlador._pantallas;
        comprobar(Array.isArray(reales) && reales.length >= 1, `se leen las pantallas de GNOME (${reales?.length ?? 0})`);
        const dell = {id: 'HDMI-9', nombre: 'Dell 27', integrada: false};
        controlador.actualizarPantallas({pantallas: [...reales, dell], modo: 'extender', puedeCambiar: true});
        await esperar(800);
        const vistaPantalla = vistaDe('pantalla');
        const botonesPantalla = vistaPantalla._botones;
        comprobar(controlador.alertaActual?.tipo === 'pantalla' && vistaPantalla._titulo.text === 'Dell 27' &&
            vistaPantalla._detalle.text === 'Conectada' &&
            botonesPantalla.get_n_children() === 2 && botonesPantalla.get_child_at_index(0).has_style_class_name('activo'),
        'al conectar una pantalla: su nombre, con "Extender" (el de ahora) y "Duplicar"');
        await this._capturar(isla, 'pantalla-conectada');
        let modoPedido = null;
        isla._pantallas.cambiarModo = modo => {
            modoPedido = modo;
        };
        botonesPantalla.get_child_at_index(1).emit('clicked', 1);
        delete isla._pantallas.cambiarModo;
        controlador.actualizarPantallas({pantallas: [...reales, dell], modo: 'duplicar', puedeCambiar: true});
        await esperar(500);
        comprobar(modoPedido === 'duplicar' && controlador.alertaActual?.tipo === 'pantalla' &&
            botonesPantalla.get_child_at_index(1).has_style_class_name('activo') &&
            !botonesPantalla.get_child_at_index(0).has_style_class_name('activo'),
        '"Duplicar" cambia el modo y el aviso lo marca, sin volver a salir');
        controlador.descartarAlerta('pantalla');
        isla._pantallas._leer();
        await esperar(500);

        // "Va a llover" (con el clima encendido y el ajuste).
        controlador._avisarLluvia({datos: {lluviaEn: 30}, avisarLluvia: true});
        await esperar(800);
        const vistaLluvia = vistaDe('lluvia');
        comprobar(controlador.alertaActual?.tipo === 'lluvia' && vistaLluvia._titulo.text === 'Va a llover' &&
            vistaLluvia._detalle.text === 'En unos 30 min', 'si va a llover pronto: "Va a llover · En unos 30 min"');
        await this._capturar(isla, 'lluvia');
        controlador.descartarAlerta('lluvia');
        await esperar(500);

        // Descanso de la vista: apagado por defecto; encendido, avisa.
        comprobar(!isla._descanso, 'el descanso de la vista viene apagado');
        isla.getSettings().set_boolean('descanso-vista', true);
        await esperar(300);
        comprobar(Boolean(isla._descanso?._idInactivo), 'al encenderlo, mira si dejas el equipo');
        isla._descanso._descanso._alAvisar();
        await esperar(800);
        const vistaDescanso = vistaDe('descanso');
        comprobar(controlador.alertaActual?.tipo === 'descanso' && vistaDescanso._titulo.text === 'Descansa la vista',
            'a los 20 minutos: "Descansa la vista"');
        await this._capturar(isla, 'descanso');
        controlador.descartarAlerta('descanso');
        isla.getSettings().reset('descanso-vista');
        await esperar(300);
        comprobar(!isla._descanso, 'al apagarlo, se para');

        // La página Apps.
        isla._isla._paginaSolicitada = 'apps';
        controlador.establecerExpandido(true);
        await esperar(1000);
        const paginaApps = isla._isla._expandida._paginaApps;
        const cuantas = paginaApps._filas.get_children().flatMap(fila => fila.get_children()).filter(hijo => hijo instanceof St.Button).length;
        comprobar(isla._isla._expandida._carrusel.paginaActual === 'apps' && (cuantas > 0 || paginaApps._vacia.visible),
            `la página Apps muestra las más usadas (${cuantas})`);
        await this._capturar(isla, 'apps');
        if (cuantas > 0) {
            let abierta = null;
            isla._apps.abrir = id => {
                abierta = id;
            };
            paginaApps._filas.get_child_at_index(0).get_child_at_index(0).emit('clicked', 1);
            await esperar(800);
            delete isla._apps.abrir;
            comprobar(Boolean(abierta) && controlador.estado !== 'expandido', 'tocar una la abre y cierra la isla');
        }
        controlador.establecerExpandido(false);
        await esperar(800);

        // Estilo Sólido: los puntos en columna no se pegan a los controles.
        isla.getSettings().set_string('estilo-isla', 'solido');
        await esperar(400);
        isla._isla._paginaSolicitada = 'controles';
        controlador.establecerExpandido(true);
        await esperar(1200);
        const carrusel = isla._isla._expandida._carrusel;
        const [xVentana] = carrusel._ventana.get_transformed_position();
        const [xPuntos] = carrusel._puntos.get_transformed_position();
        const [xTarjeta] = isla._isla._expandida.get_transformed_position();
        const finTarjeta = xTarjeta + isla._isla._expandida.width;
        const hueco = xPuntos - (xVentana + carrusel._ventana.width);
        const alBorde = finTarjeta - (xPuntos + carrusel._puntos.width);
        comprobar(hueco >= 8 && alBorde >= 8, `los puntos en columna tienen aire (${Math.round(hueco)} y ${Math.round(alBorde)} px)`);
        await this._capturar(isla, 'solido-controles');
        controlador.establecerExpandido(false);
        await esperar(800);
        isla.getSettings().reset('estilo-isla');
        await esperar(300);

        // Apagar un aviso apaga su servicio.
        isla.getSettings().set_boolean('avisar-usb', false);
        await esperar(300);
        comprobar(!isla._usb, 'apagar "Memorias USB" apaga su servicio');
        isla.getSettings().reset('avisar-usb');
        await esperar(300);
        comprobar(Boolean(isla._usb), 'y encenderlo lo vuelve a encender');
    }

    /**
     * Si la animación de abrir se congela (pasa cuando algo de la pantalla queda con una
     * posición NaN), la isla no se queda cortada: salta a su tamaño.
     */
    /** Abierta con el atajo: ← → cambian de página, no se cierra sola y Esc la cierra. */
    async _probarFlechas(isla) {
        const controlador = isla._controlador;
        const vista = isla._isla;
        const carrusel = vista._expandida._carrusel;
        const teclado = Clutter.get_default_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        const pulsar = async tecla => {
            const ahora = GLib.get_monotonic_time();
            teclado.notify_keyval(ahora, tecla, Clutter.KeyState.PRESSED);
            teclado.notify_keyval(ahora + 1000, tecla, Clutter.KeyState.RELEASED);
            await esperar(600);
        };

        controlador.establecerExpandido(true);
        await esperar(800);
        comprobar(!vista._conTeclado, 'abierta con el ratón, no toma el teclado');
        controlador.establecerExpandido(false);
        await esperar(800);

        vista._alternarConAtajo();
        await esperar(1000);
        comprobar(controlador.estado === 'expandido' && vista._conTeclado, 'Super+Alt+I abre la isla y toma el teclado');
        const total = carrusel._paginas.length;
        const inicio = carrusel._indice;
        const [ida, vuelta] = inicio === total - 1 ? [Clutter.KEY_Left, Clutter.KEY_Right] : [Clutter.KEY_Right, Clutter.KEY_Left];
        await pulsar(ida);
        const movida = carrusel._indice;
        await pulsar(vuelta);
        comprobar(total > 1 && movida !== inicio && Math.abs(movida - inicio) === 1 && carrusel._indice === inicio,
            `las flechas cambian de página (${inicio} → ${movida} → ${carrusel._indice})`);
        await esperar(isla.getSettings().get_int('tiempo-cierre-ms') + 500);
        comprobar(controlador.estado === 'expandido', 'con el teclado, no se cierra sola');
        await pulsar(Clutter.KEY_Escape);
        await esperar(400);
        comprobar(controlador.estado !== 'expandido' && !vista._conTeclado, 'Esc la cierra y suelta el teclado');

        vista._alternarConAtajo();
        await esperar(1000);
        vista._alternarConAtajo();
        await esperar(800);
        comprobar(controlador.estado !== 'expandido' && !vista._conTeclado, 'el mismo atajo la vuelve a cerrar');
        await pulsar(Clutter.KEY_Right);
        comprobar(controlador.estado !== 'expandido', 'cerrada, las flechas no hacen nada en la isla');
    }

    /** El widget de música: apagado por defecto, pequeño, se abre al tocarlo, se encoge solo y recuerda su sitio. */
    async _probarWidgetMusica(isla) {
        const controlador = isla._controlador;
        const widget = isla._isla._widgetMusica;
        const ajustes = isla.getSettings();
        const zona = () => {
            const [x, y] = widget.get_transformed_position();
            return {x: x - 12, y: y - 12, ancho: widget.width + 24, alto: widget.height + 24};
        };
        controlador.actualizarPista({
            titulo: 'Canción del widget', artista: 'Artista', album: '', aplicacion: 'Reproductor',
            reproduciendo: true, duracionUs: 200_000_000, puedeBuscar: true, puedeAlternar: true,
            puedeSiguiente: true, puedeAnterior: true, puedeMostrar: false, urlCaratula: null,
            nombreBus: 'org.mpris.MediaPlayer2.prueba', entradaEscritorio: null,
        });
        await esperar(600);
        comprobar(!widget.visible, 'el widget de música viene apagado');

        ajustes.set_boolean('widget-musica', true);
        await esperar(900);
        const area = Main.layoutManager.getWorkAreaForMonitor(Main.layoutManager.primaryIndex);
        comprobar(widget.visible && widget.opacity === 255 && !widget.abierto && widget._titulo.text === 'Canción del widget' &&
            widget.x + widget.width <= area.x + area.width && widget.y + widget.height <= area.y + area.height,
            `encendido, sale pequeño abajo a la derecha (${Math.round(widget.width)}×${Math.round(widget.height)})`);
        comprobar(widget.has_style_class_name('isla-cristal'), 'el widget lleva el estilo de la isla');
        await this._capturar(isla, 'widget-pequeno', zona());

        let alternado = 0;
        const multimedia = isla._isla._acciones.multimedia;
        const alternarOriginal = multimedia.alternar;
        multimedia.alternar = () => alternado++;
        widget._botonAlternar.emit('clicked', 1);
        multimedia.alternar = alternarOriginal;
        comprobar(alternado === 1, 'el botón del widget pausa o reanuda');

        widget._compacto.get_child_at_index(0).emit('clicked', 1);
        await esperar(1300);
        comprobar(widget.abierto && Math.round(widget.width) === 420 && widget._pagina._activa &&
            widget._pagina._titulo.text === 'Canción del widget', 'tocarlo lo abre con todo, como la isla');
        await this._capturar(isla, 'widget-abierto', zona());
        await esperar(4000 + 1200);
        comprobar(!widget.abierto && !widget._pagina._activa, 'sin el puntero encima, a los segundos vuelve a ser pequeño');

        ajustes.set_value('widget-musica-posicion', new GLib.Variant('ai', [200, 300]));
        widget._ajustarTamano(false);
        comprobar(Math.round(widget.x) === 200 && Math.round(widget.y) === 300, 'se queda donde lo dejaste');
        // Al moverlo, el vidrio muestra lo de detrás del sitio nuevo (no se queda con el anterior).
        for (const estilo of ['cristal', 'agua']) {
            ajustes.set_string('estilo-isla', estilo);
            await esperar(300);
            widget.set_position(widget.x + 150, widget.y + 90);
            await esperar(300);
            const [xCopia, yCopia] = widget._vidrio._escritorio.get_transformed_position();
            comprobar(widget._vidrio.visible && Math.abs(xCopia) < 1 && Math.abs(yCopia) < 1,
                `${estilo}: al mover el widget, el vidrio sigue mostrando lo de detrás (${Math.round(xCopia)}, ${Math.round(yCopia)})`);
        }
        ajustes.reset('estilo-isla');
        await esperar(300);
        ajustes.set_value('widget-musica-posicion', new GLib.Variant('ai', [99999, 99999]));
        widget._ajustarTamano(false);
        comprobar(widget.x + widget.width <= area.x + area.width && widget.y + widget.height <= area.y + area.height,
            'nunca se sale de la pantalla');

        controlador.actualizarPista(null);
        await esperar(800);
        comprobar(!widget.visible, 'sin música, se esconde');
        ajustes.reset('widget-musica');
        ajustes.reset('widget-musica-posicion');
        await esperar(300);
    }

    async _probarSeguroApertura(isla) {
        const tarjeta = isla._isla._tarjeta;
        isla._controlador.establecerExpandido(false);
        await esperar(900);
        isla._isla._paginaSolicitada = 'calendario';
        isla._controlador.establecerExpandido(true);
        await esperar(60);
        const altura = tarjeta.get_transition('height');
        altura?.pause();
        await esperar(200);
        const altoCongelado = tarjeta.height;
        await esperar(1600);
        const contenido = isla._isla._expandida;
        const altoDebido = contenido.get_preferred_height(contenido.width)[1];
        comprobar(altura !== null && altoCongelado < altoDebido - 20 && Math.abs(tarjeta.height - altoDebido) < 1 &&
            !tarjeta.get_transition('height'),
        `si la animación de abrir se congela, la isla salta a su tamaño (${Math.round(altoCongelado)} → ${Math.round(tarjeta.height)} px)`);
        isla._controlador.establecerExpandido(false);
        await esperar(900);
    }

    /**
     * Capturas de pantalla reales de GNOME (como Impr Pant): GNOME copia la imagen al
     * portapapeles y avisa con su miniatura. Con el historial encendido y el estilo Sólido,
     * como en el equipo del usuario (las caídas del Shell coincidían con las capturas).
     */
    async _probarCapturas(isla) {
        const ajustes = isla.getSettings();
        ajustes.set_string('estilo-isla', 'solido');
        ajustes.set_boolean('historial-portapapeles', true);
        await esperar(400);
        const {default: Shell} = await import('gi://Shell');
        const Captura = await import('resource:///org/gnome/shell/ui/screenshot.js');
        const capturar = async () => {
            const [contenido] = await new Shell.Screenshot().screenshot_stage_to_content();
            await Captura.captureScreenshot(contenido.get_texture(), null, 1, null);
        };
        for (let i = 0; i < 4; i++) {
            await capturar();
            await esperar(900);
        }
        comprobar(isla._controlador._alertaActual?.tipo === 'captura' || isla._historialPortapapeles.entradas[0]?.tipo === 'imagen',
            'las capturas de pantalla salen en la isla y en el historial');
        // Con la herramienta de captura (Impr Pant): congela la pantalla, se elige y se captura.
        const herramienta = Main.screenshotUI;
        for (const modo of ['_screenButton', '_selectionButton', '_screenButton', '_selectionButton']) {
            await herramienta.open();
            await esperar(700);
            herramienta[modo].checked = true;
            await esperar(200);
            herramienta._captureButton.emit('clicked', 1);
            await esperar(1200);
        }
        // Varias seguidas (como al hacer capturas rápidas).
        for (let i = 0; i < 6; i++) {
            await capturar();
            await esperar(150);
        }
        await esperar(1500);
        // Que se suelte lo que ya no se usa (aquí salían los avisos de memoria).
        System.gc();
        await esperar(500);
        comprobar(true, 'varias capturas seguidas (el aviso de memoria, si saliera, lo detecta aislado.sh)');
        ajustes.reset('estilo-isla');
        ajustes.reset('historial-portapapeles');
        isla._controlador.descartarAlerta?.('captura');
        await esperar(400);
    }

    /** Foto de la isla (solo si se pide con CAPTURAS_BANDEJA=carpeta). */
    async _capturar(isla, nombre, zona = null) {
        const carpeta = GLib.getenv('CAPTURAS_BANDEJA');
        if (!carpeta)
            return;
        const {default: Shell} = await import('gi://Shell');
        const tarjeta = isla._isla._tarjeta;
        const ancho = Math.max(tarjeta.width, 200);
        const x = Math.max(0, Math.round(tarjeta.x + tarjeta.width / 2 - ancho / 2) - 20);
        const area = zona ? [zona.x, zona.y, zona.ancho, zona.alto].map(Math.round)
            : [x, 0, Math.round(ancho) + 40, Math.round(tarjeta.y + tarjeta.height) + 16];
        const flujo = Gio.File.new_for_path(`${carpeta}/${nombre}.png`).replace(null, false, Gio.FileCreateFlags.NONE, null);
        await new Promise(listo => new Shell.Screenshot().screenshot_area(...area, flujo, () => listo()));
        flujo.close(null);
    }
}

/** ¿Siguen la isla o el panel apartados del puntero? */
function islaApartada(isla) {
    return isla._receptor?._ocultos.length > 0;
}

function intentarCerrar(cliente) {
    try {
        cliente.get_subprocess().force_exit();
    } catch {
        // Ya cerrada.
    }
}

