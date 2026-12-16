const { contextBridge, ipcRenderer } = require('electron');

if (process.isMainFrame && location.protocol === 'pet-room:' && location.host === 'cottage' &&
    location.pathname === '/index.html') {
  contextBridge.exposeInMainWorld('petRoom', {
    record: action => {
      if (!navigator.userActivation.isActive || !['rice', 'dance'].includes(action)) return;
      ipcRenderer.send('pet:room-action', action, crypto.randomUUID());
    },
  });
}
