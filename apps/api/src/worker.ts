// Cloudflare Workers entry. Database through Hyperdrive; one small pool per request.
import { createApp } from './app';
import { assertEnv, type Env, type Sql } from './env';
import { connectionStringFor, createSql } from './db/client';
import { housekeeping, runJobs } from './services/jobs';

interface Ctx { waitUntil(p: Promise<unknown>): void }

export default {
  async fetch(req: Request, env: Env, ctx: Ctx) {
    assertEnv(env);
    let sql: Sql | null = null;
    const app = createApp({ env, sql: () => (sql ??= createSql(connectionStringFor(env), { max: 5 })) });
    const res = await app.fetch(req, env as never, ctx as never);
    if (sql) ctx.waitUntil((sql as Sql).end({ timeout: 5 }));
    return res;
  },
  async scheduled(_event: unknown, env: Env, ctx: Ctx) {
    assertEnv(env);
    const sql = createSql(connectionStringFor(env), { max: 2 });
    ctx.waitUntil(runJobs(sql, 50).then(() => housekeeping(sql)).finally(() => sql.end({ timeout: 5 })));
  },
};
