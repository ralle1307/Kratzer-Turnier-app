// Kennzeichnet die Seite als App und stellt die Handy-/WLAN-Funktionen bereit.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("ktApp", "electron");
contextBridge.exposeInMainWorld("ktPlatform", process.platform);
contextBridge.exposeInMainWorld("ktNet", {
  publish: json => ipcRenderer.send("kt-publish", String(json)),
  info: () => ipcRenderer.invoke("kt-net-info"),
  qr: text => ipcRenderer.invoke("kt-qr", String(text)),
  screens: () => ipcRenderer.invoke("kt-screens"),
  setScreen: (id, patch) => ipcRenderer.invoke("kt-screen-set", String(id), patch),
  removeScreen: id => ipcRenderer.invoke("kt-screen-remove", String(id)),
  mode: m => ipcRenderer.invoke("kt-net-mode", m == null ? "" : String(m)),
  tvList: () => ipcRenderer.invoke("kt-tv-list"),
  tvScan: () => ipcRenderer.invoke("kt-tv-scan"),
  tvShow: id => ipcRenderer.invoke("kt-tv-show", String(id)),
  tvOff: id => ipcRenderer.invoke("kt-tv-off", String(id)),
  tvWake: id => ipcRenderer.invoke("kt-tv-wake", String(id)),
  tvForget: id => ipcRenderer.invoke("kt-tv-forget", String(id)),
});
