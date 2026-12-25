// Cloudflare Workers entry. Database through Hyperdrive; one small pool per request.
import { createApp } from './app';
import { assertEnv, type Env, type Sql } from './env';
import { connectionStringFor, createSql } from './db/client';
import { readAgainWhenBusy } from './middleware';
import { housekeeping, runJobs } from './services/jobs';

interface Ctx { waitUntil(p: Promise<unknown>): void }

export default {
  async fetch(req: Request, env: Env, ctx: Ctx) {
    assertEnv(env);
    const t0 = Date.now();
    const res = await readAgainWhenBusy(req.method, async () => {
      let sql: Sql | null = null;   // a fresh line to the database for every try
      const late: Promise<unknown>[] = [];
      const app = createApp({ env, sql: () => (sql ??= createSql(connectionStringFor(env), { max: 5 })), after: (work) => { late.push(work().catch((e) => console.error(JSON.stringify({ level: 'error', msg: 'after', err: String(e).slice(0, 200) })))); } });
      const r = await app.fetch(req, env as never, ctx as never);
      if (sql) ctx.waitUntil(Promise.all(late).then(() => (sql as Sql).end({ timeout: 5 })));
      return r;
    });
    // how long the server itself took (visible in the browser's network panel and in the Speed check)
    try { res.headers.set('Server-Timing', `app;dur=${Date.now() - t0}`); } catch { /* read-only headers (cached photo) */ }
    return res;
  },
  async scheduled(_event: unknown, env: Env, ctx: Ctx) {
    assertEnv(env);
    const sql = createSql(connectionStringFor(env), { max: 2 });
    ctx.waitUntil(runJobs(sql, 50, env).then(() => housekeeping(sql, new Date().getUTCMinutes() < 5, env)).finally(() => sql.end({ timeout: 5 })));
  },
};
