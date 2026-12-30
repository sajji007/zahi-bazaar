// Cloud → owner's PC: alerts, full backup with the Windows app's own backup code (apps/desktop/backup.js),
// restore into a fresh database, and photos kept in the database until Cloudflare R2 is switched on.
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DB_DIR } from '../src/db/migrate';
import { DEMO_PHONES, seedDemo } from '../src/db/seed-demo';
import { folderSource, restoreBackup, restoreFiles } from '../src/db/restore-backup';
import { memoryBucket } from '../src/lib/fs-bucket';
import { setup, type Harness, type TestUser } from './helpers';

const require = createRequire(import.meta.url);
const { runBackup, listBackups } = require('../../desktop/backup.js');
const BASE = process.env.TEST_PG_URL ?? 'postgres://zahi@127.0.0.1:54329';
const PW = 'Backup-Test-2026';

let cloud: Harness; let pc: Harness; let admin: TestUser; let root: string; let result: any;
const counts = async (h: Harness, tables: string[]) => {
  const out: Record<string, number> = {};
  for (const t of tables) out[t] = (await h.sql.unsafe(`SELECT count(*)::int AS n FROM public."${t}"`))[0].n as number;
  return out;
};

beforeAll(async () => {
  cloud = await setup('bkcloud');
  pc = await setup('bkpc');
  await seedDemo({ url: `${BASE}/zb_t_bkcloud_${process.pid}`, password: PW, appEnv: 'development', hashIterations: '10000',
    media: { public: cloud.env.MEDIA_PUBLIC!, private: cloud.env.MEDIA_PRIVATE! }, imagesDir: join(DB_DIR, 'seed', 'demo-images'), log: () => {} });
  admin = await cloud.user({ name: 'Owner', roles: [{ role: 'super_admin' }] });
  root = mkdtempSync(join(tmpdir(), 'zb-backup-'));
}, 120_000);
afterAll(async () => { await cloud?.close(); await pc?.close(); if (root) rmSync(root, { recursive: true, force: true }); });

describe('Windows control room alerts', () => {
  it('counts waiting approvals and new orders', async () => {
    const r = await cloud.call('GET', '/v1/admin/alerts?since=2000-01-01T00:00:00Z', { token: admin.token });
    expect(r.status).toBe(200);
    expect(r.json.new_orders).toBeGreaterThanOrEqual(3);
    expect(typeof r.json.products_waiting).toBe('number');
  });
  it('is not for customers', async () => {
    const c = await cloud.user({ name: 'Customer' });
    expect((await cloud.call('GET', '/v1/admin/alerts', { token: c.token })).status).toBe(403);
    expect((await cloud.call('GET', '/v1/admin/backup/manifest', { token: c.token })).status).toBe(403);
  });
});

describe('daily backup to the PC and restore', () => {
  it('copies every table and every picture', async () => {
    result = await runBackup({ api: 'http://cloud.local', token: admin.token, root,
      fetchImpl: (url: string, init: RequestInit) => cloud.app.request(url, init) });
    expect(result.ok).toBe(true);
    expect(result.files).toBeGreaterThanOrEqual(20);
    expect(result.newFiles).toBe(result.files);
    expect(listBackups(root)).toHaveLength(1);
    expect(readdirSync(join(root, 'media', 'public')).length).toBeGreaterThan(0);
    const [rec] = await cloud.sql`SELECT status, integrity_verified FROM backup_records WHERE kind = 'offline_export' ORDER BY started_at DESC LIMIT 1`;
    expect(rec).toMatchObject({ status: 'succeeded', integrity_verified: true });
    const again = await runBackup({ api: 'http://cloud.local', token: admin.token, root, now: new Date(Date.now() + 86_400_000),
      fetchImpl: (url: string, init: RequestInit) => cloud.app.request(url, init) });
    expect(again.newFiles).toBe(0); // pictures are copied only once
    expect(listBackups(root)).toHaveLength(2);
  }, 120_000);

  it('a dropped connection is tried again; a refusal is not', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zb-retry-')); let calls = 0; const waits: number[] = [];
    const wait = async (ms: number) => { waits.push(ms); };
    const shaky = (url: string, init: RequestInit) => { if (++calls % 3 === 0) throw new TypeError('fetch failed'); return cloud.app.request(url, init); };
    expect((await runBackup({ api: 'http://cloud.local', token: admin.token, root: dir, fetchImpl: shaky, wait })).ok).toBe(true);
    expect(waits.length).toBeGreaterThan(5);
    calls = 0; await expect(runBackup({ api: 'http://cloud.local', token: 'wrong', root: dir, wait, fetchImpl: (u: string, i: RequestInit) => { calls++; return cloud.app.request(u, i); } })).rejects.toThrow();
    expect(calls).toBe(1); rmSync(dir, { recursive: true, force: true });
  }, 120_000);

  it('restores into a fresh database with the same rows, and people can sign in', async () => {
    const src = folderSource(result.dir);
    const tables = src.manifest.tables.map((t) => t.name);
    const inBackup = Object.fromEntries(src.manifest.tables.map((t) => [t.name, t.rows]));
    const r = await restoreBackup(pc.sql, src, () => {}, { resetMfa: true });
    expect(Object.keys(r.counts)).toHaveLength(r.tables);
    const restored = await counts(pc, tables);
    expect(restored).toEqual(inBackup);
    // business data matches the cloud exactly (only the cloud's own log keeps growing)
    const core = ['users', 'sellers', 'products', 'product_variants', 'orders', 'order_items', 'media_assets', 'platform_settings'];
    const cloudNow = await counts(cloud, core);
    for (const t of core) expect(restored[t]).toBe(cloudNow[t]);
    expect(restored.products).toBeGreaterThanOrEqual(20);
    const files = restoreFiles(result.dir, src.manifest, join(root, 'restore-public'), join(root, 'restore-private'));
    expect(files.missing).toBe(0);
    expect(files.copied).toBe(result.files);
    const login = await pc.call('POST', '/v1/auth/login', { body: { identifier: DEMO_PHONES.customers[0], password: PW } });
    expect(login.status).toBe(200);
    const search = await pc.call('GET', '/v1/search?q=rice', { headers: { 'x-city': 'khairpur-tamewali' } });
    expect(search.json.items.length).toBeGreaterThan(0);
    // counters continue after the restored rows (no duplicate ids)
    const [a] = await pc.sql`SELECT max(id) AS m FROM audit_logs`;
    await pc.sql`INSERT INTO audit_logs (action, entity_type) VALUES ('test', 'test')`;
    const [b] = await pc.sql`SELECT max(id) AS m FROM audit_logs`;
    expect(BigInt(b.m)).toBeGreaterThan(BigInt(a.m));
    // the Super Admin sets up the authenticator again on this computer
    const [u] = await pc.sql`SELECT mfa_enabled FROM users WHERE id = ${admin.id}`;
    expect(u.mfa_enabled).toBe(false);
  }, 120_000);
});

describe('photos without Cloudflare R2 (kept in the database), then moved to R2', () => {
  it('stores, serves, limits size and moves to R2 with the same link', async () => {
    const env = cloud.env;
    env.MEDIA_PUBLIC = undefined; env.MEDIA_PRIVATE = undefined; env.MEDIA_FALLBACK = 'database';
    const owner = await cloud.call('POST', '/v1/auth/login', { body: { identifier: DEMO_PHONES.owners[0], password: PW } });
    const [s] = await cloud.sql`SELECT seller_id FROM user_roles ur JOIN users u ON u.id = ur.user_id WHERE u.phone = ${DEMO_PHONES.owners[0]} AND seller_id IS NOT NULL LIMIT 1`;
    const jpg = new Uint8Array(5000); jpg.set([0xff, 0xd8, 0xff, 0xe0]); jpg[4999] = 7;
    const up = await cloud.app.request(`/v1/media/upload?purpose=product&sellerId=${s.seller_id}`, { method: 'POST', body: jpg,
      headers: { authorization: `Bearer ${owner.json.accessToken}`, 'content-type': 'application/octet-stream' } });
    expect(up.status).toBe(201);
    const key = (await up.json()).key as string;
    const get = await cloud.app.request(`/media/${key}`);
    expect(get.status).toBe(200);
    expect(new Uint8Array(await get.arrayBuffer())).toEqual(jpg);
    const big = new Uint8Array(3 << 20); big.set([0xff, 0xd8, 0xff, 0xe0]);
    const tooBig = await cloud.app.request(`/v1/media/upload?purpose=product&sellerId=${s.seller_id}`, { method: 'POST', body: big,
      headers: { authorization: `Bearer ${owner.json.accessToken}`, 'content-type': 'application/octet-stream' } });
    expect(tooBig.status).toBe(413);
    const st = await cloud.call('GET', '/v1/admin/storage', { token: admin.token });
    expect(st.json).toMatchObject({ mode: 'database', inDatabase: { files: 1, bytes: 5000 } });
    expect((await cloud.call('POST', '/v1/admin/storage/move-to-r2', { token: admin.token })).status).toBe(503);
    // the owner switches on R2
    env.MEDIA_PUBLIC = memoryBucket(); env.MEDIA_PRIVATE = memoryBucket();
    const mv = await cloud.call('POST', '/v1/admin/storage/move-to-r2', { token: admin.token });
    expect(mv.json).toEqual({ moved: 1, left: 0 });
    const after = await cloud.app.request(`/media/${key}`);
    expect(new Uint8Array(await after.arrayBuffer())).toEqual(jpg);
  });
});
