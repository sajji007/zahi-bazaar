// Emails with sign-in codes. The company that delivers them is chosen with EMAIL_PROVIDER; without a key nothing is sent and
// the website says so instead of pretending. The key is a server secret, never a setting in the database.
import type { Env } from '../env';

export interface EmailSender { name: string; send(to: string, subject: string, text: string, html: string): Promise<void> }

export type MailCode = 'resend' | 'brevo' | 'mailjet' | 'cloudflare';
const post = async (url: string, headers: Record<string, string>, body: unknown, ok: (j: any) => boolean = () => true) => {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  const j = await r.json().catch(() => null) as any;
  if (r.ok && ok(j)) return;
  // `message` goes to the log and never holds the answer itself (it can repeat the address); `say` is shown to the owner alone, when he tries the key out
  throw Object.assign(new Error(`email provider answered ${r.status}`), { say: `${r.status}: ${String(j?.message ?? j?.errors?.[0]?.message ?? j?.Messages?.[0]?.Errors?.[0]?.ErrorMessage ?? j?.ErrorMessage ?? '').slice(0, 200)}` });
};
/** How each company wants to be asked. `id` is the part that is not secret (Mailjet's API key, Cloudflare's account number). */
export function senderOf(code: MailCode, k: { id: string; secret: string }, name: string, email: string, env?: Env): EmailSender {
  const at = (u: string) => ((env?.APP_ENV === 'test' || env?.APP_ENV === 'development') && env.MAIL_TEST_URL ? `${env.MAIL_TEST_URL}/${code}` : u);
  return { name: code, send: (to, subject, text, html) => ({
    resend: () => post(at('https://api.resend.com/emails'), { authorization: `Bearer ${k.secret}` }, { from: `${name} <${email}>`, to: [to], subject, text, html }),
    brevo: () => post(at('https://api.brevo.com/v3/smtp/email'), { 'api-key': k.secret }, { sender: { name, email }, to: [{ email: to }], subject, textContent: text, htmlContent: html }),
    mailjet: () => post(at('https://api.mailjet.com/v3.1/send'), { authorization: `Basic ${btoa(`${k.id}:${k.secret}`)}` }, { Messages: [{ From: { Email: email, Name: name }, To: [{ Email: to }], Subject: subject, TextPart: text, HTMLPart: html }] }, (j) => j?.Messages?.[0]?.Status === 'success'),
    cloudflare: () => post(at(`https://api.cloudflare.com/client/v4/accounts/${k.id}/email/sending/send`), { authorization: `Bearer ${k.secret}` }, { from: { address: email, name }, to, subject, text, html }, (j) => j?.success === true && !j?.result?.permanent_bounces?.length),
  })[code]() };
}
const FROM = /^\s*(?:(.+?)\s*<)?([^<>\s]+@[^<>\s]+?)>?\s*$/;

/** Outbox for tests: what would have been sent. */
export const testOutbox: { to: string; subject: string; text: string }[] = [];

export function emailSender(env: Env): EmailSender | null {
  if (env.APP_ENV === 'test' && env.EMAIL_PROVIDER === 'test') return { name: 'test', async send(to, subject, text) { testOutbox.push({ to, subject, text }); } };
  if (env.EMAIL_PROVIDER === 'dev_console' && env.APP_ENV === 'development') return { name: 'dev_console', async send(_to, _s, text) { console.log(`[DEV EMAIL] ${text.split('\n')[0]}`); } };
  const key = env.EMAIL_API_KEY, m = FROM.exec(env.EMAIL_FROM ?? '');
  if (!key || !m) return null;
  const name = m[1]?.replace(/^"|"$/g, '') || 'Zahi Bazaar', email = m[2];
  if (env.EMAIL_PROVIDER === 'brevo' || env.EMAIL_PROVIDER === 'resend') return senderOf(env.EMAIL_PROVIDER, { id: '', secret: key }, name, email!, env);
  return null;
}

export function codeEmail(code: string, purpose: 'password_reset' | 'verify_email') {
  const en = purpose === 'password_reset' ? 'Use this code to set a new password' : 'Use this code to confirm your email address';
  const ur = purpose === 'password_reset' ? 'نیا پاس ورڈ لگانے کے لیے یہ کوڈ لکھیں' : 'اپنی ای میل کی تصدیق کے لیے یہ کوڈ لکھیں';
  const subject = `${code} is your Zahi Bazaar code`;
  const text = `Zahi Bazaar code: ${code}\n${en}. It works for 10 minutes.\n${ur}۔ کوڈ 10 منٹ تک کام کرے گا۔\nDo not share it with anyone. If you did not ask for it, ignore this email.`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:440px;margin:auto;padding:24px;color:#10254C">
<p style="font-size:18px;font-weight:bold;margin:0 0 16px">Zahi Bazaar</p><p style="margin:0">${en}. It works for 10 minutes.</p>
<p dir="rtl" lang="ur" style="margin:8px 0 0;line-height:2">${ur}۔ کوڈ 10 منٹ تک کام کرے گا۔</p>
<p style="font-size:32px;font-weight:bold;letter-spacing:8px;background:#F4F6FA;border-radius:10px;padding:16px;text-align:center;margin:20px 0">${code}</p>
<p style="font-size:13px;color:#5A6882;margin:0">Do not share it with anyone. If you did not ask for it, ignore this email.</p></div>`;
  return { subject, text, html };
}
