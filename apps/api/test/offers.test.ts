// The owner's list A to T: every case in which money moves, who may do what, and the shop's agreement with its papers.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { customerWithAddress, openCity, sellerWithProduct, setup, signFor, type Harness, type TestUser } from './helpers';
import { deliveryCode, transition } from '../src/services/orders';
import { followNews, priceDrops, priceProtection, saleReminders } from '../src/services/perks';
import { purgeClosedShops } from '../src/services/papers';
import { trialBalance } from '../src/services/ledger';

type Shop = Awaited<ReturnType<typeof sellerWithProduct>>;
let h: Harness, admin: TestUser, a: Shop, b: Shop, n = 0;
const set = (key: string, value: unknown) => h.sql`INSERT INTO platform_settings (key, value) VALUES (${key}, ${h.sql.json(value as never)}) ON CONFLICT (key) DO UPDATE SET value = excluded.value`;
const flag = (key: string, on: boolean) => h.sql`UPDATE feature_flags SET enabled = ${on} WHERE key = ${key}`;
type Line = { variantId: string; qty: number; method?: string };
const req = (addressId: string, items: Line[], extra = {}) => ({ addressId, paymentMethod: 'cod', items: items.map((i) => ({ method: 'seller_delivery', ...i })), ...extra });
const quote = async (cu: TestUser, addressId: string, items: Line[], extra = {}) => { const r = await h.call('POST', '/v1/checkout/quote', { token: cu.token, body: req(addressId, items, extra) }); expect(r.status, r.text).toBe(200); return r.json.quote; };
const place = (cu: TestUser, addressId: string, items: Line[], extra = {}) => h.call('POST', '/v1/checkout/place', { token: cu.token, body: req(addressId, items, extra), headers: { 'idempotency-key': `offer-test-${++n}` } });
const deliver = async (orderId: string) => { for (const so of await h.sql`SELECT id FROM seller_orders WHERE order_id = ${orderId}`) for (const to of ['confirmed', 'preparing', 'assigned_for_delivery', 'out_for_delivery', 'delivered'] as const)
  await h.sql.begin(async (tx) => transition(tx as never, 'x', so.id as string, null, { to, code: await deliveryCode('x', so.id as string, 'delivery'), adminOverride: true } as never)); };
const coins = async (u: TestUser) => Number((await h.sql`SELECT coalesce(sum(delta), 0) AS n FROM loyalty_points WHERE user_id = ${u.id}`)[0].n);

beforeAll(async () => {
  h = await setup('offers'); admin = await h.user({ name: 'Admin', roles: [{ role: 'super_admin' }] }); await openCity(h);
  a = await sellerWithProduct(h, admin, { price: 100_000, stock: 5000 }); b = await sellerWithProduct(h, admin, { price: 50_000, stock: 5000 });
  await h.sql`UPDATE seller_delivery_settings SET default_charge = 10000, free_delivery_above = NULL`;
});
afterAll(async () => { const tb = await trialBalance(h.sql); expect(tb.debit).toBe(tb.credit); await h.close(); });
beforeEach(async () => { await h.sql`DELETE FROM rate_limits`; for (const k of ['loyalty_program', 'referral_system', 'late_credit', 'price_protection', 'one_trip']) await flag(k, false); await h.sql`UPDATE bundle_deals SET is_active = false`; });

describe('any 3 for one price', () => {
  const deal = (body: object, shop = a) => h.call('POST', `/v1/seller/${shop.sellerId}/deals`, { token: shop.owner.token, body });
  it('takes the price per full set, the shop pays, and the commission follows', async () => {
    expect((await deal({ qty: 3, price: 300_000, productIds: [a.productId] })).status).toBe(422);   // not cheaper
    expect((await deal({ qty: 3, price: 10_000, productIds: [a.productId] })).status).toBe(422);    // above the highest discount
    expect((await deal({ qty: 3, price: 250_000, productIds: [b.productId] })).status).toBe(422);   // another shop's item
    expect((await deal({ qty: 3, price: 250_000, productIds: [a.productId] })).status).toBe(201);
    const { cust, addressId } = await customerWithAddress(h);
    expect((await quote(cust, addressId, [{ variantId: a.variantId, qty: 2 }])).dealDiscount).toBe(0);
    const q = await quote(cust, addressId, [{ variantId: a.variantId, qty: 7 }]); expect(q).toMatchObject({ dealDiscount: 100_000, itemsTotal: 700_000, grandTotal: 610_000 });
    const o = await place(cust, addressId, [{ variantId: a.variantId, qty: 3 }]); expect(o.status, o.text).toBe(201);
    const [so] = await h.sql`SELECT seller_discount, platform_discount, cod_amount FROM seller_orders WHERE order_id = ${o.json.orderId}`; expect(so).toMatchObject({ seller_discount: 50_000, platform_discount: 0, cod_amount: 260_000 });
    expect((await h.call('GET', `/v1/products/${a.productSlug}`)).json.deals[0]).toMatchObject({ qty: 3, price: 250_000 });
    await flag('bundle_deals', false); expect((await quote(cust, addressId, [{ variantId: a.variantId, qty: 3 }])).dealDiscount).toBe(0); await flag('bundle_deals', true);
  });
});

it('pages that are kept near the visitors carry nothing personal: with and without a login they are the same, letter by letter', async () => {
  const { cust } = await customerWithAddress(h), slug = (await h.sql`SELECT slug FROM stores WHERE seller_id = ${a.sellerId}`)[0].slug as string;
  const c = await h.call('POST', `/v1/seller/${a.sellerId}/coupons`, { token: a.owner.token, body: { code: 'SAME1', kind: 'fixed', valueAmount: 500, isPublic: true } });
  await h.call('POST', `/v1/offers/coupons/${c.json.id}/collect`, { token: cust.token }); await h.call('PUT', `/v1/follows/${slug}`, { token: cust.token, body: { on: true } }); await h.call('PUT', `/v1/wishlist/${a.productId}`, { token: cust.token });
  for (const path of [`/v1/products/${a.productSlug}`, `/v1/stores/${slug}`, '/v1/home?city=khairpur-tamewali', '/v1/search?city=khairpur-tamewali', '/v1/categories', '/v1/cities', '/v1/config', '/v1/flags', '/v1/branding', '/v1/legal/terms', `/v1/products/${a.productSlug}/reviews`])
    expect((await h.call('GET', path, { token: cust.token })).text, path).toBe((await h.call('GET', path)).text);
  expect((await h.call('GET', '/v1/offers/state')).status).toBe(401);
  await h.sql`UPDATE coupons SET is_active = false WHERE code = 'SAME1'`;
});

describe('collected coupons', () => {
  it('only a collected coupon is used by itself, the best one wins, and it cannot be used twice', async () => {
    const mk = (code: string, valueAmount: number, isPublic: boolean) => h.call('POST', `/v1/seller/${a.sellerId}/coupons`, { token: a.owner.token, body: { code, kind: 'fixed', valueAmount, isPublic } });
    const one = (await mk('OPEN10', 1_000, true)).json.id, two = (await mk('OPEN20', 2_000, true)).json.id, secret = (await mk('SECRET', 9_000, false)).json.id;
    const { cust, addressId } = await customerWithAddress(h), item = [{ variantId: a.variantId, qty: 1 }];
    expect((await quote(cust, addressId, item, { autoCoupon: true })).couponDiscount).toBe(0);
    expect((await h.call('POST', `/v1/offers/coupons/${secret}/collect`, { token: cust.token })).status).toBe(409);
    for (const id of [one, two, two]) expect((await h.call('POST', `/v1/offers/coupons/${id}/collect`, { token: cust.token })).status).toBe(200);
    expect(await quote(cust, addressId, item, { autoCoupon: true })).toMatchObject({ couponApplied: 'OPEN20', couponDiscount: 2_000, couponAuto: true });
    expect((await place(cust, addressId, item, { autoCoupon: true })).status).toBe(201);
    expect((await quote(cust, addressId, item, { autoCoupon: true })).couponApplied).toBe('OPEN10');
    expect((await h.call('GET', '/v1/offers/mine', { token: cust.token })).json.mine.map((c: any) => c.code)).toEqual(['OPEN10']);
  });
  it('a personal coupon is worthless to anybody else', async () => {
    const x = await customerWithAddress(h), y = await customerWithAddress(h);
    await h.sql`INSERT INTO coupons (code, funded_by, kind, value_amount, user_id, usage_limit, source, source_ref) VALUES ('MINE99', 'platform', 'fixed', 5000, ${x.cust.id}, 1, 'late', 'z')`;
    const r = await h.call('POST', '/v1/checkout/quote', { token: y.cust.token, body: req(y.addressId, [{ variantId: a.variantId, qty: 1 }], { couponCode: 'MINE99' }) }); expect(r.status).toBe(422);
    expect((await quote(x.cust, x.addressId, [{ variantId: a.variantId, qty: 1 }], { couponCode: 'MINE99' })).couponDiscount).toBe(5_000);
    expect((await h.call('GET', '/v1/offers/mine', { token: y.cust.token })).text).not.toContain('MINE99');
  });
  it('the same coupon in two orders at the same moment counts once', async () => {
    const { cust, addressId } = await customerWithAddress(h);
    await h.sql`INSERT INTO coupons (code, funded_by, kind, value_amount, user_id, usage_limit, source, source_ref) VALUES ('RACE1', 'platform', 'fixed', 5000, ${cust.id}, 1, 'late', 'race')`;
    const rs = await Promise.all([1, 2, 3].map(() => place(cust, addressId, [{ variantId: a.variantId, qty: 1 }], { couponCode: 'RACE1' })));
    expect(rs.filter((r) => r.status === 201).length).toBe(1);
    expect((await h.sql`SELECT used_count FROM coupons WHERE code = 'RACE1'`)[0].used_count).toBe(1);
  });
});

describe('coins', () => {
  beforeEach(async () => { await set('loyalty.coin_value', 100); await set('loyalty.coins_per_100', 1); await set('loyalty.max_percent', 1000); await flag('loyalty_program', true); });
  it('cannot be switched on before the owner has written the amounts', async () => {
    await flag('loyalty_program', false); await h.sql`DELETE FROM platform_settings WHERE key LIKE 'loyalty.%'`;
    const r = await h.call('PUT', '/v1/admin/features/loyalty_program', { token: admin.token, body: { enabled: true } }); expect(r.status).toBe(409); expect(r.json.error.message).toContain('What one coin is worth');
    for (const k of ['referral_system', 'late_credit', 'price_protection', 'one_trip']) expect((await h.call('PUT', `/v1/admin/features/${k}`, { token: admin.token, body: { enabled: true } })).status, k).toBe(409);
  });
  it('earned on arrival, spent up to the limit, paid by Zahi Bazaar, back when the order is cancelled', async () => {
    const { cust, addressId } = await customerWithAddress(h), o = await place(cust, addressId, [{ variantId: a.variantId, qty: 5 }]);
    expect(await coins(cust)).toBe(0); await deliver(o.json.orderId); expect(await coins(cust)).toBe(50);   // Rs. 5,000 -> 50 coins
    const q = await quote(cust, addressId, [{ variantId: a.variantId, qty: 1 }], { useCoins: true }); expect(q.coins).toEqual({ balance: 50, usable: 50, value: 5_000, used: 50 });
    const small = await quote(cust, addressId, [{ variantId: b.variantId, qty: 1 }], { useCoins: true }); expect(small.coins.usable).toBe(50);   // 10% of Rs. 500 = Rs. 50
    const o2 = await place(cust, addressId, [{ variantId: a.variantId, qty: 1 }], { useCoins: true }); expect(await coins(cust)).toBe(0);
    const [so] = await h.sql`SELECT id, platform_discount, seller_discount, cod_amount FROM seller_orders WHERE order_id = ${o2.json.orderId}`; expect(so).toMatchObject({ platform_discount: 5_000, seller_discount: 0, cod_amount: 105_000 });
    expect((await h.call('POST', `/v1/orders/sub/${so.id}/cancel`, { token: cust.token, body: {} })).status).toBe(200); expect(await coins(cust)).toBe(50);
  });
  it('two orders at once cannot spend the same coins', async () => {
    const { cust, addressId } = await customerWithAddress(h); await h.sql`INSERT INTO loyalty_points (user_id, delta, reason, ref_id) VALUES (${cust.id}, 60, 'order', 'seed')`;
    const rs = await Promise.all([1, 2, 3, 4].map(() => place(cust, addressId, [{ variantId: a.variantId, qty: 1 }], { useCoins: true }))); expect(rs.every((r) => r.status === 201)).toBe(true);
    expect(await coins(cust)).toBe(0); expect(Number((await h.sql`SELECT sum(so.coins_used) AS n FROM seller_orders so JOIN orders o ON o.id = so.order_id WHERE o.customer_id = ${cust.id}`)[0].n)).toBe(60);
  });
  it('a partial cancel takes the right part from the shop and from Zahi Bazaar', async () => {
    const { cust, addressId } = await customerWithAddress(h); await h.sql`INSERT INTO loyalty_points (user_id, delta, reason, ref_id) VALUES (${cust.id}, 200, 'order', 'seed2')`;
    await h.call('POST', `/v1/seller/${a.sellerId}/deals`, { token: a.owner.token, body: { qty: 2, price: 180_000, productIds: [a.productId] } });
    const o = await place(cust, addressId, [{ variantId: a.variantId, qty: 2 }], { useCoins: true });
    const [it] = await h.sql`SELECT oi.id, so.id AS so FROM order_items oi JOIN seller_orders so ON so.id = oi.seller_order_id WHERE so.order_id = ${o.json.orderId}`;
    const r = await h.call('POST', `/v1/seller/${a.sellerId}/items/${it.id}/cancel`, { token: a.owner.token, body: { qty: 1 } }); expect(r.status, r.text).toBe(200);
    const [so] = await h.sql`SELECT items_total, shipping_charge, seller_discount, platform_discount, cod_amount FROM seller_orders WHERE id = ${it.so as string}`;
    expect(so).toMatchObject({ items_total: 100_000, seller_discount: 10_000, platform_discount: 9_000 }); expect(so.cod_amount).toBe(100_000 + 10_000 - 19_000);
    await deliver(o.json.orderId);
  });
});

describe('bring a friend', () => {
  it('both get a coupon after the first delivery, once, and never one person with two accounts', async () => {
    await set('referral.reward_inviter', 10_000); await set('referral.reward_friend', 5_000); await flag('referral_system', true);
    const inviter = await customerWithAddress(h), code = (await h.call('GET', '/v1/offers/mine', { token: inviter.cust.token })).json.friend.code; expect(code).toMatch(/^[A-Z2-9]{6}$/);
    const join = async (phone: string, ref: string) => { const r = await h.call('POST', '/v1/auth/register', { body: { fullName: 'New Friend', phone, password: 'Strong#Pass123', ref } }); expect(r.status, r.text).toBe(201); return { token: r.json.accessToken, id: r.json.userId } as TestUser; };
    const address = async (u: TestUser, phone: string) => (await h.call('POST', '/v1/me/addresses', { token: u.token, body: { recipientName: 'Friend', phone, cityId: h.ids.kpt, areaId: h.ids.area, line1: 'Street 9' } })).json.id;
    const f = await join('03215550001', code.toLowerCase()), ad = await address(f, '03215550001');
    for (let i = 0; i < 2; i++) await deliver((await place(f, ad, [{ variantId: a.variantId, qty: 1 }])).json.orderId);
    const got = async (u: string) => (await h.sql`SELECT value_amount FROM coupons WHERE user_id = ${u} AND source = 'friend'`).map((r) => r.value_amount);
    expect(await got(f.id)).toEqual([5_000]); expect(await got(inviter.cust.id)).toEqual([10_000]);
    const twin = await join('03215550002', code), ad2 = await address(twin, inviter.cust.phone);   // delivered to the inviter's own number
    await deliver((await place(twin, ad2, [{ variantId: a.variantId, qty: 1 }])).json.orderId); expect(await got(twin.id)).toEqual([]); expect((await got(inviter.cust.id)).length).toBe(1);
    await join('03215550003', 'NOSUCH');   // a wrong code stops nobody
  });
});

it('a late order gives one coupon, paid by whom the owner chose', async () => {
  await set('late.amount', 5_000); await set('late.grace_minutes', 30); await set('late.paid_by', 'shop'); await flag('late_credit', true);
  const { cust, addressId } = await customerWithAddress(h), go = async (late: string) => { const o = await place(cust, addressId, [{ variantId: a.variantId, qty: 1 }]); await h.sql`UPDATE seller_orders SET promised_at = now() - ${late}::interval WHERE order_id = ${o.json.orderId}`; await deliver(o.json.orderId); };
  await go('10 minutes'); expect((await h.sql`SELECT 1 FROM coupons WHERE user_id = ${cust.id}`).length).toBe(0);
  await go('2 hours'); expect((await h.sql`SELECT funded_by, seller_id, value_amount FROM coupons WHERE user_id = ${cust.id}`)[0]).toMatchObject({ funded_by: 'seller', seller_id: a.sellerId, value_amount: 5_000 });
});
it('the price fell after buying: the difference once, up to the limit', async () => {
  await set('price_protect.days', 7); await set('price_protect.max_amount', 15_000); await set('price_protect.paid_by', 'zahi'); await flag('price_protection', true);
  const s = await sellerWithProduct(h, admin, { price: 100_000, stock: 50 }); await h.sql`UPDATE seller_delivery_settings SET default_charge = 0 WHERE seller_id = ${s.sellerId}`;
  const { cust, addressId } = await customerWithAddress(h); await deliver((await place(cust, addressId, [{ variantId: s.variantId, qty: 1 }])).json.orderId);
  expect(await priceProtection(h.sql as never)).toBe(0);
  await h.sql`UPDATE product_variants SET price = 80000 WHERE id = ${s.variantId}`; expect(await priceProtection(h.sql as never)).toBe(1); expect(await priceProtection(h.sql as never)).toBe(0);
  expect((await h.sql`SELECT value_amount, funded_by FROM coupons WHERE user_id = ${cust.id}`)[0]).toMatchObject({ value_amount: 15_000, funded_by: 'platform' });
});

it('one trip: the usual fee once, the small fee for the second shop, one rider for both', async () => {
  await flag('zahi_rider_network', true); await h.sql`UPDATE cities SET zahi_rider_service = true WHERE id = ${h.ids.kpt}`; await set('delivery.one_trip_extra_shop', 2_000);
  const { cust, addressId } = await customerWithAddress(h), items = [{ variantId: a.variantId, qty: 1, method: 'zahi_rider' }, { variantId: b.variantId, qty: 1, method: 'zahi_rider' }];
  const off = await quote(cust, addressId, items); await flag('one_trip', true); const on = await quote(cust, addressId, items);
  expect(on.oneTrip).toBe(true); expect(on.shippingTotal).toBe(off.shippingTotal / 2 + 2_000);
  const o = await place(cust, addressId, items), subs = await h.sql`SELECT so.id, sh.id AS sh FROM seller_orders so JOIN shipments sh ON sh.seller_order_id = so.id WHERE so.order_id = ${o.json.orderId}`;
  const rider = await h.user({ name: 'Rider', roles: [{ role: 'rider' }] }), [r] = await h.sql`INSERT INTO riders (user_id, city_id, status) VALUES (${rider.id}, ${h.ids.kpt}, 'active') RETURNING id`;
  const move = (id: string, to: string) => h.sql.begin((tx) => transition(tx as never, 'x', id, null, { to } as never));
  await move(subs[0].id as string, 'confirmed'); await move(subs[0].id as string, 'preparing'); await move(subs[1].id as string, 'confirmed');
  const as = await h.call('POST', `/v1/admin/shipments/${subs[0].sh}/assign-rider`, { token: admin.token, body: { riderId: r.id } }); expect(as.json, as.text).toMatchObject({ also: 1 });
  await move(subs[1].id as string, 'preparing');   // ready later: it is already the rider's
  const list = (await h.call('GET', '/v1/rider/assignments', { token: rider.token })).json.assignments; expect(list.map((x: any) => x.order_status)).toEqual(['assigned_for_delivery', 'assigned_for_delivery']); expect(new Set(list.map((x: any) => x.order_id)).size).toBe(1);
});

describe('a price for many pieces', () => {
  it('asked, answered, accepted: exactly that price, for that person and that number', async () => {
    const { cust, addressId } = await customerWithAddress(h), other = await h.user({});
    const r = await h.call('POST', '/v1/bulk-requests', { token: cust.token, body: { productId: a.productId, qty: 200, note: 'For a wedding' } }); expect(r.status, r.text).toBe(201);
    expect((await h.call('POST', '/v1/bulk-requests', { token: cust.token, body: { productId: a.productId, qty: 5 } })).status).toBe(409);
    const ans = (t: string, s: string, unitPrice: number) => h.call('POST', `/v1/seller/${s}/bulk-requests/${r.json.id}/answer`, { token: t, body: { unitPrice } });
    expect((await ans(b.owner.token, b.sellerId, 80_000)).status).toBe(404); expect((await ans(b.owner.token, a.sellerId, 80_000)).status).toBe(403); expect((await ans(a.owner.token, a.sellerId, 120_000)).status).toBe(422);
    expect((await ans(a.owner.token, a.sellerId, 80_000)).status).toBe(200);
    expect((await h.call('POST', `/v1/bulk-requests/${r.json.id}/accept`, { token: other.token })).status).toBe(404);
    expect((await h.call('POST', `/v1/bulk-requests/${r.json.id}/accept`, { token: cust.token })).status).toBe(200);
    await h.sql`UPDATE cities SET checkout_enabled = true`; await h.sql`UPDATE feature_flags SET enabled = true WHERE key = 'cod'`;
    expect((await quote(cust, addressId, [{ variantId: a.variantId, qty: 199 }], { autoCoupon: true })).couponDiscount).toBe(0);
    expect((await quote(cust, addressId, [{ variantId: a.variantId, qty: 200 }], { autoCoupon: true })).itemsTotal - 200 * 20_000).toBe(200 * 80_000);
    const q = await quote(cust, addressId, [{ variantId: a.variantId, qty: 200 }], { autoCoupon: true }); expect(q.couponDiscount).toBe(200 * 20_000);
    // a deal that starts meanwhile counts towards the agreed price, it is not added on top
    await h.call('POST', `/v1/seller/${a.sellerId}/deals`, { token: a.owner.token, body: { qty: 2, price: 190_000, productIds: [a.productId] } });
    const q2 = await quote(cust, addressId, [{ variantId: a.variantId, qty: 200 }], { autoCoupon: true }); expect(q2.dealDiscount + q2.couponDiscount).toBe(200 * 20_000);
  });
});

describe('news for customers', () => {
  it('follow, price drop and coming sale: one message each, only to those who asked', async () => {
    const u = await h.user({}), quiet = await h.user({}), slug = (await h.sql`SELECT slug FROM stores WHERE seller_id = ${b.sellerId}`)[0].slug as string;
    expect((await h.call('PUT', `/v1/follows/${slug}`, { token: u.token, body: { on: true } })).json).toEqual({ on: true, followers: 1 });
    expect((await h.call('GET', `/v1/stores/${slug}`, { token: u.token })).json.follow).toEqual({ followers: 1 });
    expect((await h.call('GET', `/v1/offers/state?store=${slug}`, { token: u.token })).json.following).toBe(true);
    await followNews(h.sql as never);
    await h.call('PUT', `/v1/wishlist/${b.productId}`, { token: u.token }); expect(await priceDrops(h.sql as never)).toBe(0);
    await h.sql`UPDATE product_variants SET price = 45000 WHERE id = ${b.variantId}`; expect(await priceDrops(h.sql as never)).toBe(1); expect(await priceDrops(h.sql as never)).toBe(0);
    await h.sql`UPDATE product_variants SET price = 60000 WHERE id = ${b.variantId}`; await priceDrops(h.sql as never); await h.sql`UPDATE product_variants SET price = 50000 WHERE id = ${b.variantId}`; expect(await priceDrops(h.sql as never)).toBe(0);
    const at = new Date(Date.now() + 3600_000).toISOString(), end = new Date(Date.now() + 2 * 86_400_000).toISOString();
    await h.call('POST', `/v1/seller/${b.sellerId}/products/${b.productId}/flash-sale`, { token: b.owner.token, body: { percentOff: 10, startsAt: at, endsAt: end } });
    expect((await h.call('GET', '/v1/offers/coming?city=khairpur-tamewali')).json.items[0]).toMatchObject({ id: b.productId, coming_price: 45_000 });
    expect((await h.call('PUT', `/v1/offers/remind/${b.productId}`, { token: u.token, body: { on: true } })).json.on).toBe(true); expect(await saleReminders(h.sql as never)).toBe(0);
    await h.sql`UPDATE promotions SET starts_at = now() - interval '1 minute' WHERE variant_id = ${b.variantId}`; await h.sql`UPDATE sale_reminders SET starts_at = now() - interval '1 minute'`; expect(await saleReminders(h.sql as never)).toBe(1); expect(await saleReminders(h.sql as never)).toBe(0);
    expect((await h.sql`SELECT event FROM notifications WHERE user_id = ${u.id} ORDER BY event`).map((x) => x.event)).toEqual(['offer.price', 'offer.sale', 'offer.shop']);
    expect((await h.sql`SELECT 1 FROM notifications WHERE user_id = ${quiet.id}`).length).toBe(0);
    await h.sql`DELETE FROM promotions`;
  });
  it('similar items leave out the item itself and things that cannot be bought', async () => {
    const items = (await h.call('GET', `/v1/products/${a.productSlug}/similar`)).json.items; expect(items.length).toBeGreaterThan(0); expect(items.some((x: any) => x.slug === a.productSlug)).toBe(false);
  });
});

describe('facts only where they belong', () => {
  it('a mobile has warranty, PTA, brand and a table; the same words on groceries are dropped', async () => {
    const cat = async (slug: string) => (await h.sql`SELECT id FROM categories WHERE slug = ${slug}`)[0].id as string;
    const body = (categoryId: string, sku: string) => ({ categoryId, titleEn: 'Phone X', condition: 'used', brandName: 'Samsung', warrantyKind: 'shop', warrantyMonths: 6, pta: 'approved', attributes: { ram: '8 GB', nonsense: 'x' }, variants: [{ sku, price: 3_000_000, stock: 2 }] });
    const mk = async (slug: string, sku: string) => { const r = await h.call('POST', `/v1/seller/${a.sellerId}/products`, { token: a.owner.token, body: body(await cat(slug), sku) }); expect(r.status, r.text).toBe(201); await h.sql`UPDATE products SET status = 'published', published_at = now() WHERE id = ${r.json.id}`; return (await h.call('GET', `/v1/products/${r.json.slug}`)).json.about; };
    expect(await mk('mobiles', 'M1')).toEqual({ warranty: { kind: 'shop', months: 6 }, pta: 'approved', condition: 'used', brand: { name: 'Samsung', slug: 'samsung' }, specs: [{ en: 'RAM', ur: 'ریم', value: '8 GB' }] });
    expect(await mk('grocery', 'G1')).toEqual({ warranty: null, pta: null, condition: null, brand: null, specs: [] });
    const [m1] = await h.sql`SELECT p.id FROM products p JOIN product_variants v ON v.product_id = p.id WHERE v.sku = 'M1'`, edit = await h.call('PATCH', `/v1/seller/${a.sellerId}/products/${m1.id}`, { token: a.owner.token, body: { warrantyKind: 'company' } }); expect(edit.status, edit.text).toBe(200);
    expect((await h.sql`SELECT warranty_kind, warranty_months, pta, condition, status, attributes FROM products WHERE id = ${m1.id as string}`)[0]).toEqual({ warranty_kind: 'company', warranty_months: 6, pta: 'approved', condition: 'used', status: 'pending_review', attributes: { ram: '8 GB' } });
    await h.sql`UPDATE products SET status = 'published' WHERE id = ${m1.id as string}`;
    const s = async (q: string) => (await h.call('GET', `/v1/search?city=khairpur-tamewali&category=mobiles${q}`)).json;
    expect((await s('')).filters).toMatchObject({ brands: [{ slug: 'samsung', n: 1 }], condition: true, pta: true });
    expect((await s('&brand=samsung&condition=used&pta=1')).items.length).toBe(1); expect((await s('&condition=new')).items.some((x: any) => x.title_en === 'Phone X')).toBe(false); expect(Array.isArray((await s("&brand=x'%20OR%201=1")).items)).toBe(true);
  });
});

describe('agreement and papers', () => {
  it('no approval without a signature; the signature cannot be changed; a new text asks again', async () => {
    const owner = await h.user({}), reg = await h.call('POST', '/v1/seller/register', { token: owner.token, body: { businessName: 'Sign Shop', ownerName: 'Owner', contactPhone: owner.phone, cityId: h.ids.kpt, shopAddress: 'Main Bazaar 5', storeName: 'Sign Shop' } }), id = reg.json.sellerId as string;
    for (const d of ['cnic_front', 'cnic_back']) await h.sql`INSERT INTO seller_documents (seller_id, doc_type, storage_key, status) VALUES (${id}, ${d}, ${`private/sellers/${id}/docs/${d}.jpg`}, 'accepted')`;
    const approve = () => h.call('POST', `/v1/admin/sellers/${id}/decision`, { token: admin.token, body: { action: 'approve' } }), sign = (token: string, x = {}) => h.call('POST', `/v1/seller/${id}/agreement`, { token, body: { version: 2, name: 'Owner', agree: true, adult: true, path: 'M10 10 L20 20 L30 12 L44 25', ...x } });
    expect((await approve()).json.error.message).toContain('not signed');
    expect((await sign(admin.token)).status).toBe(403); expect((await sign(a.owner.token)).status).toBe(403); expect((await sign(owner.token, { agree: false })).status).toBe(422); expect((await sign(owner.token, { path: '<svg onload=alert(1)>aaaaaaa' })).status).toBe(422); expect((await sign(owner.token, { version: 1 })).status).toBe(409);
    await signFor(h, owner, id); expect((await sign(owner.token)).status).toBe(409); expect((await approve()).status).toBe(200);
    await expect(h.sql`UPDATE seller_agreement_signatures SET signed_name = 'Other' WHERE seller_id = ${id}`).rejects.toThrow(/cannot be changed/); await expect(h.sql`DELETE FROM seller_agreement_signatures`).rejects.toThrow(/cannot be changed/);
    const [{ version: v }] = await h.sql`SELECT version FROM legal_pages WHERE slug = 'seller-agreement'` as unknown as { version: number }[]; await h.sql`UPDATE legal_pages SET version = version + 1 WHERE slug = 'seller-agreement'`; expect((await h.call('GET', `/v1/seller/${id}/agreement`, { token: owner.token })).json).toMatchObject({ missing: true, signed: { version: v } });
    expect((await h.call('GET', `/v1/seller/${id}/agreement`, { token: a.owner.token })).status).toBe(403);
    await h.sql`UPDATE legal_pages SET version = ${v!} WHERE slug = 'seller-agreement'`;
  });
  it('old papers go when a new one is accepted; a closed shop loses its papers after the set days; a photo still needed stays', async () => {
    const id = a.sellerId, key = (n: string) => `private/sellers/${id}/docs/${n}.jpg`; await h.sql`DELETE FROM seller_documents WHERE seller_id = ${id}`;
    const add = async (type: string, k: string, age: string, status = 'submitted') => { await h.env.MEDIA_PRIVATE!.put(key(k), 'x'); return (await h.sql`INSERT INTO seller_documents (seller_id, doc_type, storage_key, status, created_at) VALUES (${id}, ${type}, ${key(k)}, ${status}, now() - ${age}::interval) RETURNING id`)[0].id as string; };
    await add('cnic_front', 'old', '3 days', 'rejected'); await add('cnic_front', 'same', '2 days', 'rejected'); const fresh = await add('cnic_front', 'same', '1 hour'), back = await add('cnic_back', 'back', '3 days', 'accepted');
    expect((await h.call('POST', `/v1/admin/sellers/${id}/documents/${fresh}`, { token: admin.token, body: { accept: true } })).status).toBe(200);
    const left = async () => (await Promise.all(['old', 'same', 'back'].map(async (k) => await h.env.MEDIA_PRIVATE!.get(key(k)) ? k : ''))).filter(Boolean); expect(await left()).toEqual(['same', 'back']); expect(back).toBeTruthy();
    expect(await purgeClosedShops(h.sql, h.env)).toBe(0);
    await h.sql`UPDATE sellers SET status = 'removed' WHERE id = ${id}`; await h.sql`INSERT INTO audit_logs (action, entity_type, entity_id, created_at) VALUES ('seller.remove', 'seller', ${id}, now() - interval '89 days')`; await h.sql`UPDATE seller_documents SET created_at = created_at - interval '200 days' WHERE seller_id = ${id}`;
    expect(await purgeClosedShops(h.sql, h.env)).toBe(0); await set('seller.docs_keep_days', 60); expect(await purgeClosedShops(h.sql, h.env)).toBe(2); expect(await left()).toEqual([]);
    await h.sql`UPDATE sellers SET status = 'approved' WHERE id = ${id}`;
  });
  it('the badge and the tax list: only for those who may', async () => {
    expect((await h.call('PUT', `/v1/admin/sellers/${a.sellerId}/badge`, { token: a.owner.token, body: { on: true } })).status).toBe(403);
    expect((await h.call('PUT', `/v1/admin/sellers/${a.sellerId}/badge`, { token: admin.token, body: { on: true } })).json.on).toBe(true);
    expect((await h.call('PUT', `/v1/seller/${a.sellerId}/tax`, { token: b.owner.token, body: { ntn: '1234567-8', strn: '' } })).status).toBe(403);
    expect((await h.call('PUT', `/v1/seller/${a.sellerId}/tax`, { token: a.owner.token, body: { ntn: '1234567-8', strn: '' } })).status).toBe(200);
    const month = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 7), t = await h.call('GET', `/v1/admin/export/tax?month=${month}`, { token: admin.token }); expect(t.status, t.text).toBe(200); expect(t.text).toContain('1234567-8'); expect(t.text.split('\n')[0]).toContain('sales_rs');
    expect((await h.call('GET', `/v1/admin/export/tax?month=${month}`, { token: a.owner.token })).status).toBe(403); expect((await h.call('GET', '/v1/admin/export/tax?month=x', { token: admin.token })).status).toBe(400);
  });
});
