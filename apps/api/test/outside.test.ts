// The owner's page for email companies and Google: keys go in and never come out, nothing is switched on that does not work, one company sends at a time.
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { setup, type Harness, type TestUser } from './helpers';
let h: Harness, admin: TestUser, srv: Server, got: { url: string; auth: string; body: any }[] = [], answer: [number, unknown] = [200, {}];
beforeAll(async () => {
  srv = createServer((q, r) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => { got.push({ url: q.url!, auth: String(q.headers.authorization ?? q.headers['api-key'] ?? ''), body: b.startsWith('{') ? JSON.parse(b) : Object.fromEntries(new URLSearchParams(b)) }); r.statusCode = answer[0]; r.end(JSON.stringify(answer[1])); }); });
  await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok)); const base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  h = await setup('outside'); Object.assign(h.env, { EMAIL_PROVIDER: undefined, MAIL_TEST_URL: base, GOOGLE_TOKEN_URL: `${base}/google` }); admin = await h.user({ name: 'Owner', roles: [{ role: 'super_admin' }] });
  await h.sql`UPDATE users SET email = 'owner@zahi.pk' WHERE id = ${admin.id}`; await h.call('POST', '/v1/auth/register', { body: { fullName: 'Forgetful', email: 'f@example.com', phone: '03004440001', password: 'Bazaar2026' } });
});
afterAll(async () => { srv.close(); await h.close(); });
const save = (c: string, body: object, t = admin) => h.call('PUT', `/v1/admin/outside/${c}`, { token: t.token, body }), flip = (c: string, on: boolean, t = admin) => h.call('POST', `/v1/admin/outside/${c}/switch`, { token: t.token, body: { on } });
const config = async () => (await h.call('GET', '/v1/config')).json, forgot = () => h.call('POST', '/v1/auth/password/forgot', { body: { email: 'f@example.com' } });

it('no key, no emails; a key that does not work cannot be switched on', async () => {
  expect((await config()).emailCodes).toBe(false); expect((await forgot()).json.error.code).toBe('feature_disabled'); expect((await flip('resend', true)).status).toBe(400);
  expect((await save('resend', { secret: 're_first_key_123' })).status).toBe(200); expect((await config()).emailCodes).toBe(false);
  answer = [403, { message: 'The zahi.pk domain is not verified' }]; const no = await flip('resend', true); expect(no.status).toBe(422); expect(no.json.error.message).toContain('not verified'); expect((await config()).emailCodes).toBe(false);
});
it('each company is asked the way it wants, and only the last one switched on sends', async () => {
  const want: [string, object, object, string, (b: any) => unknown[]][] = [
    ['resend', { secret: 're_first_key_123' }, { id: 'x' }, 'Bearer re_first_key_123', (b) => [b.from, b.to[0]]],
    ['brevo', { secret: 'xkeysib-12345678' }, { messageId: 'x' }, 'xkeysib-12345678', (b) => [`${b.sender.name} <${b.sender.email}>`, b.to[0].email]],
    ['mailjet', { publicId: 'public12', secret: 'private12' }, { Messages: [{ Status: 'success' }] }, `Basic ${btoa('public12:private12')}`, (b) => [`${b.Messages[0].From.Name} <${b.Messages[0].From.Email}>`, b.Messages[0].To[0].Email]],
    ['cloudflare', { publicId: 'a'.repeat(32), secret: 'cf-token-123' }, { success: true, result: { permanent_bounces: [] } }, 'Bearer cf-token-123', (b) => [`${b.from.name} <${b.from.address}>`, b.to]]];
  for (const [c, key, ok, auth, look] of want) {
    answer = [200, ok]; expect((await save(c, key)).status, c).toBe(200); got = []; const on = await flip(c, true); expect(on.json, on.text).toEqual({ ok: true, sentTo: 'owner@zahi.pk' });
    expect(got).toHaveLength(1); expect(got[0]).toMatchObject({ url: `/${c}`, auth }); expect(look(got[0]!.body)).toEqual(['Zahi Bazaar <no-reply@zahi.pk>', 'owner@zahi.pk']);
    await h.sql`DELETE FROM otp_challenges`; got = []; expect((await forgot()).status).toBe(200); expect(got.map((g) => g.url)).toEqual([`/${c}`]); expect(look(got[0]!.body)[1]).toBe('f@example.com');
    expect((await h.sql`SELECT code FROM outside_services WHERE enabled`).map((r) => r.code)).toEqual([c]);
  }
  expect((await config()).emailCodes).toBe(true);
  answer = [200, { Messages: [{ Status: 'error', Errors: [{ ErrorMessage: 'sender not allowed' }] }] }]; expect((await flip('mailjet', true)).status).toBe(422); expect((await h.sql`SELECT code FROM outside_services WHERE enabled`)[0]!.code).toBe('cloudflare');   // a failed change leaves the working one on
  expect((await flip('cloudflare', false)).status).toBe(200); expect((await config()).emailCodes).toBe(false);
});
it('counts what went out and what is left, warns once at four fifths and once at the end, and the owner writes his own plan', async () => {
  const page = async () => (await h.call('GET', '/v1/admin/outside', { token: admin.token })).json, of = async (c: string) => (await page()).usage.find((u: { code: string }) => u.code === c);
  expect(await of('resend')).toMatchObject({ today: 2, month: 2, failed_today: 1 }); expect(await of('mailjet')).toMatchObject({ today: 2, failed_today: 1 }); expect((await page()).limits).toMatchObject({ resend: { day: 100, month: 3000 }, cloudflare: { day: null, month: 3000 } });
  const plan = (day: number, month: number, t = admin) => h.call('PUT', '/v1/admin/outside/resend/plan', { token: t.token, body: { day, month } }); expect((await plan(5, 0)).status).toBe(200); expect((await page()).limits.resend).toEqual({ day: 5, month: null });
  answer = [200, { id: 'x' }]; await flip('resend', true); await h.sql`DELETE FROM notifications`; const warned = async () => (await h.sql`SELECT title FROM notifications WHERE event = 'staff.mail' ORDER BY created_at`).map((r) => r.title);
  for (const n of [4, 5, 6]) { await h.sql`DELETE FROM otp_challenges`; await forgot(); expect((await of('resend')).today).toBe(n); if (n === 4) expect(await warned()).toEqual(['Email ki had qareeb hai']); }
  expect(await warned()).toEqual(['Email ki had qareeb hai', 'Email ki had poori ho gayi']);
  await h.sql`INSERT INTO outside_usage VALUES ('resend', (now() AT TIME ZONE 'Asia/Karachi')::date - 40, 500, 0)`; expect(await of('resend')).toMatchObject({ month: 6, total: 506 });
  expect((await plan(-1, 5)).status).toBe(422); expect((await h.call('PUT', '/v1/admin/outside/google/plan', { token: admin.token, body: { day: 1, month: 1 } })).status).toBe(404); expect(JSON.stringify(await h.sql`SELECT * FROM outside_usage`)).not.toContain('@');
  await flip('resend', false);
});
it('Google: wrong keys are refused, right ones show the button', async () => {
  expect((await save('google', { publicId: 'not-a-client', secret: 'GOCSPX-12345' })).status).toBe(422); expect((await save('google', { publicId: '12-ab.apps.googleusercontent.com', secret: 'GOCSPX-12345' })).status).toBe(200);
  answer = [401, { error: 'invalid_client' }]; expect((await flip('google', true)).status).toBe(422); expect((await config()).google).toBeNull();
  answer = [400, { error: 'invalid_grant' }]; expect((await flip('google', true)).status).toBe(200); expect((await config()).google.clientId).toBe('12-ab.apps.googleusercontent.com');
  await flip('google', false); expect((await config()).google).toBeNull();
});
it('keys never come out, are encrypted, not in the backup, and only the Super Admin gets here', async () => {
  const all = (await h.call('GET', '/v1/admin/outside', { token: admin.token })).text + JSON.stringify(await config()) + JSON.stringify(await h.sql`SELECT * FROM audit_logs`) + JSON.stringify(await h.sql`SELECT * FROM outside_services`);
  for (const k of ['re_first_key_123', 'xkeysib-12345678', 'private12', 'cf-token-123', 'GOCSPX-12345']) expect(all).not.toContain(k);
  const { backupTables, BACKUP_SKIP } = await import('../src/modules/backup'); expect((await backupTables(h.sql)).filter((t) => !BACKUP_SKIP.has(t))).not.toContain('outside_services');
  await h.sql`INSERT INTO roles (code, name_en) VALUES ('job_set', 'Settings')`; await h.sql`INSERT INTO role_permissions VALUES ('job_set', 'settings.manage')`; const s = await h.user({ name: 'S', roles: [{ role: 'job_set' }] }), c = await h.user({ name: 'C' });
  for (const u of [s, c]) { expect((await h.call('GET', '/v1/admin/outside', { token: u.token })).status).toBe(403); expect((await save('resend', { secret: 're_evil_key_123' }, u)).status).toBe(403); expect((await flip('resend', true, u)).status).toBe(403); expect((await h.call('PUT', '/v1/admin/outside/from', { token: u.token, body: { email: 'e@vil.example' } })).status).toBe(403); }
  expect((await h.call('DELETE', '/v1/admin/outside/brevo', { token: admin.token })).status).toBe(200); expect((await h.sql`SELECT 1 FROM outside_services WHERE code = 'brevo'`)).toHaveLength(0);
});
it('every table is closed to the database\'s own web address', async () => {
  expect((await h.sql`SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND NOT relrowsecurity`).map((r) => r.relname)).toEqual([]);
});
