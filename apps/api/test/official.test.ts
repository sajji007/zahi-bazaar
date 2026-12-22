// Official Store as a business: buying, stock at cost, selling, returns, losses, supplier bills, expenses, profit; books always balance.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { customerWithAddress, openCity, setup, type Harness, type TestUser } from './helpers';
import { trialBalance } from '../src/services/ledger';
import { OFFICIAL_STORE_ID } from '../src/services/config';

let h: Harness, admin: TestUser, sellerId: string, variantId: string, supplierId: string, main: string, second: string;
const A = '/v1/admin/official';
const api = (m: string, p: string, body?: unknown, token = admin.token) => h.call(m, p.startsWith('/v1') ? p : A + p, { token, body });
const k = () => `key-${Math.random().toString(36).slice(2)}-${Math.random()}`;
/** The three rules of services/official.ts. */
async function booksAgree() {
  const [r] = await h.sql`SELECT (SELECT coalesce(sum(qty),0) FROM warehouse_stock)::int AS shelves, (SELECT coalesce(sum(qty),0) FROM variant_costs)::int AS costs,
      (SELECT coalesce(sum(i.on_hand),0) FROM inventory i JOIN product_variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id JOIN sellers s ON s.id = p.seller_id WHERE s.is_platform_owned)::int AS on_hand,
      (SELECT coalesce(sum(total_value),0) FROM variant_costs)::bigint AS value, (SELECT balance FROM account_balances WHERE code = 'official:inventory') AS ledger`;
  expect(r.shelves).toBe(r.on_hand); expect(r.costs).toBe(r.on_hand); expect(Number(r.value)).toBe(Number(r.ledger));
  const tb = await trialBalance(h.sql); expect(tb.debit).toBe(tb.credit);
}
beforeAll(async () => {
  h = await setup('official'); admin = await h.user({ name: 'Admin', roles: [{ role: 'super_admin' }] }); await openCity(h);
  const [st] = await h.sql`SELECT seller_id FROM stores WHERE id = ${OFFICIAL_STORE_ID}`; sellerId = st.seller_id as string;
  await h.sql`UPDATE sellers SET city_id = ${h.ids.kpt} WHERE id = ${sellerId}`;
  await h.sql`UPDATE stores SET is_active = true WHERE id = ${OFFICIAL_STORE_ID}`;
  await h.sql`INSERT INTO seller_delivery_settings (seller_id, self_delivery_enabled, default_charge) VALUES (${sellerId}, true, 10000) ON CONFLICT (seller_id) DO UPDATE SET self_delivery_enabled = true, default_charge = 10000`;
  const p = await api('POST', `/v1/seller/${sellerId}/products`, { categoryId: h.ids.electronics, titleEn: 'Zahi Steel Bottle', variants: [{ sku: 'BOT-1', price: 100_000, stock: 0 }] });
  expect(p.status, p.text).toBe(201);
  await h.sql`UPDATE products SET status = 'published', published_at = now() WHERE id = ${p.json.id}`;
  variantId = (await h.sql`SELECT id FROM product_variants WHERE product_id = ${p.json.id}`)[0].id as string;
  supplierId = (await api('POST', '/suppliers', { name: 'Lahore Steel' })).json.id;
  main = (await h.sql`SELECT id FROM warehouses WHERE is_default`)[0].id as string;
  second = (await api('POST', '/warehouses', { name: 'Shop shelf' })).json.id;
});
afterAll(async () => { await h.close(); });

describe('buying', () => {
  it('receives in parts, never more than ordered, and the same press twice counts once', async () => {
    const po = await api('POST', '/purchase-orders', { supplierId, warehouseId: main, items: [{ variantId, qty: 10, unitCost: 40_000 }] });
    expect(po.status, po.text).toBe(201);
    const item = (await api('GET', `/purchase-orders/${po.json.id}`)).json.items[0].id, key = k();
    const rec = (qty: number, kk = k()) => api('POST', `/purchase-orders/${po.json.id}/receive`, { items: [{ itemId: item, qty }], key: kk });
    expect((await rec(6, key)).json.status).toBe('partially_received');
    expect((await rec(6, key)).json.repeated).toBe(true);
    expect((await rec(5)).status).toBe(422);
    expect((await rec(4)).json.status).toBe('received');
    await booksAgree();
    const o = (await api('GET', '/overview')).json;
    expect(o.stock[0]).toMatchObject({ on_hand: 10, unit_cost: 40_000 }); expect(o.suppliers[0].owed).toBe(400_000);
  });
  it('uses the average cost after a dearer purchase, and a purchase return lowers the bill', async () => {
    const po = await api('POST', '/purchase-orders', { supplierId, warehouseId: main, items: [{ variantId, qty: 10, unitCost: 60_000 }] });
    const item = (await api('GET', `/purchase-orders/${po.json.id}`)).json.items[0].id;
    await api('POST', `/purchase-orders/${po.json.id}/receive`, { items: [{ itemId: item, qty: 10 }], key: k() });
    expect((await api('GET', '/overview')).json.stock[0].unit_cost).toBe(50_000);
    const r = await api('POST', `/purchase-orders/${po.json.id}/return`, { items: [{ itemId: item, qty: 2 }], reason: 'Dented', key: k() });
    expect(r.json.value).toBe(120_000);
    const o = (await api('GET', '/overview')).json;
    expect(o.stock[0].on_hand).toBe(18); expect(o.suppliers[0].owed).toBe(880_000);
    await booksAgree();
  });
  it('pays the supplier, but not more than is owed and not twice', async () => {
    const key = k(), pay = (amount: number, kk = k()) => api('POST', `/suppliers/${supplierId}/payments`, { amount, method: 'cash', key: kk });
    expect((await pay(500_000, key)).json.stillOwed).toBe(380_000);
    expect((await pay(500_000, key)).json.repeated).toBe(true);
    expect((await pay(380_001)).status).toBe(422);
    await booksAgree();
  });
});

describe('stock', () => {
  it('moves between warehouses, writes off damage at cost and follows counted corrections', async () => {
    expect((await api('POST', '/stock/transfer', { variantId, from: main, to: second, qty: 5, key: k() })).status).toBe(200);
    expect((await api('POST', '/stock/transfer', { variantId, from: second, to: main, qty: 6, key: k() })).status).toBe(422);
    await booksAgree();
    expect((await api('POST', '/stock/damage', { variantId, warehouseId: second, qty: 1, reason: 'Broken in store', key: k() })).status).toBe(200);
    await booksAgree();
    const adj = (delta: number, kind = 'adjustment') => api('POST', `/v1/seller/${sellerId}/inventory/${variantId}/adjust`, { delta, kind, reason: 'counted' });
    expect((await adj(3)).json.onHand).toBe(20); expect((await adj(-4)).json.onHand).toBe(16);
    await booksAgree();
  });
  it('a warehouse with stock, and the main one, cannot be closed', async () => {
    expect((await api('PATCH', `/warehouses/${second}`, { isActive: false })).status).toBe(409);
    expect((await api('PATCH', `/warehouses/${main}`, { isActive: false })).status).toBe(409);
  });
});

describe('selling', () => {
  const sell = async (qty: number) => {
    const { cust, addressId } = await customerWithAddress(h);
    const o = await h.call('POST', '/v1/checkout/place', { token: cust.token, body: { addressId, paymentMethod: 'cod', items: [{ variantId, qty, method: 'seller_delivery' }] }, headers: { 'idempotency-key': k() } });
    expect(o.status, o.text).toBe(201);
    const [so] = await h.sql`SELECT * FROM seller_orders WHERE order_id = ${o.json.orderId}`;
    for (const to of ['confirmed', 'preparing', 'assigned_for_delivery', 'out_for_delivery', 'delivered']) {
      const r = await api('POST', `/v1/admin/orders/${so.id}/override`, { to, reason: 'test run' }); expect(r.status, r.text).toBe(200);
    }
    return { cust, so };
  };
  let before: any;
  beforeEach(async () => { before = (await api('GET', '/profit')).json; });
  it('a sale brings income and its cost; there is no commission and no debt to a seller', async () => {
    const { so } = await sell(2);
    const now = (await api('GET', '/profit')).json;
    expect(now.sales - before.sales).toBe(200_000); expect(now.delivery - before.delivery).toBe(Number(so.shipping_charge));
    expect(now.cogs - before.cogs).toBeGreaterThan(90_000);
    expect(now.netProfit - before.netProfit).toBe(200_000 + Number(so.shipping_charge) - (now.cogs - before.cogs));
    expect((await h.sql`SELECT 1 FROM financial_accounts WHERE code LIKE ${`seller:${sellerId}:%`}`).length).toBe(0);
    await booksAgree();
  });
  it('a returned item goes back to stock at its cost and the refund is an expense', async () => {
    const { cust, so } = await sell(1);
    const mid = (await api('GET', '/profit')).json;
    const [it] = await h.sql`SELECT id, cost_total FROM order_items WHERE seller_order_id = ${so.id as string}`;
    const ret = await h.call('POST', `/v1/orders/sub/${so.id}/returns`, { token: cust.token, body: { reason: 'Leaks', items: [{ orderItemId: it.id, qty: 1 }] } });
    expect(ret.status, ret.text).toBe(201);
    const res = await api('POST', `/v1/admin/returns/${ret.json.returnId}/resolve`, { approve: true, refundMethod: 'cash' }); expect(res.status, res.text).toBe(200);
    expect((await api('POST', `/v1/admin/refunds/${res.json.refundId}/pay`)).status).toBe(200);
    const now = (await api('GET', '/profit')).json;
    expect(now.refunds - mid.refunds).toBe(100_000); expect(mid.cogs - now.cogs).toBe(Number(it.cost_total));
    await booksAgree();
  });
  it('stock that was never written in a warehouse (old or demo data) can still be delivered', async () => {
    await h.sql`UPDATE inventory SET on_hand = on_hand + 5 WHERE variant_id = ${variantId}`;
    await sell(1);
    await booksAgree();
  });
  it('expenses lower the profit and can be taken back, never deleted', async () => {
    const key = k(), e = await api('POST', '/expenses', { category: 'rent', amount: 30_000, key });
    expect((await api('POST', '/expenses', { category: 'rent', amount: 30_000, key })).json.repeated).toBe(true);
    expect((await api('GET', '/profit')).json.expenses - before.expenses).toBe(30_000);
    expect((await api('POST', `/expenses/${e.json.id}/reverse`, { reason: 'Wrong month' })).status).toBe(200);
    expect((await api('GET', '/profit')).json.expenses).toBe(before.expenses);
    expect((await api('POST', `/expenses/${e.json.id}/reverse`, { reason: 'Wrong month' })).status).toBe(409);
    await booksAgree();
  });
});

describe('who may do this', () => {
  it('customers, other shops and city managers are kept out', async () => {
    const cust = await h.user({ name: 'C' }), city = await h.user({ name: 'CM', roles: [{ role: 'city_manager', cityId: h.ids.kpt }] });
    for (const t of [cust.token, city.token]) for (const p of ['/overview', '/profit', '/expenses']) expect((await api('GET', p, undefined, t)).status, p).toBe(403);
    expect((await h.call('GET', `${A}/overview`)).status).toBe(401);
  });
  it('only Official Store products can be bought here', async () => {
    const { sellerWithProduct } = await import('./helpers'); const s = await sellerWithProduct(h, admin);
    expect((await api('POST', '/purchase-orders', { supplierId, warehouseId: main, items: [{ variantId: s.variantId, qty: 1, unitCost: 1 }] })).status).toBe(422);
  });
});
