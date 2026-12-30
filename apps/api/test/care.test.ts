// Protection of orders and money, reviews, help requests, news of items that are back, and the balance sheet.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { acct, balance, trialBalance } from '../src/services/ledger';
import { housekeeping } from '../src/services/jobs';
import { customerWithAddress, openCity, sellerWithProduct, setup, type Harness, type TestUser } from './helpers';

let h: Harness, admin: TestUser, cust: TestUser, addressId: string, shop: Awaited<ReturnType<typeof sellerWithProduct>>, n = 0;
const A = (m: string, p: string, body?: unknown, u = admin) => h.call(m, `/v1/admin${p}`, { token: u.token, body });
const flag = (key: string, on: boolean) => h.sql`UPDATE feature_flags SET enabled = ${on} WHERE key = ${key}`;
async function order(who = cust, where = addressId, s = shop) {
  const r = await h.call('POST', '/v1/checkout/place', { token: who.token, headers: { 'idempotency-key': `care-test-${++n}-key` }, body: { addressId: where, paymentMethod: 'cod', items: [{ variantId: s.variantId, qty: 1, method: 'seller_delivery' }] } });
  if (r.status !== 201) throw new Error(r.text);
  const d = (await h.call('GET', `/v1/orders/${r.json.orderId}`, { token: who.token })).json;
  return { orderId: r.json.orderId as string, number: r.json.orderNumber as string, so: d.sellerOrders[0].id as string, code: d.sellerOrders[0].confirmationCode as string, item: d.items[0].id as string };
}
const step = (so: string, to: string, extra = {}, s = shop) => h.call('POST', `/v1/seller/${s.sellerId}/orders/${so}/status`, { token: s.owner.token, body: { to, ...extra } });
const onTheWay = async (so: string, s = shop) => { for (const to of ['confirmed', 'preparing', 'assigned_for_delivery', 'out_for_delivery']) expect((await step(so, to, {}, s)).status).toBe(200); };
const done = async (o: Awaited<ReturnType<typeof order>>, s = shop) => { await onTheWay(o.so, s); const r = await step(o.so, 'delivered', { code: o.code }, s); expect(r.status, r.text).toBe(200); };

beforeAll(async () => {
  h = await setup('care'); admin = await h.user({ name: 'Owner', roles: [{ role: 'super_admin' }] });
  await openCity(h); shop = await sellerWithProduct(h, admin, { stock: 100 }); ({ cust, addressId } = await customerWithAddress(h));
}, 120_000);
afterAll(async () => { const t = await trialBalance(h.sql); expect(t.debit).toBe(t.credit); await h.close(); });

describe('the delivery code', () => {
  it('is not told to somebody who only knows the order number and the mobile number', async () => {
    const o = await order(), body = { orderNumber: o.number, phone: '' };
    body.phone = (await h.sql`SELECT address_snapshot->>'phone' AS p FROM orders WHERE id = ${o.orderId}`)[0].p as string;
    const other = await h.call('POST', '/v1/orders/track', { body }); expect(other.status).toBe(200);
    expect(other.json.sellerOrders[0]).toMatchObject({ confirmationCode: null, codeAfterLogin: true }); expect(other.text).not.toContain(cust.id);
    expect((await h.call('POST', '/v1/orders/track', { token: shop.owner.token, body })).json.sellerOrders[0].confirmationCode).toBeNull();
    expect((await h.call('POST', '/v1/orders/track', { token: cust.token, body })).json.sellerOrders[0].confirmationCode).toBe(o.code);
  });
  it('cannot be guessed: many tries at once stop at the limit, staff hear of it, and staff can finish the order', async () => {
    const o = await order(); await onTheWay(o.so);
    const wrong = Array.from({ length: 12 }, (_, i) => String((Number(o.code) + i + 1) % 10_000).padStart(4, '0'));
    const st = (await Promise.all(wrong.map((code) => step(o.so, 'delivered', { code })))).map((r) => r.status);
    expect(st.filter((x) => x === 400)).toHaveLength(5); expect(st.filter((x) => x === 429)).toHaveLength(7);
    expect((await step(o.so, 'delivered', { code: o.code })).status).toBe(429);
    expect((await h.sql`SELECT 1 FROM notifications WHERE event = 'staff.support' AND user_id = ${admin.id} AND title LIKE 'Delivery code%'`).length).toBe(1);
    // another shop can neither try nor lock it
    const other = await sellerWithProduct(h, admin);
    expect((await step(o.so, 'delivered', { code: '0000' }, other)).status).toBe(404);
    await flag('delivery_code_limit', false); expect((await step(o.so, 'delivered', { code: o.code })).status).toBe(200); await flag('delivery_code_limit', true);
  });
  it('a wrong step does not use up a try, a right code clears them', async () => {
    const o = await order(); await step(o.so, 'delivered', { code: o.code });
    expect((await h.sql`SELECT tries FROM delivery_code_tries WHERE seller_order_id = ${o.so}`)[0].tries).toBe(0);
    await done(o); expect((await h.sql`SELECT 1 FROM delivery_code_tries WHERE seller_order_id = ${o.so}`).length).toBe(0);
  });
});

it('a failed delivery is told to the customer, and a shop with many of them is shown to staff once', async () => {
  const s = await sellerWithProduct(h, admin, { stock: 20 });
  for (let i = 0; i < 4; i++) { const o = await order(cust, addressId, s); await onTheWay(o.so, s); expect((await step(o.so, 'delivery_failed', { failedReason: 'customer_refused' }, s)).status).toBe(200);
    await h.sql`UPDATE seller_orders SET status = 'returned' WHERE id = ${o.so}`; }
  expect((await h.sql`SELECT 1 FROM notifications WHERE event = 'order.delivery_failed' AND user_id = ${cust.id}`).length).toBe(4);
  const flags = (await A('GET', '/fraud-flags')).json.flags.filter((f: any) => f.rule === 'shop_failed_often');
  expect(flags).toHaveLength(1); expect(flags[0].subject_name).toBeTruthy(); expect(flags[0].detail.failed).toBe(3);
});

it('many wrong passwords sent together do not slip past the lock', async () => {
  const u = await h.user({ name: 'Target' });
  const go = (password: string) => h.call('POST', '/v1/auth/login', { body: { identifier: u.phone, password } });
  const r = (await Promise.all(Array.from({ length: 15 }, (_, i) => go(`wrong-password-${i}`)))).map((x) => x.status);
  expect(r.filter((x) => x === 401).length).toBeLessThanOrEqual(5);
  expect((await go(u.password)).status).toBe(429);
  await h.sql`UPDATE users SET locked_until = now() - interval '1 second' WHERE id = ${u.id}`; expect((await go(u.password)).status).toBe(200);
  expect((await h.sql`SELECT failed_login_count AS n, locked_until FROM users WHERE id = ${u.id}`)[0]).toMatchObject({ n: 0, locked_until: null });
});

it('a refund that Zahi pays for a shop that holds the cash is added to what the shop owes', async () => {
  const s = await sellerWithProduct(h, admin, { stock: 5 }), o = await order(cust, addressId, s); await done(o, s);
  const before = await balance(h.sql, acct.sellerCommissionReceivable(s.sellerId)); expect(before).toBeGreaterThan(0);
  const ret = await h.call('POST', `/v1/orders/sub/${o.so}/returns`, { token: cust.token, body: { reason: 'Not working', items: [{ orderItemId: o.item, qty: 1 }] } }); expect(ret.status, ret.text).toBe(201);
  const res = await A('POST', `/returns/${ret.json.returnId}/resolve`, { approve: true, refundMethod: 'jazzcash', fundedBy: 'seller' }); expect(res.status, res.text).toBe(200);
  expect((await A('POST', `/refunds/${res.json.refundId}/pay`)).status).toBe(200);
  expect(await balance(h.sql, acct.sellerPayable(s.sellerId))).toBe(0);
  expect(await balance(h.sql, acct.sellerCommissionReceivable(s.sellerId))).toBe(res.json.refundAmount);   // commission given back, refund owed
});

it('the same transaction number is refused for one shop and marked between two', async () => {
  const b = await sellerWithProduct(h, admin), pay = (s: typeof shop, reference: string) => h.call('POST', `/v1/seller/${s.sellerId}/commission-payments`, { token: s.owner.token, body: { amount: 100, method: 'jazzcash', reference } });
  expect((await pay(shop, 'TX-77 88')).status).toBe(201); expect((await pay(shop, 'tx7788')).status).toBe(409); expect((await pay(b, 'TX7788')).status).toBe(201);
  const l = (await A('GET', '/finance/commission-payments')).json.payments; expect(l.filter((p: any) => p.same_reference)).toHaveLength(2);
  await flag('payment_ref_check', false); expect((await pay(shop, 'TX7788')).status).toBe(201); await flag('payment_ref_check', true);
});

describe('reviews', () => {
  it('not by the shop itself; a reported one can be hidden and shown again, and the stars follow', async () => {
    const own = await order(); await done(own);
    const say = (item: string, productRating: number, u = cust) => h.call('POST', '/v1/reviews', { token: u.token, body: { orderItemId: item, productRating, sellerRating: productRating, body: 'Some words' } });
    const good = await say(own.item, 5); expect(good.status, good.text).toBe(201);
    const o2 = await order(); await done(o2); const bad = await say(o2.item, 1); expect(bad.status).toBe(201);
    const stars = async () => { const [x] = await h.sql`SELECT p.rating_avg::float AS a, p.rating_count AS n, t.rating_avg::float AS sa, t.rating_count AS sn FROM products p JOIN stores t ON t.id = p.store_id JOIN product_variants v ON v.product_id = p.id WHERE v.id = ${shop.variantId}`; return x; };
    expect(await stars()).toMatchObject({ a: 3, n: 2, sa: 3, sn: 2 });
    await h.sql`INSERT INTO user_roles (user_id, role_code, seller_id) VALUES (${cust.id}, 'seller_manager', ${shop.sellerId})`;
    const o3 = await order(); await done(o3); expect((await say(o3.item, 5)).status).toBe(403);
    await h.sql`DELETE FROM user_roles WHERE user_id = ${cust.id} AND seller_id = ${shop.sellerId}`;
    for (let i = 0; i < 2; i++) expect((await h.call('POST', `/v1/reviews/${bad.json.id}/report`, { token: shop.owner.token, body: { reason: 'Not true' } })).status).toBe(201);
    expect((await h.sql`SELECT 1 FROM notifications WHERE event = 'staff.reviews'`).length).toBe(1);
    const l = await A('GET', '/reviews?show=reported'); expect(l.json).toMatchObject({ open: 1, reviews: [{ id: bad.json.id, reports: [{ reason: 'Not true' }] }] });
    expect((await A('POST', `/reviews/${bad.json.id}`, { action: 'hide' })).status).toBe(422);
    expect((await A('POST', `/reviews/${bad.json.id}`, { action: 'hide', reason: 'gaali' })).status).toBe(200);
    expect(await stars()).toMatchObject({ a: 5, n: 1, sa: 5, sn: 1 }); expect((await A('GET', '/reviews?show=reported')).json.open).toBe(0);
    expect((await A('POST', `/reviews/${bad.json.id}`, { action: 'show' })).status).toBe(200); expect(await stars()).toMatchObject({ a: 3, n: 2 });
    expect((await A('GET', '/reviews', undefined, cust)).status).toBe(403);
  });
});

it('help requests have an urgency and an owner', async () => {
  const mk = (category: string, subject: string) => h.call('POST', '/v1/support/tickets', { token: cust.token, body: { category, subject, message: 'Please help me' } });
  const a = await mk('refund', 'Money back'), b = await mk('other', 'A question'); expect(a.status).toBe(201);
  let l = (await A('GET', '/support/tickets')).json.tickets; expect(l.map((t: any) => t.priority)).toEqual(['high', 'normal']);
  expect((await A('PUT', `/support/tickets/${b.json.id}`, { priority: 'urgent', mine: true })).status).toBe(200);
  l = (await A('GET', '/support/tickets')).json.tickets; expect(l[0]).toMatchObject({ id: b.json.id, priority: 'urgent', status: 'assigned', assigned_to: admin.id });
  expect((await A('PUT', `/support/tickets/${b.json.id}`, { priority: 'low' }, cust)).status).toBe(403);
});

it('tells who waited when an item is back, once', async () => {
  const s = await sellerWithProduct(h, admin, { stock: 1 }), want = (on: boolean) => h.call('PUT', `/v1/offers/stock-alert/${s.variantId}`, { token: cust.token, body: { on } });
  expect((await want(true)).status).toBe(409);
  await h.sql`UPDATE inventory SET on_hand = 0 WHERE variant_id = ${s.variantId}`; expect((await want(true)).status).toBe(200);
  const [v] = await h.sql`SELECT product_id FROM product_variants WHERE id = ${s.variantId}`;
  expect((await h.call('GET', `/v1/offers/state?product=${v.product_id}`, { token: cust.token })).json.waiting).toEqual([s.variantId]);
  const told = async () => (await h.sql`SELECT 1 FROM notifications WHERE event = 'offer.stock' AND user_id = ${cust.id}`).length;
  await housekeeping(h.sql, false); expect(await told()).toBe(0);
  await h.sql`UPDATE inventory SET on_hand = 3 WHERE variant_id = ${s.variantId}`; await housekeeping(h.sql, false); await housekeeping(h.sql, false); expect(await told()).toBe(1);
});

it('corrects a saved address, only its owner', async () => {
  const [a] = await h.sql`SELECT * FROM addresses WHERE id = ${addressId}`, body = { label: 'office', recipientName: 'New Name', phone: '03001234567', cityId: a.city_id, areaId: a.area_id, line1: 'Street 9' };
  expect((await h.call('PUT', `/v1/me/addresses/${addressId}`, { token: shop.owner.token, body })).status).toBe(404);
  expect((await h.call('PUT', `/v1/me/addresses/${addressId}`, { token: cust.token, body })).status).toBe(200);
  expect((await h.sql`SELECT line1 FROM addresses WHERE id = ${addressId}`)[0].line1).toBe('Street 9');
});

it('the balance sheet balances and the cash follows', async () => {
  const r = await A('GET', '/finance/statement'); expect(r.status, r.text).toBe(200);
  expect(r.json.balanced).toBe(true); expect(r.json.assets.length).toBeGreaterThan(0); expect(r.json.cash.closing).toBe(await balance(h.sql, 'platform:cash'));
  expect((await A('GET', '/finance/statement', undefined, cust)).status).toBe(403);
  await flag('balance_sheet', false); expect((await A('GET', '/finance/statement')).status).toBeGreaterThanOrEqual(400); await flag('balance_sheet', true);
});

it('tells staff once about work that failed for good', async () => {
  await h.sql`INSERT INTO jobs (kind, payload, status, locked_at) VALUES ('summary.daily', '{}', 'dead', now())`;
  await housekeeping(h.sql, true); await housekeeping(h.sql, true);
  expect((await h.sql`SELECT 1 FROM notifications WHERE event = 'staff.system' AND user_id = ${admin.id}`).length).toBe(1);
});
