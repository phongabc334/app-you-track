const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('alertApi', {
  onAlerts: cb => ipcRenderer.on('alerts', (_e, d) => cb(d)),
  act: payload => ipcRenderer.invoke('alert:act', payload),
  resize: h => ipcRenderer.send('alert:resize', h),
});
