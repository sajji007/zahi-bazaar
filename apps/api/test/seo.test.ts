// What search engines get: the owner's texts and switches, shops kept out of Google, and only the name Zahi Bazaar in public.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { sellerWithProduct, setup, type Harness, type TestUser } from './helpers';
// @ts-expect-error plain JavaScript of the Cloudflare front
import { elsewhere } from '../../../deploy/pages-front/_worker.js';

let h: Harness, admin: TestUser;
beforeAll(async () => {
  h = await setup('seo'); admin = await h.user({ roles: [{ role: 'super_admin' }] });
  const s = await sellerWithProduct(h, admin);
  await h.sql`UPDATE stores SET slug = 'test-dukaan' WHERE seller_id = ${s.sellerId}`;
  await h.sql`UPDATE products SET slug = 'hidden-item' WHERE id = ${s.productId}`;
});
afterAll(async () => { await h?.close(); });
const slugs = async () => { const m = (await h.call('GET', '/v1/sitemap')).json; return [...m.stores, ...m.products].map((x: any) => x.slug); };

it('gives the texts, the brand pages and the hidden shops', async () => {
  const r = (await h.call('GET', '/v1/seo')).json;
  expect(r).toMatchObject({ texts: true, brand: true, hiddenShops: ['test-dukaan'] });
  expect(r.homeTitle).toContain('Zahi Bazaar'); expect(r.categoryTitle).toContain('{name}');
  expect(r.social).toContain('https://www.facebook.com/zahibazaar');
});
it('a hidden shop and its items are not in the sitemap but stay open; the switch brings them back', async () => {
  expect(await slugs()).not.toContain('test-dukaan'); expect(await slugs()).not.toContain('hidden-item');
  expect((await h.call('GET', '/v1/stores/test-dukaan')).status).toBe(200);
  expect((await h.call('PUT', '/v1/admin/features/seo_hide_shops', { token: admin.token, body: { enabled: false, reason: 'test' } })).status).toBe(200);
  expect(await slugs()).toEqual(expect.arrayContaining(['test-dukaan', 'hidden-item']));
  await h.call('PUT', '/v1/admin/features/seo_hide_shops', { token: admin.token, body: { enabled: true, reason: 'test' } });
});
it('the owner changes a text himself', async () => {
  expect((await h.call('PUT', '/v1/admin/settings/seo.home_title', { token: admin.token, body: { value: 'My own title', reason: 'test' } })).status).toBe(200);
  expect((await h.call('GET', '/v1/seo')).json.homeTitle).toBe('My own title');
  expect((await h.call('GET', '/v1/admin/settings', { token: admin.token })).json.sections).toContain('seo');
});
it('pages have their own text; the owner edits and empties it and has a switch', async () => {
  const get = async () => (await h.call('GET', '/v1/seo')).json, cat = (r: any) => r.categories.find((c: any) => c.slug === 'mobiles');
  const r = await get(); expect(r.pageText).toBe(true); expect(r.homeText.en).toMatch(/online shopping/i); expect(r.cityText.en).toContain('{name}');
  expect(cat(r).seo_title).toMatch(/online mobile market/i); for (const c of r.categories.filter((x: any) => x.slug !== 'other-products' && !x.parent_id)) expect(`${c.slug} ${c.seo_text_en ? 'text' : 'none'}`).toBe(`${c.slug} text`);
  const edit = (body: object) => h.call('PATCH', `/v1/admin/categories/${cat(r).id}`, { token: admin.token, body });
  expect((await edit({ seoTitle: 'My mobiles', seoTextUr: null })).status).toBe(200);
  expect(cat(await get())).toMatchObject({ seo_title: 'My mobiles', seo_text_ur: null, seo_text_en: cat(r).seo_text_en });
  expect((await edit({ seoTitle: 'x'.repeat(91) })).status).toBe(422);
  expect((await h.call('PUT', '/v1/admin/features/seo_page_text', { token: admin.token, body: { enabled: false, reason: 'test' } })).status).toBe(200);
  expect((await get()).pageText).toBe(false);
});
it('a visitor without a city sees the items; hidden shops stay out and the switch closes it', async () => {
  const ids = async (city = '') => { const r = await h.call('GET', `/v1/search?limit=50${city}`); return { status: r.status, city: r.json.city, slugs: (r.json.items ?? []).map((x: any) => x.slug) }; };
  const flag = (key: string, enabled: boolean) => h.call('PUT', `/v1/admin/features/${key}`, { token: admin.token, body: { enabled, reason: 'test' } });
  expect(await ids()).toMatchObject({ status: 200, city: null }); expect((await ids()).slugs).not.toContain('hidden-item');
  await flag('seo_hide_shops', false); expect((await ids()).slugs).toContain('hidden-item');
  await h.sql`UPDATE sellers SET status = 'suspended' WHERE id = (SELECT seller_id FROM stores WHERE slug = 'test-dukaan')`; expect((await ids()).slugs).not.toContain('hidden-item');
  await h.sql`UPDATE sellers SET status = 'approved' WHERE id = (SELECT seller_id FROM stores WHERE slug = 'test-dukaan')`; await flag('seo_hide_shops', true);
  await flag('browse_without_city', false); expect((await ids()).status).toBe(400); await flag('browse_without_city', true);
});
it('the public design documents name only Zahi Bazaar', async () => { expect((await h.call('GET', '/v1/config')).text).not.toMatch(/zahi tech|زاہی ٹیک/i); });
it('policies and the shop agreement name only Zahi Bazaar', async () => {
  const rows = await h.sql`SELECT slug, body_en, body_ur FROM legal_pages WHERE slug <> 'account-deletion'`;
  for (const r of rows) if (!/DRAFT TEMPLATE/.test(r.body_en as string)) expect(`${r.slug} ${r.body_en} ${r.body_ur}`).not.toMatch(/zahi tech|زاہی ٹیک/i);
  const privacy = rows.find((r) => r.slug === 'privacy')!; expect(privacy.body_en).toContain('Zahi Rider, Khairpur Tamewali'); expect(privacy.body_en).toContain('write to Zahi Bazaar at zahibazaar@gmail.com'); expect(rows.map((r) => `${r.body_en}${r.body_ur}`).join()).not.toContain('zahitech');
  expect((await h.sql`SELECT default_value FROM setting_definitions WHERE key = 'legal.operator_name'`)[0].default_value).toBe('Zahi Bazaar');
});
it('old pages of the earlier website are gone for browsers and Google; programs and files still find it', () => {
  const go = (p: string, accept: string) => elsewhere(new Request(`https://zahi.pk${p}`, { headers: { accept } }), 'zahi.pk') as Response | null;
  const html = 'text/html,application/xhtml+xml,*/*;q=0.8';
  for (const p of ['/about', '/products', '/industries/retail', '/contact']) expect(go(p, html)?.status).toBe(410);
  expect(go('/downloads/app.exe', html)?.status).toBe(302); expect(go('/updates', '*/*')?.headers.get('location')).toBe('https://tech.zahi.pk/updates');
  for (const p of ['/', '/p/x', '/support', '/search']) expect(go(p, html)).toBeNull();
});
