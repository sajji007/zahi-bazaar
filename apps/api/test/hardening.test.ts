// Security and data-integrity fixes of the December 2026 audit: every defect found there has a test that failed before its fix.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { customerWithAddress, openCity, sellerWithProduct, setup, totpAt, type Harness, type TestUser } from './helpers';
import { housekeeping } from '../src/services/jobs';
import { postDeliveryLedger } from '../src/services/orders';
import { trialBalance } from '../src/services/ledger';

let h: Harness, admin: TestUser;
beforeAll(async () => { h = await setup('hard'); admin = await h.user({ name: 'Admin', roles: [{ role: 'super_admin' }] }); await openCity(h); });
afterAll(async () => { await h.close(); });
const setGlobal = (key: string, value: unknown) => value === null ? h.sql`DELETE FROM platform_settings WHERE key = ${key}` : h.sql`INSERT INTO platform_settings (key, value) VALUES (${key}, ${h.sql.json(value as never)}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
async function placed(opts: { qty?: number; price?: number } = {}) {
  const shop = await sellerWithProduct(h, admin, { price: opts.price }); const { cust, addressId } = await customerWithAddress(h);
  const body = { addressId, paymentMethod: 'cod', items: [{ variantId: shop.variantId, qty: opts.qty ?? 2, method: 'seller_delivery' }] };
  const r = await h.call('POST', '/v1/checkout/place', { token: cust.token, body, headers: { 'idempotency-key': `k-${Math.random()}-long` } });
  expect(r.status, r.text).toBe(201);
  const [so] = await h.sql`SELECT * FROM seller_orders WHERE order_id = ${r.json.orderId as string}`;
  return { ...shop, cust, addressId, body, orderId: r.json.orderId as string, so };
}

describe('codes and sessions', () => {
  it('counts wrong password-reset codes and stops after the limit, even with the right code', async () => {
    const u = await h.user({ name: 'Forgetful' });
    const c = await h.call('POST', `/v1/admin/people/${u.id}/reset-code`, { token: admin.token });
    expect(c.status, c.text).toBe(200);
    const wrong = c.json.code === '000000' ? '111111' : '000000';
    const send = (code: string) => h.call('POST', '/v1/auth/password/reset', { body: { identifier: u.phone, code, newPassword: 'Another1Pass' } });
    expect((await send(wrong)).status).toBe(401);
    const [o] = await h.sql`SELECT attempts FROM otp_challenges WHERE destination = ${u.phone} ORDER BY created_at DESC LIMIT 1`;
    expect(o.attempts).toBe(1);
    for (let i = 0; i < 6; i++) await send(wrong);
    expect((await send(c.json.code)).status).not.toBe(200);
    expect((await h.call('POST', '/v1/auth/login', { body: { identifier: u.phone, password: u.password } })).status).toBe(200);
  });
  it('an old refresh token ends the session for good', async () => {
    const u = await h.user({ name: 'Two devices' });
    const l = await h.call('POST', '/v1/auth/login', { body: { identifier: u.phone, password: u.password } });
    const n = await h.call('POST', '/v1/auth/refresh', { body: { refreshToken: l.json.refreshToken } });
    expect(n.status).toBe(200);
    const m = await h.call('POST', '/v1/auth/refresh', { body: { refreshToken: n.json.refreshToken } }); expect(m.status).toBe(200);   // the new key was used, so the first one is really old now
    expect((await h.call('POST', '/v1/auth/refresh', { body: { refreshToken: l.json.refreshToken } })).status).toBe(401);
    expect((await h.call('POST', '/v1/auth/refresh', { body: { refreshToken: m.json.refreshToken } })).status).toBe(401);
    expect((await h.sql`SELECT 1 FROM security_events WHERE kind = 'refresh_token_reuse' AND user_id = ${u.id}`).length).toBe(1);
  });
  it('an authenticator code works only once', async () => {
    const code = await totpAt(admin.mfaSecret!, Date.now() + 30_000);
    const go = () => h.call('POST', '/v1/auth/reauth', { token: admin.token, body: { password: admin.password, code } });
    expect((await go()).status).toBe(200);
    expect((await go()).status).toBe(401);
  });
  it('sensitive limits are counted in the database, so another server instance continues the count', async () => {
    const hit = () => h.call('POST', '/v1/orders/track', { body: { orderNumber: 'ZB000000-111111', phone: '03001112223' }, headers: { 'cf-connecting-ip': '9.9.9.9', 'x-test-ratelimit': 'on' } });
    expect((await hit()).status).toBe(404);
    const [r] = await h.sql`SELECT key, hits FROM rate_limits WHERE key LIKE 'track%' AND key LIKE '%9.9.9.9%'`;
    expect(r.hits).toBe(1);
    await h.sql`UPDATE rate_limits SET hits = 60 WHERE key = ${r.key as string}`;
    expect((await hit()).status).toBe(429);
  });
});

describe('orders, stock and cash', () => {
  it('a part-cancelled order lowers the cash to collect; cancelling the rest cancels the order and frees the stock', async () => {
    const o = await placed({ qty: 2, price: 50_000 });
    const [it] = await h.sql`SELECT id FROM order_items WHERE seller_order_id = ${o.so.id as string}`;
    const cancel = () => h.call('POST', `/v1/seller/${o.sellerId}/items/${it.id}/cancel`, { token: o.owner.token, body: { qty: 1 } });
    expect((await cancel()).status).toBe(200);
    const [now] = await h.sql`SELECT so.cod_amount, sh.cod_amount AS sh, p.amount AS pay FROM seller_orders so JOIN shipments sh ON sh.seller_order_id = so.id JOIN payments p ON p.seller_order_id = so.id WHERE so.id = ${o.so.id as string}`;
    expect(Number(now.cod_amount)).toBe(Number(o.so.cod_amount) - 50_000);
    expect(Number(now.sh)).toBe(Number(now.cod_amount)); expect(Number(now.pay)).toBe(Number(now.cod_amount));
    expect((await cancel()).json.remainingUnits).toBe(0);
    const [end] = await h.sql`SELECT so.status, i.reserved FROM seller_orders so, inventory i WHERE so.id = ${o.so.id as string} AND i.variant_id = ${o.variantId}`;
    expect(end).toMatchObject({ status: 'cancelled', reserved: 0 });
  });
  it('an order nobody confirms is cancelled after the reservation time; a confirmed one is kept', async () => {
    const a = await placed(), b = await placed();
    await h.call('POST', `/v1/seller/${b.sellerId}/orders/${b.so.id}/status`, { token: b.owner.token, body: { to: 'confirmed' } });
    await h.sql`UPDATE inventory_reservations SET expires_at = now() - interval '1 minute' WHERE status = 'active'`;
    const r = await housekeeping(h.sql);
    expect(Object.values(r).every((n) => n >= 0), JSON.stringify(r)).toBe(true);
    const st = async (id: unknown) => (await h.sql`SELECT status FROM seller_orders WHERE id = ${id as string}`)[0].status;
    expect(await st(a.so.id)).toBe('cancelled'); expect(await st(b.so.id)).toBe('confirmed');
    expect((await h.sql`SELECT reserved FROM inventory WHERE variant_id = ${a.variantId}`)[0].reserved).toBe(0);
  });
  it('rider cash in hand shows what the ledger says', async () => {
    const o = await placed(); const ru = await h.user({ name: 'Rider', roles: [{ role: 'rider', cityId: h.ids.kpt }] });
    const [r] = await h.sql`INSERT INTO riders (user_id, city_id, status) VALUES (${ru.id}, ${h.ids.kpt}, 'active') RETURNING id`;
    await h.sql.begin((tx) => postDeliveryLedger(tx as never, { ...o.so, cod_collector: 'rider', delivery_method: 'zahi_rider' }, null, null, r.id as string));
    expect((await h.call('GET', '/v1/rider/me', { token: ru.token })).json.cashInHand).toBe(Number(o.so.cod_amount));
    const tb = await trialBalance(h.sql); expect(tb.debit).toBe(tb.credit);
  });
  it('a low-stock message goes out once', async () => {
    const s = await sellerWithProduct(h, admin, { stock: 3 });
    await housekeeping(h.sql); await housekeeping(h.sql);
    expect((await h.sql`SELECT 1 FROM notifications WHERE user_id = ${s.owner.id} AND event = 'stock.low'`).length).toBe(1);
  });
});

describe('settings that used to have no effect', () => {
  it('smallest order, COD limit and platform-paid free delivery are applied at checkout', async () => {
    const o = await placed({ qty: 1, price: 50_000 });
    const quote = () => h.call('POST', '/v1/checkout/quote', { token: o.cust.token, body: { ...o.body, idempotencyKey: undefined } });
    const before = (await quote()).json.quote;
    await setGlobal('marketplace.min_order_value', 60_000); expect((await quote()).status).toBe(422); await setGlobal('marketplace.min_order_value', 0);
    await setGlobal('payment.cod_max_order_value', 40_000); expect((await quote()).status).toBe(422); await setGlobal('payment.cod_max_order_value', null);
    await setGlobal('delivery.free_delivery_above', 50_000);
    const q = (await quote()).json.quote; await setGlobal('delivery.free_delivery_above', null);
    expect(before.shippingTotal).toBeGreaterThan(0);
    expect(q.discountTotal).toBe(before.shippingTotal); expect(q.grandTotal).toBe(before.itemsTotal);
  });
  it('tax is added only when prices do not already include it', async () => {
    const o = await placed({ qty: 1, price: 118_000 });
    const quote = async () => (await h.call('POST', '/v1/checkout/quote', { token: o.cust.token, body: o.body })).json.quote;
    await setGlobal('tax_bps', 1800);
    const inc = await quote(); expect(inc.taxTotal).toBe(0); expect(inc.includedTax).toBe(18_000);
    await setGlobal('tax.prices_include_tax', false);
    expect((await quote()).taxTotal).toBe(21_240);
    await setGlobal('tax.prices_include_tax', true); await setGlobal('tax_bps', 0);
  });
  it('without product review a listing of an approved shop goes live at once, and on its chosen day', async () => {
    const s = await sellerWithProduct(h, admin); await setGlobal('product.require_moderation', false);
    const mk = async (extra: object) => {
      const p = await h.call('POST', `/v1/seller/${s.sellerId}/products`, { token: s.owner.token, body: { categoryId: h.ids.electronics, titleEn: 'Night Lamp', variants: [{ sku: `N${Math.random()}`.slice(0, 12), price: 1000, stock: 9 }], ...extra } });
      return { id: p.json.id, status: (await h.call('POST', `/v1/seller/${s.sellerId}/products/${p.json.id}/submit`, { token: s.owner.token })).json.status };
    };
    expect((await mk({})).status).toBe('published');
    const later = await mk({ publishAt: new Date(Date.now() + 3600_000).toISOString() });
    expect(later.status).toBe('archived');
    await h.sql`UPDATE products SET publish_at = now() - interval '1 minute' WHERE id = ${later.id}`;
    await housekeeping(h.sql);
    expect((await h.sql`SELECT status FROM products WHERE id = ${later.id}`)[0].status).toBe('published');
    await setGlobal('product.require_moderation', true);
  });
  it('a limit can be emptied again', async () => {
    const put = (value: unknown) => h.call('PUT', '/v1/admin/settings/payment.cod_max_order_value', { token: admin.token, body: { value } });
    expect((await put(900_000)).status).toBe(200); const r = await put(null); expect(r.status, r.text).toBe(200);
    expect((await h.call('GET', '/v1/config')).json.settings['payment.cod_max_order_value']).toBeNull();
  });
  it('SMS cannot be switched on while no provider is connected', async () => {
    expect((await h.call('PUT', '/v1/admin/settings/notification.order_sms', { token: admin.token, body: { value: true } })).status).toBe(422);
  });
  it('unpaid commission above the limit pauses new orders and payment ends the pause; a staff pause stays', async () => {
    const o = await placed({ qty: 1, price: 100_000 });
    await h.sql`UPDATE sellers SET commission_credit_limit = 100 WHERE id = ${o.sellerId}`;
    await h.sql.begin((tx) => postDeliveryLedger(tx as never, { ...o.so, commission_total: 5000 }, null, null));
    await housekeeping(h.sql);
    const [s] = await h.sql`SELECT new_orders_restricted, restriction_auto FROM sellers WHERE id = ${o.sellerId}`;
    expect(s).toMatchObject({ new_orders_restricted: true, restriction_auto: true });
    expect((await h.call('POST', '/v1/checkout/quote', { token: o.cust.token, body: o.body })).status).toBe(422);
    const pay = await h.call('POST', `/v1/seller/${o.sellerId}/commission-payments`, { token: o.owner.token, body: { amount: 5000, method: 'cash' } });
    const v = await h.call('POST', `/v1/admin/finance/commission-payments/${pay.json.id}/verify`, { token: admin.token, body: { accept: true } });
    expect(v.status, v.text).toBe(200);
    expect((await h.sql`SELECT new_orders_restricted FROM sellers WHERE id = ${o.sellerId}`)[0].new_orders_restricted).toBe(false);
    await h.call('POST', `/v1/admin/sellers/${o.sellerId}/restriction`, { token: admin.token, body: { restricted: true, reason: 'Fake goods' } });
    await housekeeping(h.sql);
    expect((await h.sql`SELECT new_orders_restricted FROM sellers WHERE id = ${o.sellerId}`)[0].new_orders_restricted).toBe(true);
  });
  it('prepares a weekly payout by itself, which one person can then pay', async () => {
    const o = await placed({ qty: 2, price: 100_000 });
    await h.sql.begin((tx) => postDeliveryLedger(tx as never, { ...o.so, cod_collector: 'platform' }, null, null));
    await housekeeping(h.sql); await housekeeping(h.sql);
    const st = await h.sql`SELECT id, status, payout_amount FROM settlements WHERE seller_id = ${o.sellerId}`;
    expect(st.length).toBe(1);
    const r = await h.call('POST', `/v1/admin/finance/settlements/${st[0].id}/pay`, { token: admin.token, body: { reference: 'BANK-1' } });
    expect(r.status, r.text).toBe(200); expect(r.json.payout).toBe(Number(st[0].payout_amount));
  });
});
