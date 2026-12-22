// Real-browser check of the live test site: the same clicks a person makes (Chromium via Playwright).
// Uses one throwaway customer (phone E2E_PHONE, random password made for this run only); cleanup.mjs removes it after.
import { chromium } from 'playwright';
import postgres from 'postgres';

const BASE = (process.env.SITE_URL ?? 'https://bazaar.zahi.pk').replace(/\/$/, '');
const PHONE = process.env.E2E_PHONE;
const PASSWORD = process.env.E2E_PASSWORD;
if (!PHONE || !PASSWORD) throw new Error('E2E_PHONE and E2E_PASSWORD are needed');

const results = [];
const step = async (name, fn) => {
  try { await fn(); results.push({ name, ok: true }); console.log(`PASS  ${name}`); }
  catch (e) { results.push({ name, ok: false, err: String(e?.message ?? e).split('\n')[0] }); console.log(`FAIL  ${name}: ${String(e?.message ?? e).split('\n')[0]}`); }
};

const browser = await chromium.launch();
// A phone standing at a shop in Khairpur Tamewali (made-up point) for the shop-location buttons.
const ctx = await browser.newContext({ geolocation: { latitude: 29.581234, longitude: 72.237654 }, permissions: ['geolocation'] });
await ctx.addInitScript(() => { if (!localStorage.getItem('zb_locale')) localStorage.setItem('zb_locale', 'en'); });   // a new visitor sees Urdu; this check reads the English words
const page = await ctx.newPage();
const failed = [];
page.on('requestfailed', (r) => failed.push(`${r.method()} ${r.url()} ${r.failure()?.errorText}`));
page.on('console', (m) => { if (m.type() === 'error') console.log('console error:', m.text()); });
const apiCalls = [];
page.on('response', (r) => { if (r.url().includes('/v1/')) apiCalls.push(`${r.request().method()} ${new URL(r.url()).host}${new URL(r.url()).pathname} ${r.status()}`); });

await step('Home page loads with cities from the API', async () => {
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.locator('select option', { hasText: 'Khairpur Tamewali' }).first().waitFor({ state: 'attached', timeout: 20000 });
});

await step('Wrong password shows a clear message (not "Failed to fetch")', async () => {
  await page.goto(BASE + '/login', { waitUntil: 'networkidle' });
  await page.locator('main input').nth(0).fill('03990000999');
  await page.locator('main input[type=password]').fill('wrong-password-123');
  const resp = page.waitForResponse((r) => r.url().includes('/v1/auth/login'), { timeout: 20000 });
  await page.getByRole('button', { name: /log in/i }).last().click();
  const r = await resp;
  if (r.status() !== 401) throw new Error(`login answered ${r.status()}, expected 401`);
  await page.waitForTimeout(800);
  const text = await page.locator('main').innerText();
  if (/failed to fetch/i.test(text)) throw new Error('page shows Failed to fetch');
});

await step('Create account works', async () => {
  await page.goto(BASE + '/register', { waitUntil: 'networkidle' });
  const main = page.locator('main');
  await main.locator('input').nth(0).fill('E2E check (auto removed)');
  const mail = main.locator('input[type=email]'); if (await mail.count()) await mail.fill(`e2e-${PHONE.replace(/\D/g, '')}@example.com`);
  await main.locator('input[inputmode=tel]').fill(PHONE);
  await main.locator('input[type=password]').fill(PASSWORD);
  const resp = page.waitForResponse((r) => r.url().includes('/v1/auth/register'), { timeout: 20000 });
  await main.getByRole('button').last().click();
  const r = await resp;
  if (r.status() !== 201) throw new Error(`register answered ${r.status()}: ${(await r.text()).slice(0, 200)}`);
  await page.waitForURL((u) => new URL(u).pathname === '/', { timeout: 15000 });
});

await step('Log out, then log in with the new account', async () => {
  await page.evaluate(() => { localStorage.removeItem('zb_refresh'); sessionStorage.clear(); });
  await page.goto(BASE + '/login', { waitUntil: 'networkidle' });
  const main = page.locator('main');
  await main.locator('input').nth(0).fill(PHONE);
  await main.locator('input[type=password]').fill(PASSWORD);
  const resp = page.waitForResponse((r) => r.url().includes('/v1/auth/login'), { timeout: 20000 });
  await main.getByRole('button', { name: /log in/i }).click();
  const r = await resp;
  if (r.status() !== 200) throw new Error(`login answered ${r.status()}`);
  await page.waitForURL((u) => new URL(u).pathname === '/', { timeout: 15000 });
  const me = await page.evaluate(async () => (await window.zbSession.token()) !== null);
  if (!me) throw new Error('no session after login');
});

await step('Signed-in page (My orders) loads', async () => {
  await page.goto(BASE + '/orders', { waitUntil: 'networkidle' });
  const text = await page.locator('main').innerText();
  if (/failed to fetch|log in to/i.test(text) && !/order/i.test(text)) throw new Error('orders page did not load: ' + text.slice(0, 120));
});

await step('Add a shop with its map location (Seller Center)', async () => {
  await page.goto(BASE + '/seller', { waitUntil: 'networkidle' });
  const form = page.locator('main form');
  await form.waitFor({ timeout: 20000 });
  const inputs = form.locator('input');
  await inputs.nth(0).fill('E2E Test Shop');
  await inputs.nth(1).fill('E2E check (auto removed)');
  await inputs.nth(2).fill(PHONE);
  const citySel = form.locator('select');
  await citySel.locator('option', { hasText: 'Khairpur Tamewali' }).first().waitFor({ state: 'attached', timeout: 15000 });
  await citySel.selectOption(await citySel.locator('option', { hasText: 'Khairpur Tamewali' }).first().getAttribute('value'));
  await inputs.nth(3).fill('Main Bazaar, Khairpur Tamewali (test)');
  await form.getByRole('button', { name: /use my current location/i }).click();
  await form.getByText(/29\.58123/).waitFor({ timeout: 10000 });
  await inputs.last().fill('E2E Test Shop');
  const resp = page.waitForResponse((r) => r.url().includes('/v1/seller/register'), { timeout: 20000 });
  await form.getByRole('button', { name: /next: upload documents|submit application/i }).click();
  const r = await resp;
  if (r.status() !== 201) throw new Error(`seller register answered ${r.status()}: ${(await r.text()).slice(0, 200)}`);
  await page.getByText(/Shop on map/).first().waitFor({ timeout: 15000 });
  await page.getByText(/verification documents/i).first().waitFor({ timeout: 15000 });
  for (const t of ['CNIC front', 'CNIC back']) await page.getByText(t, { exact: true }).first().waitFor({ timeout: 10000 });
});

await step('Move the shop location and see it saved', async () => {
  await ctx.setGeolocation({ latitude: 29.6, longitude: 72.25 });
  await page.getByRole('button', { name: /update location/i }).click();
  await page.getByRole('button', { name: /use my current location/i }).click();
  const resp = page.waitForResponse((r) => r.url().includes('/location') && r.request().method() === 'PUT', { timeout: 20000 });
  await page.getByRole('button', { name: /save location/i }).click();
  const r = await resp;
  if (r.status() !== 200) throw new Error(`location save answered ${r.status()}`);
  await page.getByText(/29\.60000, 72\.25000/).first().waitFor({ timeout: 15000 });
});

// ---- seller → item → cart. Approval is the admin's job; this check stands in for the admin with two database
// updates on its own test shop only (the Super Admin login needs his authenticator app). Stock is set the same way,
// so no stock-history rows are made and cleanup.mjs can remove everything afterwards.
const db = process.env.DATABASE_URL ? postgres(process.env.DATABASE_URL, { max: 1, prepare: false }) : null;
let sellerId = null; let productSlug = null;
const myShop = async () => (await db`SELECT s.id FROM sellers s JOIN users u ON u.id = s.owner_user_id
  WHERE u.full_name = 'E2E check (auto removed)' AND u.phone = ${'+92' + PHONE.replace(/^0/, '')}`)[0]?.id;

await step('Test shop approved (stand-in for the admin, test shop only)', async () => {
  if (!db) throw new Error('no database address for this check');
  sellerId = await myShop();
  if (!sellerId) throw new Error('test shop not found');
  await db`UPDATE sellers SET status = 'approved', approved_at = now() WHERE id = ${sellerId}`;
});

await step('Add an item with a photo (Seller Center → Products)', async () => {
  await page.goto(BASE + '/seller', { waitUntil: 'networkidle' });
  await page.getByRole('tab', { name: /products/i }).click(); // Seller Center tabs are icon tabs (role=tab) in the new design
  const field = (label) => page.locator(`label:text-is("${label}") + input`);
  await field('Title (English)').waitFor({ timeout: 15000 });
  await field('Title (English)').fill('E2E test item (auto removed)');
  const cat = page.locator('label:text-is("Category") + select');
  await cat.locator('option').nth(1).waitFor({ state: 'attached', timeout: 15000 });
  await cat.selectOption({ index: 1 });
  await page.locator('label:text-is("Description") + textarea').fill('Made by the automatic site check.');
  await page.locator('label:text-is("Price (Rs)") + input').fill('450');
  await page.locator('label:text-is("Stock") + input').fill('0');
  await field('SKU').fill('E2E-' + Date.now());
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 240;
    const g = c.getContext('2d'); g.fillStyle = '#1649A5'; g.fillRect(0, 0, 240, 240); g.fillStyle = '#E87918'; g.fillRect(60, 60, 120, 120);
    return c.toDataURL('image/png').split(',')[1]; });
  await page.locator('input[type=file][accept*="image"]').first().setInputFiles({ name: 'e2e.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  const created = page.waitForResponse((r) => /\/v1\/seller\/[^/]+\/products$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST', { timeout: 20000 });
  const media = page.waitForResponse((r) => /\/products\/[^/]+\/media$/.test(new URL(r.url()).pathname), { timeout: 30000 });
  media.catch(() => {}); // a failed save must fail this step only, not stop the whole check
  created.catch(() => {});
  const save = page.getByRole('button', { name: /save product/i });
  console.log(`  save button: ${await save.count()} found, disabled=${await save.first().isDisabled().catch(() => 'n/a')}, category=${await cat.inputValue().catch(() => '?')}`);
  await save.click({ timeout: 15000 }).catch(async (e) => {
    console.log('  page text:', (await page.locator('main').innerText().catch(() => '')).slice(0, 1500).replace(/\s+/g, ' '));
    throw e;
  });
  const r = await created;
  if (r.status() !== 201) throw new Error(`save product answered ${r.status()}: ${(await r.text()).slice(0, 200)}`);
  const m = await media;
  if (m.status() >= 300) throw new Error(`photo answered ${m.status()}: ${(await m.text()).slice(0, 200)}`);
  const row = page.locator('tr', { hasText: 'E2E test item' });
  await row.waitFor({ timeout: 15000 });
  const sub = page.waitForResponse((x) => x.url().includes('/submit'), { timeout: 20000 });
  sub.catch(() => {});
  await row.getByRole('button', { name: /send for check|submit/i }).click();
  const s2 = await sub;
  if (s2.status() !== 200) throw new Error(`submit for review answered ${s2.status()}`);
});

await step('Item goes live (stand-in for the admin) and its page opens with the photo', async () => {
  const [p] = await db`UPDATE products SET status = 'published', published_at = now()
                        WHERE seller_id = ${sellerId} AND status = 'pending_review' RETURNING id, slug`;
  if (!p) throw new Error('item was not waiting for review');
  await db`UPDATE inventory SET on_hand = 5 WHERE variant_id IN (SELECT id FROM product_variants WHERE product_id = ${p.id})`;
  productSlug = p.slug;
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  const pick = page.locator('select[aria-label]').first();
  // choosing the city reloads the page; wait for that before opening the item, or the reload cancels it
  if (await pick.count()) await Promise.all([page.waitForEvent('load', { timeout: 15000 }).catch(() => {}),
    pick.selectOption({ label: 'Khairpur Tamewali' }).catch(() => {})]);
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.goto(`${BASE}/p/${productSlug}`, { waitUntil: 'networkidle' })
    .catch(async () => page.goto(`${BASE}/p/${productSlug}`, { waitUntil: 'networkidle' }));
  await page.getByText('E2E test item (auto removed)').first().waitFor({ timeout: 15000 });
  const img = page.locator('main img[alt="E2E test item (auto removed)"]').first();
  await img.waitFor({ timeout: 15000 });
  const ok = await img.evaluate((el) => el.complete && el.naturalWidth > 0);
  if (!ok) throw new Error('product photo did not load');
});

await step('Add to cart, and the cart shows the item', async () => {
  const radio = page.locator('main input[type=radio]').first();
  if (await radio.count()) await radio.check();
  const btn = page.getByRole('button', { name: /add to cart/i });
  await btn.waitFor({ timeout: 10000 });
  if (await btn.isDisabled()) throw new Error('Add to cart button is disabled (no delivery option for this city?)');
  await btn.click();
  await page.getByText(/added to cart/i).first().waitFor({ timeout: 10000 });
  await page.goto(BASE + '/cart', { waitUntil: 'networkidle' });
  await page.getByText('E2E test item (auto removed)').first().waitFor({ timeout: 15000 });
  const q = page.waitForResponse((r) => r.url().includes('/v1/checkout/quote'), { timeout: 8000 }).catch(() => null);
  const quoteBtn = page.locator('main button.secondary').first();
  if (await quoteBtn.count()) {
    await quoteBtn.click().catch(() => {});
    const r = await q;
    if (r) console.log(`      checkout price check answered ${r.status()}: ${(await r.text()).slice(0, 160)}`);
  }
});
await db?.end();

await step('No server error (5xx) during the whole check', async () => {
  const bad = apiCalls.filter((c) => / 5\d\d$/.test(c)); if (bad.length) throw new Error(`${bad.length} of ${apiCalls.length} calls: ${bad.slice(0, 6).join('; ')}`);
});
console.log('\nAPI calls seen:'); for (const c of [...new Set(apiCalls)]) console.log('  ' + c);
if (failed.length) { console.log('\nFailed requests:'); for (const f of failed) console.log('  ' + f); }
await browser.close();
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length} passed, ${bad.length} failed, 0 skipped`);
process.exit(bad.length ? 1 : 0);
