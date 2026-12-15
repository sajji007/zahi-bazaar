// CLI for the demo data: DATABASE_URL=... DEMO_PASSWORD=... pnpm --filter ./apps/api seed-demo (see seed-demo.ts).
import { seedDemo } from './seed-demo';

seedDemo({ url: process.env.DATABASE_URL, password: process.env.DEMO_PASSWORD ?? '', appEnv: process.env.APP_ENV,
  hashIterations: process.env.PASSWORD_HASH_ITERATIONS, offlineAdmin: process.env.DEMO_OFFLINE_ADMIN === '1' })
  .catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
