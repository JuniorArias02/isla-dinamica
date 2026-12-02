#!/bin/bash
# SPDX-License-Identifier: GPL-2.0-or-later
# SPDX-FileCopyrightText: 2026 JuniorArias02
#
# Instala (o actualiza) la extensión de GNOME desde el código, sin Node ni npm.
# Arma la extensión completa (plataformas/gnome + el núcleo + los iconos), la empaqueta
# igual que `npm run empaquetar:gnome` y la instala con `gnome-extensions install`.
#
# Uso:  ./herramientas/instalar-gnome.sh
# Después: cerrar sesión, volver a entrar y `gnome-extensions enable isla-dinamica@juniorarias02`.

set -eu
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
TEMPORAL="$(mktemp -d)"
trap 'rm -rf "$TEMPORAL"' EXIT

EXTENSION="$TEMPORAL/isla-dinamica@juniorarias02"
mkdir -p "$EXTENSION/recursos"
cp -r "$RAIZ/plataformas/gnome/extension.js" "$RAIZ/plataformas/gnome/prefs.js" "$RAIZ/plataformas/gnome/metadata.json" \
    "$RAIZ/plataformas/gnome/stylesheet.css" "$RAIZ/plataformas/gnome/modulos" "$RAIZ/plataformas/gnome/schemas" "$EXTENSION/"
cp -r "$RAIZ/plataformas/gnome/recursos/estilos" "$EXTENSION/recursos/"
cp -r "$RAIZ/recursos/iconos" "$EXTENSION/recursos/iconos"
cp -r "$RAIZ/nucleo" "$EXTENSION/nucleo"
cp "$RAIZ/LICENSE" "$EXTENSION/"
rm -f "$EXTENSION/schemas/gschemas.compiled"

gnome-extensions pack "$EXTENSION" --extra-source=modulos --extra-source=nucleo --extra-source=recursos \
    --extra-source=LICENSE --schema=schemas/org.gnome.shell.extensions.isla-dinamica.gschema.xml \
    --out-dir="$TEMPORAL" --force
gnome-extensions install --force "$TEMPORAL/isla-dinamica@juniorarias02.shell-extension.zip"
echo "✔ Instalada. Cierra sesión, vuelve a entrar y actívala: gnome-extensions enable isla-dinamica@juniorarias02"
