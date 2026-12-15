// Offline demo for the Windows app. Runs on one computer only, with no internet and no cloud account:
//   - a small PostgreSQL (PGlite) kept in the app's own folder on this computer,
//   - the real Zahi Bazaar API code on 127.0.0.1, with the same demo shops, products, customers and orders as the test site.
// Nothing here is reachable from other computers (127.0.0.1 only) and nothing is sent anywhere.
// Started by the Windows app as a child process; it sends { ready: true, ... } when the API is up.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { createApp } from './app';
import { createSql } from './db/client';
import { migrate } from './db/migrate';
import { seedDemo, DEMO_PHONES } from './db/seed-demo';
import { randomBytes, toB64Url, totpAt } from './lib/crypto';
import { fsBucket } from './lib/fs-bucket';
import type { Env } from './env';

/** The demo password is not a secret: it opens fake demo accounts on this computer only, and the app shows it. */
export const DEMO_PASSWORD = 'Demo@12345';

const dataDir = process.env.ZB_DEMO_DATA_DIR ?? join(process.cwd(), 'zb-demo-data');
const dbPort = Number(process.env.ZB_DEMO_DB_PORT ?? 47812);
const apiPort = Number(process.env.ZB_DEMO_API_PORT ?? 47811);
const webOrigin = process.env.ZB_DEMO_WEB_ORIGIN ?? 'http://127.0.0.1:47810';
const say = (m: Record<string, unknown>) => { if (process.send) process.send(m); else console.log(JSON.stringify(m)); };

async function main() {
  mkdirSync(dataDir, { recursive: true });
  const stateFile = join(dataDir, 'demo.json');
  const state: { jwt?: string; enc?: string; mfa?: string } = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : {};
  // Keys for this computer's demo only, made on first start and kept beside the demo database.
  state.jwt ??= toB64Url(randomBytes(48));
  state.enc ??= toB64Url(randomBytes(32));

  say({ step: 'database' });
  const pg = await PGlite.create({ dataDir: join(dataDir, 'pgdata'), extensions: { pgcrypto, citext } });
  const sock = new PGLiteSocketServer({ db: pg, port: dbPort, host: '127.0.0.1', maxConnections: 8 });
  await sock.start();
  const url = `postgres://postgres@127.0.0.1:${dbPort}/postgres`;
  const sql = createSql(url, { max: 4 });
  await migrate(sql, { seed: true });

  say({ step: 'demo-data' });
  const seeded = await seedDemo({ url, password: DEMO_PASSWORD, appEnv: 'development', hashIterations: '10000', offlineAdmin: true, encryptionKey: state.enc, log: () => {} });
  if (seeded.offlineAdminMfaSecret) state.mfa = seeded.offlineAdminMfaSecret;
  writeFileSync(stateFile, JSON.stringify(state));

  const env: Env = {
    APP_ENV: 'development', JWT_SECRET: state.jwt, DATA_ENCRYPTION_KEY: state.enc, CORS_ORIGINS: webOrigin, OTP_PROVIDER: 'none',
    PASSWORD_HASH_ITERATIONS: '10000',
    MEDIA_PUBLIC: fsBucket(join(dataDir, 'media-public')), MEDIA_PRIVATE: fsBucket(join(dataDir, 'media-private')),
  };
  const api = createApp({ env, sql: () => sql });
  const root = new Hono();
  // Demo only: the current two-step code of the demo Super Admin, so the login screen can fill it in.
  root.get('/demo/info', async (c) => {
    c.header('access-control-allow-origin', webOrigin);
    return c.json({ demo: true, password: DEMO_PASSWORD, superAdmin: DEMO_PHONES.offlineAdmin,
      code: state.mfa ? await totpAt(state.mfa, Date.now()) : null });
  });
  root.route('/', api);
  serve({ fetch: root.fetch, port: apiPort, hostname: '127.0.0.1' });
  say({ ready: true, api: `http://127.0.0.1:${apiPort}` });

  const stop = async () => { try { await sql.end({ timeout: 2 }); await sock.stop(); await pg.close(); } finally { process.exit(0); } };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  process.on('disconnect', stop);
}

main().catch((e) => {
  console.error(e);
  say({ error: e instanceof Error ? e.message : String(e) });
  setTimeout(() => process.exit(1), 300); // let the message reach the app first
});
