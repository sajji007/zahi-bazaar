// The owner's own controls: accounts, commission from a chosen day, rider pay and limits, corrections, costs and backup alarms.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { trialBalance } from '../src/services/ledger';
import { housekeeping } from '../src/services/jobs';
import { deliveryCode } from '../src/services/orders';
import { customerWithAddress, openCity, sellerWithProduct, setup, type Harness, type TestUser } from './helpers';

let h: Harness, admin: TestUser, cust: TestUser, shop: Awaited<ReturnType<typeof sellerWithProduct>>, addressId: string;
const A = (m: string, p: string, body?: unknown, u = admin) => h.call(m, `/v1/admin${p}`, { token: u.token, body });
const flag = (key: string, on: boolean) => h.sql`UPDATE feature_flags SET enabled = ${on} WHERE key = ${key}`;
const setting = (key: string, v: unknown) => h.sql`INSERT INTO platform_settings (key, value) VALUES (${key}, ${h.sql.json(v as never)}) ON CONFLICT (key) DO UPDATE SET value = excluded.value`;
const told = async (u: TestUser, event: string) => (await h.sql`SELECT title, body FROM notifications WHERE user_id = ${u.id} AND event = ${event} ORDER BY created_at DESC`);
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
let n = 0;
async function order(method = 'seller_delivery') {
  const r = await h.call('POST', '/v1/checkout/place', { token: cust.token, headers: { 'idempotency-key': `owner-test-${++n}-key` }, body: { addressId, paymentMethod: 'cod', items: [{ variantId: shop.variantId, qty: 1, method }] } });
  if (r.status !== 201) throw new Error(`${r.status} ${r.text}`);
  const [so] = await h.sql`SELECT so.*, sh.id AS shipment_id FROM seller_orders so JOIN shipments sh ON sh.seller_order_id = so.id ORDER BY so.created_at DESC LIMIT 1`;
  return so;
}
const step = (id: string, to: string) => h.call('POST', `/v1/seller/${shop.sellerId}/orders/${id}/status`, { token: shop.owner.token, body: { to } });

beforeAll(async () => {
  h = await setup('owner'); admin = await h.user({ name: 'Owner', roles: [{ role: 'super_admin' }] });
  await openCity(h); shop = await sellerWithProduct(h, admin, { stock: 100 }); ({ cust, addressId } = await customerWithAddress(h));
}, 120_000);
afterAll(async () => { expect(await trialBalance(h.sql)).toSatisfy((t: { debit: number; credit: number }) => t.debit === t.credit); await h.close(); });

describe('accounts for commission and the receipt', () => {
  it('shows a shop only what is switched on, and follows change and removal', async () => {
    const acc = { kind: 'jazzcash', holderName: 'Test Owner', accountNo: '0300 0000000', isActive: false };
    const r = await A('POST', '/payment-accounts', acc); expect(r.status).toBe(201);
    const seen = async () => (await h.call('GET', `/v1/seller/${shop.sellerId}/finance`, { token: shop.owner.token })).json.accounts;
    expect(await seen()).toHaveLength(0);
    expect((await A('PUT', `/payment-accounts/${r.json.id}`, { ...acc, isActive: true })).status).toBe(200);
    expect(await seen()).toMatchObject([{ kind: 'jazzcash', account_no: '0300 0000000' }]);
    await flag('commission_accounts', false); expect(await seen()).toHaveLength(0); await flag('commission_accounts', true);
    expect((await A('POST', '/payment-accounts', { ...acc, kind: 'bank_transfer' })).status).toBe(422);
    expect((await A('DELETE', `/payment-accounts/${r.json.id}`)).status).toBe(200); expect(await seen()).toHaveLength(0);
    expect((await A('GET', '/payment-accounts', undefined, shop.owner)).status).toBe(403);
  });
  it('asks for the picture of the receipt only when the owner wants it', async () => {
    const pay = () => h.call('POST', `/v1/seller/${shop.sellerId}/commission-payments`, { token: shop.owner.token, body: { amount: 100, method: 'cash' } });
    expect((await pay()).status).toBe(201);
    await flag('commission_receipt_required', true); expect((await pay()).status).toBe(422); await flag('commission_receipt_required', false);
  });
});

describe('commission', () => {
  const rate = async () => { const so = await order(); const [i] = await h.sql`SELECT commission_amount FROM order_items WHERE seller_order_id = ${so.id as string}`; return Number(i.commission_amount); };
  it('a rate from a later day waits, tells the shop, and can be called off', async () => {
    expect((await A('POST', '/commission-rules', { scope: 'platform', calcType: 'percentage', rateBps: 200 })).status).toBe(201);
    expect(await rate()).toBe(1000);
    const b = await A('POST', '/commission-rules/bulk', { startsAt: inDays(7), items: [{ scope: 'platform', rateBps: 400 }, { scope: 'category', categoryId: h.ids.electronics, rateBps: 600 }] });
    expect(b.status).toBe(201); expect(await rate()).toBe(1000);
    const ov = (await A('GET', '/commission/overview')).json;
    expect(ov.rules.find((r: any) => r.scope === 'platform').rate_bps).toBe(200); expect(ov.upcoming).toHaveLength(2);
    expect((await told(shop.owner, 'commission.changed'))[0].body).toMatch(/se: Aam rate 4%, .* 6%\. Purane orders/);
    // the first day has come
    await h.sql`UPDATE commission_rules SET starts_at = now() - interval '1 minute' WHERE is_active AND scope = 'platform' AND starts_at > now()`;
    await h.sql`UPDATE commission_rules SET ends_at = now() - interval '1 minute' WHERE superseded_by IS NOT NULL AND scope = 'platform'`;
    expect(await rate()).toBe(2000);
    const cat = (await A('GET', '/commission/overview')).json.upcoming[0];
    expect((await A('DELETE', `/commission-rules/${cat.id}`)).status).toBe(200);
    expect((await told(shop.owner, 'commission.changed'))[0].title).toContain('ruk gayi');
  });
  it('calling off gives the present rate its end back', async () => {
    await A('POST', '/commission-rules', { scope: 'platform', calcType: 'percentage', rateBps: 300 });
    const up = await A('POST', '/commission-rules', { scope: 'platform', calcType: 'percentage', rateBps: 900, startsAt: inDays(3) });
    const cur = async () => (await h.sql`SELECT ends_at FROM commission_rules WHERE scope = 'platform' AND rate_bps = 300`)[0].ends_at;
    expect(await cur()).not.toBeNull();
    // a second announcement takes the place of the first
    const up2 = await A('POST', '/commission-rules', { scope: 'platform', calcType: 'percentage', rateBps: 800, startsAt: inDays(5) });
    expect((await A('GET', '/commission/overview')).json.upcoming.map((r: any) => r.id)).toEqual([up2.json.rule.id]);
    expect((await A('DELETE', `/commission-rules/${up.json.rule.id}`)).status).toBe(404);
    await A('DELETE', `/commission-rules/${up2.json.rule.id}`); expect(await cur()).toBeNull(); expect(await rate()).toBe(1500);
    expect((await A('GET', '/commission/history')).json.rules.length).toBeGreaterThan(5);
  });
  it('a shop with its own rate is not told about the others', async () => {
    await A('POST', '/commission-rules', { scope: 'seller', sellerId: shop.sellerId, calcType: 'percentage', rateBps: 100 });
    const before = (await told(shop.owner, 'commission.changed')).length;
    await A('POST', '/commission-rules', { scope: 'platform', calcType: 'percentage', rateBps: 500 });
    expect((await told(shop.owner, 'commission.changed')).length).toBe(before); expect(await rate()).toBe(500);
  });
  it('free days for one shop, given and ended', async () => {
    expect((await A('PUT', `/sellers/${shop.sellerId}/commission-free`, { until: inDays(30) })).status).toBe(200); expect(await rate()).toBe(0);
    expect((await A('PUT', `/sellers/${shop.sellerId}/commission-free`, { until: null })).status).toBe(200); expect(await rate()).toBe(500);
  });
  it('separates what is earned from what is on the way', async () => {
    const before = (await A('GET', '/commission/overview')).json;
    const so = await order(); for (const t of ['confirmed', 'preparing', 'assigned_for_delivery', 'out_for_delivery']) { const r = await step(so.id as string, t); expect(r.status, r.text).toBe(200); }
    let ov = (await A('GET', '/commission/overview')).json;
    expect(Number(ov.moving.amount) - Number(before.moving.amount)).toBe(500); expect(Number(ov.delivered.total)).toBe(Number(before.delivered.total));
    expect((await A('POST', `/orders/${so.id}/override`, { to: 'delivered', reason: 'test delivery' })).status).toBe(200);
    ov = (await A('GET', '/commission/overview')).json;
    expect(Number(ov.delivered.total) - Number(before.delivered.total)).toBe(500); expect(Number(ov.moving.amount)).toBe(Number(before.moving.amount));
  });
  it('own limit of a shop works at once and can be reset', async () => {
    const r = await A('PUT', `/sellers/${shop.sellerId}/commission-terms`, { creditLimit: 100, dueDays: 3 });
    expect(r.json).toMatchObject({ creditLimit: 100, dueDays: 3, effect: 'paused' });
    expect((await A('PUT', `/sellers/${shop.sellerId}/commission-terms`, { reset: true })).json).toMatchObject({ creditLimit: 2000000, dueDays: 7, effect: 'resumed' });
  });
});

describe('the second person', () => {
  it('is needed until the owner switches it off', async () => {
    const a = await A('POST', '/finance/adjustments', { account: 'platform:adjustments', counter: 'platform:cash', amount: 100, direction: 'debit', reason: 'test correction' });
    expect((await A('POST', `/finance/adjustments/${a.json.id}/decision`, { approve: true })).status).toBe(403);
    await flag('second_approval', false);
    expect((await A('POST', `/finance/adjustments/${a.json.id}/decision`, { approve: true })).status).toBe(200); await flag('second_approval', true);
  });
});

describe('riders', () => {
  let rider: TestUser, riderId: string;
  beforeAll(async () => {
    rider = await h.user({ name: 'Rider' }); riderId = (await A('POST', '/riders', { userId: rider.id, cityId: h.ids.kpt })).json.id;
    await flag('zahi_rider_network', true); await h.sql`UPDATE cities SET zahi_rider_service = true WHERE id = ${h.ids.kpt}`;
    await h.sql`UPDATE riders SET is_available = true WHERE id = ${riderId}`; await flag('rider_auto_assign', true); await setting('rider_delivery_charge', 12000);
  });
  const run = async () => { const so = await order('zahi_rider'); await step(so.id as string, 'confirmed'); await step(so.id as string, 'preparing'); return so; };
  const deliver = async (so: Record<string, unknown>) => {
    const [a] = await h.sql`SELECT id FROM delivery_assignments WHERE shipment_id = ${so.shipment_id as string} AND status <> 'reassigned'`;
    await h.call('POST', `/v1/rider/assignments/${a.id}/picked-up`, { token: rider.token });
    return h.call('POST', `/v1/rider/assignments/${a.id}/delivered`, { token: rider.token, body: { code: await deliveryCode(`${h.env.JWT_SECRET}:delivery-codes`, so.id as string, 'delivery') } });
  };
  it('a ready parcel goes to the rider on duty; the delivery is written to his pay', async () => {
    const so = await run(); const [s] = await h.sql`SELECT status FROM seller_orders WHERE id = ${so.id as string}`; expect(s.status).toBe('assigned_for_delivery');
    const d = await deliver(so); expect(d.status, d.text).toBe(200);
    const me = (await h.call('GET', '/v1/rider/me', { token: rider.token })).json; expect(me.pay).toEqual({ owed: 10000, each: 10000 });
    await A('PUT', `/riders/${riderId}/terms`, { payPerDelivery: 15000, cashLimit: null }); await deliver(await run());
    expect((await A('GET', '/riders/pay')).json.riders[0]).toMatchObject({ owed: 25000, month_deliveries: 2 });
  });
  it('pays once, never too much, and a wrong payment is taken back', async () => {
    expect((await A('POST', `/riders/${riderId}/pay`, { amount: 25001, key: 'pay-key-1' })).status).toBe(422);
    const x = await A('POST', `/riders/${riderId}/pay`, { amount: 20000, key: 'pay-key-2' }); expect(x.json.left).toBe(5000);
    expect((await A('POST', `/riders/${riderId}/pay`, { amount: 20000, key: 'pay-key-2' })).json.repeated).toBe(true);
    expect((await A('POST', `/rider-payouts/${x.json.id}/cancel`, { reason: 'ghalti se' })).status).toBe(200);
    expect((await A('POST', `/rider-payouts/${x.json.id}/cancel`, { reason: 'ghalti se' })).status).toBe(409);
    expect((await A('GET', '/riders/pay')).json.riders[0].owed).toBe(25000);
  });
  it('too much cash: no new work until it is handed in', async () => {
    await flag('rider_cash_limit', true); await A('PUT', `/riders/${riderId}/terms`, { payPerDelivery: null, cashLimit: 50000 });
    const so = await run(); const [s] = await h.sql`SELECT status FROM seller_orders WHERE id = ${so.id as string}`; expect(s.status).toBe('preparing');
    expect((await A('POST', `/shipments/${so.shipment_id}/assign-rider`, { riderId })).status).toBe(409);
    const held = (await h.call('GET', '/v1/rider/me', { token: rider.token })).json.cashInHand;
    await A('POST', '/finance/rider-handover', { riderId, amount: held }); expect((await A('POST', `/shipments/${so.shipment_id}/assign-rider`, { riderId })).status).toBe(200);
    await flag('rider_cash_limit', false);
  });
  it('switched off: nothing is written, and staff choose the rider', async () => {
    await flag('rider_pay', false); await flag('rider_auto_assign', false);
    const so = await run(); expect((await h.sql`SELECT status FROM seller_orders WHERE id = ${so.id as string}`)[0].status).toBe('preparing');
    await A('POST', `/shipments/${so.shipment_id}/assign-rider`, { riderId }); expect((await deliver(so)).status).toBe(200);
    expect((await A('GET', '/riders/pay')).json.riders[0].owed).toBe(25000); await flag('rider_pay', true);
  });
});

describe('shops and items', () => {
  it('corrects an item, tells the shop, and takes it back', async () => {
    const id = shop.productId, read = async () => (await h.sql`SELECT title_en, category_id, status FROM products WHERE id = ${id}`)[0];
    const before = await read();
    expect((await A('PATCH', `/products/${id}`, { titleEn: 'Fast Phone Charger', categoryId: h.ids.grocery, reason: 'naam theek kiya' })).status).toBe(200);
    expect(await read()).toMatchObject({ title_en: 'Fast Phone Charger', category_id: h.ids.grocery, status: 'published' });
    expect((await told(shop.owner, 'product.corrected'))[0].body).toContain('naam theek kiya');
    expect((await A('GET', `/products/${id}/edit`)).json.edits).toHaveLength(1);
    expect((await A('POST', `/products/${id}/restore`)).status).toBe(200); expect(await read()).toEqual(before);
    expect((await A('POST', `/products/${id}/restore`)).status).toBe(409);
    await flag('admin_edit_products', false); expect((await A('PATCH', `/products/${id}`, { titleEn: 'Other name', reason: 'test' })).status).toBe(403); await flag('admin_edit_products', true);
    expect((await A('PATCH', `/products/${id}`, { titleEn: 'Mine now', reason: 'test' }, cust)).status).toBe(403);
  });
  it('finds a shop by name or number and corrects its details', async () => {
    expect((await A('PATCH', `/sellers/${shop.sellerId}/details`, { businessName: 'Bismillah Traders', contactPhone: '0301 1234567', reason: 'number badla' })).status).toBe(200);
    const find = async (q: string) => (await A('GET', `/sellers?q=${encodeURIComponent(q)}`)).json.sellers.map((s: any) => s.id);
    expect(await find('bismillah')).toEqual([shop.sellerId]); expect(await find('03011234567')).toEqual([shop.sellerId]); expect(await find('koi aur')).toEqual([]);
    expect((await told(shop.owner, 'seller.details')).length).toBe(1);
  });
  it('needs photos when the owner says so', async () => {
    const mk = async () => (await h.call('POST', `/v1/seller/${shop.sellerId}/products`, { token: shop.owner.token, body: { categoryId: h.ids.electronics, titleEn: 'No photo item', variants: [{ sku: `NP-${++n}`, price: 1000 }] } })).json.id;
    const send = (id: string) => h.call('POST', `/v1/seller/${shop.sellerId}/products/${id}/submit`, { token: shop.owner.token });
    await flag('product_photo_rule', true); const id = await mk(); expect((await send(id)).status).toBe(422);
    await flag('product_photo_rule', false); expect((await send(id)).status).toBe(200);
  });
});

describe('costs and the profit of the month', () => {
  it('adds, changes and cancels; the profit follows', async () => {
    const day = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10), get = async () => (await A('GET', '/money/month')).json, p0 = (await get()).profit;
    const x = await A('POST', '/money/costs', { category: 'Ads', amount: 5000, spentOn: day, key: 'cost-key-1' }); expect(x.status, x.text).toBe(201);
    expect((await A('POST', '/money/costs', { category: 'Ads', amount: 5000, spentOn: day, key: 'cost-key-1' })).json.repeated).toBe(true);
    expect((await get()).profit).toBe(p0 - 5000);
    expect((await A('PUT', `/money/costs/${x.json.id}`, { category: 'Ads', amount: 7000, spentOn: day })).status).toBe(200); expect((await get()).profit).toBe(p0 - 7000);
    expect((await A('POST', `/money/costs/${x.json.id}/cancel`, { reason: 'ghalti' })).status).toBe(200); expect((await get()).profit).toBe(p0);
    const [bal] = await h.sql`SELECT coalesce(balance, 0) AS b FROM account_balances WHERE code = 'platform:operating_expenses'`; expect(Number(bal.b)).toBe(0);
    expect((await A('POST', '/money/costs', { category: 'Ads', amount: 1, spentOn: '2099-01-01', key: 'cost-key-2' })).status).toBe(422);
    await flag('platform_costs', false); expect(await get()).toEqual({ on: false }); await flag('platform_costs', true);
  });
});

describe('backup alarms', () => {
  it('one message for a failure, one a day when the last good one is old', async () => {
    const fail = async () => { const m = (await A('GET', '/backup/manifest')).json; expect(m.retries).toBe(4); return A('POST', `/backup/${m.backupId}/finish`, { ok: false, error: 'fetch failed' }); };
    await fail(); await fail(); expect(await told(admin, 'staff.backup')).toHaveLength(1);
    await h.sql`DELETE FROM notifications WHERE event = 'staff.backup'`;
    await h.sql`INSERT INTO backup_records (kind, status, finished_at) VALUES ('offline_export', 'succeeded', now() - interval '5 days')`;
    await housekeeping(h.sql); await housekeeping(h.sql); expect((await told(admin, 'staff.backup'))[0].title).toContain('5 din');
    expect(await told(admin, 'staff.backup')).toHaveLength(1);
  });
});
