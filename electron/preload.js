const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sonicElectron', {
  onTogglePlay: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('tray:toggle-play', handler);
    return () => ipcRenderer.removeListener('tray:toggle-play', handler);
  },
});
