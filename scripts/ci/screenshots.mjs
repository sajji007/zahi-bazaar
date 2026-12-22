// CI only: takes screenshots of the website (with demo data) so the design can be checked without a real browser
// at hand. Saves JPEGs to ./shots and, with PRINT_SHOTS=1, also prints them into the job log as base64.
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';

const WEB = process.env.WEB_URL ?? 'http://127.0.0.1:3000';
const API = process.env.API_URL ?? 'http://127.0.0.1:8787';
const DEMO_PASSWORD = process.env.DEMO_PASSWORD;
mkdirSync('shots', { recursive: true });

const cities = (await (await fetch(`${API}/v1/cities`)).json()).cities;
const kpt = cities.find((c) => c.slug === 'khairpur-tamewali');
const items = (await (await fetch(`${API}/v1/search?limit=5`, { headers: { 'x-city': kpt.slug, 'x-city-id': kpt.id } })).json()).items;
const product = items[0]?.slug;
const store = items[0]?.store_slug;

const browser = await chromium.launch();
const shots = [];
async function shot(name, path, { mobile = false, city = true, locale = 'en', before } = {}) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true }
    : { viewport: { width: 1366, height: 900 } });
  await ctx.addInitScript(([slug, id, loc, on]) => {
    if (on) { localStorage.setItem('zb_city', slug); localStorage.setItem('zb_city_id', id); }
    localStorage.setItem('zb_locale', loc);
  }, [kpt.slug, kpt.id, locale, city]);
  const page = await ctx.newPage();
  if (before) await before(page);
  await page.goto(WEB + path, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  const file = `shots/${name}.jpg`;
  await page.screenshot({ path: file, type: 'jpeg', quality: 55, fullPage: true, clip: undefined });
  shots.push(file);
  await ctx.close();
}

await shot('01-welcome', '/', { city: false });
await shot('02-home-desktop', '/');
await shot('03-home-mobile', '/', { mobile: true });
await shot('04-home-urdu-mobile', '/', { mobile: true, locale: 'ur' });
await shot('05-search', '/search?category=grocery');
if (product) await shot('06-product', `/p/${product}`);
if (product) await shot('06b-product-mobile', `/p/${product}`, { mobile: true });
if (product) await shot('06c-cart', '/cart', { before: async (page) => {
  await page.goto(WEB + `/p/${product}`, { waitUntil: 'networkidle' });
  await page.locator('button', { hasText: /add to cart/i }).first().click();
  await page.waitForTimeout(800);
} });
if (store) await shot('07-store', `/store/${store}`);
await shot('08-official-store', '/store/official');
await shot('09-login', '/login');
await shot('10-seller-public', '/seller');
if (DEMO_PASSWORD) {
  await shot('11-seller-center', '/seller', { before: async (page) => {
    await page.goto(WEB + '/login', { waitUntil: 'networkidle' });
    const form = page.locator('form:has(input[type=password])');
    await form.locator('input:not([type=password])').first().fill('03000000011');
    await form.locator('input[type=password]').fill(DEMO_PASSWORD);
    await form.locator('button.big').first().click();
    await page.waitForTimeout(1500);
  } });
}
await browser.close();

if (process.env.PRINT_SHOTS === '1') {
  for (const f of shots) {
    const b64 = readFileSync(f).toString('base64');
    console.log(`==SHOT ${f} ${b64.length}==`);
    for (let i = 0; i < b64.length; i += 8000) console.log(b64.slice(i, i + 8000));
    console.log('==END==');
  }
}
console.log(`screenshots: ${shots.length}`);
