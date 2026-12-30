// Cloud → owner's PC: alerts for the Windows control room, full backup export (tables + file list),
// and photo storage status / moving photos from the database fallback to R2.
// Only staff with backups.manage (Super Admin, after the authenticator code) can export.
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppVars, Db } from '../env';
import { fail } from '../lib/errors';
import { audit, notifyStaff, requirePerm } from '../services/core';
import { getSetting } from '../services/settings';
import { storageFor } from './media';
import { body } from './util';

export const backupRoutes = new Hono<{ Variables: AppVars }>();

/** Not copied: login sessions and one-time codes (people sign in again after a restore), request de-duplication keys,
 *  the migration bookkeeping (the restore target has its own) and the photo bytes (copied as files instead). */
export const BACKUP_SKIP = new Set(['sessions', 'otp_challenges', 'idempotency_keys', 'zb_schema_migrations', 'zb_seed_runs', 'media_blobs', 'rate_limits', 'app_keys', 'outside_services', 'login_handoffs', 'push_subscriptions']);
const PAGE_MAX = 500; // small pages keep each request inside the free Workers CPU limit

export async function backupTables(db: Db): Promise<string[]> {
  const rows = await db`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`;
  return rows.map((r) => r.tablename as string).filter((t) => !BACKUP_SKIP.has(t));
}

/** Columns used to give every page a stable order: the primary key, or all columns when there is none. */
async function orderColumns(db: Db, table: string): Promise<string[]> {
  const pk = await db`SELECT a.attname FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
                      WHERE i.indrelid = ${'public.' + table}::regclass AND i.indisprimary ORDER BY array_position(i.indkey, a.attnum)`;
  if (pk.length) return pk.map((r) => r.attname as string);
  const cols = await db`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ${table}
                          AND data_type NOT IN ('json', 'jsonb', 'bytea', 'tsvector') ORDER BY ordinal_position`;
  return cols.map((r) => r.column_name as string);
}

const quoteIdent = (s: string) => `"${s.replace(/"/g, '""')}"`;

async function schemaVersion(db: Db): Promise<string | null> {
  const [m] = await db`SELECT max(version) AS v FROM zb_schema_migrations`;
  return (m?.v as string | null) ?? null;
}

// ---------------------------------------------------------------- alerts for the Windows control room
backupRoutes.get('/alerts', async (c) => {
  requirePerm(c.get('principal'), 'reports.view');
  const db = c.get('db');
  const since = c.req.query('since');
  const sinceAt = since && !Number.isNaN(Date.parse(since)) ? new Date(since) : new Date(Date.now() - 86_400_000);
  const [a] = await db`SELECT
      (SELECT count(*) FROM sellers WHERE status = 'pending_verification')::int AS sellers_waiting,
      (SELECT count(*) FROM products WHERE status = 'pending_review' AND deleted_at IS NULL)::int AS products_waiting,
      (SELECT count(*) FROM orders WHERE placed_at > ${sinceAt})::int AS new_orders,
      (SELECT max(placed_at) FROM orders) AS last_order_at,
      (SELECT count(*) FROM support_tickets WHERE status IN ('open','assigned'))::int AS tickets_open`;
  return c.json({ ...a, since: sinceAt.toISOString(), now: new Date().toISOString() });
});

// ---------------------------------------------------------------- backup export
backupRoutes.get('/backup/manifest', async (c) => {
  const p = requirePerm(c.get('principal'), 'backups.manage');
  const db = c.get('db');
  const tables = [];
  for (const t of await backupTables(db)) {
    const [n] = await db.unsafe(`SELECT count(*)::int AS n FROM public.${quoteIdent(t)}`);
    tables.push({ name: t, rows: n.n as number });
  }
  const files = await db`SELECT bucket, count(*)::int AS files, coalesce(sum(byte_size), 0)::bigint AS bytes FROM media_assets
                          WHERE status = 'ready' GROUP BY bucket ORDER BY bucket`;
  const [rec] = await db`INSERT INTO backup_records (kind, status, location, requested_by, details)
                         VALUES ('offline_export', 'running', 'owner computer', ${p.userId}, ${db.json({ tables: tables.length })})
                         RETURNING id`;
  await audit(db, p, 'backup.export_started', 'backup', rec.id as string, {});
  return c.json({ backupId: rec.id, createdAt: new Date().toISOString(), schemaVersion: await schemaVersion(db), app: 'zahi-bazaar',
    format: 1, pageSize: PAGE_MAX, retries: Number(await getSetting(db, 'backup.retries', {}, 4)), tables, files });
});

backupRoutes.get('/backup/table/:name', async (c) => {
  requirePerm(c.get('principal'), 'backups.manage');
  const db = c.get('db');
  const name = c.req.param('name');
  if (!(await backupTables(db)).includes(name)) fail('not_found', 'Unknown table');
  const offset = Math.max(0, Number(c.req.query('offset') ?? 0) | 0);
  const limit = Math.min(PAGE_MAX, Math.max(1, Number(c.req.query('limit') ?? PAGE_MAX) | 0));
  const order = (await orderColumns(db, name)).map(quoteIdent).join(', ') || '1';
  // to_jsonb keeps every value exactly (numbers, dates, json, bytea as \x hex) and is read back by jsonb_populate_recordset.
  const rows = await db.unsafe(`SELECT to_jsonb(t) AS r FROM public.${quoteIdent(name)} t ORDER BY ${order} OFFSET ${offset} LIMIT ${limit}`);
  return c.json({ table: name, offset, rows: rows.map((x) => x.r) });
});

backupRoutes.get('/backup/files', async (c) => {
  requirePerm(c.get('principal'), 'backups.manage');
  const after = c.req.query('after') ?? '';
  const rows = await c.get('db')`SELECT bucket, storage_key AS key, byte_size AS bytes, sha256 FROM media_assets
                                  WHERE status = 'ready' AND storage_key > ${after} ORDER BY storage_key LIMIT 1000`;
  return c.json({ files: rows, next: rows.length === 1000 ? rows[rows.length - 1].key : null });
});

/** Any stored file (public or private) for the backup copy. */
backupRoutes.get('/backup/file', async (c) => {
  requirePerm(c.get('principal'), 'backups.manage');
  const key = c.req.query('key') ?? '';
  const [m] = await c.get('db')`SELECT bucket, mime_type FROM media_assets WHERE storage_key = ${key} AND status = 'ready'`;
  if (!m) fail('not_found', 'File not found');
  const b = storageFor(c, m.bucket as 'public' | 'private');
  const obj = b ? await b.get(key) : null;
  if (!obj) fail('not_found', 'File not found in storage');
  return new Response(await obj!.arrayBuffer(), { headers: { 'content-type': m.mime_type as string, 'cache-control': 'private, no-store' } });
});

backupRoutes.post('/backup/:id/finish', async (c) => {
  const p = requirePerm(c.get('principal'), 'backups.manage');
  const b = await body(c, z.object({ ok: z.boolean(), rows: z.number().int().min(0).optional(), files: z.number().int().min(0).optional(),
    bytes: z.number().int().min(0).optional(), error: z.string().max(500).optional() }));
  const db = c.get('db');
  const [r] = await db`UPDATE backup_records SET status = ${b.ok ? 'succeeded' : 'failed'}, finished_at = now(), byte_size = ${b.bytes ?? null},
                         integrity_verified = ${b.ok}, error = ${b.error ?? null},
                         details = details || ${db.json({ rows: b.rows ?? null, files: b.files ?? null })}
                       WHERE id = ${c.req.param('id')} AND kind = 'offline_export' AND requested_by = ${p.userId} AND status = 'running' RETURNING id`;
  if (!r) fail('not_found', 'Backup not found');
  // the app tries again every hour: one message for a bad evening is enough
  if (!b.ok && !(await db`SELECT 1 FROM backup_records WHERE kind = 'offline_export' AND status = 'failed' AND id <> ${r.id as string} AND started_at > now() - interval '12 hours'
        AND started_at > coalesce((SELECT max(started_at) FROM backup_records WHERE kind = 'offline_export' AND status = 'succeeded'), '-infinity') LIMIT 1`).length)
    await notifyStaff(db, 'alert_backup', 'backups.view', 'Backup mukammal nahi hua', `Wajah: ${b.error ?? 'maloom nahi'}. Computer app khud dobara koshish karegi.`, '/admin/backups');
  await audit(db, p, b.ok ? 'backup.export_finished' : 'backup.export_failed', 'backup', r.id as string, { after: b });
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- photo storage
backupRoutes.get('/storage', async (c) => {
  requirePerm(c.get('principal'), 'backups.view');
  const env = c.get('env');
  const [u] = await c.get('db')`SELECT count(*)::int AS files, coalesce(sum(byte_size), 0)::bigint AS bytes FROM media_blobs`;
  const mode = env.MEDIA_PUBLIC ? 'r2' : env.MEDIA_FALLBACK === 'database' ? 'database' : 'none';
  return c.json({ mode, inDatabase: { files: u.files, bytes: Number(u.bytes) },
    capBytes: mode === 'database' ? Math.max(1, Number(env.MEDIA_DB_MAX_MB ?? '300')) * 1048576 : null });
});

/** After R2 is switched on: copies photos kept in the database to R2 (same keys, so no link changes), a batch per call. */
backupRoutes.post('/storage/move-to-r2', async (c) => {
  const p = requirePerm(c.get('principal'), 'backups.manage');
  const env = c.get('env');
  if (!env.MEDIA_PUBLIC || !env.MEDIA_PRIVATE) fail('storage_unavailable', 'Cloudflare R2 is not switched on yet.');
  const db = c.get('db');
  const rows = await db`SELECT bucket, storage_key, content_type, data FROM media_blobs ORDER BY created_at LIMIT 20`;
  for (const r of rows) {
    const target = r.bucket === 'public' ? env.MEDIA_PUBLIC! : env.MEDIA_PRIVATE!;
    await target.put(r.storage_key as string, r.data as Uint8Array, { httpMetadata: { contentType: r.content_type as string } });
    const back = await target.get(r.storage_key as string);
    if (!back || (await back.arrayBuffer()).byteLength !== (r.data as Uint8Array).byteLength) fail('internal', 'Copy to R2 could not be checked');
    await db`DELETE FROM media_blobs WHERE bucket = ${r.bucket as string} AND storage_key = ${r.storage_key as string}`;
  }
  const [left] = await db`SELECT count(*)::int AS n FROM media_blobs`;
  if (rows.length) await audit(db, p, 'storage.moved_to_r2', 'media', null, { after: { moved: rows.length, left: left.n } });
  return c.json({ moved: rows.length, left: left.n });
});

