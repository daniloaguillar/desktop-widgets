const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('editbar', {
  info: () => ipcRenderer.invoke('editbar:info'),
  done: () => ipcRenderer.send('editbar:done'),
  undo: () => ipcRenderer.invoke('editbar:undo'),
  save: (name) => ipcRenderer.invoke('editbar:save', name),
  resize: (w) => ipcRenderer.send('editbar:resize', w),
});
