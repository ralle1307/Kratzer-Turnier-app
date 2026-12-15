#!/bin/bash
# Lädt cloudflared (für den Modus „Internet“) von der offiziellen GitHub-Seite
# und legt es in vendor/ ab. Wird nur zum Bauen der Installer gebraucht.
set -euo pipefail
cd "$(dirname "$0")"
VERSION="2026.11.1"
BASIS="https://github.com/cloudflare/cloudflared/releases/download/$VERSION"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

pruefsumme() {
  if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1
}

hole() {   # Dateiname, SHA-256
  echo "lade $1 …"
  curl -fL --retry 3 -sS -o "$TMP/$1" "$BASIS/$1"
  [ "$(pruefsumme "$TMP/$1")" = "$2" ] || { echo "FEHLER: Prüfsumme von $1 stimmt nicht"; exit 1; }
}

mkdir -p vendor/darwin-x64 vendor/darwin-arm64 vendor/linux-x64 vendor/win32-x64

hole cloudflared-darwin-amd64.tgz 5e0403b188dfee71fbd9b995e7dc9910d61b661c52371935ab6475d41185632f
tar -xzf "$TMP/cloudflared-darwin-amd64.tgz" -C vendor/darwin-x64 cloudflared

hole cloudflared-darwin-arm64.tgz 02fe4bcf08f2c09699cff30658228a739a0c47fb75f3653d1b8772a27ade4462
tar -xzf "$TMP/cloudflared-darwin-arm64.tgz" -C vendor/darwin-arm64 cloudflared

hole cloudflared-linux-amd64 97bb3b02d23a5980fc9c15a1a270e692da1923f103f920d5b16d4931d5ab55e7
cp "$TMP/cloudflared-linux-amd64" vendor/linux-x64/cloudflared

hole cloudflared-windows-amd64.exe 341deda3db5ec498a0482254d6c38c0b7cf01a30c37bb5dd95d2216d08955e35
cp "$TMP/cloudflared-windows-amd64.exe" vendor/win32-x64/cloudflared.exe

chmod +x vendor/darwin-x64/cloudflared vendor/darwin-arm64/cloudflared vendor/linux-x64/cloudflared
echo "fertig: cloudflared $VERSION liegt in electron/vendor"
