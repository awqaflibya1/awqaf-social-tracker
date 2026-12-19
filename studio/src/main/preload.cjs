const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('minbar', { call: (name, ...args) => ipcRenderer.invoke('call', name, args) });
