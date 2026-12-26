import { Hono } from 'hono';
import { z } from 'zod';
import type { AppVars } from '../env';
import { AppError, fail } from '../lib/errors';
import { sha256Hex, timingSafeEqual } from '../lib/crypto';
import { createSuperAdmin } from '../db/first-admin';
import * as auth from '../services/auth';
import * as google from '../services/google';
import { audit, flagEnabled, notifyStaff, requireUser, securityEvent } from '../services/core';
import { rateLimit } from '../middleware';
import { body, type C } from './util';

export const authRoutes = new Hono<{ Variables: AppVars }>();

const ua = (c: C) => c.req.header('user-agent');

// Before a login the limits count per internet address. Mobile companies put hundreds of customers behind one address, so these are wide;
// guessing is stopped per account: five wrong passwords lock it, a code works for five tries and only three are sent in 15 minutes.
authRoutes.post('/register', rateLimit('register', 60, 3600), async (c) => {
  const b = await body(c, z.object({
    fullName: z.string().trim().min(2).max(80), phone: z.string().max(20).optional(), email: z.string().email().max(120).optional(),
    password: z.string().min(8).max(128), locale: z.enum(['ur', 'en']).optional(), cityId: z.string().uuid().optional(), ref: z.string().max(20).optional(),
  }));
  const db = c.get('db');
  const userId = await db.begin((tx) => auth.registerUser(tx, b));
  const tokens = await auth.issueSession(db, c.get('env'), userId, false, ua(c));
  return c.json({ userId, ...tokens }, 201);
});

authRoutes.post('/login', rateLimit('login', 100, 900), async (c) => {
  const b = await body(c, z.object({ identifier: z.string().min(3).max(120), password: z.string().min(1).max(128), portal: z.enum(['shop', 'admin']).optional(), remember: z.boolean().optional() }));
  return c.json(await auth.login(c.get('db'), c.get('env'), b.identifier, b.password, ua(c), b.portal, b.remember));
});

// Log in with Google: the website brings what Google gave it. One question may follow (mobile number, or the password of an account that was there before).
const way = { remember: z.boolean().default(true), app: z.string().regex(/^[A-Za-z0-9_-]{43}$/).optional() }, word = z.string().regex(/^[A-Za-z0-9_-]{20,128}$/), ticket = z.string().min(20).max(2000);
const googleOn = async (c: C) => { if (!(await flagEnabled(c.get('db'), 'google_login'))) fail('feature_disabled', 'Google login is switched off'); };
authRoutes.post('/google', rateLimit('login', 100, 900), async (c) => {
  const b = await body(c, z.object({ code: z.string().min(5).max(1000), verifier: word, nonce: word, origin: z.string().max(100), ...way })); await googleOn(c);
  return c.json(await google.googleLogin(c.get('db'), c.get('env'), await google.googleUser(c.get('db'), c.get('env'), b), b, ua(c)));
});
authRoutes.post('/google/new', rateLimit('register', 60, 3600), async (c) => {
  const b = await body(c, z.object({ ticket, phone: z.string().max(20), locale: z.enum(['ur', 'en']).default('en'), ref: z.string().max(20).optional(), ...way })); await googleOn(c);
  return c.json(await google.googleNew(c.get('db'), c.get('env'), b, b, ua(c)));
});
authRoutes.post('/google/link', rateLimit('login', 100, 900), async (c) => {
  const b = await body(c, z.object({ ticket, password: z.string().min(1).max(128), ...way })); await googleOn(c);
  return c.json(await google.googleLink(c.get('db'), c.get('env'), b, b, ua(c)));
});
authRoutes.post('/google/claim', rateLimit('login', 100, 900), async (c) => {
  const b = await body(c, z.object({ code: word, secret: word }));
  return c.json(await google.claimHandoff(c.get('db'), c.get('env'), b, ua(c)));
});

authRoutes.post('/refresh', rateLimit('refresh', 600, 900), async (c) => {
  const b = await body(c, z.object({ refreshToken: z.string().min(10).max(200) }));
  const r = await c.get('db').begin((tx) => auth.refresh(tx, c.get('env'), b.refreshToken));
  if ('reused' in r) fail('unauthenticated', 'Session revoked, please log in again');
  return c.json(r);
});

authRoutes.post('/logout', async (c) => {
  const p = requireUser(c.get('principal'));
  await c.get('db')`UPDATE sessions SET revoked_at = now() WHERE id = ${p.sessionId}`;
  return c.json({ ok: true });
});

authRoutes.post('/logout-all', async (c) => {
  const p = requireUser(c.get('principal'));
  await auth.revokeAllSessions(c.get('db'), p.userId);
  await securityEvent(c.get('db'), p.userId, 'logout_all');
  return c.json({ ok: true });
});

authRoutes.get('/me', async (c) => {
  const p = requireUser(c.get('principal'));
  const [u] = await c.get('db')`SELECT id, full_name, phone, email, preferred_locale, mfa_enabled, phone_verified_at, email_verified_at, google_sub IS NOT NULL AS google, password_hash IS NOT NULL AS has_password, created_at FROM users WHERE id = ${p.userId}`;
  return c.json({
    user: u, mfaVerified: p.mfaVerified, mfaRequired: p.grants.some((g) => g.requiresMfa),
    roles: p.grants.map((g) => ({ role: g.role, cityId: g.cityId, sellerId: g.sellerId })),
    can: [...new Set(p.grants.filter((g) => !g.sellerId).flatMap((g) => g.permissions))],   // which pages the staff menu shows; the server checks every request again
  });
});

authRoutes.patch('/me', async (c) => {
  const p = requireUser(c.get('principal'));
  const b = await body(c, z.object({ fullName: z.string().trim().min(2).max(80).optional(), locale: z.enum(['ur', 'en']).optional() }));
  await c.get('db')`UPDATE users SET full_name = coalesce(${b.fullName ?? null}, full_name), preferred_locale = coalesce(${b.locale ?? null}, preferred_locale) WHERE id = ${p.userId}`;
  return c.json({ ok: true });
});

authRoutes.post('/otp/request', rateLimit('otp', 30, 900), async (c) => {
  const b = await body(c, z.object({ destination: z.string().min(5).max(120), purpose: z.enum(['register', 'login', 'password_reset']) }));
  const dest = b.destination.includes('@') ? b.destination.toLowerCase() : auth.normalizePhone(b.destination);
  const r = await auth.requestOtp(c.get('db'), c.get('env'), dest, b.purpose);
  // never reveal whether an account exists
  return c.json({ sent: r.sent, ...(r._devCode ? { _testCode: r._devCode } : {}) });
});

authRoutes.post('/otp/verify-phone', async (c) => {
  const p = requireUser(c.get('principal'));
  const b = await body(c, z.object({ code: z.string().regex(/^\d{6}$/) }));
  const [u] = await c.get('db')`SELECT phone FROM users WHERE id = ${p.userId}`;
  if (!u.phone) fail('bad_request', 'No mobile number on this account');
  const ok = await c.get('db').begin((tx) => auth.verifyOtp(tx, u.phone as string, 'register', b.code));
  if (!ok) fail('unauthenticated', 'Code is not correct or has expired');
  await c.get('db')`UPDATE users SET phone_verified_at = now() WHERE id = ${p.userId}`;
  return c.json({ verified: true });
});

const emailAddress = z.string().trim().toLowerCase().max(120).pipe(z.email());
authRoutes.post('/password/forgot', rateLimit('forgot', 40, 3600), async (c) => {
  const b = await body(c, z.object({ email: emailAddress }));
  await auth.forgotByEmail(c.get('db'), c.get('env'), b.email);
  return c.json({ sent: true });
});
authRoutes.post('/email/request', rateLimit('email', 8, 3600), async (c) => {
  const p = requireUser(c.get('principal'));
  const b = await body(c, z.object({ email: emailAddress, password: z.string().max(128).optional() }));
  await auth.requestEmailChange(c.get('db'), c.get('env'), p, b.email, b.password);
  return c.json({ sent: true });
});
authRoutes.post('/email/confirm', rateLimit('email-confirm', 15, 900), async (c) => {
  const p = requireUser(c.get('principal'));
  const b = await body(c, z.object({ email: emailAddress, code: z.string().regex(/^\d{6}$/) }));
  if (!(await c.get('db').begin((tx) => auth.confirmEmail(tx, p, b.email, b.code)))) fail('forbidden', 'Code is not correct or has expired');
  return c.json({ ok: true });
});

/** After a fresh start there is no admin. The owner opens /admin/setup with the one-time code he was given and makes his account.
 *  Works once, only while no Super Admin exists, and only until the code runs out. The authenticator is asked for at the first login. */
authRoutes.post('/admin-setup', rateLimit('admin-setup', 10, 3600), async (c) => {
  const b = await body(c, z.object({ code: z.string().min(30).max(100), fullName: z.string().trim().min(2).max(80), email: z.string().email().max(120), password: z.string().min(10).max(128) }));
  const db = c.get('db'), hash = await sha256Hex(b.code), bad = () => fail('forbidden', 'This link is not valid any more. Ask for a new one.');
  await db.begin(async (tx) => {
    // taking the row also makes a second attempt at the same moment wait and then find nothing
    const [k] = await tx`DELETE FROM app_keys WHERE name = 'admin_setup' RETURNING value_enc`;
    const v = k ? JSON.parse(k.value_enc as string) as { hash: string; until: number } : null;
    if (!v || v.until < Date.now() || !timingSafeEqual(v.hash, hash)) bad();
    try { await createSuperAdmin(tx, { name: b.fullName, email: b.email, password: b.password, reason: 'First Super Admin, made by the owner with the one-time link' }); }
    catch (e) { if (e instanceof AppError) throw e; fail('validation_failed', (e as Error).message); }
  });
  return c.json({ ok: true }, 201);
});

authRoutes.post('/password/reset', rateLimit('reset', 40, 3600), async (c) => {
  const b = await body(c, z.object({ identifier: z.string().min(5).max(120), code: z.string().regex(/^\d{6}$/), newPassword: z.string().min(8).max(128) }));
  const ok = await c.get('db').begin((tx) => auth.resetPassword(tx, b.identifier, b.code, b.newPassword));
  if (!ok) fail('unauthenticated', 'Code is not correct or has expired');
  return c.json({ ok: true });
});

authRoutes.post('/mfa/setup', async (c) => {
  const p = requireUser(c.get('principal'));
  return c.json(await auth.mfaSetup(c.get('db'), c.get('env'), p));
});

authRoutes.post('/mfa/verify', rateLimit('mfa', 10, 900), async (c) => {
  const p = requireUser(c.get('principal'));
  const b = await body(c, z.object({ code: z.string().regex(/^\d{6}$/) }));
  return c.json(await auth.mfaVerify(c.get('db'), c.get('env'), p, b.code));
});

authRoutes.post('/reauth', rateLimit('reauth', 10, 900), async (c) => {
  const p = requireUser(c.get('principal'));
  const b = await body(c, z.object({ password: z.string().min(1).max(128), code: z.string().regex(/^\d{6}$/).optional() }));
  return c.json(await auth.reauthenticate(c.get('db'), c.get('env'), p, b.password, b.code));
});

authRoutes.post('/deletion-request', async (c) => {
  const p = requireUser(c.get('principal'));
  const b = await body(c, z.object({ reason: z.string().max(500).optional() }));
  const db = c.get('db');
  const [r] = await db`INSERT INTO account_deletion_requests (user_id, reason) VALUES (${p.userId}, ${b.reason ?? null}) RETURNING id`;
  await db`UPDATE users SET status = 'deletion_requested' WHERE id = ${p.userId}`;
  await auth.revokeAllSessions(db, p.userId);
  const [who] = await db`SELECT u.full_name, (SELECT s.business_name FROM sellers s WHERE s.owner_user_id = u.id AND s.status <> 'removed' LIMIT 1) AS shop FROM users u WHERE u.id = ${p.userId}`;
  await notifyStaff(db, 'alert_deletes', 'support.handle', who?.shop ? 'Dukaandar account hatana chahta hai' : 'Account hatane ki darkhwast', `${who?.full_name ?? ''}${who?.shop ? ` (${who.shop})` : ''}`, '/admin/people');
  await audit(db, p, 'account.deletion_requested', 'user', p.userId);
  return c.json({ requestId: r.id, message: 'Deletion request received. Order and financial records are kept as required by law.' });
});
