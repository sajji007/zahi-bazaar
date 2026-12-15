// CLI for the demo data: DATABASE_URL=... DEMO_PASSWORD=... pnpm --filter ./apps/api seed-demo (see seed-demo.ts).
// With MEDIA_DIR set (local disk storage, development only) the demo products also get their illustrated pictures.
import { join } from 'node:path';
import { seedDemo } from './seed-demo';
import { DB_DIR } from './migrate';
import { fsBucket } from '../lib/fs-bucket';

const dir = process.env.MEDIA_DIR;
seedDemo({ url: process.env.DATABASE_URL, password: process.env.DEMO_PASSWORD ?? '', appEnv: process.env.APP_ENV,
  hashIterations: process.env.PASSWORD_HASH_ITERATIONS, offlineAdmin: process.env.DEMO_OFFLINE_ADMIN === '1',
  media: dir ? { public: fsBucket(join(dir, 'public-bucket')), private: fsBucket(join(dir, 'private-bucket')) } : undefined,
  imagesDir: join(DB_DIR, 'seed', 'demo-images') })
  .catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
