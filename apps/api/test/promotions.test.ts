// Flash sales, featured shops, local-only categories, copies of products, features that are not built, and running the Official Store.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { customerWithAddress, openCity, sellerWithProduct, setup, type Harness, type TestUser } from './helpers';
import { OFFICIAL_SELLER_ID } from '../src/modules/seller';

let h: Harness, admin: TestUser, shop: Awaited<ReturnType<typeof sellerWithProduct>>;
beforeAll(async () => { h = await setup('promo'); admin = await h.user({ name: 'Admin', roles: [{ role: 'super_admin' }] }); await openCity(h); shop = await sellerWithProduct(h, admin, { price: 100_000 }); });
afterAll(async () => { await h.close(); });
const soon = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
const sale = (percentOff: number, extra = {}) => h.call('POST', `/v1/seller/${shop.sellerId}/products/${shop.productId}/flash-sale`, { token: shop.owner.token, body: { percentOff, endsAt: soon(24), ...extra } });

describe('flash sale', () => {
  it('list, product page and checkout all show the same lower price; when it ends the old price is back', async () => {
    expect((await sale(20)).status).toBe(201);
    const list = async (q = '') => (await h.call('GET', `/v1/search?city=khairpur-tamewali${q}`)).json.items;
    expect((await list('&flash=1'))[0]).toMatchObject({ price: 80_000, list_price: 100_000 });
    const p = (await h.call('GET', `/v1/products/${shop.productSlug}`)).json; expect(p.variants[0].sale_price).toBe(80_000); expect(p.flashEndsAt).toBeTruthy();
    const { cust, addressId } = await customerWithAddress(h);
    const quote = async () => (await h.call('POST', '/v1/checkout/quote', { token: cust.token, body: { addressId, paymentMethod: 'cod', items: [{ variantId: shop.variantId, qty: 1, method: 'seller_delivery' }] } })).json.quote.itemsTotal;
    expect(await quote()).toBe(80_000);
    await h.sql`UPDATE feature_flags SET enabled = false WHERE key = 'flash_sales'`; expect(await quote()).toBe(100_000); expect((await sale(20)).status).toBe(403);
    await h.sql`UPDATE feature_flags SET enabled = true WHERE key = 'flash_sales'`;
    await h.sql`UPDATE promotions SET starts_at = now() - interval '2 hours', ends_at = now() - interval '1 minute' WHERE kind = 'flash_sale'`;
    expect(await quote()).toBe(100_000); expect((await list('&flash=1')).length).toBe(0);
  });
  it('keeps to the highest discount, the time limit and the own shop', async () => {
    expect((await sale(60)).status).toBe(422); expect((await sale(10, { endsAt: soon(24 * 40) })).status).toBe(422); expect((await sale(10, { endsAt: soon(-1) })).status).toBe(422);
    const other = await sellerWithProduct(h, admin);
    expect((await h.call('POST', `/v1/seller/${other.sellerId}/products/${shop.productId}/flash-sale`, { token: other.owner.token, body: { percentOff: 10, endsAt: soon(5) } })).status).toBe(404);
  });
});
it('a local-only category is never offered by courier', async () => {
  const [cp] = await h.sql`SELECT id FROM courier_providers LIMIT 1`;
  await h.sql`INSERT INTO courier_rates (provider_id, max_weight_grams, charge) VALUES (${cp.id as string}, 5000, 25000)`;
  await h.sql`UPDATE cities SET nationwide_outbound = true, nationwide_inbound = true, is_visible = true WHERE id IN (${h.ids.kpt}, ${h.ids.bwp})`;
  await h.sql`UPDATE products SET allow_courier = true WHERE id = ${shop.productId}`; await h.sql`UPDATE feature_flags SET enabled = true WHERE key IN ('nationwide_marketplace','courier_delivery')`;
  const there = async () => ({ options: (await h.call('GET', `/v1/delivery-options/${shop.variantId}?city=bahawalpur`)).json.options.length, found: (await h.call('GET', '/v1/search?city=bahawalpur')).json.items.length });
  expect(await there()).toEqual({ options: 1, found: 1 });
  expect((await h.call('PATCH', `/v1/admin/categories/${h.ids.electronics}`, { token: admin.token, body: { localOnly: true } })).status).toBe(200);
  expect(await there()).toEqual({ options: 0, found: 0 });
  await h.sql`UPDATE categories SET local_only = false WHERE id = ${h.ids.electronics}`;
});
it('a featured shop shows on the homepage until it is taken off', async () => {
  const r = await h.call('POST', '/v1/admin/featured-stores', { token: admin.token, body: { sellerId: shop.sellerId, days: 7 } }); expect(r.status, r.text).toBe(201);
  const n = async () => (await h.call('GET', '/v1/home?city=khairpur-tamewali')).json.featuredStores.length;
  expect(await n()).toBe(1); await h.call('DELETE', `/v1/admin/featured-stores/${r.json.id}`, { token: admin.token }); expect(await n()).toBe(0);
});
it('a copied product is a draft without stock', async () => {
  const r = await h.call('POST', `/v1/seller/${shop.sellerId}/products/${shop.productId}/duplicate`, { token: shop.owner.token }); expect(r.status, r.text).toBe(201);
  const [p] = await h.sql`SELECT p.status, p.title_en, i.on_hand, v.price FROM products p JOIN product_variants v ON v.product_id = p.id JOIN inventory i ON i.variant_id = v.id WHERE p.id = ${r.json.id}`;
  expect(p).toMatchObject({ status: 'draft', title_en: 'Test Phone Charger (copy)', on_hand: 0, price: 100_000 });
});
it('a feature that is not built cannot be switched on', async () => {
  for (const key of ['referral_system', 'loyalty_program', 'sponsored_products', 'online_payments']) expect((await h.call('PUT', `/v1/admin/features/${key}`, { token: admin.token, body: { enabled: true, reason: 'try it' } })).status, key).toBe(409);
});
it('the owner runs the Official Store from the seller screens; other staff and shops cannot', async () => {
  const mine = await h.call('GET', '/v1/seller/mine', { token: admin.token }); expect(mine.json.sellers.find((s: any) => s.official)?.id).toBe(OFFICIAL_SELLER_ID);
  const p = await h.call('POST', `/v1/seller/${OFFICIAL_SELLER_ID}/products`, { token: admin.token, body: { categoryId: h.ids.electronics, titleEn: 'Zahi Cap', variants: [{ sku: 'CAP', price: 50_000, stock: 5 }] } }); expect(p.status, p.text).toBe(201);
  expect((await h.call('GET', `/v1/seller/${OFFICIAL_SELLER_ID}/orders`, { token: admin.token })).status).toBe(200);
  const support = await h.user({ name: 'Support', roles: [{ role: 'support_agent' }] });
  for (const t of [support.token, shop.owner.token]) expect((await h.call('PUT', `/v1/seller/${OFFICIAL_SELLER_ID}/hours`, { token: t, body: { closedNow: true } })).status).toBe(403);
  expect((await h.call('GET', '/v1/seller/mine', { token: shop.owner.token })).json.sellers.some((s: any) => s.official)).toBe(false);
});
it('a bank payment must be checked before the shop can accept; a cancelled paid order goes to the give-back list', async () => {
  await h.sql`UPDATE feature_flags SET enabled = true WHERE key = 'bank_transfer'`;
  const { cust, addressId } = await customerWithAddress(h);
  const o = await h.call('POST', '/v1/checkout/place', { token: cust.token, body: { addressId, paymentMethod: 'bank_transfer', items: [{ variantId: shop.variantId, qty: 1, method: 'seller_delivery' }] }, headers: { 'idempotency-key': 'bank-order-1' } });
  expect(o.status, o.text).toBe(201);
  expect((await h.call('POST', `/v1/orders/${o.json.orderId}/payment-reference`, { token: cust.token, body: { reference: 'TRX-9981' } })).status).toBe(200);
  const [so] = await h.sql`SELECT id FROM seller_orders WHERE order_id = ${o.json.orderId}`;
  const accept = () => h.call('POST', `/v1/seller/${shop.sellerId}/orders/${so.id}/status`, { token: shop.owner.token, body: { to: 'confirmed' } });
  expect((await accept()).status).toBe(409);
  const list = async () => (await h.call('GET', '/v1/admin/finance/bank-transfers', { token: admin.token })).json.payments;
  const [pay] = await list(); expect(pay.provider_ref).toBe('TRX-9981');
  const act = (action: string) => h.call('POST', `/v1/admin/finance/bank-transfers/${pay.id}`, { token: admin.token, body: { action } });
  expect((await act('refunded')).status).toBe(409); expect((await act('received')).status).toBe(200); expect((await accept()).status).toBe(200);
  await h.call('POST', `/v1/orders/sub/${so.id}/cancel`, { token: cust.token, body: {} });
  expect((await list())[0]).toMatchObject({ status: 'paid', order_status: 'cancelled' }); expect((await act('refunded')).status).toBe(200); expect((await list()).length).toBe(0);
});
