// pnpm --filter ./apps/api restore-backup "D:\Zahi Bazaar Backup\2026-12-15_0900"   (DATABASE_URL = the database to fill)
// Replaces ALL data in that database with the backup. Add --reset-mfa when the database's server does not have the
// cloud's encryption key (staff then set up their authenticator again). With MEDIA_DIR set, the files are copied too.
import { join } from 'node:path';
import { createSql } from './client';
import { folderSource, restoreBackup, restoreFiles } from './restore-backup';

const dir = process.argv.slice(2).find((a) => !a.startsWith('--'));
const url = process.env.DATABASE_URL;
if (!dir || !url) { console.error('Usage: DATABASE_URL=... restore-backup <backup folder> [--reset-mfa]'); process.exit(2); }
const sql = createSql(url, { max: 2 });
try {
  const src = folderSource(dir);
  await restoreBackup(sql, src, console.log, { resetMfa: process.argv.includes('--reset-mfa') });
  if (process.env.MEDIA_DIR) {
    const f = restoreFiles(dir, src.manifest, join(process.env.MEDIA_DIR, 'public-bucket'), join(process.env.MEDIA_DIR, 'private-bucket'));
    console.log(`Files copied: ${f.copied}, missing in the backup: ${f.missing}`);
  }
} catch (e) { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; } finally { await sql.end(); }
