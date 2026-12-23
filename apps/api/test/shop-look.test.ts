// The shop's own look, orders with their items, the customer's record, blocking, items put first; and the start from zero.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { customerWithAddress, openCity, sellerWithProduct, setup, totpAt, type Harness, type TestUser } from './helpers';
import { shopPeople } from '../src/services/core';
import { freshStart, KEEP, PARTLY, WIPE } from '../src/db/fresh-start';

const OFFICIAL = 'a0000000-0000-4000-8000-000000000001';
let h: Harness, admin: TestUser, s: Awaited<ReturnType<typeof sellerWithProduct>>, c: Awaited<ReturnType<typeof customerWithAddress>>;
beforeAll(async () => { h = await setup('shoplook'); admin = await h.user({ roles: [{ role: 'super_admin' }] }); s = await sellerWithProduct(h, admin); await openCity(h); c = await customerWithAddress(h); });
afterAll(async () => { await h.close(); });
const store = (body: unknown, token = s.owner.token) => h.call('PATCH', `/v1/seller/${s.sellerId}/store`, { token, body });
const slug = async () => (await h.sql`SELECT slug FROM stores WHERE seller_id = ${s.sellerId}`)[0].slug as string;
const order = (qty = 1) => h.call('POST', '/v1/checkout/place', { token: c.cust.token, headers: { 'idempotency-key': crypto.randomUUID() }, body: { items: [{ variantId: s.variantId, qty, method: 'seller_delivery' }], addressId: c.addressId, paymentMethod: 'cod' } });

it('banner, pictures, colour and notice are saved, shown to everybody and taken off again', async () => {
  const k = (n: string) => `public/sellers/${s.sellerId}/store_photo/${n}.webp`;
  expect((await store({ bannerKey: k('b'), photoKeys: [k('1'), k('2')], color: '#0A7D4F', notice: 'Aaj 9 baje tak khuli hai' })).status).toBe(200);
  const pub = (await h.call('GET', `/v1/stores/${await slug()}`)).json.store;
  expect(pub).toMatchObject({ banner_key: k('b'), photo_keys: [k('1'), k('2')], notice: 'Aaj 9 baje tak khuli hai' }); expect(pub.theme.primary).toBe('#0A7D4F');
  // somebody else's picture, a private file, or too many pictures
  for (const bad of [{ bannerKey: 'public/sellers/00000000-0000-4000-8000-000000000009/x.webp' }, { logoKey: `private/sellers/${s.sellerId}/cnic.jpg` }, { photoKeys: Array(7).fill(k('1')) }, { color: 'red' }]) expect((await store(bad)).status).toBe(422);
  expect((await store({ name: 'New Name' })).status).toBe(200); expect((await h.call('GET', `/v1/stores/${await slug()}`)).json.store.banner_key).toBe(k('b'));
  await store({ bannerKey: null, photoKeys: [], notice: '' });
  expect((await h.call('GET', `/v1/stores/${await slug()}`)).json.store).toMatchObject({ banner_key: null, photo_keys: [], notice: null });
});

it('the order list says what to pack and how the customer took earlier orders; a blocked customer cannot order here', async () => {
  const o = await order(2); expect(o.status, o.text).toBe(201);
  const l = (await h.call('GET', `/v1/seller/${s.sellerId}/orders`, { token: s.owner.token })).json.orders;
  expect(l[0].items).toMatchObject([{ title: 'Test Phone Charger', qty: 2 }]); expect(l[0]).toMatchObject({ took: 0, refused: 0, blocked: false });
  // the customer refuses the first parcel; the shop sees it on the next order
  const st = (body: unknown) => h.call('POST', `/v1/seller/${s.sellerId}/orders/${l[0].id}/status`, { token: s.owner.token, body });
  for (const to of ['confirmed', 'preparing', 'assigned_for_delivery']) expect((await st({ to })).status).toBe(200);
  expect((await st({ to: 'delivery_failed', failedReason: 'customer_refused' })).status).toBe(200); expect((await order()).status).toBe(201);
  expect((await h.call('GET', `/v1/seller/${s.sellerId}/orders?status=pending`, { token: s.owner.token })).json.orders[0]).toMatchObject({ took: 0, refused: 1 });
  const other = await sellerWithProduct(h, admin), url = `/v1/seller/${s.sellerId}/orders/${l[0].id}/block`;
  expect((await h.call('POST', url, { token: other.owner.token, body: { blocked: true } })).status).toBe(403);
  expect((await h.call('POST', `/v1/seller/${other.sellerId}/orders/${l[0].id}/block`, { token: other.owner.token, body: { blocked: true } })).status).toBe(404);
  expect((await h.call('POST', url, { token: s.owner.token, body: { blocked: true } })).status).toBe(200);
  const no = await order(); expect(no.status).toBeGreaterThanOrEqual(400); expect(no.json.error.message).toMatch(/not taking orders/);
  await h.call('POST', url, { token: s.owner.token, body: { blocked: false } }); expect((await order()).status).toBe(201);
});

it('items put first stand first, eight at most', async () => {
  const pin = (pinned: boolean) => h.call('POST', `/v1/seller/${s.sellerId}/products/${s.productId}/pin`, { token: s.owner.token, body: { pinned } });
  expect((await pin(true)).json.pinned).toBe(true); expect((await pin(false)).status).toBe(200);
  const other = await sellerWithProduct(h, admin);
  expect((await h.call('POST', `/v1/seller/${other.sellerId}/products/${s.productId}/pin`, { token: other.owner.token, body: { pinned: true } })).status).toBe(404);
  await h.sql`INSERT INTO products (seller_id, store_id, category_id, title_en, slug, pinned_at) SELECT seller_id, store_id, category_id, title_en, slug || g, now() FROM products, generate_series(1, 8) g WHERE id = ${s.productId}`;
  expect((await pin(true)).status).toBe(409);
});

it('news about the Official Store reaches the Super Admin', async () => {
  expect(await shopPeople(h.sql as never, OFFICIAL)).toContain(admin.id); expect(await shopPeople(h.sql as never, s.sellerId)).toEqual([s.owner.id]);
});

const news = async (kind: string) => (await h.sql`SELECT title, body, data FROM notifications WHERE user_id = ${admin.id} AND event = ${`staff.${kind}`} ORDER BY created_at DESC`) as unknown as { title: string; body: string; data: { link: string } }[];
const flag = (key: string, enabled: boolean) => h.sql`UPDATE feature_flags SET enabled = ${enabled} WHERE key = ${key}`;
const decide = (id: string, action: string, token = admin.token) => h.call('POST', `/v1/admin/sellers/${id}/decision`, { token, body: { action, reason: 'test reason' } });

it('the owner is told about shops, orders, deletions, new accounts; each kind has its own switch', async () => {
  const z = await sellerWithProduct(h, admin);
  expect((await news('new_sellers'))[0]).toMatchObject({ title: 'Nayi dukaan ki darkhwast', data: { link: '/admin/sellers' } }); expect((await news('orders')).length).toBe(3); expect((await news('products')).length).toBeGreaterThan(0);
  expect((await decide(z.sellerId, 'suspend')).status).toBe(200); expect((await news('seller_changes'))[0].title).toBe('Dukaan rok di gayi');
  await h.call('POST', '/v1/auth/register', { body: { fullName: 'Naya Banda', email: 'naya@example.com', password: 'Achha-Password-9' } }); expect((await news('customers'))[0].body).toMatch(/Naya Banda/);
  await flag('alert_support', false); await h.call('POST', '/v1/support/tickets', { token: c.cust.token, body: { category: 'other', subject: 'Madad', message: 'Kuch masla hai' } }); expect((await news('support')).length).toBe(0);
  await flag('alert_support', true); await h.call('POST', '/v1/support/tickets', { token: c.cust.token, body: { category: 'other', subject: 'Madad', message: 'Kuch masla hai' } }); expect((await news('support')).length).toBe(1);
  // nobody else gets it
  expect((await h.sql`SELECT count(*)::int AS n FROM notifications WHERE event LIKE 'staff.%' AND user_id <> ${admin.id}`)[0].n).toBe(0);
});

it('a shop is removed: gone for customers and its people, told to the owner, its records stay; open orders stop it', async () => {
  expect((await decide(s.sellerId, 'remove')).json.error.message).toMatch(/open order/);
  const z = await sellerWithProduct(h, admin), sl = (await h.sql`SELECT slug FROM stores WHERE seller_id = ${z.sellerId}`)[0].slug;
  expect((await decide(z.sellerId, 'remove', z.owner.token)).status).toBe(403); expect((await decide(OFFICIAL, 'remove')).status).toBe(403);
  expect((await decide(z.sellerId, 'remove')).status).toBe(200); expect((await news('deletes'))[0].title).toBe('Dukaan hata di gayi');
  expect((await h.call('GET', `/v1/stores/${sl}`)).status).toBe(404); expect((await h.call('GET', `/v1/products/${z.productSlug}`)).status).toBe(404);
  expect((await h.call('GET', '/v1/seller/mine', { token: z.owner.token })).json.sellers).toEqual([]); expect((await h.sql`SELECT 1 FROM sellers WHERE id = ${z.sellerId}`).length).toBe(1);
});

it('module switches are kept by the server, and the two order limits work', async () => {
  const set = (k: string, v: number) => h.sql`INSERT INTO platform_settings (key, value) VALUES (${k}, ${h.sql.json(v)}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
  await flag('shop_look', false); expect((await store({ notice: 'x' })).status).toBe(403); expect((await store({ notice: '' })).status).toBe(200); await flag('shop_look', true);
  await flag('seller_reports', false); expect((await h.call('GET', `/v1/seller/${s.sellerId}/report`, { token: s.owner.token })).status).toBe(403); await flag('seller_reports', true);
  await flag('push_notifications', false); expect((await h.call('POST', '/v1/push/subscribe', { token: s.owner.token, body: { endpoint: 'https://fcm.googleapis.com/fcm/send/x', p256dh: 'a'.repeat(87), auth: 'b'.repeat(22) } })).status).toBe(403); await flag('push_notifications', true);
  await set('marketplace.max_items_per_order', 1); expect((await order(2)).json.error.message).toMatch(/at most 1/); await set('marketplace.max_items_per_order', 500);
  await set('payment.cod_stop_after_refused', 1); expect((await order()).json.error.message).toMatch(/Cash orders are stopped/);
  await set('payment.cod_stop_after_refused', 0); expect((await order()).status).toBe(201);
});

it('the Official Store brings its items to the home page', async () => {
  const [st] = await h.sql`SELECT id FROM stores WHERE is_official`, off = () => h.call('GET', `/v1/home?city=${h.ids.kpt}`).then((r) => r.json.officialStore);
  await h.sql`UPDATE products SET seller_id = ${OFFICIAL}, store_id = ${st.id} WHERE id = ${s.productId}`;
  const o = await off(); expect(o.items.map((p: { slug: string }) => p.slug)).toEqual([s.productSlug]); await h.sql`INSERT INTO platform_settings (key, value) VALUES ('website.official_home_items', '0') ON CONFLICT (key) DO UPDATE SET value = '0'`;
  expect((await off()).items).toEqual([]); await h.sql`DELETE FROM platform_settings WHERE key = 'website.official_home_items'`;
});

it('start from zero: every table is decided, people and business data go, the set-up stays, the owner makes his admin once', async () => {
  const tables = (await h.sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`).map((r) => r.tablename as string);
  expect(tables.filter((t) => !WIPE.includes(t) && !PARTLY.includes(t) && !KEEP.includes(t))).toEqual([]);
  await h.sql`UPDATE platform_settings SET updated_by = ${admin.id}`; await h.sql`UPDATE categories SET deleted_by = ${admin.id} WHERE id = ${h.ids.grocery}`;
  const code = 'c'.repeat(43), hash = createHash('sha256').update(code).digest('hex'), set = await h.sql`SELECT key, value FROM platform_settings ORDER BY key`;
  await expect(freshStart(h.sql, 'short')).rejects.toThrow(/hash/); expect((await h.sql`SELECT count(*)::int AS n FROM orders`)[0].n).toBeGreaterThan(0);
  const r = await freshStart(h.sql, hash);
  expect(r.before.orders).toBeGreaterThan(0); expect(r.after).toMatchObject({ orders: 0, products: 0, ledger_entries: 0, users_who_can_log_in: 0, shops_besides_official: 0, sellers: 1 });
  expect(await h.sql`SELECT key, value FROM platform_settings ORDER BY key`).toEqual(set); expect((await h.call('GET', '/v1/stores/official')).status).toBe(200);
  expect((await h.call('POST', '/v1/auth/login', { body: { identifier: admin.phone, password: admin.password } })).status).toBe(401); expect((await h.call('GET', '/v1/auth/me', { token: admin.token })).status).toBe(401);
  const make = (cd: string, password = 'Bohat-Mazboot-2026') => h.call('POST', '/v1/auth/admin-setup', { body: { code: cd, fullName: 'Owner', email: 'owner@example.com', password } });
  expect((await make('x'.repeat(43))).status).toBe(403); expect((await make(code, 'short')).status).toBe(422);
  expect((await make(code)).status).toBe(201); expect((await make(code)).status).toBe(403);
  // the authenticator is compulsory from the first login
  const l = await h.call('POST', '/v1/auth/login', { body: { identifier: 'owner@example.com', password: 'Bohat-Mazboot-2026', portal: 'admin' } }); expect(l.json).toMatchObject({ mfaRequired: true, mfaEnrolled: false });
  expect((await h.call('GET', '/v1/admin/settings', { token: l.json.accessToken })).status).toBeGreaterThanOrEqual(401);
  const m = await h.call('POST', '/v1/auth/mfa/setup', { token: l.json.accessToken }), v = await h.call('POST', '/v1/auth/mfa/verify', { token: l.json.accessToken, body: { code: await totpAt(m.json.secret, Date.now()) } });
  expect(v.status, v.text).toBe(200); expect((await h.call('GET', '/v1/admin/settings', { token: v.json.accessToken })).status).toBe(200);
  // and the marketplace works again from nothing
  await h.sql`UPDATE cities SET checkout_enabled = true`; const s2 = await sellerWithProduct(h, { ...admin, token: v.json.accessToken }); expect(s2.productId).toBeTruthy();
  // an expired code opens nothing
  await freshStart(h.sql, hash, -1); expect((await make(code)).status).toBe(403);
});
