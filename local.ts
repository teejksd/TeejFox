import { contextBridge, ipcRenderer } from "electron";
contextBridge.exposeInMainWorld("libraryAPI", {
  send: (action: string, value: unknown) =>
    ipcRenderer.send("library", action, value),
  listen: (callback: (s: unknown) => void) => {
    ipcRenderer.on("catalog", (_, s) => callback(s));
  },
});
