// CLI for the demo data: DATABASE_URL=... DEMO_PASSWORD=... pnpm --filter ./apps/api seed-demo (see seed-demo.ts).
// Pictures: with MEDIA_DIR set (local disk storage, development only) they go to that folder; with
// MEDIA_FALLBACK=database (the free cloud set-up without R2) they go into the database's photo table.
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { seedDemo } from './seed-demo';
import { DB_DIR } from './migrate';
import { createSql } from './client';
import { fsBucket } from '../lib/fs-bucket';
import { dbBucket } from '../lib/db-bucket';

const dir = process.env.MEDIA_DIR;
const url = process.env.DATABASE_URL;
const photoDb = !dir && process.env.MEDIA_FALLBACK === 'database' && url ? createSql(url, { max: 2 }) : null;
const cap = Number(process.env.MEDIA_DB_MAX_MB ?? '300') * 1048576;
const media = dir ? { public: fsBucket(join(dir, 'public-bucket')), private: fsBucket(join(dir, 'private-bucket')) }
  : photoDb ? { public: dbBucket(photoDb, 'public', cap), private: dbBucket(photoDb, 'private', cap) } : undefined;
seedDemo({ url, password: process.env.DEMO_PASSWORD ?? '', appEnv: process.env.APP_ENV,
  hashIterations: process.env.PASSWORD_HASH_ITERATIONS, offlineAdmin: process.env.DEMO_OFFLINE_ADMIN === '1',
  media, imagesDir: join(DB_DIR, 'seed', 'demo-images') })
  .then((r) => {
    // CI screenshots only: the offline demo admin's authenticator secret, written to a runner-only file
    const f = process.env.DEMO_MFA_FILE;
    if (f && r && 'offlineAdminMfaSecret' in r && r.offlineAdminMfaSecret) writeFileSync(f, r.offlineAdminMfaSecret);
    return photoDb?.end({ timeout: 5 });
  })
  .catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
