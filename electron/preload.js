const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sonicElectron', {
  onTogglePlay: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('tray:toggle-play', handler);
    return () => ipcRenderer.removeListener('tray:toggle-play', handler);
  },
});

contextBridge.exposeInMainWorld('electronAPI', {
  toggleMiniPlayer: () => ipcRenderer.invoke('window:toggle-mini-player'),
  closeMiniPlayer: () => ipcRenderer.invoke('window:close-mini-player'),
  focusMainWindow: () => ipcRenderer.invoke('window:focus-main'),
  getCloseBehavior: () => ipcRenderer.invoke('window:get-close-behavior'),
  setCloseBehavior: (mode) => ipcRenderer.invoke('window:set-close-behavior', mode),
  onPauseBeforeQuit: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('app:pause-before-quit', handler);
    return () => ipcRenderer.removeListener('app:pause-before-quit', handler);
  },
  sendMiniState: (state) => ipcRenderer.send('mini-sync-state', state),
  onMiniState: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('mini-sync-state', handler);
    return () => ipcRenderer.removeListener('mini-sync-state', handler);
  },
  sendMiniCommand: (command) => ipcRenderer.send('mini-command', command),
  onMiniCommand: (callback) => {
    const handler = (_event, command) => callback(command);
    ipcRenderer.on('mini-command', handler);
    return () => ipcRenderer.removeListener('mini-command', handler);
  },
});
