// Email accounts: sign-up, codes, forgotten password, changing the email, and the two separate login doors.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { setup, type Harness } from './helpers';
import { emailSender, testOutbox } from '../src/lib/email';
import type { Env } from '../src/env';

let h: Harness;
beforeAll(async () => { h = await setup('email'); });
afterAll(async () => { await h.close(); });
const post = (path: string, body: unknown, token?: string) => h.call('POST', `/v1/auth${path}`, { body, token });
const lastCode = (to: string) => /\d{6}/.exec(testOutbox.filter((m) => m.to === to).at(-1)!.text)![0];

it('sign up with email, confirm it with the code, sign in with it', async () => {
  const r = await post('/register', { fullName: 'Email Person', email: 'Person@Example.com', phone: '03007770001', password: 'Bazaar2026' }); expect(r.status, r.text).toBe(201);
  const t = r.json.accessToken as string;
  expect((await post('/email/request', { email: 'person@example.com' }, t)).status).toBe(200);
  const code = lastCode('person@example.com'), wrong = code === '000000' ? '111111' : '000000';
  expect((await post('/email/confirm', { email: 'person@example.com', code: wrong }, t)).status).toBe(403);
  expect((await post('/email/confirm', { email: 'person@example.com', code }, t)).status).toBe(200);
  expect((await h.call('GET', '/v1/auth/me', { token: t })).json.user.email_verified_at).toBeTruthy();
  expect((await post('/login', { identifier: 'PERSON@example.com', password: 'Bazaar2026', portal: 'shop' })).status).toBe(200);
});
it('forgotten password: a code by email sets a new one, ends old sessions, and never tells whether an account exists', async () => {
  const old = (await post('/login', { identifier: 'person@example.com', password: 'Bazaar2026' })).json.accessToken as string;
  const n = testOutbox.length, no = await post('/password/forgot', { email: 'nobody@example.com' }), yes = await post('/password/forgot', { email: 'person@example.com' });
  expect([no.status, no.text]).toEqual([yes.status, yes.text]); expect(testOutbox.length).toBe(n + 1);
  const code = lastCode('person@example.com'), reset = (c: string) => post('/password/reset', { identifier: 'Person@example.com', code: c, newPassword: 'NewBazaar2026' });
  expect((await reset(code === '000000' ? '111111' : '000000')).status).toBe(401);
  expect((await reset(code)).status).toBe(200); expect((await reset(code)).status).toBe(401);
  expect((await h.call('GET', '/v1/auth/me', { token: old })).status).toBe(401);
  expect((await post('/login', { identifier: 'person@example.com', password: 'Bazaar2026' })).status).toBe(401);
  expect((await post('/login', { identifier: 'person@example.com', password: 'NewBazaar2026' })).status).toBe(200);
});
it('the email of an account changes only with the password, and never to somebody else\'s address', async () => {
  const u = await h.user({ name: 'Phone Only' });
  expect((await post('/email/request', { email: 'new@example.com' }, u.token)).status).toBe(403);
  await post('/register', { fullName: 'Second', email: 'second@example.com', phone: '03007770002', password: 'Bazaar2026' });
  const second = (await post('/login', { identifier: 'second@example.com', password: 'Bazaar2026' })).json.accessToken as string;
  expect((await post('/email/request', { email: 'person@example.com', password: 'Bazaar2026' }, second)).status).toBe(409);
  expect((await post('/email/request', { email: 'moved@example.com', password: 'Bazaar2026' }, second)).status).toBe(200);
  // a code sent to one address cannot confirm another
  expect((await post('/email/confirm', { email: 'other@example.com', code: lastCode('moved@example.com') }, second)).status).toBe(403);
  expect((await post('/email/confirm', { email: 'moved@example.com', code: lastCode('moved@example.com') }, second)).status).toBe(200);
  expect((await post('/login', { identifier: 'moved@example.com', password: 'Bazaar2026' })).status).toBe(200);
});
it('three codes in 15 minutes at most', async () => {
  await post('/register', { fullName: 'Third', email: 'third@example.com', phone: '03007770003', password: 'Bazaar2026' });
  const n = testOutbox.length; for (let i = 0; i < 4; i++) expect((await post('/password/forgot', { email: 'third@example.com' })).status).toBe(200);
  expect(testOutbox.length).toBe(n + 3);
});
it('two doors: staff only on the admin page, customers and shops only on the shop page', async () => {
  await post('/register', { fullName: 'Boss', email: 'boss@example.com', phone: '03007770004', password: 'Bazaar2026' });
  await h.sql`INSERT INTO user_roles (user_id, role_code) SELECT id, 'super_admin' FROM users WHERE email = 'boss@example.com'`;
  const go = (identifier: string, portal: string, password = 'Bazaar2026') => post('/login', { identifier, password, portal });
  expect((await go('boss@example.com', 'admin')).json).toMatchObject({ mfaRequired: true });
  const shop = await go('boss@example.com', 'shop'); expect([shop.status, shop.json.error.details]).toEqual([403, { portal: 'admin' }]); expect(shop.json.accessToken).toBeUndefined();
  const cust = await go('moved@example.com', 'admin'), nobody = await go('nobody@example.com', 'admin');
  expect([cust.status, cust.json.error.message]).toEqual([nobody.status, nobody.json.error.message]);
});
it('no key, no emails: the website is told, and nothing pretends to be sent', () => {
  const env = (e: Partial<Env>) => ({ APP_ENV: 'production', JWT_SECRET: '', DATA_ENCRYPTION_KEY: '', ...e }) as Env;
  expect(emailSender(env({}))).toBeNull(); expect(emailSender(env({ EMAIL_PROVIDER: 'brevo', EMAIL_FROM: 'a@b.pk' }))).toBeNull(); expect(emailSender(env({ EMAIL_PROVIDER: 'test' }))).toBeNull(); expect(emailSender(env({ EMAIL_PROVIDER: 'dev_console' }))).toBeNull();
  expect(emailSender(env({ EMAIL_PROVIDER: 'brevo', EMAIL_API_KEY: 'k', EMAIL_FROM: 'Zahi Bazaar <no-reply@zahi.pk>' }))?.name).toBe('brevo');
});
