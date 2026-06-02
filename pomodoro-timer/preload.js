const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pomodoroAPI', {
  showNotification: (title, body) =>
    ipcRenderer.invoke('show-notification', { title, body }),
  setAlwaysOnTop: (flag) =>
    ipcRenderer.invoke('set-always-on-top', flag),
  setTrayProgress: (progress) =>
    ipcRenderer.invoke('set-tray-progress', progress),
  setDockBadge: (text) =>
    ipcRenderer.invoke('set-dock-badge', text),
});
