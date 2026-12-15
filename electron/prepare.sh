#!/bin/bash
# Kopiert Programm, Handy-Seite und Icon in den Electron-Ordner (vor jedem Bauen aufrufen).
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p app build
node checkjs.js ../kratzerturnier.html ../mobile.html ../screen.html   # bricht bei Skriptfehlern ab
cp ../kratzerturnier.html ../mobile.html app/
node legacy.js ../screen.html app/screen.html   # auch für alte Fernseher-Browser
if [ ! -f build/icon.png ]; then
  T="$(mktemp -d)"; mkdir -p "$T/i.iconset"
  swift ../app/makeicon.swift "$T/i.iconset" >/dev/null
  cp "$T/i.iconset/icon_512x512@2x.png" build/icon.png
  rm -r "$T"
fi
cp build/icon.png app/icon.png
node lizenzen.js   # LIZENZEN.txt für die Programme
echo "vorbereitet"
