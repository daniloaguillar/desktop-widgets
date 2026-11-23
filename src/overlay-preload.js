const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlay', {
  onConfig: (cb) => ipcRenderer.on('overlay:config', (_e, cfg) => cb(cfg)),
  onGhost: (cb) => ipcRenderer.on('overlay:ghost', (_e, g) => cb(g)),
});
