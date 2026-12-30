// Application assembly. The same app runs on Cloudflare Workers (worker.ts) and Node (node-server.ts, tests).
import { Hono } from 'hono';
import type { AppVars, Env, Sql } from './env';
import { configurePasswordHashing } from './lib/crypto';
import { authenticate, cors, maintenanceGuard, onError, rateLimit, requestContext, securityHeaders } from './middleware';
import { AppError } from './lib/errors';
import { requireUser } from './services/core';
import { isStaffGrant } from './services/auth';
import { publicRoutes } from './modules/public';
import { authRoutes } from './modules/auth';
import { customerRoutes } from './modules/customer';
import { sellerRoutes } from './modules/seller';
import { mediaPublicRoutes, mediaRoutes } from './modules/media';
import { riderRoutes } from './modules/rider';
import { adminControlRoutes } from './modules/admin-control';
import { adminOpsRoutes } from './modules/admin-ops';
import { backupRoutes } from './modules/backup';
import { officialRoutes } from './modules/official';
import { chatRoutes } from './modules/chat';
import { runJobs } from './services/jobs';
import { deskRoutes } from './modules/desk';
import { ownerRoutes } from './modules/owner';
import { careRoutes } from './modules/care';
import { offerRoutes } from './modules/offers';

/** `after`: keeps work alive after the answer was sent (notifications to phones). */
export function createApp(deps: { env: Env; sql: () => Sql; after?: (work: () => Promise<unknown>) => void }) {
  configurePasswordHashing(deps.env.APP_ENV, deps.env.PASSWORD_HASH_ITERATIONS);
  const app = new Hono<{ Variables: AppVars }>();
  app.use('*', async (c, next) => { c.set('env', deps.env); c.set('db', deps.sql()); await next(); });
  app.use('*', requestContext, securityHeaders, cors);
  if (deps.after) app.use('/v1/*', async (c, next) => {
    await next();
    if (!['GET', 'OPTIONS', 'HEAD'].includes(c.req.method) && c.res.status < 400) deps.after!(() => runJobs(deps.sql(), 5, deps.env, 'notification.deliver'));
  });
  app.get('/health', (c) => c.json({ ok: true, service: 'zahi-bazaar-api' }));
  app.route('/', mediaPublicRoutes);
  app.use('/v1/*', authenticate, maintenanceGuard, rateLimit('api', 300, 60));
  app.route('/v1', publicRoutes);
  app.route('/v1/auth', authRoutes);
  app.route('/v1', customerRoutes);
  app.route('/v1', sellerRoutes);
  app.route('/v1', offerRoutes);
  app.route('/v1', chatRoutes);
  app.route('/v1', mediaRoutes);
  app.route('/v1/rider', riderRoutes);
  // one door for everything under /admin: signed in, and staff; each route then checks its own permission
  app.use('/v1/admin/*', async (c, next) => {
    const p = requireUser(c.get('principal'));
    if (!p.grants.some(isStaffGrant)) throw new AppError('forbidden', 'Staff only');
    await next();
  });
  app.route('/v1/admin/official', officialRoutes);
  app.route('/v1/admin', deskRoutes);
  app.route('/v1/admin', ownerRoutes);
  app.route('/v1/admin', careRoutes);
  app.route('/v1/admin', adminControlRoutes);
  app.route('/v1/admin', adminOpsRoutes);
  app.route('/v1/admin', backupRoutes);
  app.notFound((c) => c.json({ error: { code: 'not_found', message: 'Not found' } }, 404));
  app.onError(onError);
  return app;
}
