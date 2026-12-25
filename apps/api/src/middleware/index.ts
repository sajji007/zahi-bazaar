// HTTP middleware: request id, structured logs with secret redaction, security headers, CORS,
// principal loading from the access token, rate limiting, and a single error handler.
import type { Context, MiddlewareHandler } from 'hono';
import { ZodError } from 'zod';
import type { AppVars, Principal } from '../env';
import { AppError } from '../lib/errors';
import { verifyJwt } from '../lib/jwt';
import { flagStates, loadGrants, securityEvent } from '../services/core';

type C = Context<{ Variables: AppVars }>;

const SECRET_KEYS = /pass(word)?|token|secret|otp|code|cnic|card|cvv|iban|account_?number|authorization|cookie/i;
export function redact(v: unknown, depth = 0): unknown {
  if (depth > 5 || v == null) return v;
  if (Array.isArray(v)) return v.map((x) => redact(x, depth + 1));
  if (typeof v === 'object') {
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) =>
      [k, SECRET_KEYS.test(k) ? '[redacted]' : redact(x, depth + 1)]));
  }
  if (typeof v === 'string') return v.replace(/\b\d{5}-\d{7}-\d\b/g, '[cnic]').replace(/\b(?:\+92|0)3\d{9}\b/g, (m) => m.slice(0, 4) + '*******');
  return v;
}

export function log(level: 'info' | 'warn' | 'error', msg: string, extra: Record<string, unknown> = {}) {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, msg, ...(redact(extra) as object) });
  (level === 'error' ? console.error : level === 'warn' ? console.warn : console.log)(line);
}

export const requestContext: MiddlewareHandler<{ Variables: AppVars }> = async (c, next) => {
  const rid = c.req.header('x-request-id')?.slice(0, 64) || crypto.randomUUID();
  c.set('requestId', rid);
  c.set('principal', null);
  const t0 = Date.now();
  await next();
  c.header('x-request-id', rid);
  if (c.get('env').APP_ENV !== 'test')
    log('info', 'request', { rid, method: c.req.method, path: c.req.path, status: c.res.status, ms: Date.now() - t0 });
};

export const securityHeaders: MiddlewareHandler = async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Strict-Transport-Security', 'max-age=31536000');
  c.header('Cache-Control', c.res.headers.get('Cache-Control') ?? 'no-store');
};

export const cors: MiddlewareHandler<{ Variables: AppVars }> = async (c, next) => {
  const origin = c.req.header('origin');
  const allowed = (c.get('env').CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const ok = origin && allowed.includes(origin);
  if (c.req.method === 'OPTIONS') {
    if (!ok) return c.body(null, 204);
    return c.body(null, 204, {
      'Access-Control-Allow-Origin': origin!, 'Vary': 'Origin', 'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE',
      'Access-Control-Allow-Headers': 'authorization,content-type,idempotency-key,x-request-id,x-city,x-city-id,x-client-platform',
      'Access-Control-Max-Age': '600',
    });
  }
  await next();
  if (ok) { c.header('Access-Control-Allow-Origin', origin!); c.header('Vary', 'Origin'); c.header('Access-Control-Allow-Credentials', 'true'); }
};

/** Loads the principal when a valid bearer token is present. Never fails the request by itself. */
export const authenticate: MiddlewareHandler<{ Variables: AppVars }> = async (c, next) => {
  const h = c.req.header('authorization');
  if (h?.startsWith('Bearer ')) {
    const claims = await verifyJwt(h.slice(7), c.get('env').JWT_SECRET);
    if (claims) {
      const db = c.get('db');
      // both questions go to the database at the same time (one wait instead of two)
      const [[row], grants] = await Promise.all([db`SELECT s.mfa_verified, s.reauth_at, s.revoked_at, s.expires_at, u.full_name, u.status,
                                 (SELECT value FROM platform_settings WHERE key = 'security.reauth_minutes') AS reauth_minutes
                               FROM sessions s JOIN users u ON u.id = s.user_id
                              WHERE s.id = ${claims.sid} AND s.user_id = ${claims.sub}`, loadGrants(db, claims.sub)]);
      if (row && !row.revoked_at && new Date(row.expires_at as string) > new Date() && row.status === 'active') {
        const p: Principal = {
          userId: claims.sub, sessionId: claims.sid, mfaVerified: Boolean(row.mfa_verified),
          reauthAt: row.reauth_at ? new Date(row.reauth_at as string) : null, fullName: row.full_name as string,
          reauthMinutes: Number(row.reauth_minutes ?? 10) || 10,
          grants,
        };
        c.set('principal', p);
      }
    }
  }
  await next();
};

// Fixed-window limiter. Memory is per server instance (cheap, for the general limit); the sensitive actions (login, codes,
// checkout, tracking) are counted in the database, so opening many connections does not give extra tries.
const buckets = new Map<string, { n: number; reset: number }>();
const PLATFORMS = new Set(['web', 'android', 'seller_portal', 'admin', 'city_manager', 'rider']);
/** Client platform from the x-client-platform header (only known values; anything else counts as web). */
export const platformOf = (c: C) => { const p = c.req.header('x-client-platform') ?? 'web'; return PLATFORMS.has(p) ? p : 'web'; };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const cityHeader = (c: C) => { const v = c.req.header('x-city-id'); return v && UUID_RE.test(v) ? v : null; };

/** Backend enforcement of a feature switch for a whole route group (city from ?city or x-city-id header). */
export function flagGate(key: string): MiddlewareHandler<{ Variables: AppVars }> {
  return async (c, next) => {
    const states = await flagStates(c.get('db'), { cityId: cityHeader(c), platform: platformOf(c) });
    if (!states[key]) throw new AppError('feature_disabled', `The "${key}" feature is currently disabled`);
    await next();
  };
}

/** Maintenance mode pauses storefront ordering and sign-ups; reading, logins and all staff portals keep working. */
const MAINTENANCE_BLOCKED = [/^\/v1\/checkout\//, /^\/v1\/cart/, /^\/v1\/auth\/register/, /^\/v1\/seller\/register/];
export const maintenanceGuard: MiddlewareHandler<{ Variables: AppVars }> = async (c, next) => {
  if (c.req.method !== 'GET' && MAINTENANCE_BLOCKED.some((r) => r.test(c.req.path))) {
    const states = await flagStates(c.get('db'), { platform: platformOf(c) });
    if (states.maintenance_mode) throw new AppError('maintenance', 'Zahi Bazaar is under maintenance. Ordering will be back shortly.');
  }
  await next();
};

export function rateLimit(name: string, max: number, windowSec: number): MiddlewareHandler<{ Variables: AppVars }> {
  return async (c, next) => {
    if (c.get('env').APP_ENV === 'test' && c.req.header('x-test-ratelimit') !== 'on') return next();
    const ip = c.req.header('cf-connecting-ip') ?? c.req.header('x-forwarded-for')?.split(',')[0] ?? 'local';
    const key = `${name}:${c.get('principal')?.userId ?? ip}`;
    if (name !== 'api') {
      const [r] = await c.get('db')`INSERT INTO rate_limits (key, hits, reset_at) VALUES (${key}, 1, now() + make_interval(secs => ${windowSec}))
        ON CONFLICT (key) DO UPDATE SET hits = CASE WHEN rate_limits.reset_at < now() THEN 1 ELSE rate_limits.hits + 1 END,
          reset_at = CASE WHEN rate_limits.reset_at < now() THEN now() + make_interval(secs => ${windowSec}) ELSE rate_limits.reset_at END
        RETURNING hits, extract(epoch FROM reset_at - now())::int AS wait`;
      if ((r.hits as number) > max) {
        c.header('Retry-After', String(Math.max(1, r.wait as number)));
        if (r.hits === max + 1) await securityEvent(c.get('db'), c.get('principal')?.userId ?? null, 'rate_limited', { name, path: c.req.path }).catch(() => {});
        throw new AppError('rate_limited', 'Too many tries. Please wait a few minutes.');
      }
      return next();
    }
    const now = Date.now();
    const b = buckets.get(key);
    if (!b || b.reset < now) buckets.set(key, { n: 1, reset: now + windowSec * 1000 });
    else if (++b.n > (c.get('principal') ? max : max * 4)) {   // many visitors can share one address of a mobile company
      c.header('Retry-After', String(Math.ceil((b.reset - now) / 1000)));
      if (b.n === (c.get('principal') ? max : max * 4) + 1) await securityEvent(c.get('db'), c.get('principal')?.userId ?? null, 'rate_limited', { name, path: c.req.path }).catch(() => {});
      throw new AppError('rate_limited', 'Too many requests. Please slow down.');
    }
    if (buckets.size > 50_000) for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
    await next();
  };
}

/** Plain message naming what is wrong (first two problems), e.g. "Sale price cannot be above the price",
 *  "Title: must be at least 3 characters". Falls back to the general sentence. */
export function zodMessage(err: ZodError): string {
  const label = (path: (string | number)[]) => {
    const key = [...path].reverse().find((x) => typeof x === 'string') as string | undefined;
    if (!key) return '';
    const known: Record<string, string> = { titleEn: 'Title (English)', titleUr: 'Title (Urdu)', categoryId: 'Category', price: 'Price',
      salePrice: 'Discount price', stock: 'Stock', sku: 'SKU', contactPhone: 'Mobile number', phone: 'Mobile number', shopAddress: 'Shop address',
      businessName: 'Shop name', ownerName: 'Owner name', storeName: 'Store name', fullName: 'Name', password: 'Password', cityId: 'City', areaId: 'Area', line1: 'House / street', landmark: 'Landmark', recipientName: 'Name' };
    if (known[key]) return known[key];
    const words = key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase();
    return words.charAt(0).toUpperCase() + words.slice(1);
  };
  const plain = (m: string) => m.replace(/^Too small: expected string to have >=1 characters$/, 'is required')
    .replace(/^Too small: expected string to have >=(\d+) characters$/, 'must be at least $1 characters')
    .replace(/^Too big: expected string to have <=(\d+) characters$/, 'must be at most $1 characters')
    .replace(/^Invalid input: expected \w+, received undefined$/, 'is required').replace(/^Invalid input: expected (?:number|int), received \w+$/, 'must be a number')
    .replace(/^Too small: expected (?:number|int) to be >0$/, 'must be more than 0').replace(/^Too small: expected (?:number|int) to be >=(\S+)$/, 'must be $1 or more')
    .replace(/^Too big: expected (?:number|int) to be <=(\S+)$/, 'must be $1 or less').replace(/^Too small: expected array to have >=\d+ items?$/, 'must have at least one entry')
    .replace(/^Invalid (?:UUID|option: .*)$/, 'is not chosen');
  const parts = err.issues.slice(0, 2).map((i) => (i.code === 'custom' ? i.message : `${label(i.path as (string | number)[]) || 'A field'} ${plain(i.message)}`.trim()));
  return parts.length ? parts.join('. ') : 'Some fields are missing or invalid';
}

/** The database had no free connection, or the line to it was cut: nothing is wrong with the request itself. */
export const dbBusy = (e: unknown) => {
  const x = e as { code?: string; message?: string };
  return ['CONNECTION_CLOSED', 'CONNECTION_ENDED', 'CONNECTION_DESTROYED', 'CONNECT_TIMEOUT', '53300', '57P01'].includes(x?.code ?? '') || /EMAXCONN|max clients reached/i.test(x?.message ?? '');
};
/** Reading something again is always safe, so a busy database is asked up to two more times. Orders and other changes are never repeated here. */
export async function readAgainWhenBusy(method: string, run: () => Promise<Response>, wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))): Promise<Response> {
  let res = await run();
  for (const ms of method === 'GET' ? [150, 500] : []) {
    if (res.headers.get('x-db-busy') !== '1') break;
    await wait(ms); res = await run();
  }
  return res;
}

export function onError(err: Error, c: C) {
  if (err instanceof AppError) return c.json({ error: { code: err.code, message: err.message, details: err.details } }, err.status as 400);
  if (err instanceof ZodError)
    return c.json({ error: { code: 'validation_failed', message: zodMessage(err), details: err.flatten() } }, 422);
  const pg = err as { code?: string; constraint_name?: string };
  if (pg.code === '23505') return c.json({ error: { code: 'conflict', message: 'This record already exists', details: { constraint: pg.constraint_name } } }, 409);
  if (pg.code === '23514' || pg.code === '23503' || pg.code === '22P02')
    return c.json({ error: { code: 'validation_failed', message: 'The request contains invalid values' } }, 422);
  if (pg.code === 'P0001') return c.json({ error: { code: 'conflict', message: err.message } }, 409);
  if (dbBusy(err)) {
    log('warn', 'db_busy', { rid: c.get('requestId'), path: c.req.path, err: err.message.slice(0, 120) });
    return c.json({ error: { code: 'busy', message: 'The server is busy. Please try again in a moment.' } }, 503, { 'Retry-After': '1', 'x-db-busy': '1' });
  }
  log('error', 'unhandled', { rid: c.get('requestId'), path: c.req.path, err: err.message, stack: err.stack?.split('\n').slice(0, 4) });
  return c.json({ error: { code: 'internal', message: 'Something went wrong. Please try again.', requestId: c.get('requestId') } }, 500);
}
