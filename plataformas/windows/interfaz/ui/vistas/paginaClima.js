// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * PaginaClima — el clima de la ciudad elegida (misma página en Windows y Ubuntu):
 *
 *   Medellín                       Actualizado hace 5 min
 *   ☀  24°   Soleado              [≋ Viento   11 km/h ↗]
 *            Máx 27° · Mín 16°   [🌡 Sensación      25°]
 *                                 [💧 Humedad       68 %]
 *   Ahora   15:00   16:00   17:00   18:00
 *    ☀       ⛅      🌧      🌧      ☁
 *   24°     25°     22°     21°     20°
 *
 * Sin ciudad: botón "Elegir ciudad". Cargando la primera vez: esqueleto. Sin internet:
 * los últimos datos con "Sin conexión" (o "Reintentar" si nunca cargó).
 */

import {crear, crearBoton, mostrar, ponerTexto} from '../dom.js';
import {Esqueleto} from '../componentes/esqueleto.js';
import {cambiarIconoClima, iconoClima} from '../componentes/iconoClima.js';
import {formatearHumedad, formatearTemperatura, formatearViento} from '../../nucleo/dominio/clima.js';
import {ICONOS, icono} from '../iconos.js';
import {CLIMA, ESTADOS_CLIMA} from '../../logica/constantes.js';
import {formatearHace} from '../../nucleo/presentacion/formato.js';

/** Una tarjeta de dato (viento, sensación, humedad): icono, nombre y valor. */
class Dato {
    /**
     * @param {string} nombreIcono - De ICONOS.
     * @param {string} nombre
     */
    constructor(nombreIcono, nombre) {
        this._valor = crear('span', 'isla-clima-dato-valor');
        this.elemento = crear('div', 'isla-tarjeta isla-clima-dato', [
            icono(nombreIcono, 'isla-clima-dato-icono'),
            crear('div', 'isla-clima-dato-textos', [crear('span', 'isla-clima-dato-nombre', [nombre]), this._valor]),
        ]);
    }

    /** @param {string} texto */
    establecer(texto) {
        ponerTexto(this._valor, texto);
    }
}

/** Una columna de la fila de horas. */
class ColumnaHora {
    constructor() {
        this._etiqueta = crear('span', 'isla-clima-hora-etiqueta');
        this._icono = iconoClima('isla-clima-icono-hora');
        this._temperatura = crear('span', 'isla-clima-hora-temperatura');
        this.elemento = crear('div', 'isla-clima-hora', [this._etiqueta, this._icono, this._temperatura]);
    }

    /** @param {{etiqueta: string, temperatura: number, icono: string}|null} hora */
    actualizar(hora) {
        mostrar(this.elemento, Boolean(hora));
        if (!hora)
            return;
        ponerTexto(this._etiqueta, hora.etiqueta);
        cambiarIconoClima(this._icono, hora.icono);
        ponerTexto(this._temperatura, formatearTemperatura(hora.temperatura));
    }
}

export class PaginaClima {
    /** @param {object} acciones - {elegirCiudad(), actualizar()}. */
    constructor(acciones) {
        this._lugar = crear('span', 'isla-clima-lugar');
        this._meta = crear('span', 'isla-clima-meta');

        this._icono = iconoClima('isla-clima-icono-grande');
        this._temperatura = crear('span', 'isla-clima-temperatura');
        this._descripcion = crear('span', 'isla-clima-descripcion');
        this._extremos = crear('span', 'isla-clima-extremos');
        this._esqueletoTemperatura = new Esqueleto('isla-esqueleto-clima-temperatura');
        this._esqueletoDescripcion = new Esqueleto('isla-esqueleto-titulo');
        this._principal = crear('div', 'isla-clima-principal', [
            this._icono, this._temperatura, this._esqueletoTemperatura.elemento,
            crear('div', 'isla-clima-resumen', [this._descripcion, this._extremos, this._esqueletoDescripcion.elemento]),
        ]);

        // Detalles (derecha): viento, sensación y humedad, como en Ubuntu.
        this._viento = new Dato(ICONOS.VIENTO, 'Viento');
        this._sensacion = new Dato(ICONOS.TERMOMETRO, 'Sensación');
        this._humedad = new Dato(ICONOS.GOTA, 'Humedad');
        this._detalles = crear('div', 'isla-clima-detalles',
            [this._viento, this._sensacion, this._humedad].map(dato => dato.elemento));

        this._columnas = Array.from({length: CLIMA.HORAS_PRONOSTICO}, () => new ColumnaHora());
        this._horas = crear('div', 'isla-clima-horas', this._columnas.map(columna => columna.elemento));

        // Sin ciudad o sin datos: un mensaje y un botón.
        this._textoAviso = crear('span', 'isla-clima-aviso-texto');
        this._textoBotonAviso = crear('span');
        this._accionAviso = null;
        this._botonAviso = crearBoton('isla-boton-pastilla isla-boton-claro', [this._textoBotonAviso], () => this._accionAviso?.());
        this._aviso = crear('div', 'isla-clima-aviso', [this._textoAviso, this._botonAviso]);
        this._acciones = acciones;

        this.elemento = crear('div', 'isla-pagina isla-pagina-clima', [
            crear('div', 'isla-clima-cabecera', [this._lugar, this._meta]),
            crear('div', 'isla-clima-cuerpo', [this._principal, this._detalles]),
            this._horas,
            this._aviso,
        ]);
        this._visible = false;
        this._ultimaVista = null;
    }

    /** @param {object} vista */
    actualizar(vista) {
        this._ultimaVista = vista;
        const clima = vista.clima;
        if (!clima)
            return;
        const {estado, datos, lugar} = clima;
        ponerTexto(this._lugar, lugar?.nombre ?? 'Clima');

        const sinLugar = estado === ESTADOS_CLIMA.SIN_LUGAR;
        const cargandoPrimeraVez = !datos && estado === ESTADOS_CLIMA.CARGANDO;
        const fallaSinDatos = !datos && estado === ESTADOS_CLIMA.ERROR;

        mostrar(this._principal, Boolean(datos) || cargandoPrimeraVez);
        mostrar(this._horas, Boolean(datos));
        mostrar(this._detalles, Boolean(datos));
        mostrar(this._aviso, sinLugar || fallaSinDatos);
        this._esqueletoTemperatura.establecerVisible(this._visible && cargandoPrimeraVez);
        this._esqueletoDescripcion.establecerVisible(this._visible && cargandoPrimeraVez);
        mostrar(this._temperatura, Boolean(datos));
        mostrar(this._descripcion, Boolean(datos));
        mostrar(this._extremos, Boolean(datos));

        if (sinLugar)
            this._ponerAviso('Elige tu ciudad para ver el clima.', 'Elegir ciudad', () => this._acciones.elegirCiudad());
        else if (fallaSinDatos)
            this._ponerAviso('No se pudo cargar el clima.', 'Reintentar', () => this._acciones.actualizar());

        ponerTexto(this._meta, this._textoMeta(clima));
        cambiarIconoClima(this._icono, datos?.icono ?? null);
        if (!datos)
            return;
        ponerTexto(this._temperatura, formatearTemperatura(datos.temperatura));
        ponerTexto(this._descripcion, datos.descripcion);
        const extremos = [
            datos.maxima !== null ? `Máx ${formatearTemperatura(datos.maxima)}` : null,
            datos.minima !== null ? `Mín ${formatearTemperatura(datos.minima)}` : null,
        ].filter(Boolean).join(' · ');
        ponerTexto(this._extremos, extremos);
        this._viento.establecer(formatearViento(datos.viento, datos.direccionViento, clima.unidad));
        this._sensacion.establecer(formatearTemperatura(datos.sensacion));
        this._humedad.establecer(formatearHumedad(datos.humedad));
        this._columnas.forEach((columna, i) => columna.actualizar(datos.horas[i] ?? null));
    }

    /** @param {boolean} visible - Los esqueletos solo laten con la página a la vista. */
    establecerVisible(visible) {
        this._visible = visible;
        if (this._ultimaVista)
            this.actualizar(this._ultimaVista);
    }

    destruir() {
        this._esqueletoTemperatura.destruir();
        this._esqueletoDescripcion.destruir();
    }

    _ponerAviso(texto, textoBoton, accion) {
        ponerTexto(this._textoAviso, texto);
        ponerTexto(this._textoBotonAviso, textoBoton);
        this._accionAviso = accion;
    }

    _textoMeta({estado, datos, actualizadoMs}) {
        if (!datos)
            return '';
        if (estado === ESTADOS_CLIMA.ERROR)
            return 'Sin conexión';
        if (estado === ESTADOS_CLIMA.CARGANDO)
            return 'Actualizando…';
        const hace = formatearHace(actualizadoMs);
        return hace === 'ahora' ? 'Actualizado ahora' : `Actualizado ${hace}`;
    }
}
