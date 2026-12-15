// Small, fixed bridge for the app's own pages (start page, starting, first setup, phones, offline). The main process
// refuses these calls from any page that is not one of the app's local files.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('zbDesktop', {
  getServer: () => ipcRenderer.invoke('zb:get-server'),
  saveServer: (url) => ipcRenderer.invoke('zb:save-server', String(url)),
  retry: (url) => ipcRenderer.invoke('zb:retry', String(url ?? '')),
  openSettings: () => ipcRenderer.invoke('zb:settings'),
  startDemo: () => ipcRenderer.invoke('zb:start-demo'),
  startShop: () => ipcRenderer.invoke('zb:start-shop'),
  retryLocal: () => ipcRenderer.invoke('zb:retry-local'),
  shopStatus: () => ipcRenderer.invoke('zb:shop-status'),
  createAdmin: (a) => ipcRenderer.invoke('zb:create-admin', {
    name: String(a?.name ?? ''), phone: String(a?.phone ?? ''), email: String(a?.email ?? ''), password: String(a?.password ?? ''),
    openCity: !!a?.openCity, areas: String(a?.areas ?? ''),
  }),
  open: (section) => ipcRenderer.invoke('zb:open', String(section)),
  copy: (text) => ipcRenderer.invoke('zb:copy', String(text)),
  openDataFolder: () => ipcRenderer.invoke('zb:open-data'),
  onDemoStatus: (cb) => { ipcRenderer.on('zb:demo-status', (_e, m) => cb({ step: m && m.step, error: m && m.error })); },
});
