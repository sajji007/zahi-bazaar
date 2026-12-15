// Local runtime for the Windows app. Two modes (ZB_MODE):
//   demo    offline demo with test shops/products/orders, this computer only (127.0.0.1).
//   server  "Shop server": the real Zahi Bazaar backend + website on the owner's PC, with his own real data,
//           reachable from phones on the same WiFi (http://<PC address>:47810). Nothing is put on the internet.
// Each mode keeps its own small PostgreSQL (PGlite) and its own picture folder in its own data folder.
// Only one port is opened to the network (the public port, 47810); the database, the API and the website
// server underneath stay on 127.0.0.1. Started by the Windows app as a child process; talks to it with messages.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import http from 'node:http';
import { networkInterfaces } from 'node:os';
import { fork, type ChildProcess } from 'node:child_process';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import QRCode from 'qrcode';
import { createApp } from './app';
import { createSql } from './db/client';
import { DB_DIR, migrate } from './db/migrate';
import { folderSource, restoreBackup, restoreFiles } from './db/restore-backup';
import { seedDemo, DEMO_PHONES } from './db/seed-demo';
import { createFirstSuperAdmin, hasSuperAdmin, openCityForOrders } from './db/first-admin';
import { randomBytes, toB64Url, totpAt } from './lib/crypto';
import { fsBucket } from './lib/fs-bucket';
import type { Env } from './env';

/** The demo password is not a secret: it opens fake demo accounts in the offline demo on this computer only, and the app shows it. */
export const DEMO_PASSWORD = 'Demo@12345';

const mode: 'demo' | 'server' = process.env.ZB_MODE === 'server' ? 'server' : 'demo';
const dataDir = process.env.ZB_DATA_DIR ?? process.env.ZB_DEMO_DATA_DIR ?? join(process.cwd(), mode === 'server' ? 'zb-shop-data' : 'zb-demo-data');
const dbPort = Number(process.env.ZB_DB_PORT ?? process.env.ZB_DEMO_DB_PORT ?? 47812);
const apiPort = Number(process.env.ZB_API_PORT ?? process.env.ZB_DEMO_API_PORT ?? 47811);
const webPort = Number(process.env.ZB_WEB_PORT ?? 47813);
const publicPort = Number(process.env.ZB_PUBLIC_PORT ?? 47810);
const webServer = process.env.ZB_WEB_SERVER ?? '';       // path of the website's server.js (Next standalone); none = API only
const lan = mode === 'server' && process.env.ZB_LAN !== '0'; // the shop server listens on the WiFi too; the demo never does
const say = (m: Record<string, unknown>) => { if (process.send) process.send(m); else console.log(JSON.stringify(m)); };

/** This computer's addresses on the local network (WiFi / cable), e.g. 192.168.1.5. */
export function lanAddresses(): string[] {
  const out: string[] = [];
  for (const [name, list] of Object.entries(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      if (/vEthernet|VirtualBox|VMware|Hyper-V|docker|WSL|vbox|br-|veth/i.test(name)) continue; // virtual adapters, not the WiFi
      out.push(a.address);
    }
  }
  // home WiFi addresses first
  return out.sort((x, y) => Number(!x.startsWith('192.168.')) - Number(!y.startsWith('192.168.')));
}

const API_PATH = /^\/(v1|media|demo|local)(\/|\?|$)|^\/health(\/|\?|$)/;

async function main() {
  let stopping = false;
  mkdirSync(dataDir, { recursive: true });
  const stateFile = join(dataDir, mode === 'server' ? 'server.json' : 'demo.json');
  const state: { jwt?: string; enc?: string; mfa?: string } = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : {};
  // Keys for this computer only, made on first start and kept beside the database (they never leave this folder).
  state.jwt ??= toB64Url(randomBytes(48));
  state.enc ??= toB64Url(randomBytes(32));
  writeFileSync(stateFile, JSON.stringify(state));

  say({ step: 'database' });
  const pg = await PGlite.create({ dataDir: join(dataDir, 'pgdata'), extensions: { pgcrypto, citext } });
  const sock = new PGLiteSocketServer({ db: pg, port: dbPort, host: '127.0.0.1', maxConnections: 8 });
  await sock.start();
  const url = `postgres://postgres@127.0.0.1:${dbPort}/postgres`;
  const sql = createSql(url, { max: 4 });
  await migrate(sql, { seed: true });

  const media = { public: fsBucket(join(dataDir, 'media-public')), private: fsBucket(join(dataDir, 'media-private')) };
  // Shop server only: bring a cloud backup into this computer's database (the Windows app keeps a copy of the old data first).
  const restoreFrom = mode === 'server' ? process.env.ZB_RESTORE_FROM : undefined;
  if (restoreFrom) {
    say({ step: 'restore' });
    const src = folderSource(restoreFrom);
    const r = await restoreBackup(sql, src, () => {}, { resetMfa: true });
    const f = restoreFiles(restoreFrom, src.manifest, join(dataDir, 'media-public'), join(dataDir, 'media-private'));
    say({ restored: { ...r, counts: undefined, files: f.copied, filesMissing: f.missing, from: src.manifest.createdAt } });
  }
  if (mode === 'demo') {
    say({ step: 'demo-data' });
    const seeded = await seedDemo({ url, password: DEMO_PASSWORD, appEnv: 'development', hashIterations: '10000', offlineAdmin: true,
      encryptionKey: state.enc, media, imagesDir: join(DB_DIR, 'seed', 'demo-images'), log: () => {} });
    if (seeded.offlineAdminMfaSecret) { state.mfa = seeded.offlineAdminMfaSecret; writeFileSync(stateFile, JSON.stringify(state)); }
  }

  const origins = [`http://127.0.0.1:${publicPort}`, `http://localhost:${publicPort}`, ...(lan ? lanAddresses().map((a) => `http://${a}:${publicPort}`) : [])];
  const env: Env = {
    APP_ENV: 'development', JWT_SECRET: state.jwt, DATA_ENCRYPTION_KEY: state.enc, CORS_ORIGINS: origins.join(','), OTP_PROVIDER: 'none',
    // the demo uses fewer password-hash rounds so it starts fast; the shop server keeps the full strength
    PASSWORD_HASH_ITERATIONS: mode === 'demo' ? '10000' : undefined,
    MEDIA_PUBLIC: media.public, MEDIA_PRIVATE: media.private,
  };
  const api = createApp({ env, sql: () => sql });
  const root = new Hono();
  root.get('/local/info', (c) => c.json({ mode, app: 'zahi-bazaar-local' }));
  // Offline demo only: the current two-step code of the demo Super Admin, so the login screen can fill it in.
  // Never in the shop server, where the owner's own authenticator app is the only source of codes.
  if (mode === 'demo') {
    root.get('/demo/info', async (c) => c.json({ demo: true, password: DEMO_PASSWORD, superAdmin: DEMO_PHONES.offlineAdmin,
      code: state.mfa ? await totpAt(state.mfa, Date.now()) : null }));
  }
  root.route('/', api);
  const apiServer = serve({ fetch: root.fetch, port: apiPort, hostname: '127.0.0.1' });

  // Website (Next.js standalone server) on 127.0.0.1 only.
  let web: ChildProcess | null = null;
  if (webServer) {
    say({ step: 'web' });
    web = fork(webServer, [], { cwd: join(webServer, '..'), stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
      env: { ...process.env, PORT: String(webPort), HOSTNAME: '127.0.0.1', NEXT_TELEMETRY_DISABLED: '1', NODE_ENV: 'production' } });
    let webErr = '';
    web.stderr?.on('data', (d) => { webErr = (webErr + d).slice(-1500); });
    web.on('exit', (code) => { if (!stopping) { console.error(webErr); say({ error: `The website stopped (code ${code}).` }); } });
  }

  // One door for phones and the app window: /v1, /media, /health -> API; everything else -> website.
  const proxy = http.createServer((req, res) => {
    const path = req.url ?? '/';
    const headers = { ...req.headers };
    // who is asking, for sign-in rate limits (never trusted from the request itself)
    delete headers['cf-connecting-ip'];
    headers['x-forwarded-for'] = (req.socket.remoteAddress ?? 'local').replace(/^::ffff:/, '');
    const up = http.request({ host: '127.0.0.1', port: API_PATH.test(path) ? apiPort : webPort, method: req.method, path, headers }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
    });
    up.on('error', () => {
      if (!res.headersSent) res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8', 'retry-after': '3' });
      res.end('Zahi Bazaar is starting on the shop computer. Please try again in a few seconds.');
    });
    req.pipe(up);
  });
  await new Promise<void>((resolve, reject) => {
    proxy.once('error', (e: NodeJS.ErrnoException) => reject(new Error(e.code === 'EADDRINUSE'
      ? `Port ${publicPort} is already in use. Close the other Zahi Bazaar window or program using it, then try again.` : e.message)));
    proxy.listen(publicPort, lan ? '0.0.0.0' : '127.0.0.1', () => resolve());
  });
  if (webServer) await waitFor(`http://127.0.0.1:${webPort}/`, 90_000);

  const status = async () => {
    const [n] = await sql`SELECT (SELECT count(*) FROM sellers)::int AS sellers, (SELECT count(*) FROM products WHERE deleted_at IS NULL)::int AS products,
      (SELECT count(*) FROM orders)::int AS orders, (SELECT count(*) FROM users)::int AS users`;
    const addresses = lan ? lanAddresses() : [];
    // QR codes of the phone addresses (drawn here, on this computer; nothing is sent anywhere)
    const qr: Record<string, string> = {};
    for (const a of addresses) qr[a] = await QRCode.toDataURL(`http://${a}:${publicPort}/`, { margin: 1, width: 240, color: { dark: '#10254C' } });
    return { mode, needsAdmin: mode === 'server' ? !(await hasSuperAdmin(sql)) : false, port: publicPort, lan, addresses, qr, counts: n, dataDir };
  };
  say({ ready: true, url: `http://127.0.0.1:${publicPort}`, ...(await status()) });

  process.on('message', async (m: { id?: number; cmd?: string; args?: Record<string, unknown> }) => {
    if (!m || typeof m.id !== 'number') return;
    try {
      if (m.cmd === 'status') return say({ reply: m.id, ok: true, ...(await status()) });
      if (m.cmd === 'create-admin' && mode === 'server') {
        const a = m.args ?? {};
        await createFirstSuperAdmin(sql, { name: String(a.name ?? ''), phone: String(a.phone ?? ''), email: String(a.email ?? ''),
          password: String(a.password ?? ''), reason: 'First Super Admin created in the Windows app (shop server on this PC)' });
        if (a.openCity) {
          const areas = String(a.areas ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 50).map((en) => ({ en }));
          await openCityForOrders(sql, 'khairpur-tamewali', areas);
        }
        return say({ reply: m.id, ok: true, ...(await status()) });
      }
      say({ reply: m.id, ok: false, error: 'Unknown command' });
    } catch (e) { say({ reply: m.id, ok: false, error: e instanceof Error ? e.message : String(e) }); }
  });

  const stop = async () => {
    if (stopping) return; stopping = true;
    try { web?.kill(); proxy.close(); apiServer.close(); await sql.end({ timeout: 2 }); await sock.stop(); await pg.close(); } finally { process.exit(0); }
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  process.on('disconnect', stop);
}

function waitFor(url: string, ms: number): Promise<void> {
  const until = Date.now() + ms;
  return new Promise((resolve, reject) => {
    const once = () => http.get(url, (r) => { r.resume(); resolve(); }).on('error', () => {
      if (Date.now() > until) reject(new Error('The website did not start in time.')); else setTimeout(once, 400);
    });
    once();
  });
}

main().catch((e) => {
  console.error(e);
  say({ error: e instanceof Error ? e.message : String(e) });
  setTimeout(() => process.exit(1), 300); // let the message reach the app first
});
