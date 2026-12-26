const { contextBridge, ipcRenderer } = require("electron")

// platform.ts reads this, as it does in the workspace.
contextBridge.exposeInMainWorld("chop", { platform: process.platform })
contextBridge.exposeInMainWorld("settings", {
  state: () => ipcRenderer.invoke("settings:state"),
  onState: (callback) => {
    ipcRenderer.on("settings:state", (_, state) => callback(state))
  },
  ready: () => ipcRenderer.send("settings:ready"),
  send: (key, value) => ipcRenderer.send("settings:send", key, value),
  source: () => ipcRenderer.send("settings:source"),
  close: () => ipcRenderer.send("settings:close"),
})
