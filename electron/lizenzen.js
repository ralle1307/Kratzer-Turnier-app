// Erzeugt LIZENZEN.txt (wird mit den Programmen ausgeliefert) aus den Original-Lizenztexten.
// Aufruf: node lizenzen.js   (wird von prepare.sh aufgerufen)
const fs = require("fs");
const path = require("path");
const nm = p => fs.readFileSync(path.join(__dirname, "node_modules", p), "utf8").trim();
const pkg = require("./package.json");

// Offizieller Apache-2.0-Text (Abschnitt „Terms and Conditions“), aus einem Paket mit Originaltext
const apacheFull = nm("exponential-backoff/LICENSE");
const apache = apacheFull.slice(0, apacheFull.indexOf("END OF TERMS AND CONDITIONS") + "END OF TERMS AND CONDITIONS".length);

const qrHeader = `Copyright (c) 2009 Kazuhiko Arase
URL: http://www.d-project.com/
Licensed under the MIT license: http://www.opensource.org/licenses/mit-license.php
The word 'QR Code' is registered trademark of DENSO WAVE INCORPORATED`;

const mitText = nm("@babel/helpers/LICENSE").replace(/^MIT License\s+Copyright[^\n]*\n/, "").trim();

const parts = [
  ["Electron " + pkg.devDependencies.electron, "MIT", "https://github.com/electron/electron", nm("electron/dist/LICENSE")],
  ["Chromium (in Electron enthalten)", "BSD-3-Clause und weitere",
   "https://www.chromium.org", "Die vollständigen Lizenzen von Chromium und seinen Bestandteilen liegen dem Programm als Datei\n„LICENSES.chromium.html“ bei (im Programmordner neben dieser Datei bzw. im Ordner „Resources“)."],
  ["cloudflared 2026.11.1 (Cloudflare, Inc.)", "Apache License 2.0",
   "https://github.com/cloudflare/cloudflared (Quellcode)",
   "Copyright (c) Cloudflare, Inc.\nUnverändert mitgeliefertes Programm, wird nur für den Modus „Internet“ genutzt.\nVollständiger Lizenztext: siehe Abschnitt „Apache License 2.0“ am Ende dieser Datei."],
  ["ws " + pkg.dependencies.ws, "MIT", "https://github.com/websockets/ws", nm("ws/LICENSE")],
  ["qrcode-generator " + pkg.dependencies["qrcode-generator"], "MIT", "https://github.com/kazuhikoarase/qrcode-generator",
   qrHeader + "\n\n" + mitText.replace(/^Permission/, "Permission")],
  ["Babel-Hilfsfunktionen (in der Bildschirm-Seite für ältere Fernseher)", "MIT", "https://babeljs.io", nm("@babel/helpers/LICENSE")],
];

const line = "=".repeat(72);
let out = `KRATZERTURNIER – LIZENZEN DRITTER
${line}

Kratzerturnier ist kostenlos. Es enthält folgende Open-Source-Bestandteile,
die unter den jeweils angegebenen Lizenzen stehen. Wir danken allen Autoren!

`;
for (const [name, lic, url, text] of parts) {
  out += `${line}\n${name}\nLizenz: ${lic}\nQuelle: ${url}\n${line}\n\n${text}\n\n`;
}
out += `${line}\nApache License 2.0 (vollständiger Text, gilt für cloudflared)\n${line}\n\n${apache}\n`;

fs.writeFileSync(path.join(__dirname, "LIZENZEN.txt"), out);
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(parts.map(([n, l, u, t]) => ({ n, l, u, t })).concat([{ n: "Apache License 2.0 (vollständiger Text)", l: "", u: "https://www.apache.org/licenses/LICENSE-2.0", t: apache }])));
console.log("LIZENZEN.txt erzeugt");
