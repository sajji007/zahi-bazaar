// Authentication: password login, sessions with rotating refresh tokens, TOTP MFA for privileged roles,
// re-authentication for sensitive actions, configurable OTP provider (no fake OTP in production).
import type { Db, Env, Principal } from '../env';
import { AppError, fail } from '../lib/errors';
import { base32Encode, decryptField, encryptField, hashPassword, randomBytes, randomDigits, randomToken, sha256Hex, totpStep, verifyPassword } from '../lib/crypto';
import { signJwt } from '../lib/jwt';
import { codeEmail } from '../lib/email';
import { activeMail } from './outside';
import { flagEnabled, loadGrants, notifyStaff, securityEvent } from './core';
import { getSetting } from './settings';

export const ACCESS_TTL = 15 * 60;
const sessionDays = (db: Db) => getSetting<number>(db, 'security.session_days', {}, 30).then(Number);
const LOCK_MINUTES = 15;

export function normalizePhone(p: string): string {
  const d = p.replace(/[^\d+]/g, '');
  if (/^03\d{9}$/.test(d)) return '+92' + d.slice(1);
  if (/^923\d{9}$/.test(d)) return '+' + d;
  if (/^\+923\d{9}$/.test(d)) return d;
  fail('validation_failed', 'Enter a valid Pakistani mobile number, e.g. 03001234567');
  return '';
}

export function checkPasswordStrength(pw: string) {
  if (pw.length < 8) fail('validation_failed', 'Password must be at least 8 characters');
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) fail('validation_failed', 'Password must contain letters and numbers');
}

export async function registerUser(db: Db, inp: { fullName: string; phone?: string; email?: string; password: string; locale?: 'ur' | 'en'; cityId?: string; ref?: string }) {
  if (!(await flagEnabled(db, 'customer_registration', inp.cityId))) fail('feature_disabled', 'Registration is currently closed');
  if (inp.cityId) {
    const [c] = await db`SELECT customer_registration FROM cities WHERE id = ${inp.cityId}`;
    if (c && !c.customer_registration) fail('feature_disabled', 'Registration is not open in this city yet');
  }
  if (!inp.phone && !inp.email) fail('validation_failed', 'Mobile number or email is required');
  checkPasswordStrength(inp.password);
  const phone = inp.phone ? normalizePhone(inp.phone) : null;
  const email = inp.email ? inp.email.trim().toLowerCase() : null;
  const [dupe] = await db`SELECT 1 FROM users WHERE (phone = ${phone} AND ${phone}::text IS NOT NULL) OR (email = ${email} AND ${email}::text IS NOT NULL)`;
  if (dupe) fail('conflict', 'An account already exists with this mobile number or email');
  const [u] = await db`INSERT INTO users (phone, email, full_name, password_hash, preferred_locale)
    VALUES (${phone}, ${email}, ${inp.fullName.trim()}, ${await hashPassword(inp.password)}, ${inp.locale ?? 'ur'}) RETURNING id`;
  await db`INSERT INTO user_roles (user_id, role_code) VALUES (${u.id as string}, 'customer')`;
  await db`INSERT INTO notification_preferences (user_id) VALUES (${u.id as string})`;
  // brought by a friend: a wrong code never stops anyone from joining
  if (inp.ref && await flagEnabled(db, 'referral_system')) await db`INSERT INTO referrals (referrer_id, referee_id) SELECT id, ${u.id as string} FROM users WHERE referral_code = ${inp.ref.trim().toUpperCase()} AND status = 'active' AND id <> ${u.id as string} ON CONFLICT DO NOTHING`;
  await notifyStaff(db, 'alert_customers', 'support.handle', 'Naya account', `${inp.fullName.trim()} ne account banaya`, '/admin/people');
  return u.id as string;
}

export async function issueSession(db: Db, env: Env, userId: string, mfaVerified: boolean, ua?: string, remember = true) {
  const refresh = randomToken(32);
  const days = await sessionDays(db);
  const [s] = await db`INSERT INTO sessions (user_id, refresh_hash, mfa_verified, user_agent, remember, expires_at, reauth_at)
    VALUES (${userId}, ${await sha256Hex(refresh)}, ${mfaVerified}, ${ua?.slice(0, 200) ?? null}, ${remember},
            now() + CASE WHEN ${remember} THEN make_interval(days => ${days}) ELSE interval '12 hours' END, now()) RETURNING id`;
  const access = await signJwt({ sub: userId, sid: s.id as string, mfa: mfaVerified }, env.JWT_SECRET, ACCESS_TTL);
  return { accessToken: access, refreshToken: `${s.id}.${refresh}`, expiresIn: ACCESS_TTL };
}

/** Staff = works for Zahi Bazaar itself. Shop owners, shop staff, riders and customers are not. */
export const isStaffGrant = (g: { role: string; sellerId: string | null }) => !g.sellerId && !['customer', 'rider'].includes(g.role);

export async function login(db: Db, env: Env, identifier: string, password: string, ua?: string, portal?: 'shop' | 'admin', remember = true) {
  const id = identifier.trim();
  const isEmail = id.includes('@');
  const key = isEmail ? id.toLowerCase() : (() => { try { return normalizePhone(id); } catch { return id; } })();
  const [u] = isEmail ? await db`SELECT * FROM users WHERE email = ${key}` : await db`SELECT * FROM users WHERE phone = ${key}`;
  const generic = () => new AppError('unauthenticated', 'Mobile number/email or password is incorrect');
  if (!u) { await verifyPassword(password, 'pbkdf2_sha256$1$AA$AA'); throw generic(); }
  if (u.locked_until && new Date(u.locked_until as string) > new Date()) {
    await securityEvent(db, u.id as string, 'login_blocked_locked');
    throw new AppError('rate_limited', 'Too many failed attempts. Try again in a few minutes.');
  }
  // Counted before the password is checked, in one step, so many guesses sent at the same moment cannot slip past the lock.
  const max = Number(await getSetting<number>(db, 'security.max_failed_logins', {}, 5));
  const [t] = await db`UPDATE users SET failed_login_count = failed_login_count + 1, locked_until = CASE WHEN failed_login_count + 1 >= ${max} THEN now() + make_interval(mins => ${LOCK_MINUTES}) ELSE NULL END
      WHERE id = ${u.id as string} AND (locked_until IS NULL OR locked_until <= now()) RETURNING failed_login_count AS n`;
  if (!t) { await securityEvent(db, u.id as string, 'login_blocked_locked'); throw new AppError('rate_limited', 'Too many failed attempts. Try again in a few minutes.'); }
  if (!(await verifyPassword(password, u.password_hash as string))) {
    const lock = Number(t.n) >= max;
    if (lock) await db`UPDATE users SET failed_login_count = 0 WHERE id = ${u.id as string}`;
    await securityEvent(db, u.id as string, lock ? 'login_locked' : 'login_failed', { failed: t.n });
    throw generic();
  }
  await db`UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE id = ${u.id as string}`;
  if (u.status !== 'active') {
    await securityEvent(db, u.id as string, 'login_inactive_account', { status: u.status });
    throw new AppError('forbidden', 'This account is not active. Please contact support.');
  }
  const grants = await loadGrants(db, u.id as string);
  // two separate doors: staff sign in on the admin page only, everyone else on the shop page only
  const staff = grants.some(isStaffGrant);
  if (portal && staff !== (portal === 'admin')) {
    await securityEvent(db, u.id as string, 'login_wrong_door', { portal });
    if (portal === 'admin') throw generic();   // the admin page tells an outsider nothing, not even that the password was right
    throw new AppError('forbidden', 'This is a staff account. Please use the admin login page.', { portal: 'admin' });
  }
  await db`UPDATE users SET last_login_at = now() WHERE id = ${u.id as string}`;
  const needsMfa = grants.some((g) => g.requiresMfa);
  const tokens = await issueSession(db, env, u.id as string, false, ua, remember);
  await securityEvent(db, u.id as string, 'login_success');
  return { ...tokens, mfaRequired: needsMfa, mfaEnrolled: u.mfa_enabled as boolean, userId: u.id as string };
}

export async function refresh(db: Db, env: Env, token: string) {
  const [sid, secret] = token.split('.');
  if (!sid || !secret || !/^[0-9a-f-]{36}$/.test(sid)) fail('unauthenticated', 'Invalid session');
  const [s] = await db`SELECT * FROM sessions WHERE id = ${sid} FOR UPDATE`;
  if (!s || s.revoked_at || new Date(s.expires_at as string) < new Date()) fail('unauthenticated', 'Session expired, please log in again');
  // The phone may never have received its new key (no signal, app closed at that moment). So the key before it still works,
  // but only until the new one has been used once; after that an old key again means a copied one.
  const given = await sha256Hex(secret);
  if (s.refresh_hash !== given && s.prev_hash !== given) {
    // refresh token reuse = likely theft: revoke the session
    // (returned, not thrown: throwing here would undo the revocation together with the transaction)
    await db`UPDATE sessions SET revoked_at = now() WHERE id = ${sid}`;
    await securityEvent(db, s.user_id as string, 'refresh_token_reuse', { sessionId: sid });
    return { reused: true as const };
  }
  const [u] = await db`SELECT status FROM users WHERE id = ${s.user_id as string}`;
  if (u.status !== 'active') fail('forbidden', 'Account is not active');
  const next = randomToken(32);
  await db`UPDATE sessions SET refresh_hash = ${await sha256Hex(next)}, prev_hash = ${given},
             expires_at = now() + CASE WHEN remember THEN make_interval(days => ${await sessionDays(db)}) ELSE interval '12 hours' END WHERE id = ${sid}`;
  const access = await signJwt({ sub: s.user_id as string, sid, mfa: s.mfa_verified as boolean }, env.JWT_SECRET, ACCESS_TTL);
  return { accessToken: access, refreshToken: `${sid}.${next}`, expiresIn: ACCESS_TTL };
}

/** Checks an authenticator code and burns it: the same code is refused a second time, even inside its 30 seconds. */
async function useTotp(db: Db, userId: string, secret: string, code: string): Promise<boolean> {
  const step = await totpStep(secret, code);
  if (step === null) return false;
  const [r] = await db`UPDATE users SET mfa_last_step = ${step} WHERE id = ${userId} AND (mfa_last_step IS NULL OR mfa_last_step < ${step}) RETURNING id`;
  return !!r;
}

export async function mfaSetup(db: Db, env: Env, p: Principal) {
  const [u] = await db`SELECT mfa_enabled, email, phone FROM users WHERE id = ${p.userId}`;
  if (u.mfa_enabled) fail('conflict', 'Two-factor authentication is already enabled');
  const secret = base32Encode(randomBytes(20));
  await db`UPDATE users SET mfa_secret_enc = ${await encryptField(secret, env.DATA_ENCRYPTION_KEY)} WHERE id = ${p.userId}`;
  const label = encodeURIComponent(`Zahi Bazaar Admin:${u.email ?? u.phone}`);
  return { secret, otpauthUrl: `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent('Zahi Bazaar')}` };
}

export async function mfaVerify(db: Db, env: Env, p: Principal, code: string) {
  const [u] = await db`SELECT mfa_enabled, mfa_secret_enc FROM users WHERE id = ${p.userId}`;
  if (!u.mfa_secret_enc) fail('bad_request', 'Set up two-factor authentication first');
  const secret = await decryptField(u.mfa_secret_enc as string, env.DATA_ENCRYPTION_KEY);
  if (!(await useTotp(db, p.userId, secret, code))) {
    await securityEvent(db, p.userId, 'mfa_failed');
    fail('unauthenticated', 'The verification code is not correct or was already used. Wait for the next code.');
  }
  if (!u.mfa_enabled) await db`UPDATE users SET mfa_enabled = true WHERE id = ${p.userId}`;
  await db`UPDATE sessions SET mfa_verified = true, reauth_at = now() WHERE id = ${p.sessionId}`;
  await securityEvent(db, p.userId, 'mfa_verified');
  // new access token carrying mfa=true
  return { accessToken: await signJwt({ sub: p.userId, sid: p.sessionId, mfa: true }, env.JWT_SECRET, ACCESS_TTL), expiresIn: ACCESS_TTL };
}

export async function reauthenticate(db: Db, env: Env, p: Principal, password: string, code?: string) {
  const [u] = await db`SELECT password_hash, mfa_enabled, mfa_secret_enc FROM users WHERE id = ${p.userId}`;
  if (!(await verifyPassword(password, u.password_hash as string))) {
    await securityEvent(db, p.userId, 'reauth_failed'); fail('unauthenticated', 'Password is not correct');
  }
  if (u.mfa_enabled) {
    const secret = await decryptField(u.mfa_secret_enc as string, env.DATA_ENCRYPTION_KEY);
    if (!code || !(await useTotp(db, p.userId, secret, code))) { await securityEvent(db, p.userId, 'reauth_mfa_failed'); fail('unauthenticated', 'Verification code is not correct or was already used. Wait for the next code.'); }
  }
  await db`UPDATE sessions SET reauth_at = now() WHERE id = ${p.sessionId}`;
  return { ok: true };
}

export async function revokeAllSessions(db: Db, userId: string) {
  await db`UPDATE sessions SET revoked_at = now() WHERE user_id = ${userId} AND revoked_at IS NULL`;
  await db`DELETE FROM device_watch WHERE user_id = ${userId}`;
}

// ---------------------------------------------------------------- OTP (provider is configurable)
export interface OtpSender { name: string; send(destination: string, message: string): Promise<void> }
export const devConsoleOtp: OtpSender = {
  name: 'dev_console (DEVELOPMENT ONLY — not a real SMS)',
  async send(destination, message) { console.log(`[DEV OTP] to ${destination.replace(/\d(?=\d{3})/g, '*')}: ${message}`); },
};
export function otpSender(env: Env): OtpSender | null {
  if (env.OTP_PROVIDER === 'dev_console' && env.APP_ENV !== 'production') return devConsoleOtp;
  return null;   // a real SMS company is plugged in here once an account exists; emails go through lib/email.ts
}

export async function requestOtp(db: Db, env: Env, destination: string, purpose: 'register' | 'login' | 'password_reset', sender = otpSender(env)) {
  if (!sender) fail('feature_disabled', 'OTP verification is not configured yet');
  const [recent] = await db`SELECT count(*)::int AS n FROM otp_challenges WHERE destination = ${destination} AND created_at > now() - interval '15 minutes'`;
  if (recent.n >= 3) fail('rate_limited', 'Too many codes requested. Please wait 15 minutes.');
  const code = randomDigits(6);
  await db`INSERT INTO otp_challenges (destination, purpose, code_hash, expires_at)
           VALUES (${destination}, ${purpose}, ${await sha256Hex(`${destination}:${code}`)}, now() + interval '10 minutes')`;
  await sender!.send(destination, `Zahi Bazaar code: ${code}. Do not share it with anyone.`);
  return { sent: true, _devCode: env.APP_ENV === 'test' ? code : undefined };
}

/** Sends a 6-digit code by email. The code is stored first and taken back when the email could not be sent. */
export async function sendEmailCode(db: Db, env: Env, email: string, purpose: 'password_reset' | 'verify_email') {
  const sender = await activeMail(db, env);
  if (!sender) fail('feature_disabled', 'Codes by email are not switched on yet');
  const [recent] = await db`SELECT count(*)::int AS n FROM otp_challenges WHERE destination = ${email} AND created_at > now() - interval '15 minutes'`;
  if (recent.n >= 3) fail('rate_limited', 'Too many codes requested. Please wait 15 minutes.');
  const code = randomDigits(6);
  const [c] = await db`INSERT INTO otp_challenges (destination, purpose, code_hash, expires_at)
           VALUES (${email}, ${purpose}, ${await sha256Hex(`${email}:${code}`)}, now() + interval '10 minutes') RETURNING id`;
  const m = codeEmail(code, purpose);
  try { await sender!.send(email, m.subject, m.text, m.html); } catch (e) {
    console.error(JSON.stringify({ at: 'email', provider: sender!.name, error: (e as Error).message }));
    await db`DELETE FROM otp_challenges WHERE id = ${c.id as string}`;
    fail('storage_unavailable', 'The email could not be sent. Please try again in a few minutes.');
  }
}

/** Forgotten password by email. The answer is the same whether or not the account exists. */
export async function forgotByEmail(db: Db, env: Env, email: string) {
  if (!(await activeMail(db, env))) fail('feature_disabled', 'Codes by email are not switched on yet');
  const [u] = await db`SELECT id FROM users WHERE email = ${email} AND status = 'active'`;
  if (!u) return;
  try { await sendEmailCode(db, env, email, 'password_reset'); } catch (e) { if (!(e instanceof AppError && e.code === 'rate_limited')) throw e; }
  await securityEvent(db, u.id as string, 'password_reset_requested');
}

/** Adding or changing the email of an account: the password first, then a code from the new address. */
export async function requestEmailChange(db: Db, env: Env, p: Principal, email: string, password?: string) {
  const [u] = await db`SELECT email, password_hash FROM users WHERE id = ${p.userId}`;
  if (u.email !== email) {
    if (!password || !(await verifyPassword(password, u.password_hash as string))) { await securityEvent(db, p.userId, 'reauth_failed'); fail('forbidden', 'Password is not correct'); }
    const [dupe] = await db`SELECT 1 FROM users WHERE email = ${email}`;
    if (dupe) fail('conflict', 'An account already exists with this email');
  }
  await sendEmailCode(db, env, email, 'verify_email');
}
/** Returns false for a wrong code (not thrown, so the counted attempt is kept). */
export async function confirmEmail(db: Db, p: Principal, email: string, code: string) {
  if (!(await verifyOtp(db, email, 'verify_email', code))) return false;
  const [dupe] = await db`SELECT 1 FROM users WHERE email = ${email} AND id <> ${p.userId}`;
  if (dupe) fail('conflict', 'An account already exists with this email');
  await db`UPDATE users SET email = ${email}, email_verified_at = now() WHERE id = ${p.userId}`;
  await securityEvent(db, p.userId, 'email_confirmed');
  return true;
}

/**
 * Forgotten password without paid SMS: staff make a one-time code and send it to the account's OWN number (WhatsApp or a call).
 * The code is returned once and only its hash is kept. Works for 24 hours, 5 tries, and replaces any earlier code.
 */
export async function staffResetCode(db: Db, destination: string): Promise<string> {
  const code = randomDigits(6);
  await db`UPDATE otp_challenges SET consumed_at = now() WHERE destination = ${destination} AND purpose = 'password_reset' AND consumed_at IS NULL`;
  await db`INSERT INTO otp_challenges (destination, purpose, code_hash, expires_at)
           VALUES (${destination}, 'password_reset', ${await sha256Hex(`${destination}:${code}`)}, now() + interval '24 hours')`;
  return code;
}

export async function verifyOtp(db: Db, destination: string, purpose: string, code: string): Promise<boolean> {
  const [c] = await db`SELECT * FROM otp_challenges WHERE destination = ${destination} AND purpose = ${purpose} AND consumed_at IS NULL
                        AND expires_at > now() ORDER BY created_at DESC LIMIT 1 FOR UPDATE`;
  if (!c || (c.attempts as number) >= 5) return false;
  if (c.code_hash !== (await sha256Hex(`${destination}:${code}`))) {
    await db`UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ${c.id as string}`;
    return false;
  }
  await db`UPDATE otp_challenges SET consumed_at = now() WHERE id = ${c.id as string}`;
  return true;
}

/** Returns false for a wrong code, so that the counted attempt is kept (throwing would undo it with the transaction). */
export async function resetPassword(db: Db, phoneOrEmail: string, code: string, newPassword: string) {
  checkPasswordStrength(newPassword);
  const dest = phoneOrEmail.includes('@') ? phoneOrEmail.toLowerCase() : normalizePhone(phoneOrEmail);
  if (!(await verifyOtp(db, dest, 'password_reset', code))) return false;
  const [u] = await db`UPDATE users SET password_hash = ${await hashPassword(newPassword)}, failed_login_count = 0, locked_until = NULL,
                               email_verified_at = CASE WHEN email = ${dest} THEN now() ELSE email_verified_at END
                        WHERE phone = ${dest} OR email = ${dest} RETURNING id`;
  if (u) { await revokeAllSessions(db, u.id as string); await securityEvent(db, u.id as string, 'password_reset'); }
  return true;
}
