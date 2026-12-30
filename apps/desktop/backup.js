// Copies a full backup of the online Zahi Bazaar (all tables + every photo and document) to this computer.
// Used by the Windows control room (daily, and "Backup now") and by the API tests.
//
//   <root>/2026-12-15_0900/manifest.json      what was copied, when, from which version
//   <root>/2026-12-15_0900/tables/*.jsonl     one row per line
//   <root>/media/<key>                        files, shared by all days (a file's key never changes, so it is copied once)
//
// Only the signed-in Super Admin's own session is used (after the authenticator code); no keys or passwords are stored.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const KEY_OK = /^(public|private)\/[a-z0-9_/-]+\.(jpg|png|webp|pdf)$/;
const FOLDER = /^\d{4}-\d{2}-\d{2}_\d{4}$/;

function stamp(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}

/** Newest finished backups first. */
function listBackups(root) {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root).filter((n) => FOLDER.test(n) && fs.existsSync(path.join(root, n, 'manifest.json'))).sort().reverse()
    .map((n) => { try { const m = JSON.parse(fs.readFileSync(path.join(root, n, 'manifest.json'), 'utf8')); return { name: n, dir: path.join(root, n), createdAt: m.createdAt, rows: m.totalRows, files: (m.files || []).length }; } catch { return null; } })
    .filter(Boolean);
}

async function runBackup({ api, token, root, fetchImpl = fetch, log = () => {}, keepDays = 14, now = new Date(), wait = (ms) => new Promise((ok) => setTimeout(ok, ms)) }) {
  const base = api.replace(/\/$/, '');
  let retries = 4; // the owner's own number (Admin > Settings > backup.retries) comes with the manifest
  const once = async (p, read, opts) => {
    const r = await fetchImpl(base + p, { ...opts, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(opts.headers || {}) } });
    if (!r.ok) {
      let msg = `${r.status}`;
      try { const j = await r.json(); msg = (j.error && j.error.message) || msg; } catch { /* not json */ }
      const e = new Error(msg); e.status = r.status; throw e;
    }
    return read(r);
  };
  /** One step, tried again when the internet drops or the server is busy (2, 4, 8 ... at most 60 seconds between). A refusal is final. */
  const call = async (p, read = (r) => r.json(), opts = {}) => {
    for (let n = 0; ; n++) {
      try { return await once(p, read, opts); } catch (e) {
        if (n >= retries || (e.status && e.status < 500 && e.status !== 408 && e.status !== 429)) throw e;
        log(`again (${n + 1}): ${e.message}`);
        await wait(Math.min(60_000, 2000 * 2 ** n));
      }
    }
  };
  fs.mkdirSync(root, { recursive: true });
  const m = await call('/v1/admin/backup/manifest');
  if (Number.isInteger(m.retries)) retries = Math.min(10, Math.max(0, m.retries));
  const name = stamp(now);
  const work = path.join(root, `${name}.partial`);
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(path.join(work, 'tables'), { recursive: true });
  let totalRows = 0; let bytes = 0;
  const tables = [];
  try {
    for (const t of m.tables) {
      const file = path.join(work, 'tables', `${t.name}.jsonl`);
      const fd = fs.openSync(file, 'w');
      let n = 0;
      try {
        for (let offset = 0; ; offset += m.pageSize) {
          const page = await call(`/v1/admin/backup/table/${encodeURIComponent(t.name)}?offset=${offset}&limit=${m.pageSize}`);
          if (page.rows.length) fs.writeSync(fd, page.rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
          n += page.rows.length;
          if (page.rows.length < m.pageSize) break;
        }
      } finally { fs.closeSync(fd); }
      bytes += fs.statSync(file).size;
      tables.push({ name: t.name, rows: n }); // rows actually copied (new orders may arrive while copying)
      totalRows += n;
      log(`table ${t.name}: ${n}`);
    }
    // files: copy only the new ones
    const media = path.join(root, 'media');
    const files = [];
    let copied = 0;
    for (let after = ''; ;) {
      const page = await call(`/v1/admin/backup/files?after=${encodeURIComponent(after)}`);
      for (const f of page.files) {
        if (!KEY_OK.test(f.key) || f.key.includes('..')) continue;
        const dest = path.resolve(media, f.key);
        if (!dest.startsWith(path.resolve(media) + path.sep)) continue;
        files.push({ bucket: f.bucket, key: f.key, bytes: Number(f.bytes) });
        if (fs.existsSync(dest) && fs.statSync(dest).size === Number(f.bytes)) continue;
        const buf = await call(`/v1/admin/backup/file?key=${encodeURIComponent(f.key)}`, async (r) => {
          const b = Buffer.from(await r.arrayBuffer());
          if (f.sha256 && crypto.createHash('sha256').update(b).digest('hex') !== f.sha256) throw new Error(`File ${f.key} did not arrive complete`);
          return b;
        });
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest + '.part', buf);
        fs.renameSync(dest + '.part', dest);
        copied++; bytes += buf.length;
      }
      if (!page.next) break;
      after = page.next;
    }
    const manifest = { app: 'zahi-bazaar', format: 1, createdAt: m.createdAt, schemaVersion: m.schemaVersion, source: base,
      tables, totalRows, files, mediaDir: '../media' };
    fs.writeFileSync(path.join(work, 'manifest.json'), JSON.stringify(manifest, null, 1));
    const final = path.join(root, name);
    fs.rmSync(final, { recursive: true, force: true });
    fs.renameSync(work, final);
    // keep the newest <keepDays> days
    for (const old of listBackups(root).slice(keepDays)) fs.rmSync(old.dir, { recursive: true, force: true });
    await call(`/v1/admin/backup/${m.backupId}/finish`, undefined, { method: 'POST', body: JSON.stringify({ ok: true, rows: totalRows, files: files.length, bytes }) }).catch(() => {});
    return { ok: true, dir: final, tables: tables.length, rows: totalRows, files: files.length, newFiles: copied, bytes };
  } catch (e) {
    fs.rmSync(work, { recursive: true, force: true });
    await call(`/v1/admin/backup/${m.backupId}/finish`, undefined, { method: 'POST', body: JSON.stringify({ ok: false, error: String(e.message || e).slice(0, 400) }) }).catch(() => {});
    throw e;
  }
}

/** Where backups go by default: the D drive when this computer has one, otherwise Documents. */
function defaultBackupRoot(documentsDir) {
  try { if (process.platform === 'win32' && fs.existsSync('D:\\')) return 'D:\\Zahi Bazaar Backup'; } catch { /* no D drive */ }
  return path.join(documentsDir, 'Zahi Bazaar Backup');
}

module.exports = { runBackup, listBackups, defaultBackupRoot };
