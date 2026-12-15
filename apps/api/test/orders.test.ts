// Order lifecycle, COD, ledger and permission scenarios against a real PostgreSQL database.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { customerWithAddress, openCity, sellerWithProduct, setup, totpAt, type Harness, type TestUser } from './helpers';
import { trialBalance, balance, acct } from '../src/services/ledger';

let h: Harness; let admin: TestUser;
beforeAll(async () => { h = await setup('orders'); admin = await h.user({ name: 'Super Admin', roles: [{ role: 'super_admin' }] }); });
afterAll(async () => { await h?.close(); });

async function place(token: string, addressId: string, variantId: string, qty: number, method: string, key = `k-${Math.random().toString(36).slice(2)}`) {
  return h.call('POST', '/v1/checkout/place', { token, headers: { 'idempotency-key': key },
    body: { addressId, items: [{ variantId, qty, method }], paymentMethod: 'cod' } });
}
async function orderDetail(token: string, orderId: string) { return (await h.call('GET', `/v1/orders/${orderId}`, { token })).json; }

describe('Catalog and city rules', () => {
  it('a product is only public after store approval and product moderation', async () => {
    const s = await sellerWithProduct(h, admin);
    const r = await h.call('GET', `/v1/products/${s.productSlug}`);
    expect(r.status).toBe(200);
    const search = await h.call('GET', `/v1/search?q=charger&city=${h.ids.kpt}`);
    expect(search.status).toBe(200);
    // The Flash Sale filter only returns products whose price is below the list price.
    await h.sql`UPDATE product_variants SET sale_price = price - 100 WHERE id = ${s.variantId}`;
    const sale = await h.call('GET', `/v1/search?onSale=1&city=${h.ids.kpt}`);
    expect(sale.status).toBe(200);
    expect(sale.json.items.length).toBeGreaterThan(0);
    for (const it of sale.json.items) expect(Number(it.price)).toBeLessThan(Number(it.list_price));
    await h.sql`UPDATE product_variants SET sale_price = NULL WHERE id = ${s.variantId}`;
    const none = await h.call('GET', `/v1/search?onSale=1&city=${h.ids.kpt}`);
    expect(none.json.items.find((it: { slug: string }) => it.slug === s.productSlug)).toBeUndefined();
  });
  it('checkout stays closed while the pilot city is not open for orders', async () => {
    const s = await sellerWithProduct(h, admin);
    const { cust, addressId } = await customerWithAddress(h);
    const r = await place(cust.token, addressId, s.variantId, 1, 'seller_delivery');
    expect(r.status).toBe(403);
    expect(r.json.error.code).toBe('checkout_disabled');
  });
});

describe('Shop location', () => {
  it('a new shop can be added with its map location, the owner can move it, others cannot', async () => {
    const owner = await h.user({ name: 'Location Owner' });
    const reg = await h.call('POST', '/v1/seller/register', { token: owner.token, body: { businessName: 'Map Traders', ownerName: 'Location Owner',
      contactPhone: owner.phone, cityId: h.ids.kpt, shopAddress: 'Railway Road, Khairpur Tamewali', storeName: 'Map Store', latitude: 29.581234, longitude: 72.237654 } });
    expect(reg.status).toBe(201);
    const sellerId = reg.json.sellerId as string;
    const half = await h.call('POST', '/v1/seller/register', { token: (await h.user({ name: 'Half' })).token, body: { businessName: 'Half Point', ownerName: 'Half',
      contactPhone: '03001234999', cityId: h.ids.kpt, shopAddress: 'Somewhere road', storeName: 'Half Store', latitude: 29.5 } });
    expect(half.status).toBe(422);
    let mine = await h.call('GET', '/v1/seller/mine', { token: owner.token });
    expect(mine.json.sellers[0].latitude).toBeCloseTo(29.581234, 5);
    const moved = await h.call('PUT', `/v1/seller/${sellerId}/location`, { token: owner.token, body: { latitude: 29.6, longitude: 72.25 } });
    expect(moved.status).toBe(200);
    mine = await h.call('GET', '/v1/seller/mine', { token: owner.token });
    expect(mine.json.sellers[0].longitude).toBeCloseTo(72.25, 5);
    const bad = await h.call('PUT', `/v1/seller/${sellerId}/location`, { token: owner.token, body: { latitude: 120, longitude: 72 } });
    expect(bad.status).toBe(422);
    const stranger = await h.user({ name: 'Stranger' });
    const denied = await h.call('PUT', `/v1/seller/${sellerId}/location`, { token: stranger.token, body: { latitude: 1, longitude: 1 } });
    expect(denied.status).toBe(403);
    const adminView = await h.call('GET', `/v1/admin/sellers/${sellerId}`, { token: admin.token });
    expect(Number(adminView.json.seller.latitude)).toBeCloseTo(29.6, 5);
  });
});

describe('COD order with seller delivery', () => {
  let s: Awaited<ReturnType<typeof sellerWithProduct>>; let cust: TestUser; let addressId: string; let orderId: string; let soId: string;
  beforeAll(async () => { await openCity(h); s = await sellerWithProduct(h, admin, { price: 50_000, stock: 5 }); ({ cust, addressId } = await customerWithAddress(h)); });

  it('places an order once even if the same request is sent twice (idempotency)', async () => {
    const r1 = await place(cust.token, addressId, s.variantId, 2, 'seller_delivery', 'same-key-123');
    expect(r1.status).toBe(201);
    const r2 = await place(cust.token, addressId, s.variantId, 2, 'seller_delivery', 'same-key-123');
    expect(r2.json.duplicate).toBe(true);
    expect(r2.json.orderId).toBe(r1.json.orderId);
    orderId = r1.json.orderId;
    const d = await orderDetail(cust.token, orderId);
    soId = d.sellerOrders[0].id;
    expect(d.sellerOrders.length).toBe(1);
    const [inv] = await h.sql`SELECT on_hand, reserved FROM inventory WHERE variant_id = ${s.variantId}`;
    expect(inv.reserved).toBe(2);
  });
  it('refuses to sell more than the available stock', async () => {
    const r = await place(cust.token, addressId, s.variantId, 4, 'seller_delivery');
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(r.status).toBeLessThan(500);
  });
  it('another seller cannot see or change this order', async () => {
    const other = await sellerWithProduct(h, admin);
    const r = await h.call('GET', `/v1/seller/${other.sellerId}/orders/${soId}`, { token: other.owner.token });
    expect(r.status).toBe(404);
    const r2 = await h.call('GET', `/v1/seller/${s.sellerId}/orders/${soId}`, { token: other.owner.token });
    expect(r2.status).toBe(403);
  });
  it('moves through the state machine and refuses an invalid jump', async () => {
    const jump = await h.call('POST', `/v1/seller/${s.sellerId}/orders/${soId}/status`, { token: s.owner.token, body: { to: 'delivered' } });
    expect(jump.status).toBe(409);
    for (const to of ['confirmed', 'preparing', 'assigned_for_delivery', 'out_for_delivery']) {
      const r = await h.call('POST', `/v1/seller/${s.sellerId}/orders/${soId}/status`, { token: s.owner.token, body: { to } });
      expect(r.status, `${to}: ${r.text}`).toBe(200);
    }
  });
  it('needs the customer confirmation code to mark delivered', async () => {
    const wrong = await h.call('POST', `/v1/seller/${s.sellerId}/orders/${soId}/status`, { token: s.owner.token, body: { to: 'delivered', code: '000000' } });
    expect(wrong.status).toBe(400);
    const d = await orderDetail(cust.token, orderId);
    const code = d.sellerOrders[0].confirmationCode;
    const ok = await h.call('POST', `/v1/seller/${s.sellerId}/orders/${soId}/status`, { token: s.owner.token, body: { to: 'delivered', code } });
    expect(ok.status).toBe(200);
  });
  it('posts balanced double-entry ledger entries: seller collected COD and owes commission', async () => {
    const tb = await trialBalance(h.sql);
    expect(tb.debit).toBe(tb.credit);
    // 5% of Rs 1,000 product value = Rs 50 commission (shipping excluded)
    expect(await balance(h.sql, acct.sellerCommissionReceivable(s.sellerId))).toBe(5_000);
    const [inv] = await h.sql`SELECT on_hand, reserved FROM inventory WHERE variant_id = ${s.variantId}`;
    expect(inv.on_hand).toBe(3); expect(inv.reserved).toBe(0);
  });
  it('commission payment by the seller is applied only after finance verifies it', async () => {
    const sub = await h.call('POST', `/v1/seller/${s.sellerId}/commission-payments`, { token: s.owner.token, body: { amount: 5_000, method: 'jazzcash', reference: 'JC-123' } });
    expect(sub.status).toBe(201);
    expect(await balance(h.sql, acct.sellerCommissionReceivable(s.sellerId))).toBe(5_000);
    const v = await h.call('POST', `/v1/admin/finance/commission-payments/${sub.json.id}/verify`, { token: admin.token, body: { accept: true } });
    expect(v.status, v.text).toBe(200);
    expect(await balance(h.sql, acct.sellerCommissionReceivable(s.sellerId))).toBe(0);
  });
  it('return and refund: commission is reversed and the ledger stays balanced', async () => {
    const d = await orderDetail(cust.token, orderId);
    const ret = await h.call('POST', `/v1/orders/sub/${soId}/returns`, { token: cust.token, body: { reason: 'Not working', items: [{ orderItemId: d.items[0].id, qty: 1 }] } });
    expect(ret.status, ret.text).toBe(201);
    const res = await h.call('POST', `/v1/admin/returns/${ret.json.returnId}/resolve`, { token: admin.token, body: { approve: true, refundMethod: 'bank_transfer' } });
    expect(res.status, res.text).toBe(200);
    expect(res.json.refundAmount).toBe(50_000);
    const pay = await h.call('POST', `/v1/admin/refunds/${res.json.refundId}/pay`, { token: admin.token });
    expect(pay.status, pay.text).toBe(200);
    const tb = await trialBalance(h.sql);
    expect(tb.debit).toBe(tb.credit);
    const [inv] = await h.sql`SELECT on_hand FROM inventory WHERE variant_id = ${s.variantId}`;
    expect(inv.on_hand).toBe(4);
  });
});

describe('Concurrency', () => {
  it('two customers buying the last unit at the same time: exactly one order succeeds', async () => {
    const s = await sellerWithProduct(h, admin, { stock: 1 });
    const a = await customerWithAddress(h); const b = await customerWithAddress(h);
    const [r1, r2] = await Promise.all([place(a.cust.token, a.addressId, s.variantId, 1, 'seller_delivery'),
                                        place(b.cust.token, b.addressId, s.variantId, 1, 'seller_delivery')]);
    expect([r1.status, r2.status].filter((x) => x === 201).length).toBe(1);
    const [inv] = await h.sql`SELECT on_hand, reserved FROM inventory WHERE variant_id = ${s.variantId}`;
    expect(inv.reserved).toBe(1);
  });
});

describe('Cancellation and failed delivery', () => {
  it('customer cancellation of a pending order releases reserved stock', async () => {
    const s = await sellerWithProduct(h, admin, { stock: 3 });
    const { cust, addressId } = await customerWithAddress(h);
    const r = await place(cust.token, addressId, s.variantId, 2, 'seller_delivery');
    const d = await orderDetail(cust.token, r.json.orderId);
    const c = await h.call('POST', `/v1/orders/sub/${d.sellerOrders[0].id}/cancel`, { token: cust.token, body: { reason: 'Changed my mind' } });
    expect(c.status).toBe(200);
    const [inv] = await h.sql`SELECT on_hand, reserved FROM inventory WHERE variant_id = ${s.variantId}`;
    expect(inv.reserved).toBe(0); expect(inv.on_hand).toBe(3);
  });
  it('a failed delivery needs a reason and posts no revenue', async () => {
    const s = await sellerWithProduct(h, admin, { stock: 3 });
    const { cust, addressId } = await customerWithAddress(h);
    const r = await place(cust.token, addressId, s.variantId, 1, 'seller_delivery');
    const soId = (await orderDetail(cust.token, r.json.orderId)).sellerOrders[0].id;
    for (const to of ['confirmed', 'preparing', 'assigned_for_delivery'])
      await h.call('POST', `/v1/seller/${s.sellerId}/orders/${soId}/status`, { token: s.owner.token, body: { to } });
    const noReason = await h.call('POST', `/v1/seller/${s.sellerId}/orders/${soId}/status`, { token: s.owner.token, body: { to: 'delivery_failed' } });
    expect(noReason.status).toBe(422);
    const ok = await h.call('POST', `/v1/seller/${s.sellerId}/orders/${soId}/status`, { token: s.owner.token, body: { to: 'delivery_failed', failedReason: 'customer_unreachable' } });
    expect(ok.status).toBe(200);
    expect(await balance(h.sql, acct.sellerCommissionReceivable(s.sellerId))).toBe(0);
  });
});

describe('Zahi rider delivery (rider collects COD)', () => {
  it('rider delivers with the code, cash is tracked and handed over, seller payable is settled', async () => {
    await h.sql`UPDATE feature_flags SET enabled = true WHERE key = 'zahi_rider_network'`;
    await h.sql`UPDATE cities SET zahi_rider_service = true WHERE id = ${h.ids.kpt}`;
    const s = await sellerWithProduct(h, admin, { price: 100_000, stock: 2 });
    const { cust, addressId } = await customerWithAddress(h);
    const r = await place(cust.token, addressId, s.variantId, 1, 'zahi_rider');
    expect(r.status, r.text).toBe(201);
    const d = await orderDetail(cust.token, r.json.orderId);
    const soId = d.sellerOrders[0].id;
    for (const to of ['confirmed', 'preparing']) await h.call('POST', `/v1/seller/${s.sellerId}/orders/${soId}/status`, { token: s.owner.token, body: { to } });
    const riderUser = await h.user({ name: 'Rider', roles: [{ role: 'rider', cityId: h.ids.kpt }] });
    const [rider] = await h.sql`INSERT INTO riders (user_id, city_id, status) VALUES (${riderUser.id}, ${h.ids.kpt}, 'active') RETURNING id`;
    const [sh] = await h.sql`SELECT id FROM shipments WHERE seller_order_id = ${soId}`;
    const as = await h.call('POST', `/v1/admin/shipments/${sh.id}/assign-rider`, { token: admin.token, body: { riderId: rider.id } });
    expect(as.status, as.text).toBe(200);
    // seller cannot mark a rider delivery as delivered
    expect((await h.call('POST', `/v1/seller/${s.sellerId}/orders/${soId}/status`, { token: s.owner.token, body: { to: 'delivered', code: '123456' } })).status).toBe(403);
    const list = await h.call('GET', '/v1/rider/assignments', { token: riderUser.token });
    expect(list.json.assignments.length).toBe(1);
    const aid = list.json.assignments[0].id;
    expect((await h.call('POST', `/v1/rider/assignments/${aid}/picked-up`, { token: riderUser.token })).status).toBe(200);
    const code = (await orderDetail(cust.token, r.json.orderId)).sellerOrders[0].confirmationCode;
    const del = await h.call('POST', `/v1/rider/assignments/${aid}/delivered`, { token: riderUser.token, body: { code } });
    expect(del.status, del.text).toBe(200);
    const total = d.sellerOrders[0].cod_amount as number;
    expect(await balance(h.sql, acct.riderCash(rider.id))).toBe(total);
    // platform owes the seller product value minus 5% commission (rider charge stays with the platform)
    expect(await balance(h.sql, acct.sellerPayable(s.sellerId))).toBe(95_000);
    const ho = await h.call('POST', '/v1/admin/finance/rider-handover', { token: admin.token, body: { riderId: rider.id, amount: total } });
    expect(ho.status, ho.text).toBe(200);
    expect(await balance(h.sql, acct.riderCash(rider.id))).toBe(0);
    const st = await h.call('POST', '/v1/admin/finance/settlements', { token: admin.token, body: { sellerId: s.sellerId } });
    expect(st.status, st.text).toBe(201);
    const finance = await h.user({ name: 'Finance Officer', roles: [{ role: 'finance' }] });
    const own = await h.call('POST', `/v1/admin/finance/settlements/${st.json.id}/pay`, { token: admin.token, body: { reference: 'IBFT-778' } });
    expect(own.status).toBe(403); // maker-checker: the creator cannot pay out
    const paid = await h.call('POST', `/v1/admin/finance/settlements/${st.json.id}/pay`, { token: finance.token, body: { reference: 'IBFT-778' } });
    expect(paid.status, paid.text).toBe(200);
    expect(await balance(h.sql, acct.sellerPayable(s.sellerId))).toBe(0);
    const tb = await trialBalance(h.sql);
    expect(tb.debit).toBe(tb.credit);
  });
  it('a rider cannot act on another rider’s delivery', async () => {
    const other = await h.user({ roles: [{ role: 'rider', cityId: h.ids.kpt }] });
    await h.sql`INSERT INTO riders (user_id, city_id, status) VALUES (${other.id}, ${h.ids.kpt}, 'active')`;
    const [a] = await h.sql`SELECT id FROM delivery_assignments LIMIT 1`;
    expect((await h.call('POST', `/v1/rider/assignments/${a.id}/picked-up`, { token: other.token })).status).toBe(404);
  });
});

describe('Staff scoping and controls', () => {
  it('a City Manager of another city cannot see this city’s orders', async () => {
    const cm = await h.user({ roles: [{ role: 'city_manager', cityId: h.ids.bwp }] });
    const r = await h.call('GET', '/v1/admin/orders', { token: cm.token });
    expect(r.status).toBe(200);
    expect(r.json.orders.length).toBe(0);
    const [so] = await h.sql`SELECT id FROM seller_orders LIMIT 1`;
    expect((await h.call('GET', `/v1/admin/orders/${so.id}`, { token: cm.token })).status).toBe(403);
  });
  it('restricting a seller blocks new orders but keeps existing ones', async () => {
    const s = await sellerWithProduct(h, admin);
    const { cust, addressId } = await customerWithAddress(h);
    const first = await place(cust.token, addressId, s.variantId, 1, 'seller_delivery');
    expect(first.status).toBe(201);
    const rs = await h.call('POST', `/v1/admin/sellers/${s.sellerId}/restriction`, { token: admin.token, body: { restricted: true, reason: 'Commission overdue' } });
    expect(rs.status, rs.text).toBe(200);
    const second = await place(cust.token, addressId, s.variantId, 1, 'seller_delivery');
    expect(second.status).toBeGreaterThanOrEqual(400);
    const d = await orderDetail(cust.token, first.json.orderId);
    expect(d.sellerOrders[0].status).toBe('pending');
  });
  it('a staff status override needs a reason and is audited', async () => {
    const [so] = await h.sql`SELECT id FROM seller_orders WHERE status = 'pending' LIMIT 1`;
    expect((await h.call('POST', `/v1/admin/orders/${so.id}/override`, { token: admin.token, body: { to: 'cancelled' } })).status).toBe(422);
    const ok = await h.call('POST', `/v1/admin/orders/${so.id}/override`, { token: admin.token, body: { to: 'cancelled', reason: 'Customer called support' } });
    expect(ok.status, ok.text).toBe(200);
    const [a] = await h.sql`SELECT 1 FROM audit_logs WHERE action = 'order.override_status' AND entity_id = ${so.id}`;
    expect(a).toBeTruthy();
  });
  it('finance adjustments need a second person to approve', async () => {
    const req = await h.call('POST', '/v1/admin/finance/adjustments', { token: admin.token, body: { account: 'platform:cash', counter: 'platform:adjustments', amount: 1000, direction: 'debit', reason: 'Bank interest' } });
    expect(req.status, req.text).toBe(201);
    const self = await h.call('POST', `/v1/admin/finance/adjustments/${req.json.id}/decision`, { token: admin.token, body: { approve: true } });
    expect(self.status).toBe(403);
    const fin2 = await h.user({ roles: [{ role: 'finance' }] });
    const ok = await h.call('POST', `/v1/admin/finance/adjustments/${req.json.id}/decision`, { token: fin2.token, body: { approve: true } });
    expect(ok.status, ok.text).toBe(200);
    const tb = await trialBalance(h.sql);
    expect(tb.debit).toBe(tb.credit);
  });
  it('the dashboard and health checks report a balanced ledger', async () => {
    const hl = await h.call('GET', '/v1/admin/system/health', { token: admin.token });
    expect(hl.json.ledgerBalanced).toBe(true);
    expect((await h.call('GET', '/v1/admin/dashboard', { token: admin.token })).status).toBe(200);
    void totpAt;
  });
});
