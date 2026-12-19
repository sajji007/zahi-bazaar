// Control room for the online Zahi Bazaar (cloud holds the shop, the PC is the control room):
//  - every minute it asks the online server what needs the owner (new sellers / products waiting, new orders)
//    and shows a Windows notification;
//  - once a day it copies a full backup (all data + every photo) from the online server to this PC
//    (D:\Zahi Bazaar Backup when a D drive exists);
//  - it can restore a backup into the shop server on this PC, and move photos to Cloudflare R2 once R2 is switched on.
// It never stores a password or token: it asks the open Super Admin page for its current sign-in each time.
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { Notification, dialog, shell, app } = require('electron');
const { runBackup, listBackups, defaultBackupRoot } = require('./backup');

const MINUTE = 60_000;
const BACKUP_EVERY = 20 * 60 * MINUTE; // a day, with room for the PC being off at the usual time

function createControlRoom(ctx) {
  // ctx: { getWin, readConfig, writeConfig, mode, activeOrigin, sameServer, openSection, restoreIntoShop }
  const state = { last: null, since: new Date().toISOString(), backupRunning: false, loginNoticeAt: 0, timers: [] };
  const backupRoot = () => ctx.readConfig().backupRoot || defaultBackupRoot(app.getPath('documents'));

  /** Current sign-in of the open page ({ token, api }) or null when nobody is signed in there. */
  async function session() {
    const win = ctx.getWin();
    if (!win || win.isDestroyed()) return null;
    const url = win.webContents.getURL();
    if (!ctx.sameServer(url)) return null;
    try {
      const r = await win.webContents.executeJavaScript(
        'window.zbSession ? Promise.resolve(window.zbSession.token()).then((t) => ({ token: t, api: window.zbSession.api })) : null', true);
      if (!r || typeof r.token !== 'string' || r.token.length > 4000 || typeof r.api !== 'string') return null;
      const api = new URL(r.api); // the page's own API address; only http(s)
      if (api.protocol !== 'https:' && api.protocol !== 'http:') return null;
      return { token: r.token, api: api.origin };
    } catch { return null; }
  }
  async function call(s, method, p, body) {
    const res = await fetch(`${s.api}/v1${p}`, { method, headers: { authorization: `Bearer ${s.token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined });
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
    if (!res.ok) { const e = new Error(json?.error?.message || `Request failed (${res.status})`); e.status = res.status; throw e; }
    return json;
  }
  function notify(title, body, section) {
    if (!Notification.isSupported()) return;
    const n = new Notification({ title, body, icon: path.join(__dirname, 'build', 'icon.png') });
    n.on('click', () => { const w = ctx.getWin(); if (w) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); } if (section) ctx.openSection(section); });
    n.show();
  }

  // ---------------------------------------------------------------- alerts
  async function checkAlerts() {
    if (ctx.mode() === 'demo') return;
    const s = await session(); if (!s) return;
    let a;
    try { a = await call(s, 'GET', `/admin/alerts?since=${encodeURIComponent(state.since)}`); }
    catch { return; } // not a Super Admin / city admin, or the server is busy: try again next minute
    const prev = state.last; state.last = a; state.since = a.now;
    if (!prev) return; // first look after start: only remember the numbers
    if (a.new_orders > 0) notify(`${a.new_orders} new order${a.new_orders > 1 ? 's' : ''}`, 'Open Orders to see them.', '/admin/orders');
    if (a.sellers_waiting > prev.sellers_waiting) notify('New seller waiting for approval', `${a.sellers_waiting} seller(s) waiting.`, '/admin/sellers');
    if (a.products_waiting > prev.products_waiting) notify('New product waiting for approval', `${a.products_waiting} product(s) waiting.`, '/admin/products');
    if (a.tickets_open > prev.tickets_open) notify('New support ticket', `${a.tickets_open} ticket(s) open.`, '/admin');
  }

  // ---------------------------------------------------------------- backup
  async function backupNow({ manual = false } = {}) {
    if (state.backupRunning) { if (manual) dialog.showMessageBox(ctx.getWin(), { type: 'info', message: 'A backup is already running.' }); return; }
    const s = await session();
    if (!s) {
      if (manual) dialog.showMessageBox(ctx.getWin(), { type: 'info', title: 'Backup', message: 'Please sign in to Super Admin first.',
        detail: 'The backup uses your Super Admin sign-in (with the authenticator code). Sign in, then choose Backup now again.' });
      else if (Date.now() - state.loginNoticeAt > 6 * 60 * MINUTE) { state.loginNoticeAt = Date.now(); notify('Daily backup is waiting', 'Sign in to Super Admin so today\'s backup can run.', '/admin'); }
      return;
    }
    state.backupRunning = true;
    const root = backupRoot();
    try {
      fs.mkdirSync(root, { recursive: true });
      const r = await runBackup({ api: s.api, token: s.token, root });
      ctx.writeConfig({ lastBackupAt: new Date().toISOString(), lastBackupDir: r.dir, lastBackupError: null });
      const msg = `${r.rows.toLocaleString()} rows, ${r.files} files (${r.newFiles} new) saved in ${r.dir}`;
      if (manual) dialog.showMessageBox(ctx.getWin(), { type: 'info', title: 'Backup finished', message: 'Backup finished.', detail: msg });
      else notify('Daily backup finished', msg);
    } catch (e) {
      ctx.writeConfig({ lastBackupError: `${new Date().toISOString()} ${e.message}` });
      if (manual) dialog.showMessageBox(ctx.getWin(), { type: 'error', title: 'Backup failed', message: 'The backup did not finish.', detail: e.message });
      else notify('Daily backup did not finish', `${e.message}. It will try again within the hour.`);
    } finally { state.backupRunning = false; }
  }
  function dailyBackupDue() {
    if (ctx.mode() === 'demo') return false;
    const last = Date.parse(ctx.readConfig().lastBackupAt || '');
    return Number.isNaN(last) || Date.now() - last > BACKUP_EVERY;
  }
  function backupStatus() {
    const c = ctx.readConfig(); const list = listBackups(backupRoot());
    dialog.showMessageBox(ctx.getWin(), { type: 'info', title: 'Backups', message: `Backups are saved in ${backupRoot()}`,
      detail: [`Last backup: ${c.lastBackupAt ? new Date(c.lastBackupAt).toLocaleString() : 'not yet'}`,
        c.lastBackupError ? `Last problem: ${c.lastBackupError}` : '',
        `Backups kept on this PC: ${list.length} (the last 14 days; photos are kept once and shared by all days)`,
        list[0] ? `Newest: ${list[0].name} — ${list[0].rows ?? '?'} rows, ${list[0].files} files` : ''].filter(Boolean).join('\n') });
  }
  async function chooseBackupFolder() {
    const r = await dialog.showOpenDialog(ctx.getWin(), { title: 'Choose the backup folder', defaultPath: backupRoot(), properties: ['openDirectory', 'createDirectory'] });
    if (!r.canceled && r.filePaths[0]) ctx.writeConfig({ backupRoot: r.filePaths[0] });
  }

  // ---------------------------------------------------------------- restore into the shop server on this PC
  async function restoreBackup() {
    const win = ctx.getWin();
    const pick = await dialog.showOpenDialog(win, { title: 'Choose a backup day folder (for example 2026-12-15_0900)', defaultPath: backupRoot(), properties: ['openDirectory'] });
    if (pick.canceled || !pick.filePaths[0]) return;
    const dir = pick.filePaths[0];
    let m; try { m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')); } catch { m = null; }
    if (!m || m.app !== 'zahi-bazaar') return dialog.showMessageBox(win, { type: 'error', message: 'This folder is not a Zahi Bazaar backup.', detail: 'Choose one of the dated folders inside the backup folder.' });
    const ok = dialog.showMessageBoxSync(win, { type: 'warning', buttons: ['Restore into the shop server', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Restore backup',
      message: `Put the backup of ${new Date(m.createdAt).toLocaleString()} into the shop server on this PC?`,
      detail: 'The online website is NOT changed. The current shop server data on this PC is moved aside (not deleted), so you can go back to it.\n\n' +
        'After restoring, Super Admin and staff set up their authenticator app again on this PC (scan a new QR code).' });
    if (ok !== 0) return;
    ctx.restoreIntoShop(dir);
  }

  // ---------------------------------------------------------------- photos: database (free) → Cloudflare R2
  async function photoStorage() {
    const win = ctx.getWin(); const s = await session();
    if (!s) return dialog.showMessageBox(win, { type: 'info', message: 'Please sign in to Super Admin first.' });
    let st; try { st = await call(s, 'GET', '/admin/storage'); } catch (e) { return dialog.showMessageBox(win, { type: 'error', message: e.message }); }
    const mb = (b) => `${(b / 1048576).toFixed(1)} MB`;
    const where = { r2: 'Cloudflare R2', database: 'the database (free, no card needed)', none: 'not set up' }[st.mode] || st.mode;
    const detail = `Photos are saved in ${where}.\nPhotos still in the database: ${st.inDatabase.files} (${mb(st.inDatabase.bytes)})` +
      (st.mode === 'database' ? ` of ${mb(st.capBytes)}.\n\nWhen it gets full, switch on Cloudflare R2 (needs a card in Cloudflare) and then move the photos there.` : '');
    const canMove = st.mode === 'r2' && st.inDatabase.files > 0;
    const r = dialog.showMessageBoxSync(win, { type: 'info', title: 'Photo storage', message: 'Photo storage', detail,
      buttons: canMove ? ['Move photos to R2', 'Close'] : ['Close'], defaultId: 0, cancelId: canMove ? 1 : 0 });
    if (!canMove || r !== 0) return;
    let moved = 0;
    try { for (let i = 0; i < 500; i++) { const x = await call(s, 'POST', '/admin/storage/move-to-r2'); moved += x.moved; if (!x.left || !x.moved) break; } }
    catch (e) { return dialog.showMessageBox(win, { type: 'error', message: `Stopped after ${moved} photos: ${e.message}` }); }
    dialog.showMessageBox(win, { type: 'info', message: `${moved} photos moved to Cloudflare R2. Links stay the same.` });
  }

  function start() {
    state.timers.push(setInterval(() => { checkAlerts().catch(() => {}); }, MINUTE));
    state.timers.push(setInterval(() => { if (dailyBackupDue()) backupNow().catch(() => {}); }, 60 * MINUTE));
    setTimeout(() => { if (dailyBackupDue()) backupNow().catch(() => {}); }, 3 * MINUTE).unref?.(); // after sign-in on start
    for (const t of state.timers) t.unref?.();
  }
  function stop() { for (const t of state.timers) clearInterval(t); state.timers = []; }

  const menu = () => [
    { label: 'Backup now (online data + photos → this PC)', click: () => backupNow({ manual: true }) },
    { label: 'Backup status…', click: () => backupStatus() },
    { label: 'Open the backup folder', click: () => { fs.mkdirSync(backupRoot(), { recursive: true }); shell.openPath(backupRoot()); } },
    { label: 'Choose the backup folder…', click: () => chooseBackupFolder() },
    { type: 'separator' },
    { label: 'Restore a backup into the shop server on this PC…', click: () => restoreBackup() },
    { label: 'Photo storage (Cloudflare R2)…', click: () => photoStorage() },
  ];
  return { start, stop, menu, backupNow, checkAlerts };
}

module.exports = { createControlRoom };
