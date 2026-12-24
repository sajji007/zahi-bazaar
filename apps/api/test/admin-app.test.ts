// The admin app's own key for news, places of towns and mohallas, and the owner's items without a check.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { setup, sellerWithProduct, type Harness, type TestUser } from './helpers';
import { notify } from '../src/services/core';
import { revokeAllSessions } from '../src/services/auth';

const OFFICIAL = 'a0000000-0000-4000-8000-000000000001';
let h: Harness, admin: TestUser, key = '';
beforeAll(async () => { h = await setup('adminapp'); admin = await h.user({ roles: [{ role: 'super_admin' }] }); });
afterAll(async () => { await h.close(); });
const news = (k = key) => h.call('GET', '/v1/device-watch/news', { headers: { 'x-watch-key': k } });

it('the phone gets each piece of news once, and its key opens nothing else', async () => {
  expect((await h.call('POST', '/v1/device-watch')).status).toBe(401); expect((await news('nothing')).status).toBe(401);
  await notify(h.sql as never, admin.id, 'staff.orders', 'Old', 'before the phone was added', { link: '/admin/orders' });
  key = (await h.call('POST', '/v1/device-watch', { token: admin.token })).json.key; expect(key).toMatch(/^[0-9a-f]{64}$/);
  expect((await h.sql`SELECT key_hash FROM device_watch`)[0].key_hash).not.toBe(key); expect((await news()).json.news).toEqual([]);
  await notify(h.sql as never, admin.id, 'order.new', 'New order', 'New order ZB1', { sellerId: OFFICIAL }); await notify(h.sql as never, admin.id, 'staff.new_sellers', 'Nayi dukaan', 'Ali Store', { link: '/admin/sellers' });
  const other = await h.user({}); await notify(h.sql as never, other.id, 'order.placed', 'Somebody else', 'x', {});
  expect((await news()).json.news.map((n: { title: string; link: string; order: boolean }) => [n.title, n.link, n.order])).toEqual([['New order', '/admin/store?tab=orders', true], ['Nayi dukaan', '/admin/sellers', false]]);
  expect((await news()).json.news).toEqual([]);
  for (const p of ['/v1/auth/me', '/v1/admin/dashboard', '/v1/notifications']) expect((await h.call('GET', p, { headers: { 'x-watch-key': key }, token: key })).status, p).toBe(401);
});

it('the key ends with a log-out on that phone, a changed password or a blocked account', async () => {
  await h.call('POST', '/v1/device-watch/stop', { headers: { 'x-watch-key': key } }); expect((await news()).status).toBe(401);
  key = (await h.call('POST', '/v1/device-watch', { token: admin.token })).json.key; await h.sql`UPDATE users SET status = 'suspended' WHERE id = ${admin.id}`; expect((await news()).status).toBe(401);
  await h.sql`UPDATE users SET status = 'active' WHERE id = ${admin.id}`; expect((await news()).status).toBe(200);
  await revokeAllSessions(h.sql as never, admin.id); expect((await news()).status).toBe(401); admin = await h.user({ roles: [{ role: 'super_admin' }] });
});

it('a town and a mohalla can be put on the map, and customers phones can read where they are', async () => {
  const cities = (await h.call('GET', '/v1/admin/cities', { token: admin.token })).json.cities as { id: string; slug: string; latitude: string | null }[], c = cities.find((x) => x.slug === 'khairpur-tamewali')!;
  const a = (await h.call('POST', `/v1/admin/cities/${c.id}/areas`, { token: admin.token, body: { nameEn: 'Railway Road' } })).json;
  const put = (body: object) => h.call('PATCH', `/v1/admin/cities/${c.id}/areas/${a.id}`, { token: admin.token, body });
  expect((await put({ latitude: 29.58, longitude: 72.24 })).status).toBe(200); expect((await put({ nameEn: 'Railway Road 2' })).status).toBe(200); expect((await put({ latitude: 80 })).status).toBe(422);
  const seen = (await h.call('GET', `/v1/cities/${c.slug}/areas`)).json.areas.find((x: { id: string }) => x.id === a.id); expect([Number(seen.latitude), Number(seen.longitude), seen.name_en]).toEqual([29.58, 72.24, 'Railway Road 2']);
  await put({ latitude: null, longitude: null }); expect((await h.call('GET', `/v1/cities/${c.slug}/areas`)).json.areas.find((x: { id: string }) => x.id === a.id).latitude).toBeNull();
  expect((await h.call('PATCH', `/v1/admin/cities/${c.id}`, { token: admin.token, body: { latitude: 29.59, longitude: 72.23 } })).status).toBe(200);
});

it('the owner own items go live at once; a shop still waits for the check', async () => {
  const s = await sellerWithProduct(h, admin), [cat] = await h.sql`SELECT category_id FROM products WHERE id = ${s.productId}`;
  const add = async (seller: string, token: string) => { const r = await h.call('POST', `/v1/seller/${seller}/products`, { token, body: { titleEn: 'Pani ki bottle', categoryId: cat.category_id, variants: [{ sku: `S${Math.random()}`, price: 10000, stock: 5 }] } }); expect(r.status, r.text).toBeLessThan(300);
    return (await h.call('POST', `/v1/seller/${seller}/products/${r.json.id}/submit`, { token })).json.status; };
  expect(await add(OFFICIAL, admin.token)).toBe('published'); expect(await add(s.sellerId, s.owner.token)).toBe('pending_review');
});
