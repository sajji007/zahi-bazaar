// Small, fixed bridge for the app's own Settings and Offline pages. The main process refuses these calls from
// any page that is not one of the app's local files.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('zbDesktop', {
  getServer: () => ipcRenderer.invoke('zb:get-server'),
  saveServer: (url) => ipcRenderer.invoke('zb:save-server', String(url)),
  retry: (url) => ipcRenderer.invoke('zb:retry', String(url ?? '')),
  openSettings: () => ipcRenderer.invoke('zb:settings'),
  startDemo: () => ipcRenderer.invoke('zb:start-demo'),
  onDemoStatus: (cb) => { ipcRenderer.on('zb:demo-status', (_e, m) => cb({ step: m && m.step, error: m && m.error })); },
});
