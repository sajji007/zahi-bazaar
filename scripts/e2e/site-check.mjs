// Real-browser check of the live test site: the same clicks a person makes (Chromium via Playwright).
// Uses one throwaway customer (phone E2E_PHONE, random password made for this run only); cleanup.mjs removes it after.
import { chromium } from 'playwright';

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
const ctx = await browser.newContext();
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

console.log('\nAPI calls seen:'); for (const c of [...new Set(apiCalls)]) console.log('  ' + c);
if (failed.length) { console.log('\nFailed requests:'); for (const f of failed) console.log('  ' + f); }
await browser.close();
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length} passed, ${bad.length} failed, 0 skipped`);
process.exit(bad.length ? 1 : 0);
