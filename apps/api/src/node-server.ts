// Local development server (Node). Production runs on Cloudflare Workers (worker.ts).
import { serve } from '@hono/node-server';
import { createApp } from './app';
import { assertEnv, type Env } from './env';
import { createSql } from './db/client';
import { housekeeping, runJobs } from './services/jobs';
import { fsBucket } from './lib/fs-bucket';

const env: Env = {
  APP_ENV: (process.env.APP_ENV as Env['APP_ENV']) ?? 'development',
  DATABASE_URL: process.env.DATABASE_URL,
  JWT_SECRET: process.env.JWT_SECRET ?? '',
  DATA_ENCRYPTION_KEY: process.env.DATA_ENCRYPTION_KEY ?? '',
  CORS_ORIGINS: process.env.CORS_ORIGINS ?? 'http://localhost:3000',
  OTP_PROVIDER: process.env.OTP_PROVIDER ?? 'none',
  EMAIL_PROVIDER: process.env.EMAIL_PROVIDER, EMAIL_API_KEY: process.env.EMAIL_API_KEY, EMAIL_FROM: process.env.EMAIL_FROM,
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET, GOOGLE_AUTH_URL: process.env.GOOGLE_AUTH_URL, GOOGLE_TOKEN_URL: process.env.GOOGLE_TOKEN_URL, MAIL_TEST_URL: process.env.MAIL_TEST_URL,
  PUBLIC_MEDIA_BASE_URL: process.env.PUBLIC_MEDIA_BASE_URL,
  // local disk storage for development only (MEDIA_DIR); production binds R2 buckets in worker.ts
  MEDIA_PUBLIC: process.env.MEDIA_DIR ? fsBucket(`${process.env.MEDIA_DIR}/public-bucket`) : undefined,
  MEDIA_PRIVATE: process.env.MEDIA_DIR ? fsBucket(`${process.env.MEDIA_DIR}/private-bucket`) : undefined,
};
assertEnv(env);
const sql = createSql(env.DATABASE_URL!);
const app = createApp({ env, sql: () => sql, after: (work) => { work().catch((e) => console.error('after', e)); } });
const port = Number(process.env.PORT ?? 8787);
serve({ fetch: app.fetch, port });
console.log(`Zahi Bazaar API listening on http://localhost:${port}`);
let ticks = 0;
setInterval(() => { runJobs(sql, 20, env).then(() => housekeeping(sql, ticks++ % 120 === 0, env)).catch((e) => console.error('jobs', e)); }, 30_000);
