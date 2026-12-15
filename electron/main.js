// Kratzerturnier – Programm für Mac, Windows und Linux (Electron).
// Zeigt app/kratzerturnier.html in einem eigenen Fenster. Daten bleiben lokal.
// Dazu ein kleiner WLAN-Server: Spieler öffnen per QR-Code die Handy-Ansicht.
const { app, BrowserWindow, Menu, shell, ipcMain } = require("electron");
const path = require("path");
const http = require("http");
const os = require("os");
const fs = require("fs");
const qrcode = require("qrcode-generator");
const crypto = require("crypto");
const tv = require("./tv");
const { spawn } = require("child_process");

let mainWin = null;
const displayWins = {};   // "round" | "ranking" -> BrowserWindow
const APPDIR = path.join(__dirname, "app");
const ICON = path.join(APPDIR, "icon.png");

const webPrefs = {
  preload: path.join(__dirname, "preload.js"),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
};

/* ---------- WLAN-Server für die Handys ---------- */
let publicJSON = "null";          // vom Hauptfenster veröffentlichter, gefilterter Turnierstand
let server = null, serverPort = 0, serverError = null;
const PORTS = [8787, 8788, 8789, 8790, 8080];

function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== "IPv4" && a.family !== 4) continue;
      if (a.internal || a.address.startsWith("169.254.")) continue;
      // Heim-/Vereinsnetze zuerst (192.168.x, 10.x, 172.16–31.x)
      const prio = /^192\.168\./.test(a.address) ? 0 : /^10\./.test(a.address) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(a.address) ? 2 : 3;
      const virt = /vmnet|vbox|docker|utun|bridge|veth|virtual|hyper-v|vethernet/i.test(name) ? 10 : 0;
      out.push({ address: a.address, prio: prio + virt });
    }
  }
  return out.sort((a, b) => a.prio - b.prio).map(a => a.address);
}

// Kennung dieser Programmversion: Ändert sie sich, laden Handys/Tablets die Seite selbst neu
let BUILD = "0";
function computeBuild() {
  const h = crypto.createHash("sha256");
  for (const f of ["mobile.html", "screen.html"]) { try { h.update(fs.readFileSync(path.join(APPDIR, f))); } catch (e) {} }
  BUILD = h.digest("hex").slice(0, 12);
}
function startServer() {
  computeBuild();
  const mobile = path.join(APPDIR, "mobile.html");
  const handler = (req, res) => {
    const url = (req.url || "/").split("?")[0];
    const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-KT-Build": BUILD };
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405, headers); return res.end(); }
    if (url === "/api/state") {
      res.writeHead(200, { ...headers, "Content-Type": "application/json; charset=utf-8" });
      return res.end(publicJSON);
    }
    if (url === "/api/screen") {
      // Tablet/Fernseher meldet sich: bekommt seine Anzeige-Auswahl + Turnierstand
      const q = new URL(req.url, "http://x").searchParams, id = q.get("id") || "";
      if (!/^[a-z0-9]{12,32}$/.test(id)) { res.writeHead(400, headers); return res.end(); }
      let sc = screens[id];
      if (!sc) {
        if (Object.keys(screens).length >= 50) { res.writeHead(429, headers); return res.end(); }
        const n = Object.keys(screens).length + 1;
        sc = screens[id] = { name: "Bildschirm " + n, view: "auto", added: Date.now() };
        saveScreens();
      }
      sc.lastSeen = Date.now();
      sc.device = deviceName(req.headers["user-agent"] || "");
      const host = String(req.headers.host || "");
      const out = { screen: { name: sc.name, view: sc.view } };
      if (netMode === "internet" && tunnel.state === "on") { out.joinUrl = tunnel.url + "/"; out.join = joinQr(out.joinUrl); }
      else if (/^[\w.\-:\[\]]{1,80}$/.test(host)) { out.joinUrl = `http://${host}/`; out.join = joinQr(out.joinUrl); }
      const body = JSON.stringify(out).slice(0, -1) + ',"state":' + publicJSON + "}";
      res.writeHead(200, { ...headers, "Content-Type": "application/json; charset=utf-8" });
      return res.end(body);
    }
    if (url === "/manifest.json") {
      // „Zum Home-Bildschirm“: Tablet-Anzeige startet dann im Vollbild ohne Browserleisten
      res.writeHead(200, { ...headers, "Content-Type": "application/manifest+json; charset=utf-8" });
      return res.end(JSON.stringify({ name: "Turnier-Anzeige", short_name: "Turnier", start_url: "/screen", scope: "/",
        display: "fullscreen", orientation: "landscape", background_color: "#0c111d", theme_color: "#0c111d",
        icons: [{ src: "/icon.png", sizes: "1024x1024", type: "image/png", purpose: "any" }] }));
    }
    if (url === "/screen" || url === "/tv" || url === "/tablet") {
      fs.readFile(path.join(APPDIR, "screen.html"), (err, buf) => {
        if (err) { res.writeHead(500, headers); return res.end("Fehler"); }
        res.writeHead(200, { ...headers, "Content-Type": "text/html; charset=utf-8" }); res.end(buf);
      });
      return;
    }
    if (url === "/" || url === "/index.html") {
      fs.readFile(mobile, (err, buf) => {
        if (err) { res.writeHead(500, headers); return res.end("Fehler"); }
        res.writeHead(200, { ...headers, "Content-Type": "text/html; charset=utf-8" }); res.end(buf);
      });
      return;
    }
    if (url === "/icon.png" || url === "/apple-touch-icon.png" || url === "/favicon.ico") {
      fs.readFile(ICON, (err, buf) => {
        if (err) { res.writeHead(404, headers); return res.end(); }
        res.writeHead(200, { ...headers, "Content-Type": "image/png" }); res.end(buf);
      });
      return;
    }
    res.writeHead(404, { ...headers, "Content-Type": "text/plain; charset=utf-8" }); res.end("Nicht gefunden");
  };
  const tryPort = i => {
    if (i >= PORTS.length) { serverError = "Kein freier Port für die Handy-Ansicht gefunden (8787–8790, 8080 belegt)."; return; }
    const srv = http.createServer(handler);
    srv.once("error", () => { srv.close(); tryPort(i + 1); });
    srv.listen(PORTS[i], "0.0.0.0", () => { server = srv; serverPort = PORTS[i]; serverError = null; });
  };
  tryPort(0);
}

/* ---------- Bildschirme (Tablets, Fernseher) ---------- */
let screens = {};
const VIEWS = ["auto", "split", "machines", "ranking", "qr"];
const screensFile = () => path.join(app.getPath("userData"), "bildschirme.json");
function loadScreens() { try { screens = JSON.parse(fs.readFileSync(screensFile(), "utf8")) || {}; } catch (e) { screens = {}; } }
function saveScreens() {
  const keep = {}; for (const [k, v] of Object.entries(screens)) keep[k] = { name: v.name, view: v.view, added: v.added };
  try { fs.writeFileSync(screensFile(), JSON.stringify(keep)); } catch (e) {}
}
function deviceName(ua) {
  if (/iPad/.test(ua)) return "iPad"; if (/iPhone/.test(ua)) return "iPhone";
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? "Android-Handy" : "Android-Tablet";
  if (/Macintosh/.test(ua)) return "iPad / Mac";   // iPads melden sich wie ein Mac
  if (/Windows/.test(ua)) return "Windows"; if (/CrOS/.test(ua)) return "Chromebook";
  if (/Linux/.test(ua)) return /TV|SMART|Tizen|Web0S/i.test(ua) ? "Smart-TV" : "Linux";
  return "Gerät";
}
const joinCache = {};
function joinQr(u) { if (!joinCache[u] && Object.keys(joinCache).length > 20) for (const k in joinCache) delete joinCache[k]; return joinCache[u] || (joinCache[u] = qrSvg(u)); }
ipcMain.handle("kt-screens", () => Object.entries(screens).map(([id, v]) => ({
  id, name: v.name, view: v.view, device: v.device || "", added: v.added || 0, online: !!v.lastSeen && Date.now() - v.lastSeen < 9000, lastSeen: v.lastSeen || 0,
})).sort((a, b) => (a.added || 0) - (b.added || 0)));
ipcMain.handle("kt-screen-set", (e, id, patch) => {
  const sc = screens[id]; if (!sc || !patch) return false;
  if (typeof patch.name === "string") sc.name = patch.name.trim().slice(0, 40) || sc.name;
  if (VIEWS.includes(patch.view)) sc.view = patch.view;
  saveScreens(); return true;
});
ipcMain.handle("kt-screen-remove", (e, id) => { delete screens[id]; saveScreens(); return true; });

function qrSvg(text) {
  const qr = qrcode(0, "M");
  qr.addData(text); qr.make();
  return qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
}

ipcMain.on("kt-publish", (e, json) => {
  if (!mainWin || e.sender !== mainWin.webContents) return;   // nur das Hauptfenster darf veröffentlichen
  if (typeof json === "string" && json.length < 2_000_000) publicJSON = json;
});
ipcMain.handle("kt-net-info", () => {
  if (!server) return { error: serverError || "Der Handy-Server startet noch – bitte gleich noch einmal versuchen." };
  if (netMode === "internet") {
    if (tunnel.state === "on") {
      const u = tunnel.url + "/";
      return { port: serverPort, mode: "internet", urls: [{ url: u, svg: qrSvg(u), screenUrl: u + "screen", screenSvg: qrSvg(u + "screen"), internet: true }] };
    }
    if (tunnel.state === "error") return { mode: "internet", error: tunnel.error || "Die Internet-Verbindung konnte nicht aufgebaut werden." };
    return { mode: "internet", pending: true, error: "Internet-Verbindung wird aufgebaut … das dauert ein paar Sekunden." };
  }
  const urls = lanAddresses().map(ip => `http://${ip}:${serverPort}/`);
  if (!urls.length) return { error: "Dieser Rechner ist mit keinem Netzwerk verbunden. Bitte mit dem WLAN verbinden (Handys müssen im selben WLAN sein)." };
  return { port: serverPort, urls: urls.map(url => ({ url, svg: qrSvg(url), screenUrl: url + "screen", screenSvg: qrSvg(url + "screen") })) };
});
/* ---------- Verbindung über das Internet (Cloudflare-Tunnel, ohne Konto) ---------- */
// Im Modus „Internet“ bekommt der Handy-Server eine öffentliche https-Adresse (…trycloudflare.com).
// Handys brauchen dann kein WLAN, nur mobiles Internet. Die Adresse ist bei jedem Start neu.
let netMode = "lan";
let tunnel = { state: "off", url: "", error: "", proc: null, tries: 0 };
const netFile = () => path.join(app.getPath("userData"), "verbindung.json");
function loadNet() { try { netMode = JSON.parse(fs.readFileSync(netFile(), "utf8")).mode === "internet" ? "internet" : "lan"; } catch (e) { netMode = "lan"; } }
function saveNet() { try { fs.writeFileSync(netFile(), JSON.stringify({ mode: netMode })); } catch (e) {} }
function cloudflaredPath() {
  const name = process.platform === "win32" ? "cloudflared.exe" : "cloudflared";
  const c = [path.join(process.resourcesPath || "", name), path.join(__dirname, "vendor", process.platform + "-" + process.arch, name)];
  return c.find(f => { try { return fs.statSync(f).isFile(); } catch (e) { return false; } });
}
function startTunnel() {
  if (tunnel.proc || netMode !== "internet") return;
  if (!server) { tunnel.state = "starting"; setTimeout(startTunnel, 1000); return; }
  const bin = cloudflaredPath();
  if (!bin) { Object.assign(tunnel, { state: "error", url: "", error: "Das Internet-Modul fehlt in dieser Programmversion." }); return; }
  Object.assign(tunnel, { state: "starting", url: "", error: "" });
  let p;
  try { p = spawn(bin, ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${serverPort}`], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true }); }
  catch (e) { Object.assign(tunnel, { state: "error", error: "Internet-Modul ließ sich nicht starten: " + e.message }); return; }
  tunnel.proc = p;
  let log = "";
  const onData = d => {
    if (tunnel.proc !== p) return;
    log = (log + d).slice(-30000);
    const m = log.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
    if (m && !tunnel.url) tunnel.url = m[0];
    if (tunnel.url && /Registered tunnel connection/i.test(log) && !tunnel.checking && tunnel.state !== "on") waitForDns(p, tunnel.url);
  };
  p.stdout.on("data", onData); p.stderr.on("data", onData);
  p.on("error", e => { if (tunnel.proc === p) Object.assign(tunnel, { proc: null, state: "error", url: "", error: "Internet-Modul ließ sich nicht starten: " + e.message }); });
  p.on("exit", () => {
    if (tunnel.proc !== p) return;
    const lines = log.split("\n").filter(l => / ERR /.test(l));
    Object.assign(tunnel, { proc: null, url: "", state: "error",
      error: /failed to request quick Tunnel|dial tcp|no such host|lookup/i.test(log) ? "Keine Verbindung zu Cloudflare – ist dieser Rechner mit dem Internet verbunden?"
        : "Die Internet-Verbindung wurde getrennt." + (lines.length ? " (" + lines.pop().replace(/^.*ERR\s*/, "").slice(0, 120) + ")" : "") });
    // automatisch neu versuchen
    if (netMode === "internet" && tunnel.tries++ < 20) setTimeout(() => { if (netMode === "internet" && !tunnel.proc) startTunnel(); }, Math.min(30000, 3000 * tunnel.tries));
  });
}
// Adresse erst zeigen, wenn sie im Internet bekannt ist – sonst merken sich Router/Handys
// „gibt es nicht“ und die Seite lädt minutenlang nicht.
// Direkt beim zuständigen Cloudflare-Namensserver fragen: der speichert nichts zwischen,
// so landet kein „gibt es nicht“ in fremden Zwischenspeichern.
let authIps = null;
async function authServers() {
  if (authIps && authIps.length) return authIps;
  const dnsp = require("dns").promises, ips = [];
  try { for (const n of (await dnsp.resolveNs("trycloudflare.com")).slice(0, 2)) { try { ips.push(...await dnsp.resolve4(n)); } catch (e) {} } } catch (e) {}
  return (authIps = ips);
}
async function dnsKnown(host) {
  try {
    const ips = await authServers(); if (!ips.length) return false;
    const r = new (require("dns").promises.Resolver)({ timeout: 3000, tries: 1 }); r.setServers(ips);
    return (await r.resolve4(host)).length > 0;
  } catch (e) { return false; }
}
async function waitForDns(p, url) {
  tunnel.checking = true;
  const host = url.replace(/^https:\/\//, ""); url = url + "/";
  for (let i = 0; i < 45 && tunnel.proc === p; i++) {
    if (await dnsKnown(host)) break;
    await new Promise(r => setTimeout(r, 2000));
  }
  // dann warten, bis die Adresse mehrmals hintereinander wirklich antwortet
  const ok = () => new Promise(resolve => {
    const req = require("https").get(url + "api/state", { timeout: 5000 }, res => { res.resume(); resolve(res.statusCode === 200); });
    req.on("timeout", () => req.destroy()); req.on("error", () => resolve(false));
  });
  for (let i = 0, good = 0; i < 40 && good < 3 && tunnel.proc === p; i++) {
    good = (await ok()) ? good + 1 : 0;
    await new Promise(r => setTimeout(r, 1500));
  }
  tunnel.checking = false;
  if (tunnel.proc === p && tunnel.url + "/" === url) { tunnel.state = "on"; tunnel.tries = 0; }
}
function stopTunnel() {
  const p = tunnel.proc;
  Object.assign(tunnel, { proc: null, state: "off", url: "", error: "", tries: 0 });
  if (p) { try { p.kill(); } catch (e) {} }
}
const netStatus = () => ({ mode: netMode, state: netMode === "internet" ? tunnel.state : "off", url: tunnel.state === "on" ? tunnel.url + "/" : "", error: tunnel.error });
ipcMain.handle("kt-net-mode", (e, mode) => {
  if (mode === "lan" || mode === "internet") {
    if (!mainWin || e.sender !== mainWin.webContents) return netStatus();
    if (mode !== netMode) { netMode = mode; saveNet(); if (mode === "internet") { tunnel.tries = 0; startTunnel(); } else stopTunnel(); }
    else if (mode === "internet" && !tunnel.proc) { tunnel.tries = 0; startTunnel(); }
  }
  return netStatus();
});
app.on("will-quit", stopTunnel);

/* ---------- Fernseher im WLAN suchen und fernsteuern ---------- */
const fromMain = e => mainWin && e.sender === mainWin.webContents;
let tvReady = false;
const tvInit = () => { if (!tvReady) { tv.init(path.join(app.getPath("userData"), "fernseher.json")); tvReady = true; } };
const screenUrl = () => { const ip = lanAddresses()[0]; return server && ip ? `http://${ip}:${serverPort}/screen` : ""; };
ipcMain.handle("kt-tv-list", e => { if (!fromMain(e)) return []; tvInit(); return tv.list(); });
ipcMain.handle("kt-tv-scan", e => { if (!fromMain(e)) return []; tvInit(); return tv.scan(lanAddresses()); });
ipcMain.handle("kt-tv-show", (e, id) => {
  if (!fromMain(e)) return { ok: false }; tvInit();
  const u = screenUrl(); if (!u) return { ok: false, msg: "Der WLAN-Server läuft nicht oder der Rechner ist nicht im WLAN." };
  return tv.show(String(id), u).then(r => ({ ...r, url: u }));
});
ipcMain.handle("kt-tv-off", (e, id) => { if (!fromMain(e)) return { ok: false }; tvInit(); return tv.off(String(id)); });
ipcMain.handle("kt-tv-wake", (e, id) => { if (!fromMain(e)) return { ok: false }; tvInit(); return tv.wake(String(id), lanAddresses()); });
ipcMain.handle("kt-tv-forget", (e, id) => { if (!fromMain(e)) return false; tvInit(); return tv.forget(String(id)); });
ipcMain.handle("kt-qr", (e, text) => qrSvg(String(text).slice(0, 500)));

/* ---------- Fenster ---------- */
function createMain() {
  mainWin = new BrowserWindow({
    width: 1150, height: 820, minWidth: 420, minHeight: 500,
    title: "Kratzerturnier", icon: ICON, webPreferences: webPrefs,
  });
  mainWin.loadFile(path.join(APPDIR, "kratzerturnier.html"));
  mainWin.on("closed", () => { mainWin = null; Object.values(displayWins).forEach(w => !w.isDestroyed() && w.close()); });
  wireWindowOpen(mainWin.webContents);
}

// window.open(...?view=round|ranking) aus der Seite → eigenes Anzeige-Fenster
function wireWindowOpen(contents) {
  contents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith("file:")) { if (/^https?:/.test(url)) shell.openExternal(url); return { action: "deny" }; }
    const view = new URL(url).searchParams.get("view") === "round" ? "round" : "ranking";
    const existing = displayWins[view];
    if (existing && !existing.isDestroyed()) { existing.show(); existing.focus(); return { action: "deny" }; }
    return {
      action: "allow",
      overrideBrowserWindowOptions: {
        width: 1280, height: 800, autoHideMenuBar: true, icon: ICON,
        title: view === "round" ? "Kratzerturnier – Automaten" : "Kratzerturnier – Rangliste",
        webPreferences: webPrefs,
      },
    };
  });
  contents.on("did-create-window", (win, { url }) => {
    const view = new URL(url).searchParams.get("view") === "round" ? "round" : "ranking";
    displayWins[view] = win;
    win.on("page-title-updated", e => e.preventDefault());
    win.on("closed", () => { if (displayWins[view] === win) delete displayWins[view]; });
  });
}

function js(code) { if (mainWin) mainWin.webContents.executeJavaScript(code).catch(() => {}); }

// Lizenztexte der mitgelieferten Open-Source-Bestandteile anzeigen
function openLicenses() {
  const f = app.isPackaged ? path.join(process.resourcesPath, "LIZENZEN.txt") : path.join(__dirname, "LIZENZEN.txt");
  if (fs.existsSync(f)) shell.openPath(f); else shell.openExternal("https://kratzerturnier.de/lizenzen.html");
}

function buildMenu() {
  const isMac = process.platform === "darwin";
  const template = [
    ...(isMac ? [{ label: "Kratzerturnier", submenu: [
      { label: "Über Kratzerturnier", role: "about" }, { type: "separator" },
      { label: "Kratzerturnier ausblenden", role: "hide" }, { label: "Andere ausblenden", role: "hideOthers" }, { label: "Alle einblenden", role: "unhide" },
      { type: "separator" }, { label: "Kratzerturnier beenden", role: "quit" } ] }] : []),
    {
      label: isMac ? "Ablage" : "Datei",
      submenu: [
        { label: "Turnier speichern …", accelerator: "CmdOrCtrl+S", click: () => js("document.getElementById('btnExport').click()") },
        { label: "Turnier laden …", accelerator: "CmdOrCtrl+O", click: () => js("document.getElementById('fileImport').click()") },
        { type: "separator" },
        { label: "Drucken …", accelerator: "CmdOrCtrl+P", click: () => mainWin && mainWin.webContents.print() },
        { type: "separator" },
        { label: "Automaten in eigenem Fenster", accelerator: "CmdOrCtrl+1", click: () => js("document.querySelector('nav button[data-pop=round]').click()") },
        { label: "Rangliste in eigenem Fenster", accelerator: "CmdOrCtrl+2", click: () => js("document.querySelector('nav button[data-pop=ranking]').click()") },
        { label: "Handy-QR-Code anzeigen", accelerator: "CmdOrCtrl+3", click: () => js("(document.getElementById('tabPhone').style.display!=='none'?document.getElementById('tabPhone'):document.getElementById('btnPhone')).click()") },
        ...(isMac ? [] : [{ type: "separator" }, { label: "Beenden", role: "quit" }]),
      ],
    },
    {
      label: "Bearbeiten",
      submenu: [
        { label: "Rückgängig", role: "undo" }, { label: "Wiederholen", role: "redo" }, { type: "separator" },
        { label: "Ausschneiden", role: "cut" }, { label: "Kopieren", role: "copy" },
        { label: "Einfügen", role: "paste" }, { label: "Alles auswählen", role: "selectAll" },
      ],
    },
    {
      label: "Darstellung",
      submenu: [
        { label: "Größer", role: "zoomIn" }, { label: "Kleiner", role: "zoomOut" },
        { label: "Originalgröße", role: "resetZoom" }, { type: "separator" },
        { label: "Vollbild", role: "togglefullscreen" },
        { type: "separator" },
        { label: "Neu laden", role: "reload" },
      ],
    },
    ...(isMac ? [{ label: "Fenster", role: "windowMenu" }] : []),
    {
      label: "Hilfe",
      role: "help",
      submenu: [
        { label: "Webseite kratzerturnier.de", click: () => shell.openExternal("https://kratzerturnier.de") },
        { label: "Kontakt & Änderungswünsche", click: () => shell.openExternal("https://kratzerturnier.de/online/kontakt.php") },
        { type: "separator" },
        { label: "Lizenzen (Open Source) …", click: openLicenses },
        { label: "Impressum", click: () => shell.openExternal("https://kratzerturnier.de/impressum.html") },
        { label: "Datenschutz", click: () => shell.openExternal("https://kratzerturnier.de/datenschutz.html") },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// Testmodus (nur für Entwicklung): eigener, leerer Datenordner + Testskript
if (process.env.KT_USERDATA) app.setPath("userData", process.env.KT_USERDATA);
if (process.env.KT_TEST_JS) {
  app.whenReady().then(() => setTimeout(() => {
    if (!mainWin) return;
    const code = fs.readFileSync(process.env.KT_TEST_JS, "utf8");
    mainWin.webContents.executeJavaScript(code)
      .then(r => {
        fs.writeFileSync(process.env.KT_TEST_OUT, typeof r === "string" ? r : JSON.stringify(r, null, 1));
        setTimeout(() => mainWin && mainWin.webContents.capturePage().then(img => fs.writeFileSync(process.env.KT_TEST_OUT + ".png", img.toPNG())), 1200);
      })
      .catch(e => fs.writeFileSync(process.env.KT_TEST_OUT, "FEHLER " + e));
  }, 1500));
}

// Nur eine Instanz – ein zweiter Start holt das Fenster nach vorne
if (!process.env.KT_USERDATA && !app.requestSingleInstanceLock()) { app.quit(); }
else {
  app.on("second-instance", () => { if (mainWin) { if (mainWin.isMinimized()) mainWin.restore(); mainWin.focus(); } });
  app.whenReady().then(() => { loadScreens(); loadNet(); buildMenu(); startServer(); createMain(); startTunnel(); });
  app.on("activate", () => { if (!mainWin) createMain(); });
  app.on("window-all-closed", () => app.quit());
}
