// Fernseher im WLAN finden und die Turnier-Anzeige direkt darauf öffnen.
// LG (webOS) und Samsung (Tizen) lassen sich fernsteuern; andere Geräte werden
// angezeigt, dort muss die Adresse von Hand im TV-Browser geöffnet werden.
const dgram = require("dgram");
const http = require("http");
const fs = require("fs");
const { execFile } = require("child_process");
const WebSocket = require("ws");

const APPNAME = "Kratzerturnier";
let file = null, tvs = {};       // id -> {id, ip, mac, kind, name, model, maker, key, seen}

function init(storeFile) {
  file = storeFile;
  try { tvs = JSON.parse(fs.readFileSync(file, "utf8")) || {}; } catch (e) { tvs = {}; }
}
function save() { try { fs.writeFileSync(file, JSON.stringify(tvs)); } catch (e) {} }

/* ---------- Suche (SSDP / UPnP) ---------- */
function ssdpSearch(localIps, ms) {
  return new Promise(resolve => {
    const found = {};   // ip -> {locations:Set, st:Set, server}
    const socks = [];
    const targets = ["ssdp:all", "urn:dial-multiscreen-org:service:dial:1", "urn:lge-com:service:webos-second-screen:1",
      "urn:samsung.com:device:RemoteControlReceiver:1", "urn:schemas-upnp-org:device:MediaRenderer:1"];
    const bindTo = localIps.length ? localIps : [undefined];
    for (const ip of bindTo) {
      const s = dgram.createSocket({ type: "udp4", reuseAddr: true });
      s.on("error", () => { try { s.close(); } catch (e) {} });
      s.on("message", (buf, rinfo) => {
        const t = buf.toString("utf8"), h = k => { const m = t.match(new RegExp("^" + k + ":\\s*(.*)$", "im")); return m ? m[1].trim() : ""; };
        const f = found[rinfo.address] || (found[rinfo.address] = { locations: new Set(), st: new Set(), server: "" });
        if (h("location")) f.locations.add(h("location"));
        if (h("st")) f.st.add(h("st"));
        if (h("server")) f.server = h("server");
      });
      s.bind(0, ip, () => {
        try { if (ip) s.setMulticastInterface(ip); } catch (e) {}
        for (const st of targets) {
          const msg = Buffer.from(`M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: ${st}\r\n\r\n`);
          s.send(msg, 1900, "239.255.255.250", () => {});
          setTimeout(() => { try { s.send(msg, 1900, "239.255.255.250", () => {}); } catch (e) {} }, 700);
        }
      });
      socks.push(s);
    }
    setTimeout(() => { socks.forEach(s => { try { s.close(); } catch (e) {} }); resolve(found); }, ms);
  });
}
function httpGet(url, ms = 2500) {
  return new Promise(resolve => {
    try {
      const req = http.get(url, { timeout: ms }, res => {
        let d = ""; res.setEncoding("utf8");
        res.on("data", c => { d += c; if (d.length > 200000) req.destroy(); });
        res.on("end", () => resolve(d));
      });
      req.on("timeout", () => req.destroy()); req.on("error", () => resolve(""));
    } catch (e) { resolve(""); }
  });
}
const tag = (xml, n) => { const m = xml.match(new RegExp(`<${n}>([^<]*)</${n}>`, "i")); return m ? m[1].trim() : ""; };
function macOf(ip) {
  if (process.platform === "linux") {   // Linux: ARP-Tabelle direkt lesen (arp ist oft nicht installiert)
    try {
      const line = fs.readFileSync("/proc/net/arp", "utf8").split("\n").find(l => l.split(/\s+/)[0] === ip);
      const mac = line && line.split(/\s+/)[3];
      if (mac && /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac) && mac !== "00:00:00:00:00:00") return Promise.resolve(mac.toLowerCase());
    } catch (e) {}
  }
  const win = process.platform === "win32";
  const cmd = win ? "arp" : process.platform === "darwin" ? "/usr/sbin/arp" : "arp";
  return new Promise(resolve => execFile(cmd, win ? ["-a", ip] : ["-n", ip], { timeout: 2000, windowsHide: true }, (err, out) => {
    const m = String(out || "").match(/([0-9a-f]{1,2}(?:[:-][0-9a-f]{1,2}){5})/i);
    resolve(m ? m[1].split(/[:-]/).map(x => x.padStart(2, "0")).join(":").toLowerCase() : "");
  }));
}

async function scan(localIps) {
  const found = await ssdpSearch(localIps, 4000);
  const now = Date.now(), seenIps = new Set();
  await Promise.all(Object.entries(found).map(async ([ip, f]) => {
    let name = "", maker = "", model = "", types = [];
    for (const loc of [...f.locations].slice(0, 3)) {
      const x = await httpGet(loc); if (!x) continue;
      name = name || tag(x, "friendlyName"); maker = maker || tag(x, "manufacturer"); model = model || tag(x, "modelName");
      types.push(...(x.match(/<deviceType>[^<]*<\/deviceType>/gi) || []));
    }
    const all = [...f.st, f.server, ...types].join(" ");
    let kind = "";
    if (/webos-second-screen|web0s|webos/i.test(all) || (/^LG/i.test(maker) && /MediaRenderer|dial/i.test(all))) kind = "lg";
    else if (/samsung/i.test(maker + all) && /RemoteControlReceiver|MediaRenderer|dial|tizen/i.test(all)) kind = "samsung";
    else if (/amazon/i.test(maker) || /AFT/i.test(model)) kind = "firetv";
    else if (/google|chromecast/i.test(maker + model) || /android/i.test(all)) kind = "android";
    else if (/MediaRenderer|dial-multiscreen/i.test(all) && !/fritz|avm|router|repeater|nas|printer|sonos|speaker/i.test(maker + model + name)) kind = "other";
    if (!kind) return;
    // Samsung: zur Sicherheit über die eigene Schnittstelle bestätigen
    if (kind === "samsung") {
      const j = await httpGet(`http://${ip}:8001/api/v2/`, 2000);
      try { const d = JSON.parse(j).device || {}; name = d.name || name; model = d.modelName || model; if (d.type && !/TV/i.test(d.type)) kind = "other"; } catch (e) {}
    }
    const mac = await macOf(ip);
    const id = mac || ip;
    // gleiche MAC unter neuer IP? alten Eintrag übernehmen
    for (const [k, t] of Object.entries(tvs)) if (k !== id && t.ip === ip) delete tvs[k];
    const old = tvs[id] || {};
    tvs[id] = { ...old, id, ip, mac: mac || old.mac || "", kind, name: (name || old.name || "Fernseher").slice(0, 60), maker: maker.slice(0, 40), model: model.slice(0, 40), seen: now };
    seenIps.add(id);
  }));
  save();
  return list(seenIps);
}
function list(onlineIds) {
  return Object.values(tvs).map(t => ({
    id: t.id, ip: t.ip, kind: t.kind, name: t.name, maker: t.maker || "", model: t.model || "", paired: !!t.key, canWake: !!t.mac,
    online: onlineIds ? onlineIds.has(t.id) : Date.now() - (t.seen || 0) < 60000,
  })).sort((a, b) => b.online - a.online || a.name.localeCompare(b.name));
}
function forget(id) { delete tvs[id]; save(); return true; }

/* ---------- Einschalten (Wake-on-LAN) ---------- */
function wake(id, localIps) {
  const t = tvs[id]; if (!t || !t.mac) return Promise.resolve({ ok: false, msg: "Für diesen Fernseher ist keine Geräteadresse bekannt." });
  const mac = Buffer.from(t.mac.replace(/:/g, ""), "hex"); if (mac.length !== 6) return Promise.resolve({ ok: false, msg: "Ungültige Geräteadresse." });
  const pkt = Buffer.concat([Buffer.alloc(6, 0xff), ...Array(16).fill(mac)]);
  const bcast = ["255.255.255.255", ...(t.ip ? [t.ip.replace(/\.\d+$/, ".255")] : [])];
  return new Promise(resolve => {
    const s = dgram.createSocket("udp4");
    s.on("error", () => {});
    s.bind(0, () => {
      s.setBroadcast(true);
      let n = 0; for (const b of bcast) for (const port of [9, 7]) { n++; s.send(pkt, port, b, () => { if (--n === 0) { try { s.close(); } catch (e) {} } }); }
      resolve({ ok: true, msg: "Einschaltsignal gesendet. Klappt nur, wenn am Fernseher „Einschalten über WLAN/Netzwerk“ aktiviert ist." });
    });
  });
}

/* ---------- Fernsteuerung ---------- */
function openWs(urls, timeout = 5000) {
  // probiert die Adressen nacheinander, liefert die erste offene Verbindung
  return new Promise((resolve, reject) => {
    let i = 0;
    const next = err => {
      if (i >= urls.length) return reject(err || new Error("keine Verbindung"));
      const ws = new WebSocket(urls[i++], { rejectUnauthorized: false, handshakeTimeout: timeout });
      let done = false;
      ws.once("open", () => { done = true; resolve(ws); });
      ws.once("error", e => { if (!done) { done = true; try { ws.terminate(); } catch (x) {} next(e); } });
    };
    next();
  });
}

const LG_MANIFEST = {
  manifestVersion: 1, appVersion: "1.0",
  signed: { appId: "local.kratzerturnier", vendorId: "local.kratzerturnier", created: "20261203", localizedAppNames: { "": APPNAME }, localizedVendorNames: { "": APPNAME }, permissions: ["LAUNCH", "LAUNCH_WEBAPP", "APP_TO_APP", "CONTROL_POWER"], serial: "kt-1" },
  permissions: ["LAUNCH", "LAUNCH_WEBAPP", "APP_TO_APP", "CONTROL_POWER", "READ_INSTALLED_APPS"],
};
async function lg(t, uri, payload, onPrompt) {
  const ws = await openWs([`wss://${t.ip}:3001`, `ws://${t.ip}:3000`]);
  try {
    const send = (o) => ws.send(JSON.stringify(o));
    const wait = (pred, ms) => new Promise((res, rej) => {
      const to = setTimeout(() => { ws.off("message", h); rej(new Error("timeout")); }, ms);
      const h = d => { let m; try { m = JSON.parse(d); } catch (e) { return; } const r = pred(m); if (r !== undefined) { clearTimeout(to); ws.off("message", h); r instanceof Error ? rej(r) : res(r); } };
      ws.on("message", h);
    });
    const reg = { forcePairing: false, pairingType: "PROMPT", manifest: LG_MANIFEST };
    if (t.key) reg["client-key"] = t.key;
    send({ type: "register", id: "reg", payload: reg });
    const key = await wait(m => {
      if (m.id !== "reg") return;
      if (m.type === "registered") return m.payload && m.payload["client-key"] || t.key || "";
      if (m.type === "response" && m.payload && m.payload.pairingType === "PROMPT") { onPrompt && onPrompt(); return; }
      if (m.type === "error") return new Error(m.error || "abgelehnt");
    }, 60000);
    if (key && key !== t.key) { t.key = key; save(); }
    send({ type: "request", id: "cmd", uri, payload });
    await wait(m => m.id !== "cmd" ? undefined : (m.type === "error" ? new Error(m.error || "Fehler") : true), 8000);
  } finally { try { ws.close(); } catch (e) {} }
}
async function samsung(t, msg, onPrompt) {
  const nm = Buffer.from(APPNAME).toString("base64");
  const tok = t.key ? `&token=${encodeURIComponent(t.key)}` : "";
  const ws = await openWs([`wss://${t.ip}:8002/api/v2/channels/samsung.remote.control?name=${nm}${tok}`, `ws://${t.ip}:8001/api/v2/channels/samsung.remote.control?name=${nm}`]);
  try {
    onPrompt && onPrompt();
    await new Promise((res, rej) => {
      const to = setTimeout(() => rej(new Error("timeout")), 60000);
      ws.on("message", d => {
        let m; try { m = JSON.parse(d); } catch (e) { return; }
        if (m.event === "ms.channel.connect") {
          const k = m.data && m.data.token; if (k && k !== t.key) { t.key = String(k); save(); }
          clearTimeout(to); res();
        } else if (m.event === "ms.channel.unauthorized") { clearTimeout(to); rej(new Error("abgelehnt")); }
      });
      ws.on("close", () => { clearTimeout(to); rej(new Error("getrennt")); });
    });
    ws.send(JSON.stringify(msg));
    await new Promise(r => setTimeout(r, 800));
  } finally { try { ws.close(); } catch (e) {} }
}

const MANUAL = {
  android: "Android-/Google-TV: Im TV-Browser (z. B. „TV Bro“ aus dem Play Store) die Adresse von Hand öffnen.",
  firetv: "Fire TV: Den Browser „Silk“ öffnen und die Adresse von Hand eingeben.",
  other: "Diesen Fernseher kann das Programm nicht fernsteuern. Bitte im Browser des Fernsehers die Adresse von Hand öffnen.",
};
async function show(id, url, onPrompt) {
  const t = tvs[id]; if (!t) return { ok: false, msg: "Fernseher nicht gefunden – bitte neu suchen." };
  try {
    if (t.kind === "lg") await lg(t, "ssap://system.launcher/open", { target: url }, onPrompt);
    else if (t.kind === "samsung") await samsung(t, { method: "ms.channel.emit", params: { event: "ed.apps.launch", to: "host", data: { appId: "org.tizen.browser", action_type: "NATIVE_LAUNCH", metaTag: url } } }, onPrompt);
    else return { ok: false, manual: true, msg: MANUAL[t.kind] || MANUAL.other };
    return { ok: true, msg: "Die Anzeige wird auf dem Fernseher geöffnet. Er erscheint gleich unten in der Liste der Bildschirme." };
  } catch (e) { return { ok: false, msg: errText(e, t) }; }
}
async function off(id) {
  const t = tvs[id]; if (!t) return { ok: false, msg: "Fernseher nicht gefunden." };
  try {
    if (t.kind === "lg") await lg(t, "ssap://system/turnOff", {});
    else if (t.kind === "samsung") await samsung(t, { method: "ms.remote.control", params: { Cmd: "Click", DataOfCmd: "KEY_POWER", Option: "false", TypeOfRemote: "SendRemoteKey" } });
    else return { ok: false, msg: "Dieser Fernseher lässt sich nicht fernsteuern." };
    return { ok: true, msg: "Ausschalten gesendet." };
  } catch (e) { return { ok: false, msg: errText(e, t) }; }
}
function errText(e, t) {
  const m = String(e && e.message || e);
  if (/timeout/.test(m)) return "Der Fernseher hat nicht geantwortet. Wurde die Anfrage am Fernseher bestätigt? Bitte noch einmal versuchen.";
  if (/abgelehnt|unauthorized|denied|cancel/i.test(m)) { t.key = ""; save(); return "Der Fernseher hat die Verbindung abgelehnt. Nochmal versuchen und am Fernseher „Zulassen“ wählen."; }
  if (/ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|ETIMEDOUT|keine Verbindung/i.test(m)) return "Der Fernseher ist nicht erreichbar. Ist er eingeschaltet und im selben WLAN?";
  return "Fehler: " + m;
}

module.exports = { init, scan, list: () => list(), show, off, wake, forget };
