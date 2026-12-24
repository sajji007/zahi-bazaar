// Courier orders from checkout to the money arriving, the product file, city commission and shop fees.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { customerWithAddress, openCity, sellerWithProduct, setup, type Harness, type TestUser } from './helpers';

let h: Harness, admin: TestUser;
beforeAll(async () => { h = await setup('courier'); admin = await h.user({ name: 'Admin', roles: [{ role: 'super_admin' }] }); await openCity(h); });
afterAll(async () => { await h.close(); });
const key = () => `k-${Math.random().toString(36).slice(2)}`;
const balance = async (code: string) => Number((await h.sql`SELECT coalesce(sum(e.debit - e.credit), 0)::bigint AS n FROM ledger_entries e JOIN financial_accounts a ON a.id = e.account_id WHERE a.code = ${code}`)[0].n);

it('a courier order: booked by hand, tracked, delivered, and the courier hands over the cash', async () => {
  const s = await sellerWithProduct(h, admin, { price: 100_000 }), A = admin.token;
  const cp = (await h.call('POST', '/v1/admin/couriers', { token: A, body: { code: 'testpost', name: 'Test Post', codSupported: true } })); expect(cp.status, cp.text).toBe(201);
  const rate = await h.call('POST', `/v1/admin/couriers/${cp.json.id}/rates`, { token: A, body: { maxWeightGrams: 5000, charge: 25_000 } }); expect(rate.status, rate.text).toBe(201);
  await h.sql`UPDATE cities SET nationwide_outbound = true, nationwide_inbound = true, is_visible = true WHERE id IN (${h.ids.kpt}, ${h.ids.bwp})`;
  await h.sql`UPDATE products SET allow_courier = true WHERE id = ${s.productId}`; await h.sql`UPDATE feature_flags SET enabled = true WHERE key IN ('nationwide_marketplace','courier_delivery')`;
  const cust = await h.user({ name: 'Far Customer' });
  const ad = await h.call('POST', '/v1/me/addresses', { token: cust.token, body: { label: 'home', recipientName: 'Far', phone: cust.phone, cityId: h.ids.bwp, line1: 'House 1, Model Town', isDefault: true } }); expect(ad.status, ad.text).toBe(201);
  const o = await h.call('POST', '/v1/checkout/place', { token: cust.token, headers: { 'idempotency-key': key() }, body: { addressId: ad.json.id, paymentMethod: 'cod', items: [{ variantId: s.variantId, qty: 1, method: 'courier' }] } });
  expect(o.status, o.text).toBe(201);
  const [so] = await h.sql`SELECT so.id, so.cod_amount, so.shipping_charge, sh.id AS sh FROM seller_orders so JOIN shipments sh ON sh.seller_order_id = so.id WHERE so.seller_id = ${s.sellerId}`;
  expect([Number(so.shipping_charge), Number(so.cod_amount)]).toEqual([25_000, 125_000]);
  const shop = (to: string) => h.call('POST', `/v1/seller/${s.sellerId}/orders/${so.id}/status`, { token: s.owner.token, body: { to } });
  expect((await shop('confirmed')).status).toBe(200); expect((await shop('preparing')).status).toBe(200);
  const bk = await h.call('POST', `/v1/admin/shipments/${so.sh}/courier-booking`, { token: A, body: { providerId: cp.json.id, bookingRef: 'BK-1001', trackingNumber: 'TP123456' } }); expect(bk.status, bk.text).toBe(200);
  const seen = await h.call('GET', `/v1/orders/${o.json.order?.id ?? o.json.orderId ?? o.json.id}`, { token: cust.token }); expect(seen.text).toContain('TP123456');
  // order again: today's price, only what can still be bought, and only for the person who ordered
  const oid = o.json.order?.id ?? o.json.orderId ?? o.json.id, again = await h.call('GET', `/v1/orders/${oid}/again`, { token: cust.token });
  expect(again.status, again.text).toBe(200); expect(again.json.missing).toEqual([]); expect(again.json.lines[0]).toMatchObject({ qty: expect.any(Number), method: 'courier' });
  expect((await h.call('GET', `/v1/orders/${oid}/again`, { token: s.owner.token })).status).toBe(404);
  await h.sql`UPDATE product_variants SET is_active = false WHERE id = ${again.json.lines[0].variantId}`;
  const gone = await h.call('GET', `/v1/orders/${oid}/again`, { token: cust.token }); expect(gone.json.lines).toEqual([]); expect(gone.json.missing.length).toBe(1);
  expect((await shop('delivered')).status).toBe(403);   // the shop cannot confirm a courier parcel itself
  const done = await h.call('POST', `/v1/admin/orders/${so.id}/override`, { token: A, body: { to: 'delivered', reason: 'Courier tracking says delivered' } }); expect(done.status, done.text).toBe(200);
  const owed = `courier:${cp.json.id}:cod_receivable`; expect(await balance(owed)).toBe(125_000);
  expect((await h.call('POST', '/v1/admin/finance/courier-remittance', { token: A, body: { providerId: cp.json.id, amount: 125_000, reference: 'TP-PAY-1' } })).status).toBe(200);
  expect(await balance(owed)).toBe(0);
  const [t] = await h.sql`SELECT sum(debit)::bigint AS d, sum(credit)::bigint AS c FROM ledger_entries`; expect(Number(t.d)).toBe(Number(t.c));
});
it('a product file is taken in whole or not at all, and the shop gets its list back', async () => {
  const s = await sellerWithProduct(h, admin), [cat] = await h.sql`SELECT slug FROM categories WHERE id = ${h.ids.electronics}`;
  const send = (rows: string) => h.call('POST', `/v1/seller/${s.sellerId}/products/import`, { token: s.owner.token, body: { csv: `category_slug,title_en,sku,price,stock\n${rows}` } });
  const bad = await send(`${cat.slug},"Cable, long",CB-1,250,5\nno-such,Thing two,CB-2,100,1`); expect(bad.status).toBe(422); expect(bad.json).toMatchObject({ imported: 0, errors: [{ row: 3 }] });
  const good = await send(`${cat.slug},"Cable, long",CB-1,250.50,5\n${cat.slug},Thing two,CB-2,100,1`); expect(good.status, good.text).toBe(201); expect(good.json.imported).toBe(2);
  const [v] = await h.sql`SELECT v.price, i.on_hand FROM product_variants v JOIN inventory i ON i.variant_id = v.id JOIN products p ON p.id = v.product_id WHERE v.sku = 'CB-1' AND p.seller_id = ${s.sellerId}`;
  expect([Number(v.price), v.on_hand]).toEqual([25_050, 5]);
  const file = await h.call('GET', `/v1/seller/${s.sellerId}/products-export`, { token: s.owner.token }); expect(file.status).toBe(200); expect(file.text).toContain('"Cable, long"');
});
it('a city can have its own commission; a shop fee is charged once and lands on the shop account', async () => {
  const s = await sellerWithProduct(h, admin, { price: 100_000 }), { cust, addressId } = await customerWithAddress(h);
  expect((await h.call('POST', '/v1/admin/commission-rules', { token: admin.token, body: { scope: 'city', cityId: h.ids.kpt, calcType: 'percentage', rateBps: 300 } })).status).toBeLessThan(300);
  const o = await h.call('POST', '/v1/checkout/place', { token: cust.token, headers: { 'idempotency-key': key() }, body: { addressId, paymentMethod: 'cod', items: [{ variantId: s.variantId, qty: 1, method: 'seller_delivery' }] } }); expect(o.status).toBe(201);
  expect(Number((await h.sql`SELECT commission_total FROM seller_orders WHERE seller_id = ${s.sellerId}`)[0].commission_total)).toBe(3_000);
  const f = await h.call('POST', '/v1/admin/fees', { token: admin.token, body: { feeType: 'seller_subscription', amount: 50_000, period: 'monthly' } }); expect(f.status, f.text).toBeLessThan(300);
  const [fee] = await h.sql`SELECT id FROM fee_rules ORDER BY created_at DESC LIMIT 1`, before = await balance(`seller:${s.sellerId}:commission_receivable`);
  const charge = () => h.call('POST', `/v1/admin/fees/${fee.id}/charge`, { token: admin.token, body: { sellerId: s.sellerId, key: 'january-2027' } });
  expect((await charge()).status).toBe(201); expect((await charge()).json.repeated).toBe(true);
  expect(await balance(`seller:${s.sellerId}:commission_receivable`) - before).toBe(50_000);
});
