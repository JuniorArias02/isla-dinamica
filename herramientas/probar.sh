#!/bin/bash
# SPDX-License-Identifier: GPL-2.0-or-later
# SPDX-FileCopyrightText: 2026 JuniorArias02
#
# Todas las comprobaciones del proyecto (ver CONTRIBUIR.md, "Pruebas"):
#   1. Copias de lo compartido al día (herramientas/sincronizar.mjs)
#   2. Revisión del código (ESLint)
#   3. Núcleo: sus pruebas con Node y con GJS (corre en Windows y en GNOME)
#   4. GNOME: esquema de ajustes y pruebas unitarias (gjs)
#   5. Windows: pruebas unitarias (Node)
#   6. Con --aislado: la extensión cargada de verdad en un GNOME Shell aislado
#
# Uso:  ./herramientas/probar.sh            (rápido)
#       ./herramientas/probar.sh --aislado  (completo)

set -u
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
cd "$RAIZ" || exit 1
FALLOS=0
SALIDA="$(mktemp)"
CACHE_PRUEBAS="$(mktemp -d)"
trap 'rm -rf "$SALIDA" "$CACHE_PRUEBAS"' EXIT

seccion() { echo; echo "── $1 ──"; }
fallo() { echo "  ✘ $1"; FALLOS=$((FALLOS + 1)); }

# Corre un archivo de pruebas; si falla, muestra su salida.
correr() {
    local nombre="$1"; shift
    if "$@" > "$SALIDA" 2>&1; then
        echo "  ✔ $nombre ($(grep -o '[0-9]* correctas' "$SALIDA" | tail -1))"
    else
        fallo "$nombre"
        sed 's/^/      /' "$SALIDA" | grep -v "^      $" | tail -30
    fi
}

seccion "Copias del núcleo y de los iconos"
node herramientas/sincronizar.mjs && node herramientas/sincronizar.mjs --comprobar || fallo "sincronizar"

seccion "Revisión del código (ESLint)"
if [ -d node_modules ]; then
    if npx --no-install eslint .; then echo "  ✔ sin problemas"; else fallo "ESLint encontró problemas"; fi
else
    fallo "falta ESLint: ejecuta 'npm install' una vez"
fi

seccion "Núcleo (Node)"
for prueba in pruebas/nucleo/*.prueba.js; do
    correr "$(basename "$prueba")" node "$prueba"
done

seccion "Núcleo (GJS)"
for prueba in pruebas/nucleo/*.prueba.js; do
    correr "$(basename "$prueba")" env G_MESSAGES_DEBUG='' gjs -m pruebas/conGjs.js "$prueba"
done

seccion "GNOME: esquema de ajustes"
if glib-compile-schemas --strict plataformas/gnome/schemas/; then echo "  ✔ compila sin errores"; else fallo "el esquema no compila"; fi

seccion "GNOME: pruebas unitarias (gjs)"
for prueba in plataformas/gnome/pruebas/unitarias/*.prueba.js; do
    # Caché temporal: las pruebas no escriben en el registro real de la isla.
    correr "$(basename "$prueba")" env XDG_CACHE_HOME="$CACHE_PRUEBAS" G_MESSAGES_DEBUG='' gjs -m "$prueba"
done

seccion "Windows: pruebas unitarias (Node)"
for prueba in plataformas/windows/pruebas/unitarias/*.prueba.js; do
    correr "$(basename "$prueba")" node "$prueba"
done

if [ "${1:-}" = "--aislado" ]; then
    "$RAIZ/plataformas/gnome/pruebas/aislado/aislado.sh" || fallo "GNOME Shell aislado"
fi

echo
if [ "$FALLOS" -eq 0 ]; then
    echo "✔ Todo correcto"
else
    echo "✘ $FALLOS comprobación(es) fallida(s)"
fi
exit $(( FALLOS > 0 ))
