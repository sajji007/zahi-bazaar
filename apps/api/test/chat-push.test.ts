// Chat between customer and shop; phone notifications (a stand-in for a phone really decrypts what the server sends).
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { sellerWithProduct, setup, type Harness, type TestUser } from './helpers';
import { runJobs } from '../src/services/jobs';
import { pushHostAllowed } from '../src/lib/webpush';
import { fromB64Url, toB64Url } from '../src/lib/crypto';

let h: Harness, admin: TestUser, s: Awaited<ReturnType<typeof sellerWithProduct>>, srv: Server, port = 0;
const got: { headers: Record<string, unknown>; body: Buffer; url: string }[] = []; let answer = 201;
beforeAll(async () => {
  h = await setup('chat'); admin = await h.user({ roles: [{ role: 'super_admin' }] }); s = await sellerWithProduct(h, admin);
  srv = createServer((q, r) => { const b: Buffer[] = []; q.on('data', (x) => b.push(x)); q.on('end', () => { got.push({ headers: q.headers, body: Buffer.concat(b), url: q.url! }); r.statusCode = answer; r.end(); }); });
  await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok)); port = (srv.address() as { port: number }).port;
});
afterAll(async () => { srv.close(); await h.close(); });
const slug = async () => (await h.sql`SELECT slug FROM stores WHERE seller_id = ${s.sellerId}`)[0].slug as string;

it('a customer and a shop write to each other; nobody else can read it or even see that it exists', async () => {
  const c = await h.user({ name: 'Ayesha' }), other = await h.user({ name: 'Stranger' }), z = await sellerWithProduct(h, admin);
  const id = (await h.call('POST', '/v1/chats', { token: c.token, body: { storeSlug: await slug() } })).json.id as string;
  expect((await h.call('POST', '/v1/chats', { token: c.token, body: { storeSlug: await slug() } })).json.id).toBe(id);
  const say = (t: string, body: string, extra = {}) => h.call('POST', `/v1/chats/${id}`, { token: t, body: { body, ...extra } });
  const [pr] = await h.sql`SELECT slug FROM products WHERE id = ${s.productId}`;
  expect((await say(c.token, 'Yeh kab tak mil jayega?', { productSlug: pr.slug })).status).toBe(201); expect((await say(c.token, 'Jaldi chahiye')).status).toBe(201);
  const list = (await h.call('GET', `/v1/chats?sellerId=${s.sellerId}`, { token: s.owner.token })).json.chats;
  expect(list[0]).toMatchObject({ id, name: 'Ayesha', unread: 2, last_text: 'Jaldi chahiye' });
  // one notification for two messages
  expect((await h.sql`SELECT count(*)::int AS n FROM notifications WHERE user_id = ${s.owner.id} AND event = 'chat.message'`)[0].n).toBe(1);
  const read = await h.call('GET', `/v1/chats/${id}`, { token: s.owner.token }); expect(read.json).toMatchObject({ shop: true, name: 'Ayesha' }); expect(read.json.messages[0].product_slug).toBe(pr.slug);
  expect((await say(s.owner.token, 'Aaj shaam tak')).json.message.from_shop).toBe(true);
  const back = await h.call('GET', `/v1/chats/${id}?after=${read.json.messages[1].id}`, { token: c.token }); expect(back.json.messages.map((m: { body: string }) => m.body)).toEqual(['Aaj shaam tak']);
  expect((await h.call('GET', '/v1/chats', { token: c.token })).json.chats[0].unread).toBe(0);
  for (const t of [other.token, z.owner.token, admin.token]) { expect((await h.call('GET', `/v1/chats/${id}`, { token: t })).status).toBe(404); expect((await say(t, 'x')).status).toBe(404); }
  expect((await h.call('GET', `/v1/chats?sellerId=${s.sellerId}`, { token: z.owner.token })).status).toBe(403); expect((await h.call('GET', `/v1/chats/${id}`)).status).toBe(401);
  expect((await h.call('POST', '/v1/chats', { token: s.owner.token, body: { storeSlug: await slug() } })).status).toBe(409);
  const block = (t: string, blocked: boolean) => h.call('POST', `/v1/chats/${id}/block`, { token: t, body: { blocked } }), look = async (t: string) => (await h.call('GET', `/v1/chats/${id}`, { token: t })).json;
  // the customer blocks the shop: neither can write, the shop cannot lift it, and no news reaches the customer
  expect((await block(other.token, true)).status).toBe(404);
  expect((await block(c.token, true)).json).toEqual({ blocked: true, blockedByMe: true });
  const news = async () => (await h.sql`SELECT count(*)::int AS n FROM notifications WHERE user_id = ${c.id} AND event = 'chat.message'`)[0].n, before = await news();
  expect((await say(s.owner.token, 'hello')).status).toBe(403); expect((await say(c.token, 'hello')).status).toBe(403); expect(await news()).toBe(before);
  expect(await look(s.owner.token)).toMatchObject({ blocked: true, blockedByMe: false }); expect(await look(c.token)).toMatchObject({ blocked: true, blockedByMe: true });
  expect((await block(s.owner.token, false)).json).toEqual({ blocked: true, blockedByMe: false }); expect((await say(s.owner.token, 'hello')).status).toBe(403);
  // the shop closes it too; the customer lifting his own block does not lift the shop's
  expect((await block(s.owner.token, true)).status).toBe(200); expect((await block(c.token, false)).json).toEqual({ blocked: true, blockedByMe: false }); expect((await say(c.token, 'hello')).status).toBe(403);
  expect((await block(s.owner.token, false)).json).toEqual({ blocked: false, blockedByMe: false }); expect((await say(c.token, 'hello')).status).toBe(201); expect((await say(s.owner.token, 'hello')).status).toBe(201);
});

it('a phone gets an encrypted message it can read; a phone that is gone is forgotten', async () => {
  const phone = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', phone.publicKey) as ArrayBuffer), auth = crypto.getRandomValues(new Uint8Array(16));
  const sub = { endpoint: `http://127.0.0.1:${port}/phone1`, p256dh: toB64Url(pub), auth: toB64Url(auth) };
  expect((await h.call('POST', '/v1/push/subscribe', { body: sub })).status).toBe(401);
  expect((await h.call('POST', '/v1/push/subscribe', { token: s.owner.token, body: { ...sub, endpoint: 'https://evil.example/x' } })).status).toBe(422);
  expect((await h.call('POST', '/v1/push/subscribe', { token: s.owner.token, body: sub })).status).toBe(201);
  const key = (await h.call('GET', '/v1/push/key')).json.key as string; expect((await h.call('GET', '/v1/push/key')).json.key).toBe(key); expect(fromB64Url(key).length).toBe(65);
  await runJobs(h.sql, 100, h.env); got.length = 0;
  expect((await h.call('POST', '/v1/push/test', { token: s.owner.token })).status).toBe(200);
  await runJobs(h.sql, 5, h.env, 'notification.deliver'); expect(got.length).toBe(1);
  // the signature is ours and for this push service
  const [, tok, k] = /^vapid t=([^,]+), k=(.+)$/.exec(String(got[0].headers.authorization))!; expect(k).toBe(key);
  const [a, b, sig] = tok.split('.'), vk = await crypto.subtle.importKey('raw', fromB64Url(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, vk, fromB64Url(sig), new TextEncoder().encode(`${a}.${b}`))).toBe(true);
  expect(JSON.parse(new TextDecoder().decode(fromB64Url(b))).aud).toBe(`http://127.0.0.1:${port}`);
  // what the phone does: derive the same key from its own secret and open the message
  const m = new Uint8Array(got[0].body), salt = m.slice(0, 16), sPub = m.slice(21, 21 + m[20]), ct = m.slice(21 + m[20]), T = (x: string) => new TextEncoder().encode(x);
  const hk = async (sa: Uint8Array, ikm: Uint8Array, info: Uint8Array, n: number) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sa as never, info: info as never }, await crypto.subtle.importKey('raw', ikm as never, 'HKDF', false, ['deriveBits']), n * 8));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', sPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []) } as never, phone.privateKey, 256));
  const ikm = await hk(auth, shared, new Uint8Array([...T('WebPush: info\0'), ...pub, ...sPub]), 32);
  const pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: await hk(salt, ikm, T('Content-Encoding: nonce\0'), 12) as never }, await crypto.subtle.importKey('raw', await hk(salt, ikm, T('Content-Encoding: aes128gcm\0'), 16) as never, 'AES-GCM', false, ['decrypt']), ct));
  expect(pt.at(-1)).toBe(2); expect(JSON.parse(new TextDecoder().decode(pt.slice(0, -1)))).toMatchObject({ title: 'Zahi Bazaar', url: '/account' });
  answer = 410; await h.call('POST', '/v1/push/test', { token: s.owner.token }); await runJobs(h.sql, 5, h.env, 'notification.deliver');
  expect((await h.sql`SELECT count(*)::int AS n FROM push_subscriptions`)[0].n).toBe(0);
});
it('only the browser makers\' own push services are called', () => {
  for (const ok of ['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-by3p.notify.windows.com/w/?token=x']) expect(pushHostAllowed(ok)).toBe(true);
  for (const no of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.pk/x', 'https://127.0.0.1/x', 'http://127.0.0.1/x', 'https://a@fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'nonsense']) expect(pushHostAllowed(no)).toBe(false);
});
it('an order needs an account, and nobody can switch that off by mistake', async () => {
  const t = await h.user({ roles: [{ role: 'super_admin' }] });
  const r = await h.call('PUT', '/v1/admin/features/guest_checkout', { token: t.token, body: { enabled: true, reason: 'try' } }); expect(r.status, r.text).toBe(409);
  const o = await h.call('POST', '/v1/checkout/place', { headers: { 'idempotency-key': 'k-guest-1234567' }, body: { items: [{ variantId: s.variantId, qty: 1, method: 'seller_delivery' }], paymentMethod: 'cod', guest: { name: 'Guest', phone: '03012223334', cityId: h.ids.kpt, line1: 'Street 1' } } });
  expect([401, 403]).toContain(o.status); expect(o.json.error.message).toMatch(/log in|create an account/i);
});
