// Zahi Bazaar Admin for Windows. Three ways to use it (chosen on the start page, kept in config.json):
//   demo    Offline demo: test shops, products, customers and orders on this computer only (127.0.0.1).
//   shop    Shop server: the real Zahi Bazaar backend + website run on this PC with the owner's REAL data,
//           and phones on the same WiFi open it at http://<this PC's address>:47810 (website and Android app).
//           Nothing is put on the internet; the data stays in this PC's app folder.
//   server  Online server: a secure window onto the Zahi Bazaar website at an https address (test site or live site).
// No passwords or keys are stored by this app: sign-in happens on the website exactly as in a browser.
'use strict';
const { app, BrowserWindow, Menu, shell, ipcMain, session, dialog, clipboard, net } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { fork } = require('node:child_process');
const { createControlRoom } = require('./control');

const PAGES = path.join(__dirname, 'pages');
const configFile = () => path.join(app.getPath('userData'), 'config.json');
const selfTestArg = process.argv.find((a) => a.startsWith('--self-test'));

function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } }
function writeConfig(patch) {
  const next = { ...readJson(configFile()), ...patch };
  fs.mkdirSync(path.dirname(configFile()), { recursive: true });
  fs.writeFileSync(configFile(), JSON.stringify(next, null, 2));
}
const PUBLIC_PORT = 47810;
const LOCAL_ORIGIN = `http://127.0.0.1:${PUBLIC_PORT}`;
const PORTS = { ZB_PUBLIC_PORT: String(PUBLIC_PORT), ZB_API_PORT: '47811', ZB_DB_PORT: '47812', ZB_WEB_PORT: '47813' };
/** The demo and the shop server on this PC are only in builds made with them; the normal app is the online Zahi Bazaar alone. */
const hasLocal = () => fs.existsSync(path.join(resDir(), 'demo', 'runtime', 'runtime.mjs'));
const mode = () => { const m = readJson(configFile()).mode; return (m === 'demo' || m === 'shop') && hasLocal() ? m : 'server'; };
/** A short record of starts and problems (no addresses with codes, no personal data), so a fault on somebody's PC can be looked at. */
const logFile = () => path.join(app.getPath('userData'), 'start-log.txt');
function log(t) {
  try { const f = logFile(); fs.mkdirSync(path.dirname(f), { recursive: true }); if (fs.existsSync(f) && fs.statSync(f).size > 200000) fs.rmSync(f); fs.appendFileSync(f, `${new Date().toISOString()} ${t}\n`); } catch { /* never in the way */ }
}
// Some older PCs cannot draw with their graphics card: the window stays blank or the app closes. If the last start never got
// a window on the screen, this start draws without the card.
const startMark = () => path.join(app.getPath('userData'), 'starting');
if (!selfTestArg) {
  if (fs.existsSync(startMark()) || readJson(configFile()).plainGraphics) { app.disableHardwareAcceleration(); writeConfig({ plainGraphics: true }); log('graphics card not used'); }
}
const isLocalMode = () => mode() !== 'server';
/** Address chosen in Settings, else the one this build was made for (the test site), else none yet. */
function serverUrl() { const u = readJson(configFile()).serverUrl || readJson(path.join(__dirname, 'default-server.json')).url || ''; return /^https:\/\/bazaar\.zahi\.pk\/?$/.test(u) ? 'https://zahi.pk' : u; } // moved to zahi.pk in December 2026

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
/** The website this window may show: the website on this computer (demo / shop server), else the chosen server. */
const activeOrigin = () => (isLocalMode() ? LOCAL_ORIGIN : cleanUrl(serverUrl()));
const sameServer = (url) => { const s = activeOrigin(); try { return !!s && new URL(url).origin === s; } catch { return false; } };

let win = null;
const page = (name, query) => win.loadFile(path.join(PAGES, name), query ? { query } : undefined);
function openSection(section = '/admin') {
  if (isLocalMode()) return local.ready && local.mode === mode() ? win.loadURL(LOCAL_ORIGIN + section) : startLocal(mode(), section);
  const s = cleanUrl(serverUrl());
  if (!s) return page('settings.html');
  return connect(s + section);
}

// ---- Opening the website, and coming back to it when the internet does ----
// The address of the website never changes with the network, so a new WiFi needs no new setting: only another try.
const line = { url: '', timer: null };
function connect(url) {
  line.url = url; stopTrying();
  // the page of our own is on the screen at once; the website takes its place when it answers
  return page('connect.html').catch(() => {}).then(() => win.loadURL(url)).catch(() => { /* did-fail-load below shows it */ });
}
function stopTrying() { clearInterval(line.timer); line.timer = null; }
function offline(url) {
  line.url = url; if (!line.timer) line.timer = setInterval(tryAgain, 3000);
  // the browser puts its own error page up right after this event; ours has to come after that one
  setTimeout(showOffline, 60);
}
const onOffline = () => win.webContents.getURL().includes('connect.html?offline=1');
function showOffline() { if (line.timer && win && !win.isDestroyed() && !onOffline()) page('connect.html', { offline: '1' }).catch((e) => log(`own page: ${e.message}`)); }
async function tryAgain() {
  if (!line.url || !win || win.isDestroyed() || line.busy) return;
  line.busy = true; showOffline();
  try { await net.fetch(new URL(line.url).origin + '/sw.js', { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(8000) }); if (line.timer) { stopTrying(); log('internet is back'); win.loadURL(line.url).catch(() => {}); } }
  catch { /* still away */ } finally { line.busy = false; }
}

// ---- Local runtime (demo and shop server) ----
const resDir = () => (app.isPackaged ? process.resourcesPath : __dirname);
const dataDir = (m) => path.join(app.getPath('userData'), m === 'shop' ? 'shop-data' : 'demo-data');
const local = { child: null, ready: false, mode: null, starting: null, lastError: '', status: null, seq: 0, wait: new Map() };
const sendStatus = (m) => { if (win && !win.isDestroyed()) win.webContents.send('zb:demo-status', m); };

function stopLocal() {
  const c = local.child;
  Object.assign(local, { child: null, ready: false, mode: null, starting: null, status: null });
  for (const [, w] of local.wait) w({ ok: false, error: 'The local server stopped.' });
  local.wait.clear();
  if (!c) return;
  // The runtime closes its database cleanly when the app lets go of it; anything still running after 4 s is stopped.
  try { if (c.connected) { c.disconnect(); setTimeout(() => { try { c.kill(); } catch { /* gone */ } }, 4000).unref(); } else c.kill(); }
  catch { /* already gone */ }
}

/** Asks the running local server something (status, create-admin). */
function ask(cmd, args) {
  return new Promise((resolve) => {
    if (!local.child || !local.child.connected) return resolve({ ok: false, error: 'The local server is not running.' });
    const id = ++local.seq;
    local.wait.set(id, resolve);
    local.child.send({ id, cmd, args });
    setTimeout(() => { if (local.wait.delete(id)) resolve({ ok: false, error: 'No answer from the local server.' }); }, 60000).unref();
  });
}

/** Starts the database + backend + website on this computer. Resolves with the runtime's status when all answer. */
function bootLocal(m, extraEnv = {}) {
  const runtime = path.join(resDir(), 'demo', 'runtime', 'runtime.mjs');
  const webServer = path.join(resDir(), 'demo', 'web', 'apps', 'web', 'server.js');
  if (!fs.existsSync(runtime) || !fs.existsSync(webServer)) return Promise.reject(new Error('This copy of the app was built without the local server files.'));
  return new Promise((resolve, reject) => {
    const rt = fork(runtime, [], {
      execPath: process.execPath, cwd: path.dirname(runtime), stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', NODE_ENV: 'production', ZB_MODE: m === 'shop' ? 'server' : 'demo',
        ZB_DATA_DIR: dataDir(m), ZB_DB_DIR: path.join(path.dirname(runtime), 'db'), ZB_WEB_SERVER: webServer, ...PORTS, ...extraEnv },
    });
    local.child = rt;
    local.mode = m;
    let errText = '';
    rt.stderr.on('data', (d) => { errText = (errText + d).slice(-3000); });
    rt.on('exit', (code) => {
      if (local.child === rt) { local.child = null; local.ready = false; }
      local.lastError = errText;
      const lines = errText.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('Node.js v'));
      const why = lines.find((l) => /Error|error:/.test(l)) || lines.pop() || '';
      reject(new Error(`The local server stopped (code ${code}). ${why}`.trim()));
    });
    rt.on('message', (msg) => {
      if (!msg) return;
      if (msg.reply) { const w = local.wait.get(msg.reply); if (w) { local.wait.delete(msg.reply); w(msg); } return; }
      if (msg.step) sendStatus({ step: msg.step });
      if (msg.restored) local.restored = msg.restored;
      if (msg.error) { sendStatus({ error: String(msg.error) }); reject(new Error(String(msg.error))); }
      if (msg.ready) { local.status = msg; resolve(msg); }
    });
  });
}

/** Opens the demo or the shop server (starting it first if needed). */
function startLocal(m, section = '/', extraEnv) {
  if (local.mode && local.mode !== m) stopLocal();
  writeConfig({ mode: m });
  if (local.ready) return afterReady(section);
  page('demo.html', { mode: m });
  local.starting ??= bootLocal(m, extraEnv).then((s) => { local.ready = true; return s; }, (e) => { stopLocal(); throw e; });
  return local.starting.then(() => afterReady(section))
    .catch((e) => { sendStatus({ error: `Could not start: ${e.message}` }); });
}
function afterReady(section) {
  if (local.mode === 'shop' && local.status?.needsAdmin) return page('setup.html');
  if (local.mode === 'shop' && section === 'phones') return page('phones.html');
  return win.loadURL(LOCAL_ORIGIN + (section === 'phones' ? '/' : section));
}

function resetDemo() {
  const r = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Reset demo', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Reset demo data',
    message: 'Delete the demo data on this computer and start again with fresh test shops and orders?',
    detail: 'This only affects the demo. Your shop server data and your online server are not touched.' });
  if (r !== 0) return;
  stopLocal();
  page('demo.html', { mode: 'demo' });
  setTimeout(() => {
    try { fs.rmSync(dataDir('demo'), { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); }
    catch (e) { return sendStatus({ error: `Could not delete the old demo data: ${e.message}` }); }
    startLocal('demo', '/');
  }, 4500);
}

/** Puts a backup from the online server into the shop server on this PC. The old shop data is moved aside, never deleted. */
function restoreIntoShop(dir) {
  stopLocal();
  page('demo.html', { mode: 'shop' });
  setTimeout(() => {
    const cur = dataDir('shop');
    if (fs.existsSync(cur)) {
      const aside = `${cur}-before-restore-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`;
      try { fs.renameSync(cur, aside); } catch (e) { return sendStatus({ error: `Could not move the old shop data aside: ${e.message}` }); }
    }
    local.restored = null;
    startLocal('shop', 'phones', { ZB_RESTORE_FROM: dir })?.then(() => {
      const r = local.restored;
      if (r) dialog.showMessageBox(win, { type: 'info', title: 'Backup restored', message: 'The backup is now in the shop server on this PC.',
        detail: `${r.rows} rows and ${r.files} files restored${r.filesMissing ? ` (${r.filesMissing} files were missing in the backup)` : ''}.\n` +
          'Sign in to Super Admin and set up the authenticator app again (scan the new QR code).' });
    });
  }, 4500);
}

function useOnlineServer() {
  stopLocal();
  writeConfig({ mode: 'server' });
  openSection('/admin');
}

const control = createControlRoom({ getWin: () => win, readConfig: () => readJson(configFile()), writeConfig, mode, activeOrigin, sameServer,
  openSection: (s) => openSection(s), restoreIntoShop });

function createWindow(start = true) {
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 900, minHeight: 600, show: false, backgroundColor: '#F3F5F8',
    title: 'Zahi Bazaar Admin', icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  if (!selfTestArg) try { fs.mkdirSync(app.getPath('userData'), { recursive: true }); fs.writeFileSync(startMark(), ''); } catch { /* not vital */ }
  const showNow = () => { if (win.isDestroyed() || win.isVisible()) return; if (!selfTestArg) win.maximize(); win.show(); };
  win.once('ready-to-show', () => { showNow(); try { fs.rmSync(startMark(), { force: true }); } catch { /* not vital */ } log('window on the screen'); });
  setTimeout(showNow, 4000);   // never an app that runs without a window
  win.webContents.on('render-process-gone', (_e, d) => { log(`page stopped: ${d.reason}`); if (d.reason !== 'clean-exit' && !win.isDestroyed()) setTimeout(() => openSection('/admin'), 1000); });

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
  // Internet away: our own page, and a new try every few seconds. No address is asked for again.
  win.webContents.on('did-fail-load', (_e, code, _desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3 || isLocalPage(url)) return;
    log(`not reachable: ${_desc}`);
    if (isLocalMode()) return page('demo.html', { mode: mode() });
    offline(url);
  });

  // the website's own "no internet" page (from the browser's store) counts as offline too
  win.webContents.on('did-finish-load', () => { const url = win.webContents.getURL(); if (!sameServer(url) || isLocalMode()) return;
    if (line.timer) return;   // the browser's error page also "finishes"
    log(`opened ${new URL(url).pathname}: ${win.webContents.getTitle()}`);
    win.webContents.executeJavaScript("!!document.querySelector('meta[name=zb-offline]') || /انٹرنیٹ نہیں/.test(document.querySelector('body > div > h1')?.textContent || '')").then((x) => { if (x) offline(url); }).catch(() => {}); });

  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Zahi Bazaar', submenu: [
      { label: 'Super Admin', accelerator: 'Ctrl+1', click: () => openSection('/admin') },
      { label: 'Settings Center', accelerator: 'Ctrl+2', click: () => openSection('/admin/settings') },
      { label: 'Seller Center', accelerator: 'Ctrl+3', click: () => openSection('/seller') },
      { label: 'Storefront', accelerator: 'Ctrl+4', click: () => openSection('/') },
      { type: 'separator' },
      { label: 'Open in browser', click: () => { const s = activeOrigin(); if (s) shell.openExternal(win.webContents.getURL().startsWith(s) ? win.webContents.getURL() : s + '/admin'); } },
      ...(hasLocal() ? [{ label: 'On this PC (demo and shop server)', submenu: [
        { label: 'Start page (choose demo / shop server / online)…', click: () => page('settings.html') },
        { label: 'Phones on WiFi (shop server address and QR code)…', accelerator: 'Ctrl+5', click: () => startLocal('shop', 'phones') },
        { label: 'Open the shop data folder', click: () => shell.openPath(dataDir('shop')) },
        { type: 'separator' },
        { label: 'Demo mode (offline)', click: () => startLocal('demo', '/') },
        { label: 'Reset demo data…', click: () => resetDemo() },
        { label: 'Shop server on this PC (real data)', click: () => startLocal('shop', 'phones') },
        { label: 'Use the online server', click: () => useOnlineServer() },
      ] }] : []),
      { type: 'separator' },
      { label: 'Backups and photos', submenu: control.menu() },
      { type: 'separator' },
      { role: 'quit', label: 'Exit' },
    ] },
    // Refresh is its own item on the menu bar (and F5 / Ctrl+R), so the page can always be reloaded with one click.
    { label: '⟳ Refresh', accelerator: 'F5', click: () => win?.webContents.reload() },
    { label: 'View', submenu: [{ label: 'Refresh', accelerator: 'CmdOrCtrl+R', click: () => win?.webContents.reload() },
      { label: 'Refresh (clear page cache)', accelerator: 'CmdOrCtrl+Shift+R', click: () => win?.webContents.reloadIgnoringCache() }, { type: 'separator' }, { role: 'zoomIn' }, { role: 'zoomOut' },
      { role: 'resetZoom' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }] },
    { label: 'Help', submenu: [{ label: 'Show the start record', click: () => shell.openPath(logFile()) }, { label: 'About Zahi Bazaar Admin', click: () => dialog.showMessageBox(win, { type: 'info', title: 'Zahi Bazaar Admin',
      message: `Zahi Bazaar Admin ${app.getVersion()}`, detail: `A Product of Zahi Tech\n${({ demo: 'Demo mode (this computer only)',
        shop: `Shop server on this PC (WiFi port ${PUBLIC_PORT})`, server: `Server: ${cleanUrl(serverUrl()) || 'not set'}` })[mode()]}` }) }] },
  ]));
  // First start: let the owner choose demo, shop server or an online address.
  if (start) { if (hasLocal() && !fs.existsSync(configFile())) page('settings.html'); else openSection(mode() === 'shop' ? 'phones' : '/admin'); }
}

// Only the app's own local pages (start page, setup, phones, offline) may use these.
function fromLocalPage(e) { return isLocalPage(e.senderFrame?.url ?? ''); }
ipcMain.handle('zb:get-server', (e) => (fromLocalPage(e) ? cleanUrl(serverUrl()) || '' : ''));
ipcMain.handle('zb:save-server', (e, input) => {
  if (!fromLocalPage(e)) return { ok: false, error: 'not allowed' };
  const url = cleanUrl(input);
  if (!url) return { ok: false, error: 'Please enter a full https:// address' };
  stopLocal();
  writeConfig({ serverUrl: url, mode: 'server' });
  openSection('/admin');
  return { ok: true, url };
});
ipcMain.handle('zb:retry', (e, url) => {
  if (!fromLocalPage(e)) return;
  if (isLocalMode()) return openSection('/admin');
  return line.timer ? tryAgain() : connect(line.url && sameServer(line.url) ? line.url : cleanUrl(serverUrl()) + '/admin');
});
ipcMain.handle('zb:settings', (e) => { if (fromLocalPage(e)) page('settings.html'); });
ipcMain.handle('zb:start-demo', (e) => { if (fromLocalPage(e)) startLocal('demo', '/'); });
ipcMain.handle('zb:start-shop', (e) => { if (fromLocalPage(e)) startLocal('shop', 'phones'); });
ipcMain.handle('zb:retry-local', (e) => { if (fromLocalPage(e)) startLocal(mode() === 'shop' ? 'shop' : 'demo', mode() === 'shop' ? 'phones' : '/'); });
ipcMain.handle('zb:shop-status', async (e) => {
  if (!fromLocalPage(e) || local.mode !== 'shop' || !local.ready) return { ok: false };
  const s = await ask('status');
  if (s.ok) local.status = s;
  return s.ok ? { ok: true, addresses: s.addresses, qr: s.qr, port: s.port, counts: s.counts, needsAdmin: s.needsAdmin } : { ok: false, error: s.error };
});
ipcMain.handle('zb:create-admin', async (e, a) => {
  if (!fromLocalPage(e) || local.mode !== 'shop' || !local.ready) return { ok: false, error: 'The shop server is not running.' };
  const s = await ask('create-admin', {
    name: String(a?.name ?? ''), phone: String(a?.phone ?? ''), email: String(a?.email ?? ''), password: String(a?.password ?? ''),
    openCity: !!a?.openCity, areas: String(a?.areas ?? '').slice(0, 3000),
  });
  if (s.ok) local.status = s;
  return s.ok ? { ok: true } : { ok: false, error: s.error };
});
ipcMain.handle('zb:open', (e, section) => {
  if (!fromLocalPage(e)) return;
  const allowed = ['/', '/admin', '/admin/settings', '/admin/cities', '/admin/sellers', '/seller', '/login', '/register'];
  if (allowed.includes(section)) openSection(section);
});
ipcMain.handle('zb:copy', (e, text) => { if (fromLocalPage(e) && /^http:\/\/[\d.]+:\d+\/?$/.test(String(text))) clipboard.writeText(String(text)); });
ipcMain.handle('zb:open-data', (e) => { if (fromLocalPage(e)) shell.openPath(dataDir('shop')); });

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
app.on('child-process-gone', (_e, d) => { log(`${d.type} stopped: ${d.reason}`); if (d.type === 'GPU' && !['clean-exit', 'killed'].includes(d.reason)) writeConfig({ plainGraphics: true }); });
process.on('uncaughtException', (e) => log(`error: ${e.message}`));
if (process.platform === 'win32') app.setAppUserModelId('pk.zahi.bazaar.admin'); // Windows notifications need it
app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false)); // no camera, mic, location, notifications
  if (selfTestArg && selfTestArg.startsWith('--self-test-demo')) return selfTestLocal('demo', selfTestArg.split('=')[1]);
  if (selfTestArg && selfTestArg.startsWith('--self-test-shop')) return selfTestLocal('shop', selfTestArg.split('=')[1]);
  if (selfTestArg && selfTestArg.startsWith('--self-test-net')) return selfTestNet(selfTestArg.split('=')[1]);
  if (selfTestArg) return selfTest(selfTestArg.split('=')[1]);
  log(`start ${app.getVersion()} windows=${require('node:os').release()}`);
  createWindow();
  control.start();
});
app.on('window-all-closed', () => app.quit());
app.on('will-quit', stopLocal);

// ---- CI checks ----
// Screenshots of the app's own pages go to ZB_SHOTS_DIR (if set), so the design can be checked from the build log.
async function capture(name) {
  const dir = process.env.ZB_SHOTS_DIR;
  if (!dir) return;
  await new Promise((r) => setTimeout(r, 900));
  const img = await win.webContents.capturePage();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${name}.jpg`), img.toJPEG(70));
}

// Open the start page, read it back, write the result to a file and quit.
function selfTest(outFile) {
  const write = (s) => { if (outFile) fs.writeFileSync(outFile, s); else console.log(s); };
  const timer = setTimeout(() => { write('SELF-TEST FAILED: timeout'); app.exit(1); }, 30000);
  createWindow(false);
  win.loadFile(path.join(PAGES, 'settings.html')).then(async () => {
    const title = await win.webContents.executeJavaScript('document.title');
    const bridge = await win.webContents.executeJavaScript('typeof window.zbDesktop.saveServer + "/" + typeof window.zbDesktop.startShop');
    await capture('win-01-start-page');
    clearTimeout(timer);
    const ok = title.includes('Zahi Bazaar') && bridge === 'function/function';
    write(`${ok ? 'SELF-TEST OK' : 'SELF-TEST FAILED'}: title="${title}" bridge=${bridge} server="${cleanUrl(serverUrl()) || ''}" version=${app.getVersion()}`);
    app.exit(ok ? 0 : 1);
  }).catch((e) => { clearTimeout(timer); write(`SELF-TEST FAILED: ${e.message}`); app.exit(1); });
}

// The internet goes and comes back: our page at once, then the website by itself, also when it went in the middle of the work.
function selfTestNet(outFile) {
  const write = (t) => { if (outFile) fs.writeFileSync(outFile, t); else console.log(t); };
  const http = require('node:http'), PORT = 47899, wait = (ms) => new Promise((r) => setTimeout(r, ms)), at = () => win.webContents.getURL();
  const up = () => new Promise((r) => { const x = http.createServer((q, a) => { a.setHeader('content-type', 'text/html'); a.end(`<title>LIVE ${q.url}</title>ok`); }); x.listen(PORT, '127.0.0.1', () => r(x)); });
  const down = (x) => new Promise((r) => { x.closeAllConnections(); x.close(r); });
  const until = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return Date.now() - t; await wait(150); } throw new Error(`waited ${ms} ms at ${at()}`); };
  const text = () => win.webContents.executeJavaScript("document.getElementById('h') ? document.getElementById('h').textContent : ''").catch(() => '');
  (async () => {
    writeConfig({ mode: 'server', serverUrl: `http://127.0.0.1:${PORT}` }); createWindow(true);
    const seen = await until(() => win.isVisible(), 10000); await until(async () => (await text()) === 'Internet nahi mil raha', 40000); await capture('win-10-no-internet');
    // each page must be fully open first: a loadURL during the page before it answers for that page, and the reload then goes to the wrong one
    const opened = (p) => at() === `http://127.0.0.1:${PORT}${p}` && !win.webContents.isLoading() && win.webContents.getTitle() === `LIVE ${p}`;
    let x = await up(); const back = await until(() => opened('/admin'), 40000);
    await win.loadURL(`http://127.0.0.1:${PORT}/admin/orders`); await until(() => opened('/admin/orders'), 10000); await down(x); win.webContents.reload(); await until(async () => (await text()) === 'Internet nahi mil raha', 40000);
    x = await up(); await until(() => opened('/admin/orders'), 40000); await down(x);
    writeConfig({ serverUrl: undefined }); write(`NET SELF-TEST OK: window after ${seen} ms, site back by itself after ${back} ms, same page kept\n${fs.readFileSync(logFile(), 'utf8')}`); app.exit(0);
  })().catch((e) => { write(`NET SELF-TEST FAILED: ${e.message}\n${fs.readFileSync(logFile(), 'utf8')}`); app.exit(1); });
}

// Demo: start it from the packaged app, open the website, sign in as the demo Super Admin and read the dashboard.
// Shop server: start it with an empty data folder, create the first Super Admin through the setup page's bridge,
// then check the website through this PC's WiFi address (what a phone would open) and place an order as a new customer.
function selfTestLocal(m, outFile) {
  const tag = m === 'shop' ? 'SHOP SELF-TEST' : 'DEMO SELF-TEST';
  const write = (t) => { if (outFile) fs.writeFileSync(outFile, t); else console.log(t); };
  const timer = setTimeout(() => { write(`${tag} FAILED: timeout\n${local.lastError}`); stopLocal(); app.exit(1); }, 280000);
  createWindow(false);
  if (m === 'shop') fs.rmSync(dataDir('shop'), { recursive: true, force: true });
  const t0 = Date.now();
  writeConfig({ mode: m });
  local.mode = m;
  local.starting = bootLocal(m);
  local.starting.then(async (st) => {
    local.ready = true;
    const bootSec = ((Date.now() - t0) / 1000).toFixed(1);
    const js = (code) => win.webContents.executeJavaScript(code);
    let r;
    if (m === 'demo') {
      await win.loadURL(LOCAL_ORIGIN + '/');
      await capture('win-02-demo-home');
      const title = await js('document.title');
      r = await js(`(async () => {
        const A = '${LOCAL_ORIGIN}/v1';
        const j = (u, o = {}) => fetch(u, { ...o, headers: { 'content-type': 'application/json', ...(o.headers || {}) } }).then((x) => x.json());
        const items = (await j(A + '/search?limit=50&city=khairpur-tamewali')).items || [];
        const login = await j(A + '/auth/login', { method: 'POST', body: JSON.stringify({ identifier: '+923000000090', password: 'Demo@12345' }) });
        const info = await j('${LOCAL_ORIGIN}/demo/info');
        const v = await j(A + '/auth/mfa/verify', { method: 'POST', headers: { authorization: 'Bearer ' + login.accessToken }, body: JSON.stringify({ code: info.code }) });
        const dash = await j(A + '/admin/dashboard', { headers: { authorization: 'Bearer ' + v.accessToken } });
        const img = items.find((i) => i.image_key);
        const pic = img ? (await fetch('${LOCAL_ORIGIN}/media/' + img.image_key)).headers.get('content-type') : 'none';
        sessionStorage.setItem('zb_access', v.accessToken); localStorage.setItem('zb_refresh', login.refreshToken);
        localStorage.setItem('zb_city', 'khairpur-tamewali');
        return { products: items.length, withPictures: items.filter((i) => i.image_key).length, pic, mfa: !!v.accessToken, ordersToday: dash.orders_today };
      })()`);
      const bar = await js("document.querySelector('.demo-bar') ? 'yes' : 'no'");
      await win.loadURL(LOCAL_ORIGIN + '/admin');
      await capture('win-03-demo-admin-dashboard');
      await win.loadURL(LOCAL_ORIGIN + '/');
      await capture('win-04-demo-home-with-pictures');
      const ok = title.includes('Zahi Bazaar') && bar === 'yes' && r.products >= 20 && r.withPictures >= 20 && r.pic === 'image/jpeg' && r.mfa && r.ordersToday >= 1;
      write(`${ok ? tag + ' OK' : tag + ' FAILED'}: started in ${bootSec}s title="${title}" demoBar=${bar} products=${r.products} withPictures=${r.withPictures} picture=${r.pic} adminLogin=${r.mfa} ordersToday=${r.ordersToday}`);
      stopLocal();
      return setTimeout(() => app.exit(ok ? 0 : 1), 500);
    }
    // shop server
    await page('setup.html');
    await capture('win-05-shop-first-admin-setup');
    const created = await js(`window.zbDesktop.createAdmin({ name: 'CI Owner', phone: '03001112233', email: '', password: 'Ci-Shop-Test-2026', openCity: true,
      areas: 'Main Bazaar\\nRailway Road' })`);
    await page('phones.html');
    await new Promise((res) => setTimeout(res, 1500));
    await capture('win-06-shop-phones-on-wifi');
    const lanIp = (st.addresses || [])[0];
    const base = lanIp ? `http://${lanIp}:${PUBLIC_PORT}` : LOCAL_ORIGIN;
    // Everything below goes through the WiFi address, like a phone would (fetch from the main process: no CORS).
    const j = async (p, o = {}) => { const x = await fetch(base + p, { ...o, headers: { 'content-type': 'application/json', ...(o.headers || {}) } }); return { s: x.status, b: await x.json().catch(() => ({})) }; };
    const home = await fetch(base + '/').then((x) => x.status).catch((e) => String(e));
    const info = await j('/local/info');
    const demoInfo = (await j('/demo/info')).s;
    const adminLogin = await j('/v1/auth/login', { method: 'POST', body: JSON.stringify({ identifier: '03001112233', password: 'Ci-Shop-Test-2026' }) });
    const me = adminLogin.b.accessToken ? await j('/v1/auth/me', { headers: { authorization: `Bearer ${adminLogin.b.accessToken}` } }) : { b: {} };
    const cityId = (await j('/v1/cities')).b.cities?.find((c) => c.slug === 'khairpur-tamewali')?.id;
    const areas = (await j('/v1/cities/khairpur-tamewali/areas')).b.areas || [];
    const reg = await j('/v1/auth/register', { method: 'POST', body: JSON.stringify({ fullName: 'CI Customer', phone: '03004445566', password: 'Ci-Customer-2026', cityId }) });
    r = { created: created.ok ? 'yes' : created.error, lan: lanIp || 'none', home, mode: info.b.mode, demoInfo, adminLogin: adminLogin.s, superAdmin: (me.b.roles || []).some((x) => x.role === 'super_admin'), mfaNeeded: !!me.b.mfaRequired,
      areas: areas.length, register: reg.s };
    const ok = created.ok && home === 200 && info.b.mode === 'server' && demoInfo === 404 && adminLogin.s === 200 && (me.b.roles || []).some((x) => x.role === 'super_admin') && me.b.mfaRequired && areas.length >= 2 && reg.s === 201;
    await win.loadURL(LOCAL_ORIGIN + '/');
    await capture('win-07-shop-storefront-empty');
    await win.loadURL(LOCAL_ORIGIN + '/login');
    await capture('win-08-shop-login');
    write(`${ok ? tag + ' OK' : tag + ' FAILED'}: started in ${bootSec}s ${Object.entries(r).map(([k, v]) => `${k}=${v}`).join(' ')}`);
    stopLocal();
    setTimeout(() => app.exit(ok ? 0 : 1), 500);
  }).catch((e) => { clearTimeout(timer); write(`${tag} FAILED: ${e.message}\n--- backend output ---\n${local.lastError}`); stopLocal(); app.exit(1); });
}
