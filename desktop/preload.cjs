const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  alert: (text) => ipcRenderer.sendSync('message', String(text), false),
  confirm: (text) => ipcRenderer.sendSync('message', String(text), true),
  updates: {
    get: () => ipcRenderer.invoke('update-get'),
    check: () => ipcRenderer.invoke('update-check'),
    load: () => ipcRenderer.invoke('update-load'),
    install: () => ipcRenderer.invoke('update-install'),
    source: (text) => ipcRenderer.invoke('update-source', String(text)),
    on: (f) => { const l = (_, state) => f(state); ipcRenderer.on('update-state', l); return () => ipcRenderer.removeListener('update-state', l); },
  },
});
