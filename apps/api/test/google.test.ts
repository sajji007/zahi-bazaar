// Log in with Google, against a stand-in for Google's token address on this machine: who gets in, who is asked, and what must never work.
import { createServer, type Server } from 'node:http';
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { setup, type Harness } from './helpers';

const S256 = (s: string) => createHash('sha256').update(s).digest('base64url'), ORIGIN = 'http://localhost:3000';
const VERIFIER = 'v'.repeat(43), NONCE = 'n'.repeat(43), WORD = 'w'.repeat(43);
let h: Harness, google: Server, says: Record<string, unknown> = {}, asked: URLSearchParams | null = null, status = 200;
beforeAll(async () => {
  google = createServer((q, r) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => { asked = new URLSearchParams(b); r.statusCode = status; r.end(JSON.stringify({ id_token: `x.${Buffer.from(JSON.stringify(says)).toString('base64url')}.x` })); }); });
  await new Promise<void>((ok) => google.listen(0, '127.0.0.1', ok));
  h = await setup('google'); Object.assign(h.env, { GOOGLE_CLIENT_ID: 'our-app', GOOGLE_CLIENT_SECRET: 'our-secret', GOOGLE_TOKEN_URL: `http://127.0.0.1:${(google.address() as { port: number }).port}/token` });
});
afterAll(async () => { google.close(); await h.close(); });
const post = (path: string, body: unknown) => h.call('POST', `/v1/auth${path}`, { body });
const person = (sub: string, email: string, more = {}) => { says = { iss: 'https://accounts.google.com', aud: 'our-app', exp: Date.now() / 1000 + 600, nonce: NONCE, sub, email, email_verified: true, name: 'Sana Bibi', ...more }; };
const come = (more = {}) => post('/google', { code: 'from-google', verifier: VERIFIER, nonce: NONCE, origin: ORIGIN, ...more });

it('a new customer gives only the mobile number, and is in at once the next time', async () => {
  person('g1', 'Sana@Gmail.com');
  const a = await come(); expect(a.json).toMatchObject({ step: 'phone', email: 'sana@gmail.com', name: 'Sana Bibi' });
  expect(Object.fromEntries(asked!)).toMatchObject({ code: 'from-google', code_verifier: VERIFIER, client_id: 'our-app', client_secret: 'our-secret', redirect_uri: `${ORIGIN}/login/google`, grant_type: 'authorization_code' });
  expect((await post('/google/new', { ticket: a.json.ticket, phone: '12345' })).status).toBe(422);
  const n = await post('/google/new', { ticket: a.json.ticket, phone: '03001112233' }); expect(n.json.step).toBe('done');
  expect((await h.call('GET', '/v1/auth/me', { token: n.json.accessToken })).json).toMatchObject({ user: { email: 'sana@gmail.com', phone: '+923001112233', google: true, has_password: false, full_name: 'Sana Bibi' }, roles: [{ role: 'customer' }] });
  expect((await h.call('POST', '/v1/auth/login', { body: { identifier: 'sana@gmail.com', password: '' } })).status).toBe(422); expect((await post('/login', { identifier: 'sana@gmail.com', password: 'Anything1' })).status).toBe(401);
  person('g1', 'new-address@gmail.com'); expect((await come()).json.step).toBe('done');   // the same person, even when the address at Google changed
  expect((await post('/google/new', { ticket: a.json.ticket, phone: '03001112234' })).status).toBe(409);
});
it('nobody gets into an account only because Google knows its unconfirmed address: the password is asked once', async () => {
  await post('/register', { fullName: 'Old Customer', email: 'old@gmail.com', phone: '03002223344', password: 'Bazaar2026' });
  person('g2', 'old@gmail.com'); const a = await come(); expect(a.json).toMatchObject({ step: 'password', account: 'old@gmail.com' }); expect(a.json.accessToken).toBeUndefined();
  expect((await post('/google/link', { ticket: a.json.ticket, password: 'Wrong2026' })).status).toBe(401);
  expect((await post('/google/link', { ticket: a.json.ticket, password: 'Bazaar2026' })).json.step).toBe('done'); expect((await come()).json.step).toBe('done');
  expect((await post('/login', { identifier: 'old@gmail.com', password: 'Bazaar2026' })).status).toBe(200);
  // the number of somebody else's account leads to that account's password, never into it
  person('g3', 'third@gmail.com'); const c = await come(), d = await post('/google/new', { ticket: c.json.ticket, phone: '03002223344' }); expect(d.status).toBe(409);
  await post('/register', { fullName: 'Number Only', phone: '03002223355', password: 'Bazaar2026' });
  const e = await post('/google/new', { ticket: c.json.ticket, phone: '03002223355' }); expect(e.json).toMatchObject({ step: 'password', account: '+923002223355' });
  for (let i = 0; i < 5; i++) await post('/google/link', { ticket: e.json.ticket, password: 'Wrong2026' }); expect((await post('/google/link', { ticket: e.json.ticket, password: 'Bazaar2026' })).status).toBe(429);
});
it('a confirmed Gmail address joins by itself; another mail company\'s address does not', async () => {
  for (const [mail, phone, step] of [['sure@gmail.com', '03003334401', 'done'], ['sure@example.com', '03003334402', 'password']] as const) {
    await post('/register', { fullName: 'Confirmed', email: mail, phone, password: 'Bazaar2026' }); await h.sql`UPDATE users SET email_verified_at = now() WHERE email = ${mail}`;
    person(`s-${mail}`, mail); expect((await come()).json.step, mail).toBe(step);
  }
});
it('staff and stopped accounts do not come in this way', async () => {
  const s = await h.user({ name: 'Helper', roles: [{ role: 'support_agent' }] }); await h.sql`UPDATE users SET google_sub = 'g-staff' WHERE id = ${s.id}`;
  person('g-staff', 'staff@gmail.com'); const a = await come(); expect(a.status).toBe(403); expect(a.json.error.details).toMatchObject({ portal: 'admin' });
  await h.sql`UPDATE users SET status = 'suspended' WHERE google_sub = 'g1'`; person('g1', 'sana@gmail.com'); expect((await come()).status).toBe(403); await h.sql`UPDATE users SET status = 'active' WHERE google_sub = 'g1'`;
});
it('answers that are not meant for us, old, for another visit or unconfirmed are refused', async () => {
  for (const wrong of [{ aud: 'another-app' }, { iss: 'https://evil.example' }, { exp: Date.now() / 1000 - 5 }, { nonce: 'x'.repeat(43) }, { sub: '' }]) { person('g1', 'sana@gmail.com', wrong); expect((await come()).status, JSON.stringify(wrong)).toBe(401); }
  person('g1', 'sana@gmail.com', { email_verified: false }); expect((await come()).status).toBe(403);
  person('g1', 'sana@gmail.com'); expect((await come({ origin: 'https://evil.example' })).status).toBe(422); status = 400; expect((await come()).status).toBe(401); status = 200;
  for (const t of ['x'.repeat(40), 'v1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAAAA']) expect((await post('/google/new', { ticket: t, phone: '03009998877' })).status).toBe(401);
});
it('the Android app gets the login only with its own word, once, and not late', async () => {
  person('g1', 'sana@gmail.com'); const go = async () => { const r = await come({ app: S256(WORD) }); expect(r.json).toEqual({ step: 'app', code: expect.any(String) }); return r.json.code as string; };
  expect((await post('/google/claim', { code: await go(), secret: 'z'.repeat(43) })).status).toBe(401);
  const code = await go(), ok = await post('/google/claim', { code, secret: WORD }); expect(ok.status).toBe(200); expect((await h.call('GET', '/v1/auth/me', { token: ok.json.accessToken })).status).toBe(200);
  expect((await post('/google/claim', { code, secret: WORD })).status).toBe(401);
  const late = await go(); await h.sql`UPDATE login_handoffs SET expires_at = now() - interval '1 second'`; expect((await post('/google/claim', { code: late, secret: WORD })).status).toBe(401);
});
it('the button needs the keys, and the owner can switch it off', async () => {
  expect((await h.call('GET', '/v1/config')).json.google).toEqual({ clientId: 'our-app', authUrl: 'https://accounts.google.com/o/oauth2/v2/auth' }); expect((await h.call('GET', '/v1/config')).text).not.toContain('our-secret');
  await h.sql`UPDATE feature_flags SET enabled = false WHERE key = 'google_login'`; expect((await come()).json.error.code).toBe('feature_disabled'); await h.sql`UPDATE feature_flags SET enabled = true WHERE key = 'google_login'`;
  delete h.env.GOOGLE_CLIENT_SECRET; expect((await h.call('GET', '/v1/config')).json.google).toBeNull(); expect((await come()).json.error.code).toBe('feature_disabled');
});
