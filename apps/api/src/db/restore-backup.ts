// Brings a Zahi Bazaar backup (made by the Windows control room from the cloud) back into a database:
// a fresh PostgreSQL, or the Windows "shop server" database, so the shop can keep running from the owner's PC.
//
// Backup folder layout (format 1):
//   manifest.json            { app: 'zahi-bazaar', format: 1, createdAt, schemaVersion, tables: [{ name, rows }], files: [...] }
//   tables/<table>.jsonl     one row per line, exactly as the API's to_jsonb export gave it
//   ../media/<key>           the photos and documents (shared by all daily folders, keys never change)
import { copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import type { Sql } from '../env';
import { BACKUP_SKIP } from '../modules/backup';

export interface BackupManifest { app: string; format: number; createdAt: string; schemaVersion: string | null; tables: { name: string; rows: number }[];
  files?: { bucket: string; key: string; bytes: number }[]; mediaDir?: string }

export interface BackupSource {
  manifest: BackupManifest;
  /** Rows of one table, in pages. */
  rows(table: string): AsyncIterable<Record<string, unknown>[]>;
}

const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

export function folderSource(dir: string): BackupSource {
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as BackupManifest;
  if (manifest.app !== 'zahi-bazaar' || manifest.format !== 1) throw new Error('This folder is not a Zahi Bazaar backup.');
  return {
    manifest,
    async *rows(table) {
      const file = join(dir, 'tables', `${table}.jsonl`);
      if (!existsSync(file)) return;
      const rl = createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity });
      let page: Record<string, unknown>[] = [];
      for await (const line of rl) {
        if (!line.trim()) continue;
        page.push(JSON.parse(line));
        if (page.length >= 500) { yield page; page = []; }
      }
      if (page.length) yield page;
    },
  };
}

/** Replaces all data in `sql` with the backup. Runs in one transaction: on any error nothing changes. */
export async function restoreBackup(sql: Sql, src: BackupSource, log: (s: string) => void = () => {},
  opts: { resetMfa?: boolean } = {}) {
  const m = src.manifest;
  const [v] = await sql`SELECT max(version) AS v FROM zb_schema_migrations`;
  const target = (v?.v as string | null) ?? '';
  if (m.schemaVersion && m.schemaVersion > target)
    throw new Error(`This backup is from a newer version (${m.schemaVersion}). Update the app first, then restore.`);
  const have = new Set((await sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`).map((r) => r.tablename as string));
  const unknown = m.tables.filter((t) => !have.has(t.name)).map((t) => t.name);
  if (unknown.length) throw new Error(`The backup has tables this version does not know: ${unknown.join(', ')}`);
  const tables = m.tables.map((t) => t.name).filter((t) => !BACKUP_SKIP.has(t));
  const counts: Record<string, number> = {};

  await sql.begin(async (tx) => {
    // Rows go in table by table, so foreign keys and the "append-only" guards are switched off for this transaction only.
    await tx.unsafe(`SET LOCAL session_replication_role = replica`);
    await tx.unsafe(`TRUNCATE ${tables.map((t) => `public.${q(t)}`).join(', ')}, public.sessions, public.otp_challenges, public.idempotency_keys, public.push_subscriptions, public.login_handoffs`);
    for (const t of tables) {
      const colInfo = await tx`SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ${t}
                              AND is_generated = 'NEVER' ORDER BY ordinal_position`;
      const cols = colInfo.map((r) => r.column_name as string);
      const jsonCols = new Map(colInfo.filter((r) => r.data_type === 'jsonb' || r.data_type === 'json').map((r) => [r.column_name as string, r.data_type as string]));
      let n = 0;
      for await (const page of src.rows(t)) {
        const keys = new Set(Object.keys(page[0] ?? {}));
        const use = cols.filter((c) => keys.has(c)); // columns added after the backup keep their defaults
        const list = use.map(q).join(', ');
        // JSON columns are taken as they are, so a stored JSON null stays a JSON null (not an empty SQL value).
        const pick = use.map((c) => jsonCols.has(c) ? `(e.j -> ${lit(c)})::${jsonCols.get(c)}` : `r.${q(c)}`).join(', ');
        await tx.unsafe(`INSERT INTO public.${q(t)} (${list}) OVERRIDING SYSTEM VALUE
                         SELECT ${pick} FROM jsonb_array_elements($1::text::jsonb) AS e(j),
                              LATERAL jsonb_populate_record(NULL::public.${q(t)}, e.j) AS r`, [JSON.stringify(page)]);
        n += page.length;
      }
      counts[t] = n;
      const want = m.tables.find((x) => x.name === t)?.rows ?? 0;
      if (n !== want) throw new Error(`Table ${t}: the backup lists ${want} rows but ${n} were read. The backup folder may be damaged.`);
    }
    // Counters (bigserial) continue after the restored rows.
    const seqs = await tx`SELECT c.table_name, c.column_name, pg_get_serial_sequence('public.' || quote_ident(c.table_name), c.column_name) AS seq
                           FROM information_schema.columns c WHERE c.table_schema = 'public'
                            AND pg_get_serial_sequence('public.' || quote_ident(c.table_name), c.column_name) IS NOT NULL`;
    for (const s of seqs) {
      await tx.unsafe(`SELECT setval('${String(s.seq).replace(/'/g, "''")}', coalesce((SELECT max(${q(s.column_name as string)}) FROM public.${q(s.table_name as string)}), 0) + 1, false)`);
    }
    // On another computer the cloud's encryption key is not available (it never leaves Cloudflare), so authenticator
    // set-ups cannot be read there: staff simply scan a new QR code at their next sign-in. Passwords are unaffected.
    if (opts.resetMfa) await tx`UPDATE users SET mfa_enabled = false, mfa_secret_enc = NULL WHERE mfa_secret_enc IS NOT NULL OR mfa_enabled`;
  });
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  log(`Restored ${total} rows in ${tables.length} tables from the backup of ${m.createdAt}.`);
  return { tables: tables.length, rows: total, counts };
}

/** Copies the backup's photos and documents into the shop server's file folders. Returns how many were copied. */
export function restoreFiles(dir: string, manifest: BackupManifest, publicRoot: string, privateRoot: string): { copied: number; missing: number } {
  const media = resolve(dir, manifest.mediaDir ?? '../media');
  let copied = 0; let missing = 0;
  for (const f of manifest.files ?? []) {
    if (!/^(public|private)\/[a-z0-9_/-]+\.(jpg|png|webp|pdf)$/.test(f.key) || f.key.includes('..')) continue;
    const from = resolve(media, f.key);
    if (!from.startsWith(media + sep) || !existsSync(from)) { missing++; continue; }
    const root = resolve(f.key.startsWith('public/') ? publicRoot : privateRoot);
    const to = resolve(root, f.key);
    if (!to.startsWith(root + sep)) continue;
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
    copied++;
  }
  return { copied, missing };
}
