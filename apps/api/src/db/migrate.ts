// Versioned SQL migration runner (Node only — Workers never run migrations).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import type { Sql } from '../env';

// ZB_DB_DIR is set by the Windows demo app, whose bundled code no longer sits next to the db/ folder.
export const DB_DIR = process.env.ZB_DB_DIR ?? join(new URL('.', import.meta.url).pathname, '../../../../db');

async function applyDir(sql: Sql, dir: string, table: string): Promise<string[]> {
  await sql.unsafe(`CREATE TABLE IF NOT EXISTS ${table} (
    version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
  await sql.unsafe(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);   // closed to Supabase's public REST roles like every other table
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const applied: string[] = [];
  for (const f of files) {
    const body = readFileSync(join(dir, f), 'utf8');
    const checksum = createHash('sha256').update(body).digest('hex');
    const [row] = await sql.unsafe(`SELECT checksum FROM ${table} WHERE version = $1`, [f]);
    if (row) {
      if (row.checksum !== checksum) throw new Error(`${f} was changed after it was applied; add a new migration instead`);
      continue;
    }
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx.unsafe(`INSERT INTO ${table} (version, checksum) VALUES ($1, $2)`, [f, checksum]);
    });
    applied.push(f);
  }
  return applied;
}

export async function migrate(sql: Sql, opts: { seed?: boolean } = {}): Promise<string[]> {
  const out = await applyDir(sql, join(DB_DIR, 'migrations'), 'zb_schema_migrations');
  if (opts.seed !== false) out.push(...(await applyDir(sql, join(DB_DIR, 'seed'), 'zb_seed_runs')));
  return out;
}
