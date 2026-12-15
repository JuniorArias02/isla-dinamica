// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaClima — el clima de la ciudad elegida:
 *
 *   Medellín                       Actualizado hace 5 min
 *   ⛅ 24°               │  ┌ ≡ Viento      11 km/h ↗ ┐
 *   Parcialmente nublado │  ├ 🌡 Sensación   26°      ┤
 *   Máx 27° · Mín 16°    │  └ 💧 Humedad    62 %     ┘
 *   ┌ Ahora   15:00   16:00   17:00   18:00 ┐
 *   │  ☀       ⛅      🌧      🌧      ☁    │
 *   └ 24°     25°     22°     21°     20°   ┘
 *
 * Sin ciudad: botón "Elegir ciudad" (abre los ajustes). Cargando la primera vez: esqueleto
 * que late solo con la página a la vista. Sin internet: los últimos datos con "Sin conexión"
 * (o "Reintentar" si nunca cargó).
 */

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {formatearHumedad, formatearTemperatura, formatearViento} from '../../../nucleo/dominio/clima.js';
import {CLIMA, ESTADOS_CLIMA} from '../../constantes.js';
import {protegido} from '../../registro.js';
import {agregarEfectoPulsacion, latir, detenerLatido} from '../animaciones.js';
import {crearEsqueleto} from '../componentes/esqueleto.js';
import {formatearHace} from '../../../nucleo/presentacion/formato.js';
import {ICONOS, icono, iconoClima} from '../iconos.js';

/**
 * Una tarjeta de dato (viento, sensación, humedad): icono, nombre y valor.
 * @param {string} nombreIcono - De ICONOS.
 * @param {string} nombre
 */
function crearDato(nombreIcono, nombre) {
    const baldosa = new St.BoxLayout({style_class: 'isla-baldosa isla-clima-dato', x_expand: true});
    baldosa.add_child(new St.Icon({
        gicon: icono(nombreIcono),
        style_class: 'isla-clima-dato-icono',
        y_align: Clutter.ActorAlign.CENTER,
    }));
    const textos = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, y_align: Clutter.ActorAlign.CENTER});
    textos.add_child(new St.Label({text: nombre, style_class: 'isla-clima-dato-nombre'}));
    const valor = new St.Label({style_class: 'isla-clima-dato-valor'});
    textos.add_child(valor);
    baldosa.add_child(textos);
    return {
        actor: baldosa,
        /** @param {string} texto */
        establecer(texto) {
            valor.text = texto;
        },
    };
}

/** Una columna de la fila de horas. */
function crearColumnaHora() {
    const columna = new St.BoxLayout({
        style_class: 'isla-clima-hora',
        orientation: Clutter.Orientation.VERTICAL,
        x_expand: true,
    });
    const etiqueta = new St.Label({style_class: 'isla-clima-hora-etiqueta', x_align: Clutter.ActorAlign.CENTER});
    const imagen = new St.Icon({style_class: 'isla-clima-icono-hora', x_align: Clutter.ActorAlign.CENTER});
    const temperatura = new St.Label({style_class: 'isla-clima-hora-temperatura', x_align: Clutter.ActorAlign.CENTER});
    columna.add_child(etiqueta);
    columna.add_child(imagen);
    columna.add_child(temperatura);
    return {
        actor: columna,
        /** @param {{etiqueta: string, temperatura: number, icono: string}|null} hora */
        actualizar(hora, esPrimera) {
            columna.visible = Boolean(hora);
            if (!hora)
                return;
            etiqueta.text = hora.etiqueta;
            if (esPrimera)
                etiqueta.add_style_class_name('ahora');
            imagen.gicon = iconoClima(hora.icono);
            temperatura.text = formatearTemperatura(hora.temperatura);
        },
    };
}

export const PaginaClima = GObject.registerClass(
class PaginaClima extends St.BoxLayout {
    /**
     * @param {object} acciones - {elegirCiudad(), actualizar()}.
     */
    _init(acciones) {
        super._init({style_class: 'isla-pagina isla-pagina-clima', orientation: Clutter.Orientation.VERTICAL});
        this._activa = false;
        this._latiendo = false;
        this._clima = null;
        this._accionAviso = null;

        // Cabecera: ciudad · "Actualizado hace 5 min"
        const cabecera = new St.BoxLayout({style_class: 'isla-clima-cabecera'});
        this._lugar = new St.Label({style_class: 'isla-clima-lugar', x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        this._meta = new St.Label({style_class: 'isla-clima-meta', y_align: Clutter.ActorAlign.CENTER});
        cabecera.add_child(this._lugar);
        cabecera.add_child(this._meta);

        // Principal (izquierda): icono grande · 24° / Soleado / Máx · Mín
        this._principal = new St.BoxLayout({
            style_class: 'isla-clima-principal',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        const filaTemperatura = new St.BoxLayout({style_class: 'isla-clima-fila-temperatura'});
        this._icono = new St.Icon({style_class: 'isla-clima-icono-grande', y_align: Clutter.ActorAlign.CENTER});
        this._temperatura = new St.Label({style_class: 'isla-clima-temperatura', y_align: Clutter.ActorAlign.CENTER});
        this._esqueletoTemperatura = crearEsqueleto(72, 36);
        filaTemperatura.add_child(this._icono);
        filaTemperatura.add_child(this._temperatura);
        filaTemperatura.add_child(this._esqueletoTemperatura);
        this._descripcion = new St.Label({style_class: 'isla-clima-descripcion'});
        this._descripcion.clutter_text.line_wrap = true;
        this._extremos = new St.Label({style_class: 'isla-clima-extremos'});
        this._esqueletoDescripcion = crearEsqueleto(130, 12);
        this._principal.add_child(filaTemperatura);
        this._principal.add_child(this._descripcion);
        this._principal.add_child(this._extremos);
        this._principal.add_child(this._esqueletoDescripcion);

        // Detalles (derecha): viento, sensación y humedad, cada uno en su tarjeta.
        this._detalles = new St.BoxLayout({style_class: 'isla-clima-detalles', orientation: Clutter.Orientation.VERTICAL});
        this._viento = crearDato(ICONOS.VIENTO, 'Viento');
        this._sensacion = crearDato(ICONOS.TERMOMETRO, 'Sensación');
        this._humedad = crearDato(ICONOS.GOTA, 'Humedad');
        for (const dato of [this._viento, this._sensacion, this._humedad])
            this._detalles.add_child(dato.actor);

        this._cuerpo = new St.BoxLayout({style_class: 'isla-clima-cuerpo'});
        this._cuerpo.add_child(this._principal);
        this._cuerpo.add_child(new St.Widget({style_class: 'isla-clima-separador', y_expand: true}));
        this._cuerpo.add_child(this._detalles);

        // Fila de horas, en su tarjeta.
        this._horas = new St.BoxLayout({style_class: 'isla-baldosa isla-clima-horas'});
        this._columnas = Array.from({length: CLIMA.HORAS_PRONOSTICO}, () => crearColumnaHora());
        this._columnas.forEach(columna => this._horas.add_child(columna.actor));

        // Sin ciudad o sin datos: un mensaje y un botón.
        this._aviso = new St.BoxLayout({style_class: 'isla-clima-aviso', orientation: Clutter.Orientation.VERTICAL});
        this._textoAviso = new St.Label({style_class: 'isla-clima-aviso-texto'});
        this._botonAviso = new St.Button({
            style_class: 'isla-clima-boton',
            can_focus: true,
            x_align: Clutter.ActorAlign.START,
        });
        this._botonAviso.connect('clicked', protegido('clima: botón del aviso', () => this._accionAviso?.()));
        agregarEfectoPulsacion(this._botonAviso);
        this._aviso.add_child(this._textoAviso);
        this._aviso.add_child(this._botonAviso);
        this._acciones = acciones;

        this.add_child(cabecera);
        this.add_child(this._cuerpo);
        this.add_child(this._horas);
        this.add_child(this._aviso);

        this.connect('destroy', () => this._sincronizarLatido(false));
        this.actualizar(null);
    }

    /**
     * @param {object|null} clima - vista.clima.
     */
    actualizar(clima) {
        this._clima = clima;
        const {estado = ESTADOS_CLIMA.SIN_LUGAR, datos = null, lugar = null} = clima ?? {};
        this._lugar.text = lugar?.nombre ?? 'Clima';

        const sinLugar = estado === ESTADOS_CLIMA.SIN_LUGAR;
        const cargandoPrimeraVez = !datos && estado === ESTADOS_CLIMA.CARGANDO;
        const fallaSinDatos = !datos && estado === ESTADOS_CLIMA.ERROR;

        this._cuerpo.visible = Boolean(datos) || cargandoPrimeraVez;
        this._detalles.visible = Boolean(datos);
        this._horas.visible = Boolean(datos);
        this._aviso.visible = sinLugar || fallaSinDatos;
        this._icono.visible = Boolean(datos);
        this._temperatura.visible = Boolean(datos);
        this._descripcion.visible = Boolean(datos);
        this._extremos.visible = Boolean(datos);
        this._esqueletoTemperatura.visible = cargandoPrimeraVez;
        this._esqueletoDescripcion.visible = cargandoPrimeraVez;
        this._sincronizarLatido(this._activa && cargandoPrimeraVez);

        if (sinLugar)
            this._ponerAviso('Elige tu ciudad para ver el clima.', 'Elegir ciudad', () => this._acciones.elegirCiudad());
        else if (fallaSinDatos)
            this._ponerAviso('No se pudo cargar el clima.', 'Reintentar', () => this._acciones.actualizar());

        this._meta.text = this._textoMeta(clima);
        if (!datos)
            return;
        this._icono.gicon = iconoClima(datos.icono);
        this._temperatura.text = formatearTemperatura(datos.temperatura);
        this._descripcion.text = datos.descripcion;
        this._extremos.text = [
            datos.maxima !== null ? `Máx ${formatearTemperatura(datos.maxima)}` : null,
            datos.minima !== null ? `Mín ${formatearTemperatura(datos.minima)}` : null,
        ].filter(Boolean).join(' · ');
        this._viento.establecer(formatearViento(datos.viento, datos.direccionViento, clima.unidad));
        this._sensacion.establecer(formatearTemperatura(datos.sensacion));
        this._humedad.establecer(formatearHumedad(datos.humedad));
        this._columnas.forEach((columna, i) => columna.actualizar(datos.horas[i] ?? null, i === 0));
    }

    /**
     * La página entra o sale de la vista (el esqueleto solo late a la vista).
     * @param {boolean} activa
     */
    establecerActiva(activa) {
        this._activa = activa;
        this.actualizar(this._clima);
    }

    _ponerAviso(texto, textoBoton, accion) {
        this._textoAviso.text = texto;
        this._botonAviso.label = textoBoton;
        this._accionAviso = accion;
    }

    _textoMeta(clima) {
        if (!clima?.datos)
            return '';
        if (clima.estado === ESTADOS_CLIMA.ERROR)
            return 'Sin conexión';
        if (clima.estado === ESTADOS_CLIMA.CARGANDO)
            return 'Actualizando…';
        const hace = formatearHace(clima.actualizadoMs);
        return hace === 'ahora' ? 'Actualizado ahora' : `Actualizado ${hace}`;
    }

    _sincronizarLatido(activo) {
        if (activo === this._latiendo)
            return;
        this._latiendo = activo;
        for (const esqueleto of [this._esqueletoTemperatura, this._esqueletoDescripcion]) {
            if (activo)
                latir(esqueleto);
            else
                detenerLatido(esqueleto);
        }
    }
});
