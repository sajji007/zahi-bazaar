// Outside companies the owner switches on in Admin → "Email aur Google": keys are kept encrypted, tried out before they are used, and never given back.
import type { Db, Env } from '../env';
import { AppError, fail } from '../lib/errors';
import { decryptField, encryptField } from '../lib/crypto';
import { notifyStaff } from './core';
import { emailSender, senderOf, type EmailSender, type MailCode } from '../lib/email';

export const MAIL: MailCode[] = ['resend', 'brevo', 'mailjet', 'cloudflare'];
export type ServiceCode = MailCode | 'google';
/** Those that need a second, not secret part: Mailjet's API key, Cloudflare's account number, Google's client ID. */
export const NEEDS_ID = new Set<ServiceCode>(['mailjet', 'cloudflare', 'google']);
type Row = { code: ServiceCode; kind: string; enabled: boolean; public_id: string | null; secret_enc: string; tested_at: string | null; day_limit: number | null; month_limit: number | null };
/** The free plans as they are at the end of 2026; the owner writes his own numbers when he takes another plan. Null: the company has no such limit. */
const PLAN: Record<MailCode, { day: number | null; month: number | null }> = { resend: { day: 100, month: 3000 }, brevo: { day: 300, month: null }, mailjet: { day: 200, month: 6000 }, cloudflare: { day: null, month: 3000 } };
const NAME: Record<MailCode, string> = { resend: 'Resend', brevo: 'Brevo', mailjet: 'Mailjet', cloudflare: 'Cloudflare' };
export const limits = (code: MailCode, r?: { day_limit: number | null; month_limit: number | null }) => ({ day: (r?.day_limit ?? PLAN[code].day) || null, month: (r?.month_limit ?? PLAN[code].month) || null });

export const mailFrom = async (db: Db) => { const [r] = await db`SELECT value #>> '{}' AS v FROM platform_settings WHERE key = 'mail.from'`; return (r?.v as string) || 'no-reply@zahi.pk'; };
export const rows = async (db: Db) => (await db`SELECT code, kind, enabled, public_id, secret_enc, tested_at, day_limit, month_limit FROM outside_services`) as unknown as Row[];
const secretOf = (env: Env, r: Row) => decryptField(r.secret_enc, env.DATA_ENCRYPTION_KEY);

/** Who sends our emails now: the company switched on in Admin; else one set on the server; else nobody. */
export async function activeMail(db: Db, env: Env): Promise<EmailSender | null> {
  const r = (await rows(db)).filter((x) => x.kind === 'email'), on = r.find((x) => x.enabled);
  if (on) return counted(db, senderOf(on.code as MailCode, { id: on.public_id ?? '', secret: await secretOf(env, on) }, 'Zahi Bazaar', await mailFrom(db), env), on);
  const own = r.length ? null : emailSender(env);   // saved but switched off means off
  return own && MAIL.includes(own.name as MailCode) ? counted(db, own) : own;
}
const today = (db: Db) => db`(now() AT TIME ZONE 'Asia/Karachi')::date`;
/** Counts every email a company took from us (and those it refused), and warns once when four fifths of the plan, and once when all of it, is used. */
function counted(db: Db, s: EmailSender, row?: Row): EmailSender {
  const code = s.name as MailCode, count = (ok: boolean) => db`INSERT INTO outside_usage (code, day, sent, failed) VALUES (${code}, ${today(db)}, ${ok ? 1 : 0}, ${ok ? 0 : 1})
      ON CONFLICT (code, day) DO UPDATE SET sent = outside_usage.sent + excluded.sent, failed = outside_usage.failed + excluded.failed RETURNING sent`;
  return { name: s.name, async send(to, subject, text, html) {
    try { await s.send(to, subject, text, html); } catch (e) { await count(false).catch(() => {}); throw e; }
    try {   // the email is out: a problem with the counting must not look like a failed email
      const [d] = await count(true), [m] = await db`SELECT sum(sent)::int AS n FROM outside_usage WHERE code = ${code} AND day >= date_trunc('month', ${today(db)}::timestamp)`, max = limits(code, row);
      for (const [n, of, when] of [[d!.sent as number, max.day, 'aaj'], [m!.n as number, max.month, 'is mahine']] as const) if (of && (n === Math.ceil(of * 0.8) || n === of))
        await notifyStaff(db, 'alert_mail', 'settings.manage', n === of ? 'Email ki had poori ho gayi' : 'Email ki had qareeb hai', `${NAME[code]}: ${when} ${n} email ja chuki hain, had ${of} hai.${n === of ? ' Ab naye code shayad na jayein. Doosri service On karein ya bara plan lein.' : ''}`, '/admin/email');
    } catch (e) { console.error(JSON.stringify({ at: 'mail-count', error: (e as Error).message })); }
  } };
}
/** For the owner's page: today, this month, and the last seven days. */
export async function usage(db: Db) {
  return (await db`SELECT code, coalesce(sum(sent) FILTER (WHERE day = ${today(db)}), 0)::int AS today, coalesce(sum(failed) FILTER (WHERE day = ${today(db)}), 0)::int AS failed_today,
      coalesce(sum(sent) FILTER (WHERE day >= date_trunc('month', ${today(db)}::timestamp)), 0)::int AS month, coalesce(sum(sent) FILTER (WHERE day > ${today(db)} - 7), 0)::int AS week, sum(sent)::int AS total
    FROM outside_usage GROUP BY code`) as unknown as { code: MailCode; today: number; failed_today: number; month: number; week: number; total: number }[];
}
export interface GoogleKeys { clientId: string; secret: string }
export async function googleKeys(db: Db, env: Env): Promise<GoogleKeys | null> {
  const r = (await rows(db)).find((x) => x.code === 'google');
  if (r) return r.enabled ? { clientId: r.public_id!, secret: await secretOf(env, r) } : null;
  return env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? { clientId: env.GOOGLE_CLIENT_ID, secret: env.GOOGLE_CLIENT_SECRET } : null;
}
/** For the public page data, in one question to the database and without opening any key. */
export async function switchedOn(db: Db, env: Env) {
  const r = await rows(db), mail = r.filter((x) => x.kind === 'email'), g = r.find((x) => x.code === 'google');
  return { mail: mail.length ? mail.some((x) => x.enabled) : !!emailSender(env), googleId: g ? (g.enabled ? g.public_id : null) : env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? env.GOOGLE_CLIENT_ID : null };
}

export async function saveKeys(db: Db, env: Env, code: ServiceCode, id: string | null, secret: string) {
  if (NEEDS_ID.has(code) && !id) fail('validation_failed', 'Both parts are needed');
  if (code === 'cloudflare' && !/^[0-9a-f]{32}$/i.test(id!)) fail('validation_failed', 'The Cloudflare account ID has 32 letters and digits');
  if (code === 'google' && !/^[\w-]+\.apps\.googleusercontent\.com$/.test(id!)) fail('validation_failed', 'The Google client ID ends with .apps.googleusercontent.com');
  await db`INSERT INTO outside_services (code, kind, public_id, secret_enc) VALUES (${code}, ${code === 'google' ? 'login' : 'email'}, ${id}, ${await encryptField(secret, env.DATA_ENCRYPTION_KEY)})
           ON CONFLICT (code) DO UPDATE SET public_id = excluded.public_id, secret_enc = excluded.secret_enc, enabled = false, tested_at = NULL, updated_at = now()`;
}

/** Tries the saved keys for real. Email: one message to the owner's own address. Google: the keys are shown to Google with an empty hand; it tells wrong keys from a wrong code. */
export async function tryOut(db: Db, env: Env, code: ServiceCode, to: string | null) {
  const r = (await rows(db)).find((x) => x.code === code); if (!r) fail('bad_request', 'Save the key first');
  const secret = await secretOf(env, r!);
  if (code === 'google') {
    const local = env.APP_ENV === 'test' || env.APP_ENV === 'development'; let say = '';
    try {
      const a = await fetch((local && env.GOOGLE_TOKEN_URL) || 'https://oauth2.googleapis.com/token', { method: 'POST', signal: AbortSignal.timeout(10_000), headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'authorization_code', code: 'test', client_id: r!.public_id!, client_secret: secret, redirect_uri: 'https://zahi.pk/login/google' }).toString() });
      say = String(((await a.json()) as { error?: string }).error ?? '');
    } catch { fail('storage_unavailable', 'Google did not answer. Try again in a minute.'); }
    if (say !== 'invalid_grant') fail('validation_failed', say === 'redirect_uri_mismatch' ? 'In Google, add https://zahi.pk/login/google as an authorised redirect URI' : 'Google does not accept this client ID and secret');
  } else {
    if (!to) fail('bad_request', 'Your own account has no email address to send the test to');
    try { await counted(db, senderOf(code as MailCode, { id: r!.public_id ?? '', secret }, 'Zahi Bazaar', await mailFrom(db), env), r).send(to!, 'Zahi Bazaar: test email', 'Yeh test email hai. Email service theek chal rahi hai.', '<p style="font-family:Arial,sans-serif">Yeh test email hai. Email service theek chal rahi hai.</p>'); }
    catch (e) { throw new AppError('validation_failed', `The test email was not accepted. ${(e as Error & { say?: string }).say ?? 'The company did not answer.'}`); }   // only the owner sees the company's own words
  }
  await db`UPDATE outside_services SET tested_at = now() WHERE code = ${code}`;
}
export async function turn(db: Db, code: ServiceCode, on: boolean) {
  if (on && code !== 'google') await db`UPDATE outside_services SET enabled = false WHERE kind = 'email' AND code <> ${code}`;
  const [r] = await db`UPDATE outside_services SET enabled = ${on}, updated_at = now() WHERE code = ${code} RETURNING code`; if (!r) fail('bad_request', 'Save the key first');
}
