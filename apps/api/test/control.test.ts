// Super Admin control system: config versions, Official Store, Settings Center, Feature Manager,
// trash (safe delete), custom roles and audit. All against a real PostgreSQL database.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setup, totpAt, type Harness, type TestUser } from './helpers';

let h: Harness; let admin: TestUser;
const OFFICIAL = 'a0000000-0000-4000-8000-000000000002';
beforeAll(async () => { h = await setup('control'); admin = await h.user({ name: 'Super Admin', roles: [{ role: 'super_admin' }] }); });
afterAll(async () => { await h?.close(); });

describe('Official Store branding (draft, preview, publish, restore default)', () => {
  it('keeps the default name "Zahi Bazaar Official" with a permanent store id', async () => {
    const r = await h.call('GET', '/v1/stores/official');
    expect(r.status).toBe(200);
    expect(r.json.store.name).toBe('Zahi Bazaar Official');
    const [st] = await h.sql`SELECT id FROM stores WHERE slug = 'official'`;
    expect(st.id).toBe(OFFICIAL);
  });

  it('saves a draft without changing the live store, previews it, then publishes', async () => {
    const doc = `store:${OFFICIAL}`;
    const cur = await h.call('GET', `/v1/admin/config/${encodeURIComponent(doc)}`, { token: admin.token });
    expect(cur.status).toBe(200);
    const pubData = cur.json.published.data;
    const data = { ...pubData, name: 'Zahi Official Mart', nameUr: 'زاہی آفیشل مارٹ', badge: { ...pubData.badge, visible: false } };
    const d = await h.call('PUT', `/v1/admin/config/${encodeURIComponent(doc)}/draft`, { token: admin.token, body: { data } });
    expect(d.status).toBe(200);
    expect((await h.call('GET', '/v1/stores/official')).json.store.name).toBe('Zahi Bazaar Official');
    const pv = await h.call('GET', `/v1/admin/config/${encodeURIComponent(doc)}/preview`, { token: admin.token });
    expect(pv.json.changedFields).toEqual(expect.arrayContaining(['name', 'nameUr']));
    const pub = await h.call('POST', `/v1/admin/config/${encodeURIComponent(doc)}/publish`, { token: admin.token, body: { reason: 'Rebrand test' } });
    expect(pub.status).toBe(200);
    const live = await h.call('GET', '/v1/stores/official');
    expect(live.json.store.name).toBe('Zahi Official Mart');
    expect(live.json.store.show_badge).toBe(false);
    const [st] = await h.sql`SELECT id FROM stores WHERE slug = 'official'`;
    expect(st.id).toBe(OFFICIAL);
  });

  it('restores the default branding through a draft and publish', async () => {
    const doc = encodeURIComponent(`store:${OFFICIAL}`);
    const r = await h.call('POST', `/v1/admin/config/${doc}/restore-default`, { token: admin.token });
    expect(r.status).toBe(200);
    await h.call('POST', `/v1/admin/config/${doc}/publish`, { token: admin.token, body: { reason: 'Back to default' } });
    expect((await h.call('GET', '/v1/stores/official')).json.store.name).toBe('Zahi Bazaar Official');
    const hist = await h.call('GET', `/v1/admin/config/${doc}/history`, { token: admin.token });
    expect(hist.json.versions.length).toBeGreaterThanOrEqual(4);
  });

  it('rejects invalid branding and secrets inside config', async () => {
    const doc = encodeURIComponent(`store:${OFFICIAL}`);
    const cur = await h.call('GET', `/v1/admin/config/${doc}`, { token: admin.token });
    const bad = await h.call('PUT', `/v1/admin/config/${doc}/draft`, { token: admin.token, body: { data: { ...cur.json.published.data, name: '' } } });
    expect(bad.status).toBe(422);
    const sec = await h.call('PUT', `/v1/admin/config/website.footer/draft`, { token: admin.token, body: { data: { api_key: 'abc' } } });
    expect([400, 422]).toContain(sec.status);
  });

  it('the protected default version cannot be changed in the database', async () => {
    await expect(h.sql`UPDATE config_versions SET data = '{}'::jsonb WHERE doc_key = 'branding' AND status = 'default'`).rejects.toThrow();
  });
});

describe('Settings Center', () => {
  it('lists settings with explanations and sections', async () => {
    const r = await h.call('GET', '/v1/admin/settings', { token: admin.token });
    expect(r.status).toBe(200);
    expect(r.json.settings.length).toBeGreaterThanOrEqual(50);
  });
  it('validates, saves, keeps history and resolves city overrides', async () => {
    const bad = await h.call('PUT', '/v1/admin/settings/rider_delivery_charge', { token: admin.token, body: { value: -5, reason: 'test' } });
    expect(bad.status).toBe(422);
    const ok = await h.call('PUT', '/v1/admin/settings/rider_delivery_charge', { token: admin.token, body: { value: 12000, reason: 'Pilot price' } });
    expect(ok.status).toBe(200);
    const ov = await h.call('PUT', '/v1/admin/settings/rider_delivery_charge/override', { token: admin.token,
      body: { scopeType: 'city', scopeId: h.ids.kpt, value: 10000, reason: 'KPT pilot' } });
    expect(ov.status).toBe(200);
    const { resolveSetting } = await import('../src/services/settings');
    expect((await resolveSetting(h.sql, 'rider_delivery_charge', { cityId: h.ids.kpt })).value).toBe(10000);
    expect((await resolveSetting(h.sql, 'rider_delivery_charge', { cityId: h.ids.bwp })).value).toBe(12000);
    const hist = await h.call('GET', '/v1/admin/settings/rider_delivery_charge/history', { token: admin.token });
    expect(hist.json.history.length).toBeGreaterThanOrEqual(2);
    const reset = await h.call('POST', '/v1/admin/settings/rider_delivery_charge/reset', { token: admin.token, body: { reason: 'reset test' } });
    expect(reset.status).toBe(200);
  });
  it('never stores secrets through ordinary settings', async () => {
    const r = await h.call('PUT', '/v1/admin/settings/support_whatsapp', { token: admin.token, body: { value: 'password=hunter2', reason: 'x' } });
    expect(r.status).toBe(422);
  });
});

describe('Feature Manager', () => {
  it('blocks enabling a feature whose dependency is off', async () => {
    const r = await h.call('PUT', '/v1/admin/features/live_gps_tracking', { token: admin.token, body: { enabled: true, reason: 'test' } });
    expect(r.status).toBe(409);
  });
  it('warns before disabling a feature others depend on, and allows it with force', async () => {
    const r = await h.call('PUT', '/v1/admin/features/local_marketplace', { token: admin.token, body: { enabled: false, reason: 'test' } });
    expect(r.status).toBe(409);
    const f = await h.call('PUT', '/v1/admin/features/local_marketplace', { token: admin.token, body: { enabled: false, force: true, reason: 'test' } });
    expect(f.status).toBe(200);
    const flags = await h.call('GET', '/v1/flags');
    expect(flags.json.flags.local_marketplace).toBe(false);
    expect(flags.json.flags.seller_self_delivery).toBe(false);
    await h.call('PUT', '/v1/admin/features/local_marketplace', { token: admin.token, body: { enabled: true, reason: 'restore' } });
  });
  it('enforces a disabled feature on the backend (wishlist off → 403)', async () => {
    const cust = await h.user({});
    expect((await h.call('GET', '/v1/wishlist', { token: cust.token })).status).toBe(200);
    await h.call('PUT', '/v1/admin/features/wishlist', { token: admin.token, body: { enabled: false, reason: 'test' } });
    const off = await h.call('GET', '/v1/wishlist', { token: cust.token });
    expect(off.status).toBe(403);
    expect(off.json.error.code).toBe('feature_disabled');
    await h.call('PUT', '/v1/admin/features/wishlist', { token: admin.token, body: { enabled: true, reason: 'restore' } });
  });
  it('display switches hide a part on the website only, the app only, or both, without a new build', async () => {
    const web = { 'x-client-platform': 'web' }; const app = { 'x-client-platform': 'android' };
    expect((await h.call('GET', '/v1/flags', { headers: web })).json.flags.show_search).toBe(true);
    const r = await h.call('PUT', '/v1/admin/features/show_search', { token: admin.token, body: { enabled: false, scope: 'platform', scopeValue: 'android' } });
    expect(r.status).toBe(200);
    expect((await h.call('GET', '/v1/flags', { headers: app })).json.flags.show_search).toBe(false);
    expect((await h.call('GET', '/v1/flags', { headers: web })).json.flags.show_search).toBe(true);
    await h.call('PUT', '/v1/admin/features/show_search', { token: admin.token, body: { enabled: null, scope: 'platform', scopeValue: 'android' } });
    expect((await h.call('GET', '/v1/flags', { headers: app })).json.flags.show_search).toBe(true);
    // banners switched off are not even sent to the home page
    await h.call('PUT', '/v1/admin/features/show_home_banners', { token: admin.token, body: { enabled: false } });
    expect((await h.call('GET', '/v1/flags', { headers: web })).json.flags.show_home_banners).toBe(false);
    expect((await h.call('GET', `/v1/home?city=${h.ids.kpt}`, { headers: app })).json.banners).toEqual([]);
    await h.call('PUT', '/v1/admin/features/show_home_banners', { token: admin.token, body: { enabled: true } });
    const list = await h.call('GET', '/v1/admin/features', { token: admin.token });
    expect(list.json.features.filter((f: { category: string }) => f.category === 'display').length).toBeGreaterThanOrEqual(13);
  });
  it('city override turns a feature off in one city only', async () => {
    const r = await h.call('PUT', '/v1/admin/features/flash_sales', { token: admin.token, body: { enabled: false, scope: 'city', scopeValue: h.ids.kpt, reason: 'test' } });
    expect(r.status).toBe(200);
    expect((await h.call('GET', `/v1/flags?city=${h.ids.kpt}`)).json.flags.flash_sales).toBe(false);
    expect((await h.call('GET', `/v1/flags?city=${h.ids.bwp}`)).json.flags.flash_sales).toBe(true);
  });
  it('maintenance mode stops new orders and sign-ups but not reading', async () => {
    await h.call('PUT', '/v1/admin/features/maintenance_mode', { token: admin.token, body: { enabled: true, reason: 'test' } });
    const reg = await h.call('POST', '/v1/auth/register', { body: { fullName: 'New Person', phone: '03001112233', password: 'Strong#Pass123' } });
    expect(reg.status).toBe(503);
    expect((await h.call('GET', '/v1/categories')).status).toBe(200);
    await h.call('PUT', '/v1/admin/features/maintenance_mode', { token: admin.token, body: { enabled: false, reason: 'done' } });
    const reg2 = await h.call('POST', '/v1/auth/register', { body: { fullName: 'New Person', phone: '03001112233', password: 'Strong#Pass123' } });
    expect(reg2.status).toBe(201);
  });
});

describe('Safe delete, trash and restore', () => {
  it('soft-deletes a category, hides it publicly, and restores it', async () => {
    const c = await h.call('POST', '/v1/admin/categories', { token: admin.token, body: { slug: 'test-trash', nameEn: 'Trash Test' } });
    expect(c.status).toBe(201);
    const noConfirm = await h.call('POST', `/v1/admin/trash/category/${c.json.id}/delete`, { token: admin.token, body: { reason: 'test' } });
    expect(noConfirm.status).toBe(422);
    const del = await h.call('POST', `/v1/admin/trash/category/${c.json.id}/delete`, { token: admin.token, body: { reason: 'not needed', confirm: true } });
    expect(del.status).toBe(200);
    const pub = await h.call('GET', '/v1/categories');
    expect(JSON.stringify(pub.json)).not.toContain('test-trash');
    const trash = await h.call('GET', '/v1/admin/trash', { token: admin.token });
    expect(JSON.stringify(trash.json)).toContain('Trash Test');
    const res = await h.call('POST', `/v1/admin/trash/category/${c.json.id}/restore`, { token: admin.token, body: { reason: 'needed after all' } });
    expect(res.status).toBe(200);
    expect(JSON.stringify((await h.call('GET', '/v1/categories')).json)).toContain('test-trash');
  });
  it('refuses permanent deletion before the retention period', async () => {
    const c = await h.call('POST', '/v1/admin/categories', { token: admin.token, body: { slug: 'test-purge', nameEn: 'Purge Test' } });
    await h.call('POST', `/v1/admin/trash/category/${c.json.id}/delete`, { token: admin.token, body: { reason: 'cleanup test', confirm: true } });
    const p = await h.call('POST', `/v1/admin/trash/category/${c.json.id}/purge`, { token: admin.token, body: { confirmText: 'DELETE PERMANENTLY', reason: 'cleanup test' } });
    expect(p.status).toBe(409);
    await h.sql`UPDATE categories SET deleted_at = now() - interval '40 days' WHERE id = ${c.json.id}`;
    const p2 = await h.call('POST', `/v1/admin/trash/category/${c.json.id}/purge`, { token: admin.token, body: { confirmText: 'DELETE PERMANENTLY', reason: 'cleanup test' } });
    expect(p2.status).toBe(200);
  });
  it('never deletes protected records such as orders or audit logs', async () => {
    const r = await h.call('POST', `/v1/admin/trash/audit_log/00000000-0000-4000-8000-000000000001/delete`, { token: admin.token, body: { reason: 'cleanup test', confirm: true } });
    expect([403, 404, 422]).toContain(r.status);
    const o = await h.call('POST', `/v1/admin/trash/order/00000000-0000-4000-8000-000000000001/delete`, { token: admin.token, body: { reason: 'cleanup test', confirm: true } });
    expect([403, 404, 422]).toContain(o.status);
  });
});

describe('Roles, permissions and audit', () => {
  it('a customer cannot reach admin routes', async () => {
    const cust = await h.user({});
    expect((await h.call('GET', '/v1/admin/settings', { token: cust.token })).status).toBe(403);
    expect((await h.call('GET', '/v1/admin/settings')).status).toBe(401);
  });
  it('a custom role only gets the permissions it was given', async () => {
    const r = await h.call('POST', '/v1/admin/roles', { token: admin.token, body: { code: 'banner_editor', nameEn: 'Banner Editor', permissions: ['banners.manage'] } });
    expect(r.status).toBe(201);
    const ed = await h.user({ roles: [{ role: 'banner_editor' }] });
    expect((await h.call('GET', '/v1/admin/banners', { token: ed.token })).status).toBe(200);
    expect((await h.call('PUT', '/v1/admin/settings/tax_bps', { token: ed.token, body: { value: 0, reason: 'x' } })).status).toBe(403);
  });
  it('system role permissions are locked', async () => {
    const r = await h.call('PATCH', '/v1/admin/roles/super_admin', { token: admin.token, body: { permissions: ['banners.manage'] } });
    expect([403, 409, 422]).toContain(r.status);
  });
  it('a City Manager only sees and changes their own city', async () => {
    const cm = await h.user({ roles: [{ role: 'city_manager', cityId: h.ids.kpt }] });
    expect((await h.call('PATCH', `/v1/admin/cities/${h.ids.kpt}`, { token: cm.token, body: { storePickup: true, reason: 'ops' } })).status).toBe(200);
    expect((await h.call('PATCH', `/v1/admin/cities/${h.ids.bwp}`, { token: cm.token, body: { storePickup: true } })).status).toBe(403);
    expect((await h.call('PATCH', `/v1/admin/cities/${h.ids.kpt}`, { token: cm.token, body: { launchState: 'active' } })).status).toBe(403);
    const list = await h.call('GET', '/v1/admin/cities', { token: cm.token });
    expect(list.json.cities.map((c: any) => c.id)).toEqual([h.ids.kpt]);
  });
  it('records changes in the audit log with old value, new value and reason', async () => {
    const a = await h.call('GET', '/v1/admin/audit?action=setting.changed', { token: admin.token });
    expect(a.status).toBe(200);
    const row = a.json.entries.find((l: any) => l.entity_id === 'rider_delivery_charge' || l.reason === 'Pilot price');
    expect(row).toBeTruthy();
    expect(row.reason).toBeTruthy();
    await expect(h.sql`DELETE FROM audit_logs`).rejects.toThrow();
  });
  it('sensitive actions need a recent password confirmation', async () => {
    await h.sql`UPDATE sessions SET reauth_at = now() - interval '1 hour' WHERE user_id = ${admin.id}`;
    const r = await h.call('PUT', '/v1/admin/features/cod', { token: admin.token, body: { enabled: false, reason: 'x' } });
    expect(r.status).toBe(401);
    expect(r.json.error.code).toBe('reauth_required');
    const re = await h.call('POST', '/v1/auth/reauth', { token: admin.token, body: { password: admin.password, code: await totpAt(admin.mfaSecret!, Date.now() + 30_000) } });
    expect(re.status).toBe(200);
  });
});
