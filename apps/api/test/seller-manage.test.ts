// Managing a live shop: stock up/down, hide/show, edit, remove photo, delete (blocked while an order is open), shop details.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { customerWithAddress, openCity, sellerWithProduct, setup, type Harness, type TestUser } from './helpers';
import { resolveCommission } from '../src/services/commission';

let h: Harness; let admin: TestUser;
beforeAll(async () => { h = await setup('sellermanage'); admin = await h.user({ name: 'Super Admin', roles: [{ role: 'super_admin' }] }); });
afterAll(async () => { await h?.close(); });

describe('My products after approval', () => {
  it('opens a live product with its stock, changes stock both ways, hides and shows it again', async () => {
    const s = await sellerWithProduct(h, admin, { stock: 10 });
    const t = s.owner.token;
    const det = await h.call('GET', `/v1/seller/${s.sellerId}/products/${s.productId}`, { token: t });
    expect(det.status).toBe(200);
    expect(det.json.product.status).toBe('published');
    expect(det.json.variants[0].on_hand).toBe(10);
    expect(Array.isArray(det.json.images)).toBe(true);

    const up = await h.call('POST', `/v1/seller/${s.sellerId}/inventory/${s.variantId}/adjust`, { token: t, body: { delta: 5, reason: 'Stock updated by the shop', kind: 'stock_in' } });
    expect(up.status).toBe(200);
    const down = await h.call('POST', `/v1/seller/${s.sellerId}/inventory/${s.variantId}/adjust`, { token: t, body: { delta: -3, reason: 'Stock updated by the shop', kind: 'adjustment' } });
    expect(down.status).toBe(200);
    const [inv] = await h.sql`SELECT on_hand FROM inventory WHERE variant_id = ${s.variantId}`;
    expect(inv.on_hand).toBe(12);
    // stock change does not send a live product back to review
    expect((await h.call('GET', `/v1/products/${s.productSlug}`)).status).toBe(200);

    const hide = await h.call('POST', `/v1/seller/${s.sellerId}/products/${s.productId}/archive`, { token: t });
    expect(hide.status).toBe(200);
    expect((await h.call('GET', `/v1/products/${s.productSlug}`)).status).toBe(404);
    const show = await h.call('POST', `/v1/seller/${s.sellerId}/products/${s.productId}/unarchive`, { token: t });
    expect(show.status).toBe(200);
    expect(show.json.status).toBe('published');
    expect((await h.call('GET', `/v1/products/${s.productSlug}`)).status).toBe(200);
    // showing a product that is not hidden is refused
    expect((await h.call('POST', `/v1/seller/${s.sellerId}/products/${s.productId}/unarchive`, { token: t })).status).toBe(409);
  });

  it('another shop cannot open, hide or delete this product', async () => {
    const a = await sellerWithProduct(h, admin);
    const b = await sellerWithProduct(h, admin);
    expect((await h.call('GET', `/v1/seller/${a.sellerId}/products/${a.productId}`, { token: b.owner.token })).status).toBe(403);
    expect((await h.call('DELETE', `/v1/seller/${b.sellerId}/products/${a.productId}`, { token: b.owner.token })).status).toBe(404);
  });

  it('removes a photo', async () => {
    const s = await sellerWithProduct(h, admin);
    const [m] = await h.sql`INSERT INTO media_assets (owner_seller_id, bucket, storage_key, mime_type, byte_size, sha256, status)
      VALUES (${s.sellerId}, 'public', ${`public/test/${s.productId}.jpg`}, 'image/jpeg', 1000, ${'x'.repeat(64)}, 'ready') RETURNING id`;
    const [pm] = await h.sql`INSERT INTO product_media (product_id, media_id, sort_order) VALUES (${s.productId}, ${m.id}, 0) RETURNING id`;
    const det = await h.call('GET', `/v1/seller/${s.sellerId}/products/${s.productId}`, { token: s.owner.token });
    expect(det.json.images.length).toBe(1);
    const del = await h.call('DELETE', `/v1/seller/${s.sellerId}/products/${s.productId}/media/${pm.id}`, { token: s.owner.token });
    expect(del.status).toBe(200);
    expect((await h.call('GET', `/v1/seller/${s.sellerId}/products/${s.productId}`, { token: s.owner.token })).json.images.length).toBe(0);
  });

  it('a product in an open order cannot be deleted; after the order is cancelled it can', async () => {
    await openCity(h);
    const s = await sellerWithProduct(h, admin, { stock: 5 });
    const { cust, addressId } = await customerWithAddress(h);
    const o = await h.call('POST', '/v1/checkout/place', { token: cust.token, headers: { 'idempotency-key': `k-${Math.random().toString(36).slice(2)}` },
      body: { addressId, items: [{ variantId: s.variantId, qty: 1, method: 'seller_delivery' }], paymentMethod: 'cod' } });
    expect(o.status).toBe(201);
    const blocked = await h.call('DELETE', `/v1/seller/${s.sellerId}/products/${s.productId}`, { token: s.owner.token });
    expect(blocked.status).toBe(409);
    expect(blocked.json.error.message).toMatch(/open order/);
    await h.sql`UPDATE seller_orders SET status = 'cancelled' WHERE id IN (SELECT seller_order_id FROM order_items WHERE variant_id = ${s.variantId})`;
    const ok = await h.call('DELETE', `/v1/seller/${s.sellerId}/products/${s.productId}`, { token: s.owner.token });
    expect(ok.status).toBe(200);
    expect((await h.call('GET', `/v1/products/${s.productSlug}`)).status).toBe(404);
    const list = await h.call('GET', `/v1/seller/${s.sellerId}/products`, { token: s.owner.token });
    expect(JSON.stringify(list.json)).not.toContain(s.productId);
    const [a] = await h.sql`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'product.delete' AND entity_id = ${s.productId}`;
    expect(a.n).toBe(1);
  });
});

describe('My shop', () => {
  it('the owner changes mobile and address; the shop page shows the details', async () => {
    const s = await sellerWithProduct(h, admin);
    const r = await h.call('PATCH', `/v1/seller/${s.sellerId}/profile`, { token: s.owner.token, body: { contactPhone: '0301 2345678', shopAddress: 'Railway Road, Khairpur Tamewali' } });
    expect(r.status).toBe(200);
    const shop = await h.call('GET', `/v1/seller/${s.sellerId}/shop`, { token: s.owner.token });
    expect(shop.status).toBe(200);
    expect(JSON.stringify(shop.json)).toContain('Railway Road, Khairpur Tamewali');
    expect(JSON.stringify(shop.json)).toContain('923012345678');
    const short = await h.call('PATCH', `/v1/seller/${s.sellerId}/profile`, { token: s.owner.token, body: { shopAddress: 'ab' } });
    expect(short.status).toBe(422);
  });
});

describe('Checkout with a typed address', () => {
  it('a signed-in customer can type a new address (no area) even with guest checkout off; it is saved to the account', async () => {
    await openCity(h);
    await h.sql`UPDATE feature_flags SET enabled = false WHERE key = 'guest_checkout'`;
    const s = await sellerWithProduct(h, admin, { stock: 5 });
    const cust = await h.user({ name: 'Typed Address Customer' });
    const guest = { name: 'Typed Address Customer', phone: cust.phone, cityId: h.ids.kpt, areaId: null, line1: 'People Bazar', landmark: 'KPT' };
    const items = [{ variantId: s.variantId, qty: 1, method: 'seller_delivery' }];
    const q = await h.call('POST', '/v1/checkout/quote', { token: cust.token, body: { guest, items, paymentMethod: 'cod' } });
    expect(q.status).toBe(200);
    const o = await h.call('POST', '/v1/checkout/place', { token: cust.token, headers: { 'idempotency-key': `k-${Math.random().toString(36).slice(2)}` },
      body: { guest, items, paymentMethod: 'cod' } });
    expect(o.status).toBe(201);
    const [ord] = await h.sql`SELECT customer_id, guest_contact FROM orders WHERE id = ${o.json.orderId as string}`;
    expect(ord.customer_id).toBe(cust.id);
    expect(ord.guest_contact).toBeNull();
    const saved = await h.call('GET', '/v1/me/addresses', { token: cust.token });
    expect(saved.json.addresses.length).toBe(1);
    expect(saved.json.addresses[0].line1).toBe('People Bazar');
    // not logged in, guest checkout off: refused with a clear message
    const anon = await h.call('POST', '/v1/checkout/quote', { body: { guest, items, paymentMethod: 'cod' } });
    expect(anon.status).toBe(403);
    expect(anon.json.error.message).toMatch(/log in or create an account/);
  });
});

describe('Commission set by the admin', () => {
  it('default, per category (own category beats its parent), per shop; one rule per target; stopping goes back', async () => {
    const s = await sellerWithProduct(h, admin);
    const t = admin.token;
    const ov = await h.call('GET', '/v1/admin/commission/overview', { token: t });
    expect(ov.status).toBe(200);
    expect(ov.json.categories.length).toBeGreaterThan(0);
    const parent = await h.call('POST', '/v1/admin/categories', { token: t, body: { slug: 'fashion-test', nameEn: 'Fashion Test' } });
    expect(parent.status).toBe(201);
    const child = await h.call('POST', '/v1/admin/categories', { token: t, body: { slug: 'shoes-test', nameEn: 'Shoes Test', parentId: parent.json.id } });
    expect(child.status).toBe(201);
    const rule = (body: Record<string, unknown>) => h.call('POST', '/v1/admin/commission-rules', { token: t, body: { calcType: 'percentage', ...body } });
    const rate = async () => (await resolveCommission(h.sql as never, { sellerId: s.sellerId, categoryId: child.json.id, cityId: h.ids.kpt })).rateBps;

    expect((await rule({ scope: 'platform', rateBps: 500 })).status).toBe(201);
    expect(await rate()).toBe(500);
    expect((await rule({ scope: 'category', categoryId: child.json.id, rateBps: 800 })).status).toBe(201);
    expect((await rule({ scope: 'category', categoryId: parent.json.id, rateBps: 300 })).status).toBe(201);
    expect(await rate()).toBe(800);            // Shoes' own % wins over Fashion's newer %
    expect((await rule({ scope: 'category', categoryId: child.json.id, rateBps: 700 })).status).toBe(201);
    const [n] = await h.sql`SELECT count(*)::int AS n FROM commission_rules WHERE is_active AND category_id = ${child.json.id as string}`;
    expect(n.n).toBe(1);                      // the new % took the place of the old one
    expect(await rate()).toBe(700);
    const shop = await rule({ scope: 'seller', sellerId: s.sellerId, rateBps: 0 });
    expect(shop.status).toBe(201);
    expect(await rate()).toBe(0);
    const stop = await h.call('DELETE', `/v1/admin/commission-rules/${shop.json.rule.id}`, { token: t });
    expect(stop.status).toBe(200);
    expect(await rate()).toBe(700);
    expect((await rule({ scope: 'category', rateBps: 100 })).status).toBe(422);
    const [a] = await h.sql`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'commission_rule.stopped'`;
    expect(a.n).toBe(1);
  });
});

describe('Shop hours, coupons, reports, review photos', () => {
  it('a closed shop takes no new orders and says when it opens', async () => {
    await openCity(h);
    const s = await sellerWithProduct(h, admin, { stock: 5 });
    const { cust, addressId } = await customerWithAddress(h);
    const r = await h.call('PUT', `/v1/seller/${s.sellerId}/hours`, { token: s.owner.token, body: { closedNow: true } });
    expect(r.status).toBe(200);
    expect(r.json.open.open).toBe(false);
    const items = [{ variantId: s.variantId, qty: 1, method: 'seller_delivery' }];
    const q = await h.call('POST', '/v1/checkout/quote', { token: cust.token, body: { addressId, items, paymentMethod: 'cod' } });
    expect(q.status).toBe(422);
    expect(q.json.error.message).toMatch(/closed now/);
    const p = await h.call('GET', `/v1/products/${s.productSlug}`);
    expect(p.json.product.storeOpen.open).toBe(false);
    expect((await h.call('PUT', `/v1/seller/${s.sellerId}/hours`, { token: s.owner.token, body: { closedNow: false, opensAt: '09:00' } })).status).toBe(422);
    const all = await h.call('PUT', `/v1/seller/${s.sellerId}/hours`, { token: s.owner.token, body: { closedNow: false, opensAt: null, closesAt: null, closedDays: [] } });
    expect(all.json.open.open).toBe(true);
    expect((await h.call('POST', '/v1/checkout/quote', { token: cust.token, body: { addressId, items, paymentMethod: 'cod' } })).status).toBe(200);
    const shop = await h.call('GET', `/v1/seller/${s.sellerId}/shop`, { token: s.owner.token });
    expect(shop.json.shop.is_closed_now).toBe(false);
  });

  it('the admin makes a first-order coupon; it lowers the total once and can be switched off', async () => {
    await openCity(h);
    const s = await sellerWithProduct(h, admin, { stock: 5, price: 100_000 });
    const { cust, addressId } = await customerWithAddress(h);
    const c = await h.call('POST', '/v1/admin/coupons', { token: admin.token, body: { code: 'kpt10', kind: 'percentage', valueBps: 1000, firstOrderOnly: true } });
    expect(c.status).toBe(201);
    expect((await h.call('POST', '/v1/admin/coupons', { token: admin.token, body: { code: 'KPT10', kind: 'percentage', valueBps: 500 } })).status).toBe(409);
    const items = [{ variantId: s.variantId, qty: 1, method: 'seller_delivery' }];
    const plain = await h.call('POST', '/v1/checkout/quote', { token: cust.token, body: { addressId, items, paymentMethod: 'cod' } });
    const off = await h.call('POST', '/v1/checkout/quote', { token: cust.token, body: { addressId, items, paymentMethod: 'cod', couponCode: 'KPT10' } });
    expect(off.status).toBe(200);
    expect(off.json.quote.grandTotal).toBe(plain.json.quote.grandTotal - 10_000);
    const list = await h.call('GET', '/v1/admin/coupons', { token: admin.token });
    expect(list.json.coupons.some((x: { code: string; is_welcome: boolean }) => x.code === 'KPT10' && x.is_welcome)).toBe(true);
    expect((await h.call('PATCH', `/v1/admin/coupons/${c.json.id}`, { token: admin.token, body: { isActive: false } })).status).toBe(200);
    expect((await h.call('POST', '/v1/checkout/quote', { token: cust.token, body: { addressId, items, paymentMethod: 'cod', couponCode: 'KPT10' } })).status).toBe(422);
  });

  it('SKU and barcode are kept, and another shop cannot change them; the shop names who delivers', async () => {
    await openCity(h);
    const s = await sellerWithProduct(h, admin, { stock: 5 }), z = await sellerWithProduct(h, admin, { stock: 1 });
    const patch = (who: string, seller: string, body: unknown) => h.call('PATCH', `/v1/seller/${seller}/variants/${s.variantId}`, { token: who, body });
    expect((await patch(s.owner.token, s.sellerId, { sku: 'ATTA-10', barcode: '8964000123456' })).status).toBe(200);
    expect((await patch(s.owner.token, s.sellerId, { isActive: true })).status).toBe(200);   // other changes leave them alone
    const [v] = await h.sql`SELECT sku, barcode FROM product_variants WHERE id = ${s.variantId}`;
    expect([v.sku, v.barcode]).toEqual(['ATTA-10', '8964000123456']);
    expect((await patch(z.owner.token, z.sellerId, { barcode: '1' })).status).toBe(404);
    const { cust, addressId } = await customerWithAddress(h);
    await h.call('POST', '/v1/checkout/place', { token: cust.token, headers: { 'idempotency-key': `k-${Math.random().toString(36).slice(2)}` },
      body: { addressId, items: [{ variantId: s.variantId, qty: 1, method: 'seller_delivery' }], paymentMethod: 'cod' } });
    const mine = async () => (await h.call('GET', `/v1/seller/${s.sellerId}/orders`, { token: s.owner.token })).json.orders[0], o = await mine();
    expect((await h.call('POST', `/v1/seller/${s.sellerId}/orders/${o.id}/status`, { token: s.owner.token, body: { to: 'confirmed' } })).status).toBe(200);
    const assign = (id: string) => h.call('POST', `/v1/seller/${s.sellerId}/orders/${o.id}/assign`, { token: s.owner.token, body: { staffUserId: id } });
    expect((await assign(cust.id)).status).toBe(422);
    expect((await assign(s.owner.id)).status).toBe(201);
    const after = await mine();
    expect([after.status, after.staff_id]).toEqual(['assigned_for_delivery', s.owner.id]);
  });
  it('weekly reports for a shop and for the owner', async () => {
    await openCity(h);
    const s = await sellerWithProduct(h, admin, { stock: 5 });
    const { cust, addressId } = await customerWithAddress(h);
    const o = await h.call('POST', '/v1/checkout/place', { token: cust.token, headers: { 'idempotency-key': `k-${Math.random().toString(36).slice(2)}` },
      body: { addressId, items: [{ variantId: s.variantId, qty: 2, method: 'seller_delivery' }], paymentMethod: 'cod' } });
    expect(o.status).toBe(201);
    const mine = await h.call('GET', `/v1/seller/${s.sellerId}/report?days=7`, { token: s.owner.token });
    expect(mine.status).toBe(200);
    expect(mine.json.totals.orders).toBe(1);
    expect(mine.json.topProducts[0].qty).toBe(2);
    const all = await h.call('GET', '/v1/admin/report?days=7', { token: admin.token });
    expect(all.status).toBe(200);
    expect(all.json.totals.orders).toBeGreaterThanOrEqual(1);
    expect(all.json.topShops.length).toBeGreaterThan(0);
    // by city: the rows add up to the total, and a city manager gets the own city only
    expect(all.json.byCity.reduce((n: number, r: { orders: number }) => n + r.orders, 0)).toBeGreaterThanOrEqual(all.json.totals.orders);
    const cm = await h.user({ roles: [{ role: 'city_manager', cityId: h.ids.bwp }] }), other = await h.call('GET', '/v1/admin/report?days=7', { token: cm.token });
    expect([other.status, other.json.totals.orders, other.json.byCity.length, other.json.topShops.length]).toEqual([200, 0, 0, 0]);
    expect((await h.call('GET', `/v1/admin/report?cityId=${h.ids.kpt}`, { token: cm.token })).status).toBe(403);
    const dash = await h.call('GET', `/v1/seller/${s.sellerId}/dashboard`, { token: s.owner.token });
    expect(Number(dash.json.counts.sales_today)).toBeGreaterThan(0);
  });

  it('a customer uploads a review photo; a photo that is not theirs is refused', async () => {
    const cust = await h.user({ name: 'Photo Reviewer' });
    const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
    const res = await h.app.request('/v1/media/upload?purpose=review', { method: 'POST', headers: { authorization: `Bearer ${cust.token}`, 'content-type': 'application/octet-stream' }, body: png as unknown as BodyInit });
    const up = { status: res.status, json: await res.json() as { key: string } };
    expect(up.status).toBe(201);
    expect(up.json.key).toMatch(new RegExp(`^public/reviews/${cust.id}/`));
    const bad = await h.call('POST', '/v1/reviews', { token: cust.token, body: { orderItemId: '00000000-0000-0000-0000-000000000000', productRating: 5, imageKeys: ['public/reviews/someone-else/x.png'] } });
    expect(bad.status).toBe(422);
  });
});
