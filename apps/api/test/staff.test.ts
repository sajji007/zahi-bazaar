// Staff: the owner adds, limits and removes people; nobody can give away or take over more than they have.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sellerWithProduct, setup, totpAt, type Harness, type TestUser } from './helpers';
let h: Harness, admin: TestUser;
beforeAll(async () => { h = await setup('staff'); admin = await h.user({ name: 'Owner', roles: [{ role: 'super_admin' }] }); });
afterAll(async () => { await h.close(); });
const give = (t: TestUser, id: string, roleCode: string, more = {}) => h.call('POST', `/v1/admin/staff/${id}/roles`, { token: t.token, body: { roleCode, ...more } });
const login = (u: TestUser, portal: string) => h.call('POST', '/v1/auth/login', { body: { identifier: u.phone, password: u.password, portal } });

describe('staff', () => {
  it('finds an account, gives a job, shows only that job, and takes it back at once', async () => {
    const u = await h.user({ name: 'Bilal' });
    expect((await login(u, 'admin')).status).toBe(401);
    expect((await h.call('GET', `/v1/admin/staff/find?q=${encodeURIComponent(u.phone)}`, { token: admin.token })).json.person).toMatchObject({ id: u.id, shop_or_rider: false });
    expect((await give(admin, u.id, 'support_agent')).status).toBe(200);
    expect((await h.call('GET', '/v1/auth/me', { token: u.token })).status).toBe(401);   // logged out, the new rights begin at the next login
    const t = (await login(u, 'admin')).json.accessToken as string;
    expect((await h.call('GET', '/v1/auth/me', { token: t })).json.can.sort()).toEqual(['orders.view_all', 'sellers.view', 'support.handle']);
    expect((await h.call('GET', '/v1/admin/orders', { token: t })).status).toBe(200);
    for (const p of ['/settings', '/finance/overview', '/roles', '/staff', '/audit', '/commission-rules', '/staff/find?q=03001234567']) expect((await h.call('GET', `/v1/admin${p}`, { token: t })).status, p).toBe(403);
    expect((await login(u, 'shop')).status).toBe(403);
    expect((await h.call('GET', '/v1/admin/staff', { token: admin.token })).json.staff.find((s: { id: string }) => s.id === u.id).roles).toMatchObject([{ code: 'support_agent' }]);
    expect((await give(admin, u.id, 'support_agent', { remove: true })).status).toBe(200);
    expect((await h.call('GET', '/v1/admin/orders', { token: t })).status).toBe(401); expect((await login(u, 'admin')).status).toBe(401); expect((await login(u, 'shop')).status).toBe(200);
  });
  it('office staff and city managers need the authenticator before they see anything', async () => {
    const u = await h.user({ name: 'Office' }); expect((await give(admin, u.id, 'admin_staff')).status).toBe(200);
    const l = await login(u, 'admin'); expect(l.json).toMatchObject({ mfaRequired: true, mfaEnrolled: false });
    expect((await h.call('GET', '/v1/admin/sellers', { token: l.json.accessToken })).json.error.code).toBe('mfa_required');
    expect((await give(admin, u.id, 'city_manager')).status).toBe(422); expect((await give(admin, u.id, 'city_manager', { cityId: h.ids.kpt })).status).toBe(200);
  });
  it('an own job can be made, changed and ended; its people lose it with it', async () => {
    const u = await h.user({ name: 'Orders only' }), mk = await h.call('POST', '/v1/admin/roles', { token: admin.token, body: { code: 'job_orders', nameEn: 'Order wala', permissions: ['orders.view_all'] } }); expect(mk.status).toBe(201);
    expect((await give(admin, u.id, 'job_orders')).status).toBe(200); const t = (await login(u, 'admin')).json.accessToken as string;
    expect((await h.call('GET', '/v1/admin/orders', { token: t })).status).toBe(200); expect((await h.call('GET', '/v1/admin/sellers', { token: t })).json.sellers ?? []).toEqual([]);
    expect((await h.call('PATCH', '/v1/admin/roles/job_orders', { token: admin.token, body: { nameEn: 'Order wala', permissions: ['orders.view_all', 'finance.view'] } })).json.requiresMfa).toBe(true);
    expect((await h.call('PATCH', '/v1/admin/roles/job_orders', { token: admin.token, body: { archived: true } })).status).toBe(200); expect((await login(u, 'admin')).status).toBe(401);
    expect((await give(admin, u.id, 'job_orders')).status).toBe(404); expect((await h.call('PATCH', '/v1/admin/roles/finance', { token: admin.token, body: { archived: true } })).status).toBe(403);
  });
  it('a shop owner cannot be made staff, nobody raises himself, and a helper cannot give more than he has', async () => {
    const shop = await sellerWithProduct(h, admin); expect((await give(admin, shop.owner.id, 'support_agent')).status).toBe(409); expect((await give(admin, admin.id, 'finance')).status).toBe(403);
    await h.call('POST', '/v1/admin/roles', { token: admin.token, body: { code: 'job_hr', nameEn: 'HR', permissions: ['staff.manage', 'roles.manage', 'orders.view_all', 'sellers.view', 'support.handle'] } });
    const hr = await h.user({ name: 'HR', roles: [{ role: 'job_hr' }] }), x = await h.user({ name: 'X' });
    expect((await give(hr, x.id, 'support_agent')).status).toBe(200); expect((await give(hr, x.id, 'finance')).status).toBe(403); expect((await give(hr, x.id, 'super_admin')).status).toBe(403); expect((await give(hr, hr.id, 'support_agent')).status).toBe(403);
    expect((await h.call('POST', '/v1/admin/roles', { token: hr.token, body: { code: 'job_all', nameEn: 'All', permissions: ['settings.manage'] } })).status).toBe(403);
    expect((await h.call('POST', `/v1/admin/staff/${admin.id}/new-authenticator`, { token: hr.token })).status).toBe(403);
    expect((await give(hr, admin.id, 'super_admin', { remove: true })).status).toBe(403);
  });
  it('a lost phone: the owner allows a new authenticator, nobody does it for himself', async () => {
    const f = await h.user({ name: 'Finance', roles: [{ role: 'finance' }] }); expect((await h.call('GET', '/v1/admin/finance/overview', { token: f.token })).status).toBe(200);
    expect((await h.call('POST', `/v1/admin/staff/${admin.id}/new-authenticator`, { token: admin.token })).status).toBe(403);
    expect((await h.call('POST', `/v1/admin/staff/${f.id}/new-authenticator`, { token: admin.token })).status).toBe(200);
    expect((await h.call('GET', '/v1/admin/finance/overview', { token: f.token })).status).toBe(401); expect((await login(f, 'admin')).json).toMatchObject({ mfaRequired: true, mfaEnrolled: false });
  });
  it('the owner makes the account: number and password work, the authenticator is the helper\'s own, and a new password never opens it alone', async () => {
    const mk = (t: TestUser, more = {}) => h.call('POST', '/v1/admin/staff', { token: t.token, body: { fullName: 'Rashid', login: '0301 5556677', password: 'Qahva-2345', roleCode: 'admin_staff', ...more } });
    expect((await mk(admin, { password: 'short' })).status).toBe(422); expect((await mk(admin, { login: 'not-an-address@' })).status).toBe(422); expect((await mk(admin, { roleCode: 'seller_owner' })).status).toBe(422);
    const m = await mk(admin); expect(m.status, m.text).toBe(201); expect(m.json.needsAuthenticator).toBe(true); expect((await mk(admin)).status).toBe(409);
    const go = (password: string) => h.call('POST', '/v1/auth/login', { body: { identifier: '03015556677', password, portal: 'admin' } }), l = await go('Qahva-2345'); expect(l.json).toMatchObject({ mfaRequired: true, mfaEnrolled: false });
    const t = l.json.accessToken as string, own = (await h.call('POST', '/v1/auth/mfa/setup', { token: t })).json.secret as string, code = await totpAt(own, Date.now()), v = await h.call('POST', '/v1/auth/mfa/verify', { token: t, body: { code } }); expect(v.status).toBe(200);
    expect((await h.call('GET', '/v1/admin/sellers', { token: v.json.accessToken })).status).toBe(200); for (const p of ['/settings/export', '/finance/overview', '/staff', '/roles']) { const s = (await h.call('GET', `/v1/admin${p}`, { token: v.json.accessToken })).status; expect(p === '/settings/export' ? [200, 403] : [403], p).toContain(s); }
    // his code does not open the owner's account
    const o = (await login(admin, 'admin')).json.accessToken as string; expect((await h.call('POST', '/v1/auth/mfa/verify', { token: o, body: { code } })).status).not.toBe(200);
    expect((await h.call('POST', `/v1/admin/staff/${m.json.id}/password`, { token: admin.token, body: { password: 'Naya-6789' } })).status).toBe(200);
    expect((await h.call('GET', '/v1/admin/sellers', { token: v.json.accessToken })).status).toBe(401); expect((await go('Qahva-2345')).status).toBe(401);
    const n = await go('Naya-6789'); expect(n.json).toMatchObject({ mfaRequired: true, mfaEnrolled: true }); expect((await h.call('GET', '/v1/admin/sellers', { token: n.json.accessToken })).json.error.code).toBe('mfa_required');
    const hr = await h.user({ name: 'HR2', roles: [{ role: 'job_hr' }] }); expect((await mk(hr, { login: '03015556688' })).status).toBe(403); expect((await mk(hr, { login: '03015556688', roleCode: 'super_admin' })).status).toBe(403);
    expect((await h.call('POST', `/v1/admin/staff/${admin.id}/password`, { token: hr.token, body: { password: 'Naya-6789' } })).status).toBe(403); const cust = await h.user({ name: 'C' }); expect((await h.call('POST', `/v1/admin/staff/${cust.id}/password`, { token: admin.token, body: { password: 'Naya-6789' } })).status).toBe(404);
    expect((await h.sql`SELECT count(*)::int AS n FROM audit_logs WHERE audit_logs::text LIKE '%Qahva-2345%' OR audit_logs::text LIKE '%Naya-6789%'`)[0]!.n).toBe(0);
  });
  it('ticks for one person: added and taken away one by one, for that person only', async () => {
    const mk = await h.call('POST', '/v1/admin/staff', { token: admin.token, body: { fullName: 'Ticks', login: '03017778899', password: 'Qahva-2345', permissions: ['orders.view_all'] } }); expect(mk.json).toMatchObject({ needsAuthenticator: false }); const id = mk.json.id as string;
    const u = { phone: '03017778899', password: 'Qahva-2345' } as TestUser, can = async () => { const t = (await login(u, 'admin')).json.accessToken as string; return { t, can: ((await h.call('GET', '/v1/auth/me', { token: t })).json.can as string[]).sort() }; };
    const set = (permissions: string[], who = admin, to = id) => h.call('PUT', `/v1/admin/staff/${to}/permissions`, { token: who.token, body: { permissions } });
    const one = await can(); expect(one.can).toEqual(['orders.view_all']); expect((await set(['orders.view_all', 'support.handle'])).json).toMatchObject({ needsAuthenticator: false });
    expect((await h.call('GET', '/v1/admin/orders', { token: one.t })).status).toBe(401); expect((await can()).can).toEqual(['orders.view_all', 'support.handle']);
    await set(['support.handle']); const two = await can(); expect(two.can).toEqual(['support.handle']); expect((await h.call('GET', '/v1/admin/commission-rules', { token: two.t })).status).toBe(403);
    expect((await set(['support.handle', 'finance.view'])).json.needsAuthenticator).toBe(true); expect((await login(u, 'admin')).json.mfaRequired).toBe(true);
    expect((await set([])).status).toBe(422); expect((await set(['made.up'])).status).toBe(422); expect((await set(['support.handle'], admin, admin.id)).status).toBe(403);
    const other = await h.user({ name: 'Ready job', roles: [{ role: 'support_agent' }] }); await set(['orders.view_all'], admin, other.id); const third = await h.user({ name: 'Same job', roles: [{ role: 'support_agent' }] });
    expect((await h.call('GET', '/v1/auth/me', { token: third.token })).json.can).toHaveLength(3);   // the ready job itself is unchanged
    const hr = await h.user({ name: 'HR3', roles: [{ role: 'job_hr' }] }); expect((await set(['finance.view'], hr, other.id)).status).toBe(403); expect((await set(['orders.view_all'], hr, id)).status).toBe(403);
    const boss = await h.user({ name: 'Second', roles: [{ role: 'super_admin' }] }); expect((await set(['orders.view_all'], admin, boss.id)).status).toBe(409); expect((await set(['orders.view_all'], hr, boss.id)).status).toBe(403);
  });
});
