// Things the pilot must do without any paid service: home delivery per area, tracking without an account,
// forgotten passwords through staff, riders by mobile number, account deletion and forgiving search.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { customerWithAddress, openCity, sellerWithProduct, setup, totpAt, type Harness, type TestUser } from './helpers';
import { correctQuery, distance } from '../src/lib/fuzzy';

let h: Harness; let admin: TestUser; let s: Awaited<ReturnType<typeof sellerWithProduct>>;
const key = () => ({ 'idempotency-key': `k-${Math.random().toString(36).slice(2)}` });
beforeAll(async () => {
  h = await setup('pilot'); admin = await h.user({ name: 'Super Admin', roles: [{ role: 'super_admin' }] });
  await openCity(h); s = await sellerWithProduct(h, admin);
});
afterAll(async () => { await h?.close(); });
const reauth = async () => { await h.sql`UPDATE users SET mfa_last_step = NULL WHERE id = ${admin.id}`; const r = await h.call('POST', '/v1/auth/reauth', { token: admin.token, body: { password: admin.password, code: await totpAt(admin.mfaSecret!, Date.now()) } });
  if (r.status !== 200) throw new Error(r.text); if (r.json.accessToken) admin.token = r.json.accessToken; };

describe('Delivery choices for a cart', () => {
  it('home delivery to a covered area appears only once the area is known', async () => {
    await h.sql`UPDATE seller_delivery_settings SET self_delivery_enabled = true, default_charge = 10000 WHERE seller_id = ${s.sellerId}`;
    await h.sql`DELETE FROM seller_delivery_coverage WHERE seller_id = ${s.sellerId}`;
    await h.sql`INSERT INTO seller_delivery_coverage (seller_id, area_id, charge) VALUES (${s.sellerId}, ${h.ids.area}, 7000)`;
    const ask = (areaId?: string) => h.call('POST', `/v1/delivery-options?city=${h.ids.kpt}`, { body: { variantIds: [s.variantId, s.variantId], areaId } });
    const without = await ask();
    expect(without.status).toBe(200);
    expect(without.json.options[s.variantId].some((o: any) => o.method === 'seller_delivery')).toBe(false);
    const withArea = await ask(h.ids.area);
    expect(withArea.json.options[s.variantId].find((o: any) => o.method === 'seller_delivery').charge).toBe(7000);
  });
});

describe('Store pickup switch', () => {
  it('starts off, hides pickup everywhere, and the owner can turn it on and off again', async () => {
    const methods = async () => ((await h.call('POST', `/v1/delivery-options?city=${h.ids.kpt}`, { body: { variantIds: [s.variantId], areaId: h.ids.area } })).json.options[s.variantId] as { method: string }[]).map((o) => o.method);
    await h.sql`UPDATE stores SET pickup_enabled = true WHERE seller_id = ${s.sellerId}`;
    await h.sql`UPDATE cities SET store_pickup = true WHERE id = ${h.ids.kpt}`;
    const flip = (enabled: boolean) => h.call('PUT', '/v1/admin/features/store_pickup', { token: admin.token, body: { enabled, reason: 'Quick switch' } });
    expect(await methods()).toEqual(['seller_delivery']);
    const { cust, addressId } = await customerWithAddress(h);
    const order = () => h.call('POST', '/v1/checkout/quote', { token: cust.token, body: { addressId, items: [{ variantId: s.variantId, qty: 1, method: 'pickup' }], paymentMethod: 'pay_at_pickup' } });
    expect((await order()).status).toBeGreaterThanOrEqual(400); // refused by the server, not only hidden
    expect((await flip(true)).status).toBe(200);
    expect(await methods()).toEqual(['seller_delivery', 'pickup']);
    expect((await order()).status).toBe(200);
    expect((await flip(false)).status).toBe(200);
    expect(await methods()).toEqual(['seller_delivery']);
  });
});

describe('Listing', () => {
  it('a shop that only delivers to some areas is still found before the area is chosen', async () => {
    await h.sql`UPDATE stores SET pickup_enabled = false WHERE seller_id = ${s.sellerId}`;
    const r = await h.call('GET', `/v1/search?q=charger&city=${h.ids.kpt}`);
    expect(r.json.items.length).toBe(1);
    const [other] = await h.sql`INSERT INTO areas (city_id, kind, name_en) VALUES (${h.ids.kpt}, 'area', 'Far away') RETURNING id`;
    expect((await h.call('GET', `/v1/search?q=charger&city=${h.ids.kpt}&area=${other.id}`)).json.items.length).toBe(0);
  });
});

describe('Order tracking without an account', () => {
  it('needs the right order number and the right mobile number together', async () => {
    await h.sql`UPDATE feature_flags SET enabled = true WHERE key = 'guest_checkout'`;
    const placed = await h.call('POST', '/v1/checkout/place', { headers: key(), body: { items: [{ variantId: s.variantId, qty: 1, method: 'seller_delivery' }],
      paymentMethod: 'cod', guest: { name: 'Guest Person', phone: '0301 2223334', cityId: h.ids.kpt, areaId: h.ids.area, line1: 'Street 1' } } });
    expect(placed.status).toBe(201);
    const ok = await h.call('POST', '/v1/orders/track', { body: { orderNumber: placed.json.orderNumber.toLowerCase(), phone: '+92 301 2223334' } });
    expect(ok.status).toBe(200);
    expect(ok.json.sellerOrders[0].confirmationCode).toMatch(/^\d{4}$/);
    expect(ok.json.order.address_snapshot).toBeUndefined();
    expect(ok.json.order.guest_contact).toBeUndefined();
    const wrongPhone = await h.call('POST', '/v1/orders/track', { body: { orderNumber: placed.json.orderNumber, phone: '03012223335' } });
    const wrongOrder = await h.call('POST', '/v1/orders/track', { body: { orderNumber: 'ZB261222-000000', phone: '03012223334' } });
    expect([wrongPhone.status, wrongOrder.status]).toEqual([404, 404]);
    expect(wrongPhone.json.error.message).toBe(wrongOrder.json.error.message);
    // the shop can finish the delivery with the code the guest sees
    for (const to of ['confirmed', 'preparing', 'assigned_for_delivery', 'out_for_delivery'])
      expect((await h.call('POST', `/v1/seller/${s.sellerId}/orders/${ok.json.sellerOrders[0].id}/status`, { token: s.owner.token, body: { to } })).status).toBe(200);
    const done = await h.call('POST', `/v1/seller/${s.sellerId}/orders/${ok.json.sellerOrders[0].id}/status`, { token: s.owner.token,
      body: { to: 'delivered', code: ok.json.sellerOrders[0].confirmationCode } });
    expect(done.status).toBe(200);
  });
});

describe('My orders list', () => {
  it('shows what was bought and from which shop', async () => {
    const { cust, addressId } = await customerWithAddress(h);
    await h.call('POST', '/v1/checkout/place', { token: cust.token, headers: key(), body: { addressId, items: [{ variantId: s.variantId, qty: 1, method: 'seller_delivery' }], paymentMethod: 'cod' } });
    const o = (await h.call('GET', '/v1/orders', { token: cust.token })).json.orders[0];
    expect(o.item_titles).toEqual(['Test Phone Charger']);
    expect(o.stores).toContain('Test Store');
    expect(o.shipment_statuses).toEqual(['pending']);
  });
});

describe('Forgotten password without SMS', () => {
  it('staff make a one-time code; the customer sets a new password with it', async () => {
    const cust = await h.user({ name: 'Forgetful' });
    const found = await h.call('GET', `/v1/admin/people/find?q=${encodeURIComponent(cust.phone.replace('+92', '0'))}`, { token: admin.token });
    expect(found.json.person.id).toBe(cust.id);
    expect((await h.call('POST', `/v1/admin/people/${cust.id}/reset-code`, { token: cust.token })).status).toBe(403);
    await h.sql`UPDATE sessions SET reauth_at = NULL WHERE user_id = ${admin.id}`;
    expect((await h.call('POST', `/v1/admin/people/${cust.id}/reset-code`, { token: admin.token })).json.error.code).toBe('reauth_required');
    await reauth();
    const first = await h.call('POST', `/v1/admin/people/${cust.id}/reset-code`, { token: admin.token });
    const r = await h.call('POST', `/v1/admin/people/${cust.id}/reset-code`, { token: admin.token });
    expect(r.json.code).toMatch(/^\d{6}$/);
    const set = (code: string) => h.call('POST', '/v1/auth/password/reset', { body: { identifier: cust.phone, code, newPassword: 'Brand#New2026' } });
    if (first.json.code !== r.json.code) expect((await set(first.json.code)).status).toBe(401); // the older code no longer works
    expect((await set(r.json.code)).status).toBe(200);
    expect((await set(r.json.code)).status).toBe(401); // one use only
    expect((await h.call('POST', '/v1/auth/login', { body: { identifier: cust.phone, password: 'Brand#New2026' } })).status).toBe(200);
  });
  it('never makes a code for a staff account', async () => {
    const staff = await h.user({ name: 'Helper', roles: [{ role: 'customer' }, { role: 'support_agent' }] });
    expect((await h.call('POST', `/v1/admin/people/${staff.id}/reset-code`, { token: admin.token })).status).toBe(403);
  });
});

describe('Riders', () => {
  it('are added by mobile number, listed and suspended', async () => {
    const u = await h.user({ name: 'Rider One' });
    const add = () => h.call('POST', '/v1/admin/riders', { token: admin.token, body: { phone: u.phone, cityId: h.ids.kpt, vehicle: 'Motorcycle' } });
    const r = await add();
    expect(r.status).toBe(201);
    expect((await add()).status).toBe(409);
    const list = await h.call('GET', '/v1/admin/riders', { token: admin.token });
    expect(list.json.riders.find((x: any) => x.id === r.json.id).full_name).toBe('Rider One');
    expect((await h.call('PATCH', `/v1/admin/riders/${r.json.id}`, { token: admin.token, body: { status: 'suspended' } })).status).toBe(200);
    expect((await h.call('GET', '/v1/admin/riders', { token: u.token })).status).toBe(403);
  });
});

describe('Account deletion', () => {
  it('removes personal details, keeps the order, and waits for open orders', async () => {
    const { cust, addressId } = await customerWithAddress(h);
    const placed = await h.call('POST', '/v1/checkout/place', { token: cust.token, headers: key(), body: { addressId, items: [{ variantId: s.variantId, qty: 1, method: 'seller_delivery' }], paymentMethod: 'cod' } });
    const [so] = await h.sql`SELECT id FROM seller_orders WHERE order_id = ${placed.json.orderId}`;
    const req = await h.call('POST', '/v1/auth/deletion-request', { token: cust.token, body: {} });
    expect(req.status).toBe(200);
    await reauth();
    const finish = () => h.call('POST', `/v1/admin/people/deletion-requests/${req.json.requestId}/complete`, { token: admin.token });
    expect((await finish()).status).toBe(409);
    await h.call('POST', `/v1/seller/${s.sellerId}/orders/${so.id}/status`, { token: s.owner.token, body: { to: 'cancelled' } });
    expect((await finish()).status).toBe(200);
    const [u] = await h.sql`SELECT * FROM users WHERE id = ${cust.id}`;
    expect([u.phone, u.full_name, u.status, u.password_hash]).toEqual([null, 'Deleted account', 'deleted', null]);
    expect((await h.sql`SELECT 1 FROM addresses WHERE user_id = ${cust.id}`).length).toBe(0);
    const [o] = await h.sql`SELECT address_snapshot AS a FROM orders WHERE id = ${placed.json.orderId}`;
    expect([o.a.recipientName, o.a.name, o.a.phone]).toEqual([undefined, undefined, undefined]);
    expect(o.a.line1).toBeTruthy();
  });
  it('a shop owner is not deleted by mistake', async () => {
    const [d] = await h.sql`INSERT INTO account_deletion_requests (user_id) VALUES (${s.owner.id}) RETURNING id`;
    expect((await h.call('POST', `/v1/admin/people/deletion-requests/${d.id}/complete`, { token: admin.token })).status).toBe(409);
  });
});

describe('Policy pages', () => {
  it('have real texts, and the owner can edit and approve them', async () => {
    const priv = (await h.call('GET', '/v1/legal/privacy')).json;   // the Play Store asks for a final page with a contact
    expect(priv.body_en).toContain('delete your account'); expect(priv.is_draft_template).toBe(false);
    for (const t of [priv.body_en, priv.body_ur]) expect(t).toContain('zahibazaar@gmail.com'); expect(priv.body_en).toContain('Your name, mobile number and email.');
    const pub = () => h.call('GET', '/v1/legal/terms');
    const first = (await pub()).json;
    expect(first.is_draft_template).toBe(false);
    const save = await h.call('PUT', '/v1/admin/legal/terms', { token: admin.token, body: { bodyEn: first.body_en + ' Edited.', bodyUr: first.body_ur, approved: true } });
    expect(save.status).toBe(200);
    expect((await pub()).json.is_draft_template).toBe(false);
    expect((await h.call('PUT', '/v1/admin/legal/delivery', { token: admin.token, body: { bodyEn: 'DRAFT TEMPLATE — not written yet', approved: true } })).status).toBe(422);
    expect((await h.call('GET', '/v1/admin/legal', { token: s.owner.token })).status).toBe(403);
  });
});

describe('Forgiving search', () => {
  it('finds items despite small mistakes and Roman Urdu words', async () => {
    const r = await h.call('GET', `/v1/search?q=${encodeURIComponent('fone chrger')}&city=${h.ids.kpt}`);
    expect(r.json.items).toEqual([]); // "fone" is too far from anything on sale: no made-up results
    const t = await h.call('GET', `/v1/search?q=chrger&city=${h.ids.kpt}`);
    expect(t.json.correctedQuery).toBe('charger');
    expect(t.json.items.length).toBeGreaterThan(0);
    expect((await h.call('GET', `/v1/search?q=charger&city=${h.ids.kpt}`)).json.correctedQuery).toBeNull();
  });
  it('word rules', () => {
    expect(distance('sugar', 'sguar', 2)).toBe(1);
    expect(distance('tea', 'charger', 2)).toBe(3);
    expect(correctQuery('chini', ['Sugar 1 kg'])).toBe('sugar');
    expect(correctQuery('chawal 5 kg', ['Basmati Rice 5 kg'])).toBe('rice 5 kg');
    expect(correctQuery('laptop', ['Sugar 1 kg'])).toBeNull();
    expect(correctQuery('sugar', ['Sugar 1 kg'])).toBeNull();
  });
});
