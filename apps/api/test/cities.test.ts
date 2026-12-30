// All Pakistan cities (hidden until switched on), per-city category switches, areas, and the seller document checklist.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openCity, sellerWithProduct, setup, type Harness, type TestUser } from './helpers';

let h: Harness; let admin: TestUser;
beforeAll(async () => { h = await setup('cities'); admin = await h.user({ name: 'Super Admin', roles: [{ role: 'super_admin' }] }); });
afterAll(async () => { await h?.close(); });

describe('Pakistan cities', () => {
  it('lists cities of every province, new ones hidden from customers until switched on', async () => {
    const [n] = await h.sql`SELECT count(*)::int AS n, count(DISTINCT d.province_id)::int AS provinces FROM cities c JOIN districts d ON d.id = c.district_id`;
    expect(n.n).toBeGreaterThan(250);
    expect(n.provinces).toBe(7);
    const pub = await h.call('GET', '/v1/cities');
    expect(pub.json.cities.map((c: { slug: string }) => c.slug)).toEqual(expect.arrayContaining(['khairpur-tamewali', 'bahawalpur', 'hasilpur']));
    expect(pub.json.cities.some((c: { slug: string }) => c.slug === 'lahore')).toBe(false);
    const adm = await h.call('GET', '/v1/admin/cities', { token: admin.token });
    const lahore = adm.json.cities.find((c: { slug: string }) => c.slug === 'lahore');
    expect(lahore.province_name).toBe('Punjab');
    const on = await h.call('PATCH', `/v1/admin/cities/${lahore.id}`, { token: admin.token, body: { isVisible: true } });
    expect(on.status).toBe(200);
    expect((await h.call('GET', '/v1/cities')).json.cities.some((c: { slug: string }) => c.slug === 'lahore')).toBe(true);
    await h.call('PATCH', `/v1/admin/cities/${lahore.id}`, { token: admin.token, body: { isVisible: false } });
  });

  it('adds an area and switches it off', async () => {
    const a = await h.call('POST', `/v1/admin/cities/${h.ids.kpt}/areas`, { token: admin.token, body: { nameEn: 'Gulshan-e-Madina Test', kind: 'mohalla' } });
    expect(a.status).toBe(201);
    const off = await h.call('PATCH', `/v1/admin/cities/${h.ids.kpt}/areas/${a.json.id}`, { token: admin.token, body: { isServiceable: false } });
    expect(off.status).toBe(200);
    const pub = await h.call('GET', '/v1/cities/khairpur-tamewali/areas');
    expect(pub.json.areas.some((x: { name_en: string }) => x.name_en === 'Gulshan-e-Madina Test')).toBe(false);
  });

  it('a place is renamed and deleted; one a shop delivers to stays', async () => {
    const base = `/v1/admin/cities/${h.ids.kpt}/areas`, add = (nameEn: string) => h.call('POST', base, { token: admin.token, body: { nameEn, nameUr: 'محلہ' } });
    const a = (await add('Sabz Masjid Test')).json;
    expect((await add(' sabz masjid test')).status).toBe(409);
    const b = await h.call('PATCH', `${base}/${a.id}`, { token: admin.token, body: { nameEn: 'Sabz Masjid Wali Gali', nameUr: '' } });
    expect([b.json.name_en, b.json.name_ur]).toEqual(['Sabz Masjid Wali Gali', null]);
    const s = await sellerWithProduct(h, admin);
    await h.sql`INSERT INTO seller_delivery_coverage (seller_id, area_id) VALUES (${s.sellerId}, ${a.id})`;
    expect((await h.call('DELETE', `${base}/${a.id}`, { token: admin.token })).status).toBe(409);
    await h.sql`DELETE FROM seller_delivery_coverage WHERE area_id = ${a.id}`;
    expect((await h.call('DELETE', `${base}/${a.id}`, { token: admin.token })).status).toBe(200);
    expect((await h.call('GET', '/v1/cities/khairpur-tamewali/areas')).json.areas.some((x: { id: string }) => x.id === a.id)).toBe(false);
    expect((await add('Sabz Masjid Wali Gali')).status).toBe(201);
  });

  it('a category switched off in a city disappears there and cannot be sold there', async () => {
    await openCity(h);
    const s = await sellerWithProduct(h, admin);
    const search = async () => (await h.call('GET', '/v1/search?city=khairpur-tamewali')).json.items.length as number;
    expect(await search()).toBeGreaterThan(0);
    const sw = await h.call('PUT', `/v1/admin/cities/${h.ids.kpt}/categories/${h.ids.electronics}`, { token: admin.token, body: { enabled: false } });
    expect(sw.status).toBe(200);
    expect(await search()).toBe(0);
    const cats = await h.call('GET', '/v1/categories?city=khairpur-tamewali');
    expect(cats.json.categories.some((c: { id: string }) => c.id === h.ids.electronics)).toBe(false);
    const prod = await h.call('POST', `/v1/seller/${s.sellerId}/products`, { token: s.owner.token, body: { categoryId: h.ids.electronics,
      titleEn: 'Blocked Item', variants: [{ sku: 'BLOCK-1', price: 10_000, stock: 1 }] } });
    expect(prod.status).toBe(422);
    const back = await h.call('PUT', `/v1/admin/cities/${h.ids.kpt}/categories/${h.ids.electronics}`, { token: admin.token, body: { enabled: true } });
    expect(back.status).toBe(200);
    expect(await search()).toBeGreaterThan(0);
  });
});

describe('Seller verification documents', () => {
  it('the seller sees the checklist, and approval names the documents still to accept', async () => {
    const owner = await h.user({ name: 'Doc Owner' });
    const reg = await h.call('POST', '/v1/seller/register', { token: owner.token, body: { businessName: 'Doc Traders', ownerName: 'Doc Owner',
      contactPhone: owner.phone, cityId: h.ids.kpt, shopAddress: 'Main Bazaar, Khairpur Tamewali', storeName: 'Doc Store' } });
    expect(reg.status).toBe(201);
    const id = reg.json.sellerId as string;
    const list = await h.call('GET', `/v1/seller/${id}/documents`, { token: owner.token });
    expect(list.status).toBe(200);
    expect(list.json.requirements.filter((r: { is_required: boolean }) => r.is_required).map((r: { doc_type: string }) => r.doc_type)).toEqual(expect.arrayContaining(['cnic_front', 'cnic_back']));
    expect(list.json.documents).toEqual([]);
    const ap = await h.call('POST', `/v1/admin/sellers/${id}/decision`, { token: admin.token, body: { action: 'approve' } });
    expect(ap.status).toBe(409);
    expect(ap.json.error.message).toContain('CNIC front');
    const other = await h.user({ name: 'Stranger' });
    expect((await h.call('GET', `/v1/seller/${id}/documents`, { token: other.token })).status).toBe(403);
    const det = await h.call('GET', `/v1/admin/sellers/${id}`, { token: admin.token });
    expect(det.json.requirements.length).toBeGreaterThanOrEqual(2);
  });
});

describe('Seller launch tools', () => {
  it('shows delivery settings and areas, saves them, and the setup checklist follows', async () => {
    const s = await sellerWithProduct(h, admin);
    const before = await h.call('GET', `/v1/seller/${s.sellerId}/setup`, { token: s.owner.token });
    expect(before.status).toBe(200);
    expect(before.json.steps.find((x: { key: string }) => x.key === 'approved').done).toBe(true);
    expect(before.json.steps.find((x: { key: string }) => x.key === 'delivery').done).toBe(false);
    const d = await h.call('GET', `/v1/seller/${s.sellerId}/delivery`, { token: s.owner.token });
    expect(d.status).toBe(200);
    expect(d.json.areas.length).toBeGreaterThan(0);
    const put = await h.call('PUT', `/v1/seller/${s.sellerId}/delivery-settings`, { token: s.owner.token, body: { selfDeliveryEnabled: true, defaultCharge: 15000,
      freeDeliveryAbove: 300000, minimumOrder: 0, estimatedMinutes: 90, workingHours: { start: '10:00', end: '22:00' }, weeklyHolidays: [5], paused: false, dailyCapacity: null } });
    expect(put.status).toBe(200);
    const cov = await h.call('PUT', `/v1/seller/${s.sellerId}/coverage`, { token: s.owner.token, body: { entries: [{ areaId: h.ids.area, charge: 5000 }] } });
    expect(cov.status).toBe(200);
    const after = await h.call('GET', `/v1/seller/${s.sellerId}/delivery`, { token: s.owner.token });
    expect(Number(after.json.settings.default_charge)).toBe(15000);
    expect(after.json.coverage).toHaveLength(1);
    expect((await h.call('GET', `/v1/seller/${s.sellerId}/setup`, { token: s.owner.token })).json.steps.find((x: { key: string }) => x.key === 'delivery').done).toBe(true);
    const stranger = await h.user({ name: 'Other' });
    expect((await h.call('GET', `/v1/seller/${s.sellerId}/delivery`, { token: stranger.token })).status).toBe(403);
  });

  it('a wrong product form says exactly what to fix', async () => {
    const s = await sellerWithProduct(h, admin);
    const r = await h.call('POST', `/v1/seller/${s.sellerId}/products`, { token: s.owner.token, body: { categoryId: h.ids.electronics,
      titleEn: 'Zinger burger', variants: [{ sku: 'ZB-1', price: 25_000, salePrice: 37_000, stock: 5 }] } });
    expect(r.status).toBe(422);
    expect(r.json.error.message).toBe('Sale price cannot be above the price');
    const t = await h.call('POST', `/v1/seller/${s.sellerId}/products`, { token: s.owner.token, body: { categoryId: h.ids.electronics,
      titleEn: 'Zi', variants: [{ sku: 'ZB-2', price: 25_000, stock: 5 }] } });
    expect(t.json.error.message).toBe('Title (English) must be at least 3 characters');
  });

  it('counts unread notifications and clears them', async () => {
    const s = await sellerWithProduct(h, admin);
    const n = await h.call('GET', '/v1/notifications/unread', { token: s.owner.token });
    expect(n.status).toBe(200);
    expect(n.json.unread).toBeGreaterThanOrEqual(1); // "shop approved"
    await h.call('POST', '/v1/notifications/read-all', { token: s.owner.token });
    expect((await h.call('GET', '/v1/notifications/unread', { token: s.owner.token })).json.unread).toBe(0);
  });
});
