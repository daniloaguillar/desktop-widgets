const { contextBridge, ipcRenderer } = require('electron');

const id = new URLSearchParams(location.search).get('id');

contextBridge.exposeInMainWorld('widget', {
  id,
  getConfig: () => ipcRenderer.invoke('widget:get-config', id),
  onConfig: (cb) => ipcRenderer.on('widget:config', (_e, cfg) => cb(cfg)),
  onBackdrop: (cb) => ipcRenderer.on('widget:backdrop', (_e, b) => cb(b)),
  showMenu: () => ipcRenderer.send('widget:menu', id),
  openSettings: (section) => ipcRenderer.send('open-settings', section),
  resizeStart: (edges) => ipcRenderer.send('widget:resize-start', edges),
  resizeMove: () => ipcRenderer.send('widget:resize-move'),
  resizeEnd: () => ipcRenderer.send('widget:resize-end'),
  nudge: (dx, dy, mode) => ipcRenderer.send('widget:nudge', dx, dy, mode),
  openUrl: (url) => ipcRenderer.send('widget:open-url', url),

  getStats: () => ipcRenderer.invoke('widget:get-stats'),
  getWeather: () => ipcRenderer.invoke('widget:get-weather'),
  getIcons: (names, weight) => ipcRenderer.invoke('widget:get-icons', names, weight),
  getEvents: (days) => ipcRenderer.invoke('widget:get-events', days),
  getEventsRange: (from, to) => ipcRenderer.invoke('widget:get-events-range', from, to),
  getTasks: () => ipcRenderer.invoke('widget:get-tasks'),
  completeTask: (listId, id) => ipcRenderer.invoke('widget:complete-task', listId, id),

  getMedia: () => ipcRenderer.invoke('widget:get-media'),
  onMedia: (cb) => ipcRenderer.on('widget:media', (_e, s) => cb(s)),
  mediaCommand: (cmd) => ipcRenderer.send('widget:media-command', cmd),

  getShortcuts: () => ipcRenderer.invoke('widget:get-shortcuts'),
  openShortcut: (index) => ipcRenderer.send('widget:open-shortcut', index),
  openRecent: (index) => ipcRenderer.send('widget:open-recent', index),

  getData: (key) => ipcRenderer.invoke('widget:get-data', id, key),
  setData: (key, value) => ipcRenderer.invoke('widget:set-data', id, key, value),
});
