// Sandbox'lı preload: yalnızca contextBridge, ipcRenderer ve webUtils kullanır. Renderer'a dar bir API verir.
import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { OpenedPayload, TacBridge } from "./bridge-types";

const allPrefs = ipcRenderer.sendSync("prefs:all") as Record<string, string>;
const version = ipcRenderer.sendSync("app:version") as string;

const bridge: TacBridge = {
  isElectron: true,
  version,
  prefs: {
    all: allPrefs,
    set(key, value) { if (typeof key === "string" && typeof value === "string") ipcRenderer.send("prefs:set", key, value); },
  },
  project: {
    open: () => ipcRenderer.invoke("project:open"),
    save: (req) => ipcRenderer.invoke("project:save", { text: String(req.text), suggestedName: String(req.suggestedName), path: typeof req.path === "string" ? req.path : null }),
  },
  media: {
    open: () => ipcRenderer.invoke("media:open"),
    async fromDrop(file) {
      let p = "";
      try { p = webUtils.getPathForFile(file); } catch (_) { p = ""; }
      return p ? ipcRenderer.invoke("media:from-path", p) : null;
    },
  },
  exportFile: {
    begin: (filename) => ipcRenderer.invoke("export:begin", String(filename)),
    chunk: (id, data, position) => ipcRenderer.invoke("export:chunk", String(id), data, typeof position === "number" ? position : null),
    end: (id) => ipcRenderer.invoke("export:end", String(id)),
    abort: (id) => ipcRenderer.invoke("export:abort", String(id)),
  },
  present: { enter: () => ipcRenderer.invoke("present:enter"), exit: () => ipcRenderer.invoke("present:exit") },
  onMenu(cb) { ipcRenderer.on("menu:command", (_e, cmd: string) => cb(String(cmd))); },
  onOpen(cb) { ipcRenderer.on("app:open", (_e, item: OpenedPayload) => cb(item)); },
  ready() { ipcRenderer.send("app:renderer-ready"); },
};
contextBridge.exposeInMainWorld("tac", bridge);
