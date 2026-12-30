// The policy texts after the legal review: complete, the same promise on every page, and nothing the owner wrote is overwritten.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { setup, type Harness } from './helpers';

let h: Harness;
beforeAll(async () => { h = await setup('legal'); });
afterAll(async () => { await h?.close(); });
const page = async (slug: string) => (await h.call('GET', `/v1/legal/${slug}`)).json;

it.each([
  ['returns', 'the shop must exchange it or give the money back', 'دکان کو چیز بدلنی ہوگی'],
  ['complaints', 'the court that hears consumer cases', 'ضلع کی اس عدالت'],
  ['terms', 'Your rights as a buyer', 'خریدار کے حقوق'],
  ['privacy', 'without your name and number', 'مگر آپ کے نام اور نمبر کے بغیر'],
  ['account-deletion', 'the delivery address written on the order stays', 'ڈیلیوری کا پتہ رہتا ہے'],
  ['data-retention', 'the delivery address on the order stays', 'ڈیلیوری کا پتہ رہتا ہے'],
  ['seller-agreement', 'licence of the Punjab Food Authority', 'پنجاب فوڈ اتھارٹی'],
  ['seller-agreement', 'may forbid an online marketplace to serve', 'نمبر ملنے تک دکان رکی'],
  ['seller-agreement', "receipt of the order shows the shop's name and address", 'رسید پر دکان کا نام'],
])('%s says it in both languages: %s', async (slug, en, ur) => {
  const p = await page(slug);
  expect(p.body_en).toContain(en); expect(p.body_ur).toContain(ur);
});
it('no page is called a draft any more', async () => {
  expect((await h.sql`SELECT slug FROM legal_pages WHERE is_draft_template AND deleted_at IS NULL`).map((x) => x.slug)).toEqual([]);
});
it('running it again changes nothing, and a text the owner wrote stays', async () => {
  const sql = readFileSync(new URL('../../../db/seed/0030_legal_policies.sql', import.meta.url), 'utf8');
  await h.sql`UPDATE legal_pages SET body_en = 'My own words about returns.' WHERE slug = 'returns'`;
  const all = () => h.sql`SELECT slug, version, body_en, body_ur FROM legal_pages ORDER BY slug`;
  const before = await all(); await h.sql.unsafe(sql);
  expect(await all()).toEqual(before);
});
