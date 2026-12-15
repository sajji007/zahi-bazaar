// Zahi Bazaar Admin for Windows: a secure window onto the same Zahi Bazaar website (Super Admin and Seller Center),
// so settings are changed in one place and always reach the same backend. No passwords or keys are stored here:
// sign-in happens on the website exactly as in a browser.
'use strict';
const { app, BrowserWindow, Menu, shell, ipcMain, session, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const PAGES = path.join(__dirname, 'pages');
const configFile = () => path.join(app.getPath('userData'), 'config.json');
const selfTestArg = process.argv.find((a) => a.startsWith('--self-test'));

function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } }
/** Address chosen in Settings, else the one this build was made for (the test site), else none yet. */
function serverUrl() { return readJson(configFile()).serverUrl || readJson(path.join(__dirname, 'default-server.json')).url || ''; }

/** Only https addresses (or this computer, for development) are accepted. */
function cleanUrl(input) {
  try {
    const u = new URL(String(input).trim());
    const local = u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname);
    if (u.protocol !== 'https:' && !local) return null;
    return u.origin;
  } catch { return null; }
}
const isLocalPage = (url) => url.startsWith('file://');
const sameServer = (url) => { const s = cleanUrl(serverUrl()); try { return !!s && new URL(url).origin === s; } catch { return false; } };

let win = null;
function openSection(section = '/admin') {
  const s = cleanUrl(serverUrl());
  if (!s) return win.loadFile(path.join(PAGES, 'settings.html'));
  return win.loadURL(s + section);
}

function createWindow(start = true) {
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 900, minHeight: 600, show: false, backgroundColor: '#F3F5F8',
    title: 'Zahi Bazaar Admin', icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.once('ready-to-show', () => { if (!selfTestArg) win.maximize(); win.show(); });

  // Stay on the Zahi Bazaar server; anything else opens in the normal browser.
  win.webContents.on('will-navigate', (e, url) => {
    if (isLocalPage(url) || sameServer(url)) return;
    e.preventDefault();
    if (url.startsWith('https://')) shell.openExternal(url);
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (sameServer(url)) return { action: 'allow' };
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  // Server not reachable: a friendly page with Retry and Change address, never a blank window.
  win.webContents.on('did-fail-load', (_e, code, _desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3 || isLocalPage(url)) return;
    win.loadFile(path.join(PAGES, 'offline.html'), { query: { url } });
  });

  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Zahi Bazaar', submenu: [
      { label: 'Super Admin', accelerator: 'Ctrl+1', click: () => openSection('/admin') },
      { label: 'Settings Center', accelerator: 'Ctrl+2', click: () => openSection('/admin/settings') },
      { label: 'Seller Center', accelerator: 'Ctrl+3', click: () => openSection('/seller') },
      { label: 'Storefront', accelerator: 'Ctrl+4', click: () => openSection('/') },
      { type: 'separator' },
      { label: 'Server address…', click: () => win.loadFile(path.join(PAGES, 'settings.html')) },
      { label: 'Open in browser', click: () => { const s = cleanUrl(serverUrl()); if (s) shell.openExternal(win.webContents.getURL().startsWith(s) ? win.webContents.getURL() : s + '/admin'); } },
      { type: 'separator' },
      { role: 'quit', label: 'Exit' },
    ] },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'forceReload' }, { type: 'separator' }, { role: 'zoomIn' }, { role: 'zoomOut' },
      { role: 'resetZoom' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }] },
    { label: 'Help', submenu: [{ label: 'About Zahi Bazaar Admin', click: () => dialog.showMessageBox(win, { type: 'info', title: 'Zahi Bazaar Admin',
      message: `Zahi Bazaar Admin ${app.getVersion()}`, detail: `A Product of Zahi Tech\nServer: ${cleanUrl(serverUrl()) || 'not set'}` }) }] },
  ]));
  if (start) openSection('/admin');
}

// Only the app's own local pages (Settings, Offline) may read or change the server address.
function fromLocalPage(e) { return isLocalPage(e.senderFrame?.url ?? ''); }
ipcMain.handle('zb:get-server', (e) => (fromLocalPage(e) ? cleanUrl(serverUrl()) || '' : ''));
ipcMain.handle('zb:save-server', (e, input) => {
  if (!fromLocalPage(e)) return { ok: false, error: 'not allowed' };
  const url = cleanUrl(input);
  if (!url) return { ok: false, error: 'Please enter a full https:// address' };
  fs.mkdirSync(path.dirname(configFile()), { recursive: true });
  fs.writeFileSync(configFile(), JSON.stringify({ serverUrl: url }, null, 2));
  openSection('/admin');
  return { ok: true, url };
});
ipcMain.handle('zb:retry', (e, url) => {
  if (!fromLocalPage(e)) return;
  if (typeof url === 'string' && sameServer(url)) win.loadURL(url); else openSection('/admin');
});
ipcMain.handle('zb:settings', (e) => { if (fromLocalPage(e)) win.loadFile(path.join(PAGES, 'settings.html')); });

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false)); // no camera, mic, location, notifications
  if (selfTestArg) return selfTest(selfTestArg.split('=')[1]);
  createWindow();
});
app.on('window-all-closed', () => app.quit());

// CI check: open the Settings page, read it back, write the result to a file and quit.
function selfTest(outFile) {
  const write = (s) => { if (outFile) fs.writeFileSync(outFile, s); else console.log(s); };
  const timer = setTimeout(() => { write('SELF-TEST FAILED: timeout'); app.exit(1); }, 30000);
  createWindow(false);
  win.loadFile(path.join(PAGES, 'settings.html')).then(async () => {
    const title = await win.webContents.executeJavaScript('document.title');
    const bridge = await win.webContents.executeJavaScript('typeof window.zbDesktop.saveServer');
    clearTimeout(timer);
    const ok = title.includes('Zahi Bazaar') && bridge === 'function';
    write(`${ok ? 'SELF-TEST OK' : 'SELF-TEST FAILED'}: title="${title}" bridge=${bridge} server="${cleanUrl(serverUrl()) || ''}" version=${app.getVersion()}`);
    app.exit(ok ? 0 : 1);
  }).catch((e) => { clearTimeout(timer); write(`SELF-TEST FAILED: ${e.message}`); app.exit(1); });
}
