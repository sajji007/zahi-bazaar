// Every staff and seller address of the API is tried by people who must not get in. New routes are covered by themselves.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sellerWithProduct, setup, type Harness, type TestUser } from './helpers';

let h: Harness, admin: TestUser, customer: TestUser, shop: Awaited<ReturnType<typeof sellerWithProduct>>, other: Awaited<ReturnType<typeof sellerWithProduct>>;
const ID = '11111111-1111-4111-8111-111111111111';
let routes: { method: string; path: string }[] = [];
beforeAll(async () => {
  h = await setup('access'); admin = await h.user({ name: 'Admin', roles: [{ role: 'super_admin' }] }); customer = await h.user({ name: 'Customer' });
  shop = await sellerWithProduct(h, admin); other = await sellerWithProduct(h, admin);
  const seen = new Set<string>();
  routes = h.app.routes.filter((r) => r.method !== 'ALL' && !r.path.includes('*')).filter((r) => { const k = `${r.method} ${r.path}`; return seen.has(k) ? false : (seen.add(k), true); });
});
afterAll(async () => { await h.close(); });
const fill = (path: string, sellerId = ID) => path.replace(':sellerId', sellerId).replace(/:what\{([a-z]+)[^}]*\}/, '$1').replace(/:action\{([a-z]+)[^}]*\}/, '$1').replace(/:type/, 'product').replace(/:(slug|key|doc|code|name)/g, 'x').replace(/:[A-Za-z]+/g, ID);

describe('nobody gets in by address alone', () => {
  it('every admin address refuses visitors, customers and shop owners', async () => {
    const list = routes.filter((r) => r.path.startsWith('/v1/admin/')); expect(list.length).toBeGreaterThan(110);
    const open: string[] = [];
    for (const r of list) for (const [who, token, want] of [['visitor', undefined, 401], ['customer', customer.token, 403], ['shop owner', shop.owner.token, 403]] as const) {
      const res = await h.call(r.method, fill(r.path), { token, body: r.method === 'GET' ? undefined : {} });
      if (res.status !== want) open.push(`${r.method} ${r.path} for ${who}: ${res.status} ${res.text.slice(0, 80)}`);
    }
    expect(open).toEqual([]);
  });
  it('every shop address refuses visitors, customers and the owner of another shop', async () => {
    const list = routes.filter((r) => r.path.startsWith('/v1/seller/:sellerId/')); expect(list.length).toBeGreaterThan(40);
    const open: string[] = [];
    for (const r of list) for (const [who, token, want] of [['visitor', undefined, 401], ['customer', customer.token, 403], ['another shop', other.owner.token, 403]] as const) {
      const res = await h.call(r.method, fill(r.path, shop.sellerId), { token, body: r.method === 'GET' ? undefined : {} });
      if (res.status !== want) open.push(`${r.method} ${r.path} for ${who}: ${res.status} ${res.text.slice(0, 80)}`);
    }
    expect(open).toEqual([]);
  });
});
