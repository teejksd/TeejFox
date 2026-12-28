const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("desktop", {
  send: (...args: any[]) => ipcRenderer.send("action", ...args),
  listen: (f: Function) =>
    ipcRenderer.on("state", (_: unknown, s: any) => f(s)),
});
ipcRenderer.on("notice", (_: unknown, msg: string) => {
  document.getElementById("status")!.textContent = msg;
});
