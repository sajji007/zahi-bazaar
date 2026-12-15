// Zahi Bazaar Admin for Windows: a secure window onto the same Zahi Bazaar website (Super Admin and Seller Center),
// so settings are changed in one place and always reach the same backend. No passwords or keys are stored here:
// sign-in happens on the website exactly as in a browser.
// Demo mode (offline): the app starts its own copy of the Zahi Bazaar backend and website on this computer
// (127.0.0.1 only), filled with test shops, products, customers and orders. Nothing is sent anywhere.
'use strict';
const { app, BrowserWindow, Menu, shell, ipcMain, session, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
const { fork } = require('node:child_process');

const PAGES = path.join(__dirname, 'pages');
const configFile = () => path.join(app.getPath('userData'), 'config.json');
const selfTestArg = process.argv.find((a) => a.startsWith('--self-test'));

function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } }
function writeConfig(patch) {
  const next = { ...readJson(configFile()), ...patch };
  fs.mkdirSync(path.dirname(configFile()), { recursive: true });
  fs.writeFileSync(configFile(), JSON.stringify(next, null, 2));
}
const DEMO_ORIGIN = 'http://127.0.0.1:47810';
const DEMO_API_PORT = 47811;
const DEMO_DB_PORT = 47812;
const demoMode = () => readJson(configFile()).mode === 'demo';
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
/** The website this window may show: the demo website on this computer in demo mode, else the chosen server. */
const activeOrigin = () => (demoMode() ? DEMO_ORIGIN : cleanUrl(serverUrl()));
const sameServer = (url) => { const s = activeOrigin(); try { return !!s && new URL(url).origin === s; } catch { return false; } };

let win = null;
function openSection(section = '/admin') {
  if (demoMode()) return demoReady ? win.loadURL(DEMO_ORIGIN + section) : startDemo(section);
  const s = cleanUrl(serverUrl());
  if (!s) return win.loadFile(path.join(PAGES, 'settings.html'));
  return win.loadURL(s + section);
}

// ---- Demo mode ----
const resDir = () => (app.isPackaged ? process.resourcesPath : __dirname);
const demoDataDir = () => path.join(app.getPath('userData'), 'demo-data');
let demoChildren = [];
let demoReady = false;
let demoStarting = null;
let demoLastError = '';
const demoStatus = (m) => { if (win && !win.isDestroyed()) win.webContents.send('zb:demo-status', m); };

function stopDemo() {
  demoReady = false;
  demoStarting = null;
  for (const c of demoChildren) {
    // The backend closes its database cleanly when the app lets go of it; anything still running after 4 s is stopped.
    try { if (c.zbGraceful && c.connected) { c.disconnect(); setTimeout(() => { try { c.kill(); } catch { /* gone */ } }, 4000).unref(); } else c.kill(); }
    catch { /* already gone */ }
  }
  demoChildren = [];
}

function waitForHttp(url, ms) {
  const until = Date.now() + ms;
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      http.get(url, (res) => { res.resume(); resolve(); }).on('error', () => {
        if (Date.now() > until) reject(new Error('The demo website did not start in time.')); else setTimeout(tryOnce, 400);
      });
    };
    tryOnce();
  });
}

/** Starts the demo database + backend, then the demo website. Resolves when both answer. */
function bootDemo() {
  const runtime = path.join(resDir(), 'demo', 'runtime', 'runtime.mjs');
  const webDir = path.join(resDir(), 'demo', 'web', 'apps', 'web');
  if (!fs.existsSync(runtime) || !fs.existsSync(path.join(webDir, 'server.js'))) {
    return Promise.reject(new Error('This copy of the app was built without the demo files.'));
  }
  const baseEnv = { ...process.env, ELECTRON_RUN_AS_NODE: '1', NODE_ENV: 'production' };
  return new Promise((resolve, reject) => {
    const rt = fork(runtime, [], {
      execPath: process.execPath, cwd: path.dirname(runtime), stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
      env: { ...baseEnv, ZB_DEMO_DATA_DIR: demoDataDir(), ZB_DB_DIR: path.join(path.dirname(runtime), 'db'),
        ZB_DEMO_API_PORT: String(DEMO_API_PORT), ZB_DEMO_DB_PORT: String(DEMO_DB_PORT), ZB_DEMO_WEB_ORIGIN: DEMO_ORIGIN },
    });
    rt.zbGraceful = true;
    demoChildren.push(rt);
    let errText = '';
    rt.stderr.on('data', (d) => { errText = (errText + d).slice(-2000); });
    rt.on('exit', (code) => {
      if (demoReady) return;
      const lines = errText.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('Node.js v'));
      // Keep the error itself (first lines of the stack), not the end of it.
      const why = lines.find((l) => /Error|error:/.test(l)) || lines.pop() || '';
      demoLastError = errText;
      reject(new Error(`The demo backend stopped (code ${code}). ${why}`.trim()));
    });
    rt.on('message', (m) => {
      if (m && m.step) demoStatus({ step: m.step });
      if (m && m.error) reject(new Error(String(m.error)));
      if (m && m.ready) {
        demoStatus({ step: 'web' });
        const web = fork(path.join(webDir, 'server.js'), [], {
          execPath: process.execPath, cwd: webDir, stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
          env: { ...baseEnv, PORT: '47810', HOSTNAME: '127.0.0.1', NEXT_TELEMETRY_DISABLED: '1' },
        });
        demoChildren.push(web);
        web.stderr.on('data', () => {});
        web.on('exit', (code) => { if (!demoReady) reject(new Error(`The demo website stopped (code ${code}). Another program may be using port 47810.`)); });
        waitForHttp(DEMO_ORIGIN + '/', 60000).then(resolve, reject);
      }
    });
  });
}

function startDemo(section = '/admin') {
  writeConfig({ mode: 'demo' });
  if (demoReady) return win.loadURL(DEMO_ORIGIN + section);
  win.loadFile(path.join(PAGES, 'demo.html'));
  demoStarting ??= bootDemo().then(() => { demoReady = true; }, (e) => { stopDemo(); throw e; });
  return demoStarting.then(() => win.loadURL(DEMO_ORIGIN + section))
    .catch((e) => { demoStatus({ error: `Could not start the demo: ${e.message}` }); });
}

function resetDemo() {
  const r = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Reset demo', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Reset demo data',
    message: 'Delete the demo data on this computer and start again with fresh test shops and orders?',
    detail: 'This only affects the demo. Your real server is not touched.' });
  if (r !== 0) return;
  stopDemo();
  win.loadFile(path.join(PAGES, 'demo.html'));
  setTimeout(() => {
    try { fs.rmSync(demoDataDir(), { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); }
    catch (e) { return demoStatus({ error: `Could not delete the old demo data: ${e.message}` }); }
    startDemo('/');
  }, 4500);
}

function leaveDemo() {
  stopDemo();
  writeConfig({ mode: 'server' });
  openSection('/admin');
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
      { label: 'Open in browser', click: () => { const s = activeOrigin(); if (s) shell.openExternal(win.webContents.getURL().startsWith(s) ? win.webContents.getURL() : s + '/admin'); } },
      { type: 'separator' },
      { label: 'Demo mode (offline)', click: () => startDemo('/') },
      { label: 'Reset demo data…', click: () => resetDemo() },
      { label: 'Leave demo (use the real server)', click: () => leaveDemo() },
      { type: 'separator' },
      { role: 'quit', label: 'Exit' },
    ] },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'forceReload' }, { type: 'separator' }, { role: 'zoomIn' }, { role: 'zoomOut' },
      { role: 'resetZoom' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }] },
    { label: 'Help', submenu: [{ label: 'About Zahi Bazaar Admin', click: () => dialog.showMessageBox(win, { type: 'info', title: 'Zahi Bazaar Admin',
      message: `Zahi Bazaar Admin ${app.getVersion()}`, detail: `A Product of Zahi Tech\nServer: ${demoMode() ? 'Demo mode (this computer only)' : cleanUrl(serverUrl()) || 'not set'}` }) }] },
  ]));
  // First start: let the owner choose between the demo and a server address.
  if (start) { if (!fs.existsSync(configFile())) win.loadFile(path.join(PAGES, 'settings.html')); else openSection('/admin'); }
}

// Only the app's own local pages (Settings, Offline) may read or change the server address.
function fromLocalPage(e) { return isLocalPage(e.senderFrame?.url ?? ''); }
ipcMain.handle('zb:get-server', (e) => (fromLocalPage(e) ? cleanUrl(serverUrl()) || '' : ''));
ipcMain.handle('zb:save-server', (e, input) => {
  if (!fromLocalPage(e)) return { ok: false, error: 'not allowed' };
  const url = cleanUrl(input);
  if (!url) return { ok: false, error: 'Please enter a full https:// address' };
  stopDemo();
  writeConfig({ serverUrl: url, mode: 'server' });
  openSection('/admin');
  return { ok: true, url };
});
ipcMain.handle('zb:retry', (e, url) => {
  if (!fromLocalPage(e)) return;
  if (typeof url === 'string' && sameServer(url)) win.loadURL(url); else openSection('/admin');
});
ipcMain.handle('zb:settings', (e) => { if (fromLocalPage(e)) win.loadFile(path.join(PAGES, 'settings.html')); });
ipcMain.handle('zb:start-demo', (e) => { if (fromLocalPage(e)) startDemo('/'); });

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false)); // no camera, mic, location, notifications
  if (selfTestArg && selfTestArg.startsWith('--self-test-demo')) return selfTestDemo(selfTestArg.split('=')[1]);
  if (selfTestArg) return selfTest(selfTestArg.split('=')[1]);
  createWindow();
});
app.on('window-all-closed', () => app.quit());
app.on('will-quit', stopDemo);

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

// CI check of demo mode: start the demo backend and website from the packaged app, open the demo website,
// sign in as the demo Super Admin (with the two-step code from the demo backend) and read the admin dashboard.
function selfTestDemo(outFile) {
  const write = (t) => { if (outFile) fs.writeFileSync(outFile, t); else console.log(t); };
  const timer = setTimeout(() => { write('DEMO SELF-TEST FAILED: timeout'); stopDemo(); app.exit(1); }, 240000);
  createWindow(false);
  const t0 = Date.now();
  bootDemo().then(async () => {
    demoReady = true;
    const bootSec = ((Date.now() - t0) / 1000).toFixed(1);
    await win.loadURL(DEMO_ORIGIN + '/');
    const title = await win.webContents.executeJavaScript('document.title');
    const bar = await win.webContents.executeJavaScript("document.querySelector('.demo-bar') ? 'yes' : 'no'");
    const r = await win.webContents.executeJavaScript(`(async () => {
      const A = 'http://127.0.0.1:${DEMO_API_PORT}/v1';
      const j = (u, o = {}) => fetch(u, { ...o, headers: { 'content-type': 'application/json', ...(o.headers || {}) } }).then((x) => x.json());
      const items = (await j(A + '/search?limit=50&city=khairpur-tamewali')).items || [];
      const login = await j(A + '/auth/login', { method: 'POST', body: JSON.stringify({ identifier: '+923000000090', password: 'Demo@12345' }) });
      const info = await j('http://127.0.0.1:${DEMO_API_PORT}/demo/info');
      const v = await j(A + '/auth/mfa/verify', { method: 'POST', headers: { authorization: 'Bearer ' + login.accessToken }, body: JSON.stringify({ code: info.code }) });
      const dash = await j(A + '/admin/dashboard', { headers: { authorization: 'Bearer ' + v.accessToken } });
      return { products: items.length, mfa: !!v.accessToken, ordersToday: dash.orders_today };
    })()`);
    clearTimeout(timer);
    const ok = title.includes('Zahi Bazaar') && bar === 'yes' && r.products >= 20 && r.mfa && r.ordersToday >= 1;
    write(`${ok ? 'DEMO SELF-TEST OK' : 'DEMO SELF-TEST FAILED'}: started in ${bootSec}s title="${title}" demoBar=${bar} products=${r.products} adminLogin=${r.mfa} ordersToday=${r.ordersToday}`);
    stopDemo();
    setTimeout(() => app.exit(ok ? 0 : 1), 500);
  }).catch((e) => { clearTimeout(timer); write(`DEMO SELF-TEST FAILED: ${e.message}\n--- backend output ---\n${demoLastError}`); stopDemo(); app.exit(1); });
}
