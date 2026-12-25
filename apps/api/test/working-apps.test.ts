// The seller and rider apps: applying as a rider, a login that survives a lost answer, rings that belong to one app and can be switched off.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { setup, sellerWithProduct, type Harness, type TestUser } from './helpers';
import { notify } from '../src/services/core';
import { issueSession } from '../src/services/auth';
import { APPS } from '../src/lib/app-versions';

let h: Harness, admin: TestUser;
beforeAll(async () => { h = await setup('workapps'); admin = await h.user({ roles: [{ role: 'super_admin' }] }); });
afterAll(async () => { await h.close(); });
const env = () => ({ JWT_SECRET: 'x'.repeat(40) }) as never;
const refresh = (t: string) => h.call('POST', '/v1/auth/refresh', { body: { refreshToken: t } });

it('a lost answer does not end a login, a copied old key still does', async () => {
  const u = await h.user({}), a = (await issueSession(h.sql as never, env(), u.id, false)).refreshToken;
  const lost = (await refresh(a)).json.refreshToken; expect(lost).not.toBe(a);
  const second = await refresh(a); expect(second.status, second.text).toBe(200);            // the phone never got `lost`, so it asks with the old one
  const third = await refresh(second.json.refreshToken); expect(third.status).toBe(200);    // the new one was used: now `a` is really old
  expect((await refresh(a)).status).toBe(401); expect((await refresh(third.json.refreshToken)).status).toBe(401);
  const s = (await issueSession(h.sql as never, env(), u.id, false, undefined, false)).refreshToken; expect((await refresh(s)).status).toBe(200);
  const [x] = await h.sql`SELECT expires_at < now() + interval '13 hours' AS short FROM sessions WHERE id = ${s.split('.')[0]}`; expect(x.short).toBe(true);
});

it('somebody applies as a rider, only the owner sees the identity card, and yes makes him a rider', async () => {
  const [city] = await h.sql`SELECT id FROM cities WHERE slug = 'khairpur-tamewali'`, u = await h.user({ phone: '+923007654321' } as never), other = await h.user({});
  await h.sql`UPDATE users SET phone = coalesce(phone, '+923007654321') WHERE id = ${u.id}`;
  await h.sql`UPDATE cities SET is_visible = true, launch_state = 'active' WHERE id = ${city.id}`;
  const k = (n: number, who = u.id) => `private/riders/${who}/docs/00000000-0000-4000-8000-00000000000${n}.jpg`, body = { cityId: city.id, vehicle: 'Motorcycle', idFront: k(1), idBack: k(2) };
  const apply = (b: object = body, t = u.token) => h.call('POST', '/v1/rider/apply', { token: t, body: b });
  expect((await apply({ ...body, idBack: k(1) })).status).toBe(422); expect((await apply({ ...body, idBack: k(2, other.id) })).status).toBe(422); expect((await apply(body, admin.token)).status).toBeGreaterThanOrEqual(400);
  await h.sql`UPDATE feature_flags SET enabled = false WHERE key = 'rider_registration'`; expect((await apply()).status).toBeGreaterThanOrEqual(400); await h.sql`UPDATE feature_flags SET enabled = true WHERE key = 'rider_registration'`;
  const r = await apply(); expect(r.status, r.text).toBe(201); expect((await apply()).status).toBe(409);
  expect((await h.call('GET', '/v1/rider/apply', { token: u.token })).json.application.status).toBe('pending');
  expect((await h.call('GET', `/v1/media/private?key=${encodeURIComponent(k(1))}`, { token: other.token })).status).toBe(404);
  expect((await h.call('GET', '/v1/admin/rider-applications', { token: other.token })).status).toBe(403);
  expect((await h.sql`SELECT 1 FROM notifications WHERE user_id = ${admin.id} AND event = 'staff.riders'`).length).toBe(1);
  const id = (await h.call('GET', '/v1/admin/rider-applications', { token: admin.token })).json.applications[0].id, say = (b: object) => h.call('POST', `/v1/admin/rider-applications/${id}`, { token: admin.token, body: b });
  expect((await say({ approve: false })).status).toBe(422); expect((await say({ approve: false, reason: 'Tasveer saaf nahi' })).status).toBe(200);
  expect((await h.call('GET', '/v1/rider/apply', { token: u.token })).json.application.reason).toBe('Tasveer saaf nahi');
  expect((await apply()).status).toBe(201); const id2 = (await h.call('GET', '/v1/admin/rider-applications', { token: admin.token })).json.applications[0].id;
  expect((await h.call('POST', `/v1/admin/rider-applications/${id2}`, { token: admin.token, body: { approve: true } })).status).toBe(200);
  const me = await h.call('GET', '/v1/rider/me', { token: u.token }); expect(me.status, me.text).toBe(200); expect(me.json.today).toEqual({ done: 0, failed: 0 }); expect((await h.call('GET', '/v1/rider/assignments', { token: u.token })).json.assignments).toEqual([]);
});

it('each app rings for its own work, and a kind that was switched off stays silent but stays in the list', async () => {
  const s = await sellerWithProduct(h, admin), t = s.owner.token, key = async (app: string) => (await h.call('POST', '/v1/device-watch', { token: t, body: { app } })).json.key;
  const shop = await key('seller'), ride = await key('rider'), news = async (k: string) => (await h.call('GET', '/v1/device-watch/news', { headers: { 'x-watch-key': k } })).json.news.map((n: { title: string }) => n.title);
  const send = (e: string, title: string, d: object) => notify(h.sql as never, s.owner.id, e, title, 'x', d as never);
  await send('order.new', 'Shop order', { sellerId: s.sellerId }); await send('order.confirmed', 'My own order', { sellerOrderId: 'y' }); await send('delivery.assigned', 'Ride', { shipmentId: 'z' });
  expect(await news(shop)).toEqual(['Shop order']); expect(await news(ride)).toEqual(['Ride']);
  const put = (b: object) => h.call('PUT', '/v1/notifications/kinds', { token: t, body: b });
  expect((await put({ app: 'seller', key: 'nonsense', on: false })).status).toBe(422); expect((await put({ app: 'seller', key: 'orders', on: false })).status).toBe(200); expect((await put({ app: 'seller', key: 'orders', on: false })).status).toBe(200);
  await send('order.new', 'Silent', { sellerId: s.sellerId }); await send('stock.low', 'Stock', { sellerId: s.sellerId }); expect(await news(shop)).toEqual(['Stock']);
  expect((await h.call('GET', '/v1/notifications?limit=50', { token: t })).json.notifications.map((n: { title: string }) => n.title)).toContain('Silent');
  await put({ app: 'seller', key: 'orders', on: true }); await send('order.new', 'Loud', { sellerId: s.sellerId }); expect(await news(shop)).toEqual(['Loud']);
  expect((await h.call('GET', '/v1/notifications/kinds?app=seller', { token: t })).json.kinds.every((k: { on: boolean }) => k.on)).toBe(true);
});

it('the version list says what the apps themselves say', async () => {
  const root = new URL('../../../', import.meta.url), pub = readFileSync(new URL('apps/mobile/pubspec.yaml', root), 'utf8').match(/version: ([\d.]+)\+(\d+)/)!, g = readFileSync(new URL('apps/admin-android/app/build.gradle.kts', root), 'utf8');
  expect([APPS.customer.name, APPS.customer.code]).toEqual([pub[1], Number(pub[2])]);
  for (const a of ['admin', 'seller', 'rider'] as const) { const m = g.match(new RegExp(`create\\("${a}"\\)[\\s\\S]*?versionCode = (\\d+)[\\s\\S]*?versionName = "([\\d.]+)"`))!; expect([APPS[a].code, APPS[a].name]).toEqual([Number(m[1]), m[2]]); }
  expect((await h.call('GET', '/v1/apps')).json.seller.url).toContain('https://');
});

it('a category that is switched off takes its items with it, also from inside it, and brings them back', async () => {
  const s = await sellerWithProduct(h, admin), city = 'khairpur-tamewali', [p] = await h.sql`SELECT slug, category_id, store_id FROM products WHERE id = ${s.productId}`, [st] = await h.sql`SELECT slug FROM stores WHERE id = ${p.store_id}`;
  const [root] = await h.sql`INSERT INTO categories (slug, name_en) VALUES ('t-root', 'Root') RETURNING id`, [sub] = await h.sql`INSERT INTO categories (slug, name_en, parent_id) VALUES ('t-sub', 'Sub', ${root.id}) RETURNING id`;
  await h.sql`UPDATE products SET category_id = ${sub.id} WHERE id = ${s.productId}`;
  const seen = async () => [(await h.call('GET', `/v1/products/${p.slug}?city=${city}`)).status, (await h.call('GET', `/v1/stores/${st.slug}`)).json.products.length, (await h.call('GET', '/v1/categories')).json.categories.some((c: { id: string }) => c.id === sub.id), (await h.call('GET', `/v1/search?city=${city}&limit=50`)).json.items.some((i: { slug: string }) => i.slug === p.slug)];
  const flip = (isActive: boolean) => h.call('PATCH', `/v1/admin/categories/${root.id}`, { token: admin.token, body: { isActive } });
  const before = await seen(); expect(before.slice(0, 3)).toEqual([200, 1, true]); expect((await flip(false)).status).toBe(200); expect(await seen()).toEqual([404, 0, false, false]);
  expect((await flip(true)).status).toBe(200); expect(await seen()).toEqual(before);
});
