// Log in with Google (OpenID Connect, code flow with PKCE). The browser brings a one-time code; this server swaps it at Google for the person's
// identity. An existing account is never handed over just because the email address is the same: see `matchAccount`.
import { z } from 'zod';
import type { Db, Env, Sql } from '../env';
import { fail } from '../lib/errors';
import { decryptField, encryptField, fromB64Url, randomToken, sha256Hex, toB64Url } from '../lib/crypto';
import { isStaffGrant, issueSession, login, normalizePhone } from './auth';
import { googleKeys } from './outside';
import { flagEnabled, loadGrants, notifyStaff, securityEvent } from './core';

const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth', TOKEN = 'https://oauth2.googleapis.com/token';
const local = (env: Env) => env.APP_ENV === 'test' || env.APP_ENV === 'development';   // only there may a stand-in for Google be used
export const googlePublic = (env: Env, clientId: string | null) => (clientId ? { clientId, authUrl: (local(env) && env.GOOGLE_AUTH_URL) || AUTH } : null);

export interface GoogleUser { sub: string; email: string; name: string; sure: boolean }
const claims = z.object({ iss: z.string(), aud: z.string(), exp: z.number(), nonce: z.string(), sub: z.string().min(1).max(255), email: z.string().max(120), email_verified: z.boolean(), name: z.string().optional(), hd: z.string().optional() });

export async function googleUser(db: Db, env: Env, b: { code: string; verifier: string; nonce: string; origin: string }): Promise<GoogleUser> {
  const keys = await googleKeys(db, env); if (!keys) fail('feature_disabled', 'Google login is not switched on yet');
  if (!/^https:\/\/(bazaar\.)?zahi\.pk$/.test(b.origin) && !(env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).includes(b.origin)) fail('validation_failed', 'Unknown website address');
  let raw: { id_token?: string } | null = null;
  try {
    const r = await fetch((local(env) && env.GOOGLE_TOKEN_URL) || TOKEN, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({ grant_type: 'authorization_code', code: b.code, code_verifier: b.verifier, client_id: keys!.clientId, client_secret: keys!.secret, redirect_uri: `${b.origin}/login/google` }).toString() });
    if (r.ok) raw = await r.json(); else console.error(JSON.stringify({ at: 'google', status: r.status }));   // never the answer itself
  } catch (e) { console.error(JSON.stringify({ at: 'google', error: (e as Error).name })); }
  // The token comes straight from Google over TLS, so its signature needs no second check (OpenID Connect Core 3.1.3.7); what it says is checked fully.
  let c: z.infer<typeof claims> | undefined;
  try { c = claims.parse(JSON.parse(new TextDecoder().decode(fromB64Url(raw!.id_token!.split('.')[1]!)))); } catch { /* answered below */ }
  if (!c || !['https://accounts.google.com', 'accounts.google.com'].includes(c.iss) || c.aud !== keys!.clientId || c.exp * 1000 < Date.now() || c.nonce !== b.nonce) fail('unauthenticated', 'Google login did not work. Please try again.');
  if (!c!.email_verified) fail('forbidden', 'This Google account has no confirmed email address');
  const email = c!.email.trim().toLowerCase();
  // Google is the keeper of the address itself only for Gmail and for companies that have their mail there
  return { sub: c!.sub, email, name: (c!.name ?? '').trim().slice(0, 80) || email.split('@')[0]!, sure: email.endsWith('@gmail.com') || !!c!.hd };
}

// What Google said is kept by the browser for the one question that may follow, sealed so that it cannot be changed.
type Ticket = { k: 'google'; exp: number; g: GoogleUser; link?: string };
const seal = (env: Env, g: GoogleUser, link?: string) => encryptField(JSON.stringify({ k: 'google', exp: Date.now() + 10 * 60_000, g, link } satisfies Ticket), env.DATA_ENCRYPTION_KEY);
async function open(env: Env, t: string): Promise<Ticket> {
  let v: Ticket | null = null; try { v = JSON.parse(await decryptField(t, env.DATA_ENCRYPTION_KEY)); } catch { /* answered below */ }
  if (!v || v.k !== 'google' || !(v.exp > Date.now())) fail('unauthenticated', 'This took too long. Please press the Google button again.');
  return v!;
}

export type Way = { remember: boolean; app?: string };
export type Answer = { step: 'done'; accessToken: string; refreshToken: string } | { step: 'app'; code: string } | { step: 'phone'; ticket: string; email: string; name: string } | { step: 'password'; ticket: string; account: string };

async function finish(db: Db, env: Env, userId: string, way: Way, ua?: string): Promise<Answer> {
  const [u] = await db`SELECT status FROM users WHERE id = ${userId}`;
  if (u?.status !== 'active') fail('forbidden', 'This account is not active. Please contact support.');
  // staff come in by their own door, with the authenticator
  if ((await loadGrants(db, userId)).some(isStaffGrant)) fail('forbidden', 'This is a staff account. Please use the admin login page.', { portal: 'admin' });
  await db`UPDATE users SET last_login_at = now() WHERE id = ${userId}`; await securityEvent(db, userId, 'login_google');
  if (way.app) {
    const code = randomToken(24);
    await db`DELETE FROM login_handoffs WHERE expires_at < now() OR user_id = ${userId}`;
    await db`INSERT INTO login_handoffs (code_hash, challenge, user_id, expires_at) VALUES (${await sha256Hex(code)}, ${way.app}, ${userId}, now() + interval '3 minutes')`;
    return { step: 'app', code };
  }
  const t = await issueSession(db, env, userId, false, ua, way.remember);
  return { step: 'done', ...t };
}

export async function googleLogin(db: Sql, env: Env, g: GoogleUser, way: Way, ua?: string): Promise<Answer> {
  const [known] = await db`SELECT id FROM users WHERE google_sub = ${g.sub}`;
  if (known) return finish(db, env, known.id as string, way, ua);
  const [same] = await db`SELECT id, google_sub, email_verified_at FROM users WHERE email = ${g.email}`;
  if (same?.google_sub) fail('conflict', 'This email belongs to an account with another Google login');
  // Both sides have proved the address: safe to join. Otherwise anybody could have typed this address when signing up, so the password of that account is asked once.
  if (same?.email_verified_at && g.sure) {
    await db`UPDATE users SET google_sub = ${g.sub} WHERE id = ${same.id as string} AND google_sub IS NULL`; await securityEvent(db, same.id as string, 'google_linked');
    return finish(db, env, same.id as string, way, ua);
  }
  if (same) return { step: 'password', ticket: await seal(env, g, g.email), account: g.email };
  return { step: 'phone', ticket: await seal(env, g), email: g.email, name: g.name };
}

/** A new customer: only the mobile number is missing. A number that already has an account leads to its password instead. */
export async function googleNew(db: Sql, env: Env, b: { ticket: string; phone: string; locale: 'ur' | 'en'; ref?: string }, way: Way, ua?: string): Promise<Answer> {
  const { g } = await open(env, b.ticket), phone = normalizePhone(b.phone);
  if (!(await flagEnabled(db, 'customer_registration'))) fail('feature_disabled', 'Registration is currently closed');
  const [has] = await db`SELECT google_sub FROM users WHERE phone = ${phone}`;
  if (has?.google_sub) fail('conflict', 'This mobile number belongs to an account with another Google login');
  if (has) return { step: 'password', ticket: await seal(env, g, phone), account: phone };
  const id = await db.begin(async (tx) => {
    const [u] = await tx`INSERT INTO users (phone, email, email_verified_at, google_sub, full_name, preferred_locale) VALUES (${phone}, ${g.email}, now(), ${g.sub}, ${g.name}, ${b.locale}) ON CONFLICT DO NOTHING RETURNING id`;
    if (!u) fail('conflict', 'An account already exists with this mobile number or email');
    const uid = u!.id as string;
    await tx`INSERT INTO user_roles (user_id, role_code) VALUES (${uid}, 'customer')`; await tx`INSERT INTO notification_preferences (user_id) VALUES (${uid})`;
    if (b.ref && await flagEnabled(tx, 'referral_system')) await tx`INSERT INTO referrals (referrer_id, referee_id) SELECT id, ${uid} FROM users WHERE referral_code = ${b.ref.trim().toUpperCase()} AND status = 'active' AND id <> ${uid} ON CONFLICT DO NOTHING`;
    await notifyStaff(tx, 'alert_customers', 'support.handle', 'Naya account', `${g.name} ne Google se account banaya`, '/admin/people');
    return uid;
  });
  return finish(db, env, id, way, ua);
}

/** Joins Google to an account that was there before, after its password (wrong ones count and lock as at every login). */
export async function googleLink(db: Sql, env: Env, b: { ticket: string; password: string }, way: Way, ua?: string): Promise<Answer> {
  const t = await open(env, b.ticket); if (!t.link) fail('bad_request', 'Please press the Google button again.');
  const s = await login(db, env, t.link!, b.password, ua, 'shop', way.remember);
  if (s.mfaRequired) fail('forbidden', 'This is a staff account. Please use the admin login page.', { portal: 'admin' });
  await db`UPDATE sessions SET revoked_at = now() WHERE user_id = ${s.userId} AND id = ${s.refreshToken.split('.')[0]!}`;   // `finish` makes the real one
  const [u] = await db`UPDATE users SET google_sub = ${t.g.sub}, email_verified_at = CASE WHEN email = ${t.g.email} THEN now() ELSE email_verified_at END WHERE id = ${s.userId} AND google_sub IS NULL
                        AND NOT EXISTS (SELECT 1 FROM users o WHERE o.google_sub = ${t.g.sub}) RETURNING id`;
  if (!u) fail('conflict', 'This account already has a Google login');
  await securityEvent(db, s.userId, 'google_linked');
  return finish(db, env, s.userId, way, ua);
}

export const challengeOf = async (secret: string) => toB64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))));
/** The app turns the code from the browser into its login. Works once, for three minutes, and only with the word the app kept to itself. */
export async function claimHandoff(db: Sql, env: Env, b: { code: string; secret: string }, ua?: string) {
  const [h] = await db`DELETE FROM login_handoffs WHERE code_hash = ${await sha256Hex(b.code)} RETURNING challenge, user_id, expires_at > now() AS fresh`;
  if (!h?.fresh || h.challenge !== (await challengeOf(b.secret))) fail('unauthenticated', 'This login has expired. Please press the Google button again.');
  return issueSession(db, env, h!.user_id as string, false, ua, true);
}
