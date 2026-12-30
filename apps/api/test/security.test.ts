// Attacks on the whole API: no login, somebody else's things, forged logins, private facts in public answers, and rubbish on every address.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { customerWithAddress, openCity, sellerWithProduct, setup, type Harness, type TestUser } from './helpers';

type Shop = Awaited<ReturnType<typeof sellerWithProduct>>;
let h: Harness, admin: TestUser, a: Shop, b: Shop, me: { cust: TestUser; addressId: string }, thief: TestUser, orderId: string, soId: string, routes: { method: string; path: string }[] = [];
const ID = '11111111-1111-4111-8111-111111111111';
const NTN = '7654321-0';
beforeAll(async () => {
  h = await setup('security'); admin = await h.user({ name: 'Admin', roles: [{ role: 'super_admin' }] }); await openCity(h); a = await sellerWithProduct(h, admin); b = await sellerWithProduct(h, admin);
  me = await customerWithAddress(h); thief = await h.user({ name: 'Thief' });
  await h.sql`UPDATE seller_delivery_settings SET default_charge = 0`; await h.call('PUT', `/v1/seller/${b.sellerId}/tax`, { token: b.owner.token, body: { ntn: NTN, strn: '' } });
  const o = await h.call('POST', '/v1/checkout/place', { token: me.cust.token, headers: { 'idempotency-key': 'security-1' }, body: { addressId: me.addressId, paymentMethod: 'cod', items: [{ variantId: b.variantId, qty: 1, method: 'seller_delivery' }] } });
  expect(o.status, o.text).toBe(201); orderId = o.json.orderId; soId = (await h.sql`SELECT id FROM seller_orders WHERE order_id = ${orderId}`)[0].id as string;
  const seen = new Set<string>(); routes = h.app.routes.filter((r) => r.method !== 'ALL' && !r.path.includes('*')).filter((r) => { const k = `${r.method} ${r.path}`; return seen.has(k) ? false : (seen.add(k), true); });
});
afterAll(async () => { await h.close(); });
const fill = (path: string, ids: Record<string, string> = {}) => path.replace(/:([A-Za-z]+)(\{[^}]*\})?/g, (_, n: string, rx?: string) => ids[n] ?? (rx ? rx.slice(1, -1).split('|')[0] : /slug|code|key|doc|type/i.test(n) ? 'nothing' : ID));

/** Everything that may be read or used without an account. A new address that is not on this list must ask for a login. */
const OPEN = [/^GET \/health$/, /^GET \/v1\/(health|apps|cities|branding|config|config\/revision|sitemap|seo|flags|categories|home|search|offers\/coming)$/, /^GET \/v1\/(cities|pages|legal|products|stores|delivery-options|category-facts)\//, /^POST \/v1\/delivery-options$/,
  /^POST \/v1\/auth\/(register|login|refresh|logout|otp\/request|password\/reset|setup-admin|admin-setup|email\/request|email\/verify)/, /^(GET|POST) \/v1\/auth\/(setup|admin)/, /^POST \/v1\/orders\/track$/, /^POST \/v1\/checkout\/(quote|place)$/, /^GET \/v1\/push\/key$/, /^POST \/v1\/auth\/(password\/forgot|google|google\/(new|link|claim))$/,
  // these two need the secret address of the phone itself; an upload is refused for its missing purpose before anything is read
  /^POST \/v1\/(push\/unsubscribe|device-watch\/stop|media\/upload)$/];
it('every address that is not public asks for a login', async () => {
  const open: string[] = [];
  for (const r of routes) { const n = `${r.method} ${r.path}`; if (OPEN.some((x) => x.test(n))) continue; const res = await h.call(r.method, fill(r.path, { sellerId: a.sellerId }), { body: r.method === 'GET' ? undefined : {} }); if (res.status !== 401) open.push(`${n}: ${res.status} ${res.text.slice(0, 90)}`); }
  expect(open).toEqual([]);
});

it('the owner of one shop cannot touch another shop\'s things through his own shop\'s address', async () => {
  const [prod] = await h.sql`SELECT id FROM products WHERE id = ${b.productId}`, [item] = await h.sql`SELECT id FROM order_items WHERE seller_order_id = ${soId}`;
  await h.sql`INSERT INTO coupons (code, funded_by, seller_id, kind, value_amount) VALUES ('BSHOP', 'seller', ${b.sellerId}, 'fixed', 100)`; const [cp] = await h.sql`SELECT id FROM coupons WHERE code = 'BSHOP'`;
  const [deal] = await h.sql`INSERT INTO bundle_deals (seller_id, qty, price) VALUES (${b.sellerId}, 2, 5000) RETURNING id`, [bulk] = await h.sql`INSERT INTO bulk_requests (user_id, seller_id, product_id, qty) VALUES (${me.cust.id}, ${b.sellerId}, ${b.productId}, 5) RETURNING id`;
  const ids = { sellerId: a.sellerId, productId: prod.id as string, variantId: b.variantId, soId, itemId: item.id as string, couponId: cp.id as string, userId: b.owner.id, returnId: ID, reviewId: ID, pmId: ID };
  const shot = async () => JSON.stringify([await h.sql`SELECT * FROM products WHERE id = ${b.productId}`, await h.sql`SELECT * FROM product_variants WHERE id = ${b.variantId}`, await h.sql`SELECT * FROM inventory WHERE variant_id = ${b.variantId}`, await h.sql`SELECT * FROM seller_orders WHERE id = ${soId}`,
    await h.sql`SELECT * FROM coupons WHERE id = ${cp.id as string}`, await h.sql`SELECT * FROM user_roles WHERE user_id = ${b.owner.id}`, await h.sql`SELECT * FROM bundle_deals`, await h.sql`SELECT * FROM bulk_requests`, await h.sql`SELECT count(*) FROM promotions`, await h.sql`SELECT count(*) FROM product_media`], (_, v) => typeof v === 'bigint' ? String(v) : v);
  const before = await shot(), done: string[] = [];
  // bodies that would really work on an own thing, so that only the owner check can stop them
  const body = { titleEn: 'Stolen', price: 100, sku: 'X1', isActive: false, delta: -5, reason: 'x', kind: 'adjustment', to: 'confirmed', qty: 1, percentOff: 10, endsAt: new Date(Date.now() + 9e7).toISOString(), pinned: true, unitPrice: 4000, accept: true, response: 'x', name: 'x', stock: 1, blocked: true };
  for (const r of routes.filter((x) => /^\/v1\/seller\/:sellerId\/.*:/.test(x.path))) for (const id of [r.path.includes('/deals/') ? deal.id : bulk.id]) {
    const res = await h.call(r.method, fill(r.path, { ...ids, id: id as string }), { token: a.owner.token, body: r.method === 'GET' ? undefined : body });
    if (res.status < 400 && !/"(products|items|reviews)":\[\]/.test(res.text)) done.push(`${r.method} ${r.path}: ${res.status} ${res.text.slice(0, 80)}`);
  }
  // a few answer "ok" although there was nothing of his own to change; what counts is that the other shop is exactly as before
  expect(done.filter((d) => !/(archive|flash-sale|staff\/:userId): 200 \{"ok":true\}/.test(d))).toEqual([]); expect(await shot()).toBe(before);
  expect((await h.call('POST', '/v1/media/upload?purpose=seller_document&sellerId=' + b.sellerId, { token: a.owner.token, body: {} })).status).toBe(403); expect((await h.call('POST', '/v1/media/upload?purpose=product&sellerId=' + b.sellerId)).status).toBe(401);
});

it('a customer cannot see or change what belongs to another customer', async () => {
  const t = thief.token, bad: string[] = [];
  const [n] = await h.sql`SELECT id FROM notifications WHERE user_id = ${me.cust.id} LIMIT 1`;
  const chat = await h.call('POST', '/v1/chats', { token: me.cust.token, body: { shop: (await h.sql`SELECT slug FROM stores WHERE seller_id = ${b.sellerId}`)[0].slug, storeSlug: (await h.sql`SELECT slug FROM stores WHERE seller_id = ${b.sellerId}`)[0].slug, text: 'Private words', body: 'Private words' } });
  const [ch] = await h.sql`SELECT id FROM chats LIMIT 1`, ids = [orderId, soId, me.addressId, n?.id, ch?.id].filter(Boolean) as string[];
  const mine = routes.filter((r) => /^\/v1\/(me|orders|notifications|chats?|support|returns|bulk-requests|payments|reviews)\b.*:/.test(r.path)); expect(mine.length).toBeGreaterThan(10);
  for (const r of mine) for (const id of ids) {
    const res = await h.call(r.method, r.path.replace(/:[A-Za-z]+(\{[^}]*\})?/g, (m, rx?: string) => rx ? rx.slice(1, -1).split('|')[0] : id), { token: t, body: r.method === 'GET' ? undefined : { reason: 'x', text: 'x', body: 'x', reference: 'TRX1', message: 'xxxxx', items: [] } });
    if (/House 12|Private words/.test(res.text) || res.text.includes(me.cust.phone)) bad.push(`${r.method} ${r.path} shows it: ${res.text.slice(0, 90)}`);
  }
  expect(bad).toEqual([]); expect((await h.sql`SELECT status FROM seller_orders WHERE id = ${soId}`)[0].status).toBe('pending'); expect((await h.sql`SELECT 1 FROM addresses WHERE id = ${me.addressId}`).length).toBe(1); void chat;
  // and nobody orders to somebody else's address or signs in the name of another
  expect((await h.call('POST', '/v1/checkout/quote', { token: t, body: { addressId: me.addressId, paymentMethod: 'cod', items: [{ variantId: b.variantId, qty: 1, method: 'seller_delivery' }] } })).status).toBe(404);
});

it('the price always comes from the server: a price sent along changes nothing, and nothing odd can be ordered', async () => {
  const q = (item: object, extra = {}) => h.call('POST', '/v1/checkout/quote', { token: me.cust.token, body: { addressId: me.addressId, paymentMethod: 'cod', items: [{ variantId: b.variantId, qty: 1, method: 'seller_delivery', ...item }], ...extra } });
  expect((await q({ unitPrice: 1, price: 1, discount: 99 }, { grandTotal: 1, itemsTotal: 1 })).json.quote.grandTotal).toBe(50_000);
  for (const qty of [0, -1, 1.5, 1e9, '1', null, NaN]) expect((await q({ qty })).status, String(qty)).toBe(422);
  expect((await q({ qty: 11 })).status).toBeGreaterThanOrEqual(400);
});

describe('logins', () => {
  const b64 = (x: object) => Buffer.from(JSON.stringify(x)).toString('base64url');
  it('forged, changed and unsigned logins are worth nothing', async () => {
    const [head, body, sig] = me.cust.token.split('.'), claims = JSON.parse(Buffer.from(body, 'base64url').toString()), asAdmin = { ...claims, sub: admin.id, mfa: true };
    for (const t of [`${head}.${b64(asAdmin)}.${sig}`, `${b64({ alg: 'none', typ: 'JWT' })}.${b64(asAdmin)}.`, `${head}.${body}.${sig.slice(0, -3)}AAA`, `${head}.${b64({ ...claims, exp: 9999999999 })}.${sig}`, 'x', 'null', `${head}.${body}`])
      expect((await h.call('GET', '/v1/auth/me', { token: t })).status, t.slice(0, 30)).toBe(401);
  });
  it('after logging out, and for a stopped account, the old login is dead at once', async () => {
    const u = await h.user({}); expect((await h.call('GET', '/v1/auth/me', { token: u.token })).status).toBe(200); await h.call('POST', '/v1/auth/logout', { token: u.token }); expect((await h.call('GET', '/v1/auth/me', { token: u.token })).status).toBe(401);
    const v = await h.user({}); await h.sql`UPDATE users SET status = 'suspended' WHERE id = ${v.id}`; expect((await h.call('GET', '/v1/auth/me', { token: v.token })).status).toBe(401);
  });
  it('nobody makes himself more than a customer while signing up', async () => {
    const r = await h.call('POST', '/v1/auth/register', { body: { fullName: 'Sly', phone: '03217770001', password: 'Strong#Pass123', role: 'super_admin', roles: ['super_admin'], isAdmin: true, status: 'active' } }); expect(r.status).toBe(201);
    expect((await h.sql`SELECT role_code FROM user_roles WHERE user_id = ${r.json.userId}`).map((x) => x.role_code)).toEqual(['customer']);
  });
});

it('public answers carry no private facts of a shop or its owner', async () => {
  const slug = (await h.sql`SELECT slug FROM stores WHERE seller_id = ${b.sellerId}`)[0].slug, all = await Promise.all(['/v1/config', '/v1/home?city=khairpur-tamewali', '/v1/search?city=khairpur-tamewali', `/v1/products/${b.productSlug}`, `/v1/stores/${slug}`, '/v1/sitemap', '/v1/seo', '/v1/cities', '/v1/categories', '/v1/offers/coming'].map((p) => h.call('GET', p)));
  const bad: string[] = [];
  for (const r of all) for (const w of [b.owner.phone, b.owner.phone.slice(3), NTN, 'password', 'private/sellers', 'owner_user_id', 'storage_key":"private', 'moderation_note', 'commission_free', 'mfa_secret', 'legal.operator_ntn', 'late.paid_by']) if (r.text.includes(w)) bad.push(`${w} in ${r.text.slice(0, 60)}`);
  expect(bad).toEqual([]);
});

it('rubbish on every address never breaks the server', { timeout: 120_000 }, async () => {
  const nasty: unknown[] = [{}, [], null, 'x', 7, { id: { $gt: '' }, qty: 'NaN', price: -1, title: 'x'.repeat(5000), items: {}, name: "'; DROP TABLE users; --", titleEn: "' OR 1=1 --", enabled: 'yes', value: { a: [1] }, amount: 1e308, to: '__proto__', reason: '\u0000', code: '../../etc/passwd', phoneOrEmail: '\u0000', productIds: [null], endsAt: 'soon' }];
  const crash: string[] = [], who: [string, string | undefined, string][] = [['visitor', undefined, ID], ['customer', me.cust.token, ID], ['shop', a.owner.token, a.sellerId], ['admin', admin.token, a.sellerId]];
  for (const r of routes) for (const [n, token, sellerId] of who) for (const x of r.method === 'GET' ? [0, 1] : nasty) {
    if (/logout|backup|fresh|restore/.test(r.path)) continue;
    const q = r.method === 'GET' && x ? "?page=-1&limit=abc&city='&q=%00%27&days=1e9&status='&month=99&cityId=x&from=x" : '';
    const res = await h.call(r.method, fill(r.path, { sellerId, productId: a.productId, variantId: a.variantId }) + q, { token, body: r.method === 'GET' ? undefined : x });
    if (res.status >= 500 && !/storage_unavailable|busy/.test(res.text)) crash.push(`${r.method} ${r.path} as ${n} with ${JSON.stringify(x).slice(0, 40)}: ${res.status} ${res.text.slice(0, 100)}`);
  }
  expect([...new Set(crash.map((c) => c.split(' with ')[0]))]).toEqual([]);
});
