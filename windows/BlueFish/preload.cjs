const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('fish', {
  ready(callback) {
    ipcRenderer.on('fish-line', (_, message) => callback(message));
    ipcRenderer.send('fish-ready');
  }
});
