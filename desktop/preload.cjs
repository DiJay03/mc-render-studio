const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  alert: (text) => ipcRenderer.sendSync('message', String(text), false),
  confirm: (text) => ipcRenderer.sendSync('message', String(text), true),
  files: {
    pick: () => ipcRenderer.invoke('files-pick'),
    read: (path) => ipcRenderer.invoke('files-read', String(path)),
    dropped: (file) => ipcRenderer.invoke('files-dropped', webUtils.getPathForFile(file)),
    save: (path, name, text) => ipcRenderer.invoke('files-save', path, String(name), String(text)),
    reveal: (path) => ipcRenderer.invoke('files-reveal', String(path)),
    waiting: () => ipcRenderer.invoke('files-waiting'),
    on: (f) => { const l = (_, files) => f(files); ipcRenderer.on('files-opened', l); return () => ipcRenderer.removeListener('files-opened', l); },
  },
  game: {
    list: () => ipcRenderer.invoke('game-list'),
    read: (id) => ipcRenderer.invoke('game-read', Number(id)),
    skin: (id) => ipcRenderer.invoke('game-skin', String(id)),
  },
  worlds: {
    list: () => ipcRenderer.invoke('world-list'),
    pick: () => ipcRenderer.invoke('world-pick'),
    files: (id) => ipcRenderer.invoke('world-files', Number(id)),
    read: (id, path) => ipcRenderer.invoke('world-read', Number(id), String(path)),
  },
  updates: {
    get: () => ipcRenderer.invoke('update-get'),
    check: () => ipcRenderer.invoke('update-check'),
    load: () => ipcRenderer.invoke('update-load'),
    install: () => ipcRenderer.invoke('update-install'),
    source: (text) => ipcRenderer.invoke('update-source', String(text)),
    on: (f) => { const l = (_, state) => f(state); ipcRenderer.on('update-state', l); return () => ipcRenderer.removeListener('update-state', l); },
  },
});
