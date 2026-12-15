<p align="center">
  <img src="bilder/icon.png" width="120" alt="Kratzerturnier-Logo">
</p>

<h1 align="center">Kratzerturnier</h1>

<p align="center">
  <b>Dein Kratzerturnier. Läuft von selbst.</b><br>
  Kostenlose Turnier-Software für Dart-Kratzerturniere – für Verein, Kneipe und Dartabend.
</p>

<p align="center">
  Windows · Mac · Linux &nbsp;|&nbsp; ohne Anmeldung &nbsp;|&nbsp; ohne Werbung
</p>

<p align="center">
  <a href="https://kratzerturnier.de"><b>⬇ Fertige Programme auf kratzerturnier.de</b></a>
</p>

![Automaten: wer wo spielt und wie viele Kratzer jeder noch hat](bilder/round.jpg)

## Was ist ein Kratzerturnier?

Ein beliebtes Dart-Spaßturnier: Mehrere Leute spielen gleichzeitig an einem Automaten. Wer ein Spiel als Punktletzter beendet, bekommt einen **Kratzer** und verliert damit ein Leben. Wer keine Leben mehr hat, scheidet aus – oder darf je nach Regel noch eine **Schwimmrunde** drehen. Gewonnen hat, wer als Letzter übrig bleibt.

Das Programm übernimmt dabei die Arbeit: auslosen, mitzählen, anzeigen.

## Das kann es

- 🎲 **Automatische Auslosung** – verteilt alle gleichmäßig auf die freien Automaten. Wer länger gewartet hat, kommt zuerst dran.
- 💪 **Kratzer nach Spielstärke** – Schwächere bekommen mehr Leben, auf Wunsch gibt es einen Extra-Kratzer für Damen.
- 🏊 **Schwimmrunde** – eine letzte Chance, mit animiertem Schwimmbecken auf den Anzeigen.
- 📱 **Live auf dem Handy** – QR-Code scannen, Namen antippen, fertig. Ganz ohne App.
- 📺 **Tablet oder Fernseher als Tafel** – Automaten, Rangliste oder beides im Wechsel. LG- und Samsung-Fernseher findet das Programm im WLAN.
- 🌍 **Auch ohne WLAN vor Ort** – im Internet-Modus verbinden sich die Handys über mobile Daten.
- 💶 **Startgeld und Preisgeld** – Topf, Ausschüttung und Einbehalt werden berechnet.
- ⏱️ **Zeitschätzung** – wie viele Spiele noch kommen und wie lange es ungefähr dauert.
- 🔒 **Daten bleiben bei dir** – Turniere werden auf deinem Rechner gespeichert und lassen sich als Datei sichern und ausdrucken.

## Bilder

| Spieler eintragen | Rangliste |
|---|---|
| ![Spieler eintragen](bilder/players.jpg) | ![Rangliste](bilder/ranking.jpg) |

## In drei Schritten zum Turnier

1. **Einstellen:** Turniername, Spielmodus (z. B. 301 Single Out), Anzahl der Automaten und Kratzer je Spielstärke.
2. **Spieler eintragen:** Namen und Stärke eingeben, einzeln oder als ganze Liste.
3. **Losspielen:** auslosen, Spiel starten und nach jedem Spiel antippen, wer Punktletzter war.

## Installieren

Die fertigen Programme gibt es auf **[kratzerturnier.de](https://kratzerturnier.de)**, für Windows 10/11, macOS ab Version 12 und Linux (64 Bit). Dort steht auch, wie du sie installierst.

Windows und macOS zeigen beim ersten Öffnen eine Warnung, weil das Programm nicht mit einem kostenpflichtigen Entwickler-Zertifikat signiert ist.

## Selbst bauen

Du brauchst [Node.js](https://nodejs.org) mit npm und eine Bash-Umgebung (unter Windows zum Beispiel Git Bash).

```bash
git clone https://github.com/ralle1307/Kratzer-Turnier-app.git
cd Kratzer-Turnier-app/electron
npm ci
node node_modules/electron/install.js   # lädt Electron, neuere npm-Versionen tun das nicht von selbst
bash prepare.sh
npm start
```

Zum Bauen der Installer lädst du vorher einmal das Internet-Modul `cloudflared`. Das Skript prüft die Prüfsummen selbst:

```bash
bash cloudflared-laden.sh
npm run build:mac     # oder build:win / build:linux
```

Die Ergebnisse liegen danach in `electron/dist`.

### Was liegt wo?

| Datei | Aufgabe |
|---|---|
| `kratzerturnier.html` | das Turnierprogramm |
| `mobile.html` | Ansicht für die Handys |
| `screen.html` | Anzeige für Tablet und Fernseher |
| `electron/main.js` | Programmfenster, Verbindung zu Handys und Anzeigen |
| `electron/tv.js` | Suche und Steuerung von LG- und Samsung-Fernsehern |
| `electron/legacy.js` | übersetzt die Anzeige für ältere Fernseher |

## Fehler gefunden oder eine Idee?

Schreib gern ein [Issue](https://github.com/ralle1307/Kratzer-Turnier-app/issues) oder nutze das [Kontaktformular](https://kratzerturnier.de/online/kontakt.php). Bitte keine echten Namen aus euren Turnieren in ein Issue schreiben, denn die sind öffentlich.

## Lizenz

© 2026 Ralf Osen. Veröffentlicht unter der **GNU General Public License, Version 3** (siehe [LICENSE](LICENSE)). Du darfst das Programm nutzen, verändern und weitergeben. Gibst du es weiter, auch verändert, muss der Quellcode ebenfalls unter dieser Lizenz verfügbar sein.

Die Lizenzen der verwendeten Open-Source-Bestandteile stehen in [electron/LIZENZEN.txt](electron/LIZENZEN.txt).
