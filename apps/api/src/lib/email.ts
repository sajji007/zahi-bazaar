// Emails with sign-in codes. The company that delivers them is chosen with EMAIL_PROVIDER; without a key nothing is sent and
// the website says so instead of pretending. The key is a server secret, never a setting in the database.
import type { Env } from '../env';

export interface EmailSender { name: string; send(to: string, subject: string, text: string, html: string): Promise<void> }

const post = async (url: string, headers: Record<string, string>, body: unknown) => {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`email provider answered ${r.status}`);   // never the answer itself: it can repeat the address
};
const FROM = /^\s*(?:(.+?)\s*<)?([^<>\s]+@[^<>\s]+?)>?\s*$/;

/** Outbox for tests: what would have been sent. */
export const testOutbox: { to: string; subject: string; text: string }[] = [];

export function emailSender(env: Env): EmailSender | null {
  if (env.APP_ENV === 'test' && env.EMAIL_PROVIDER === 'test') return { name: 'test', async send(to, subject, text) { testOutbox.push({ to, subject, text }); } };
  if (env.EMAIL_PROVIDER === 'dev_console' && env.APP_ENV === 'development') return { name: 'dev_console', async send(_to, _s, text) { console.log(`[DEV EMAIL] ${text.split('\n')[0]}`); } };
  const key = env.EMAIL_API_KEY, m = FROM.exec(env.EMAIL_FROM ?? '');
  if (!key || !m) return null;
  const name = m[1]?.replace(/^"|"$/g, '') || 'Zahi Bazaar', email = m[2];
  if (env.EMAIL_PROVIDER === 'brevo') return { name: 'brevo', send: (to, subject, text, html) =>
    post('https://api.brevo.com/v3/smtp/email', { 'api-key': key }, { sender: { name, email }, to: [{ email: to }], subject, textContent: text, htmlContent: html }) };
  if (env.EMAIL_PROVIDER === 'resend') return { name: 'resend', send: (to, subject, text, html) =>
    post('https://api.resend.com/emails', { authorization: `Bearer ${key}` }, { from: `${name} <${email}>`, to: [to], subject, text, html }) };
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
