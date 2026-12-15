// Shop server on the owner's PC: first Super Admin set-up and opening the pilot city for orders.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFirstSuperAdmin, hasSuperAdmin, openCityForOrders } from '../src/db/first-admin';
import { setup, type Harness } from './helpers';

let h: Harness;
beforeAll(async () => { h = await setup('shopsrv'); });
afterAll(async () => { await h?.close(); });

describe('first Super Admin on a new shop server', () => {
  it('refuses a weak password and a missing name', async () => {
    expect(await hasSuperAdmin(h.sql)).toBe(false);
    await expect(createFirstSuperAdmin(h.sql, { name: 'Owner', phone: '03001112233', password: 'short', reason: 't' })).rejects.toThrow();
    await expect(createFirstSuperAdmin(h.sql, { name: '', phone: '03001112233', password: 'Strong-Pass-2026', reason: 't' })).rejects.toThrow();
    expect(await hasSuperAdmin(h.sql)).toBe(false);
  });

  it('creates exactly one Super Admin, who can sign in and must set up MFA', async () => {
    await createFirstSuperAdmin(h.sql, { name: 'Shop Owner', phone: '0300 1112233', password: 'Strong-Pass-2026', reason: 'test' });
    expect(await hasSuperAdmin(h.sql)).toBe(true);
    await expect(createFirstSuperAdmin(h.sql, { name: 'Second Owner', phone: '03009998877', password: 'Strong-Pass-2026', reason: 't' })).rejects.toThrow();
    const login = await h.call('POST', '/v1/auth/login', { body: { identifier: '03001112233', password: 'Strong-Pass-2026' } });
    expect(login.status).toBe(200);
    const me = await h.call('GET', '/v1/auth/me', { token: login.json.accessToken });
    expect(me.json.roles.map((r: { role: string }) => r.role)).toContain('super_admin');
    expect(me.json.mfaRequired).toBe(true);
    const [a] = await h.sql`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'super_admin.bootstrap'`;
    expect(a.n).toBe(1);
  });

  it('opens the pilot city for orders and adds areas once', async () => {
    await openCityForOrders(h.sql, 'khairpur-tamewali', [{ en: 'Main Bazaar' }, { en: 'Railway Road' }]);
    await openCityForOrders(h.sql, 'khairpur-tamewali', [{ en: 'main bazaar' }]);
    const areas = await h.call('GET', '/v1/cities/khairpur-tamewali/areas');
    const names = areas.json.areas.map((x: { name_en: string }) => x.name_en.toLowerCase());
    expect(names).toEqual(expect.arrayContaining(['main bazaar', 'railway road']));
    expect(names.filter((n: string) => n === 'main bazaar')).toHaveLength(1);
    const [c] = await h.sql`SELECT launch_state FROM cities WHERE slug = 'khairpur-tamewali'`;
    expect(c.launch_state).toBe('soft_launch');
  });
});
