const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('minbar', { call: (name, ...args) => ipcRenderer.invoke('call', name, args), on: fn => ipcRenderer.on('push', (_, what, x) => fn(what, x)) });
