// Captures real API answers from a database that already has the demo data (seed-demo) into one JSON file.
// The Android app's offline demo mode serves these answers, so the demo shows exactly what the real server returns.
// Usage: DATABASE_URL=... DEMO_PASSWORD=... tsx src/db/demo-fixtures.ts <output.json>
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createApp } from '../app';
import { createSql } from './client';
import { toB64Url } from '../lib/crypto';
import type { Env } from '../env';
import { demoImageSlug } from './seed-demo';

async function main() {
  const url = process.env.DATABASE_URL, password = process.env.DEMO_PASSWORD ?? '', out = process.argv[2];
  if (!url || !out || password.length < 10) throw new Error('Usage: DATABASE_URL=... DEMO_PASSWORD=... tsx src/db/demo-fixtures.ts <output.json>');
  if ((process.env.APP_ENV ?? '') === 'production') throw new Error('Not for production');
  const sql = createSql(url, { max: 2 });
  try {
    const env: Env = { APP_ENV: 'staging', JWT_SECRET: toB64Url(randomBytes(48)), DATA_ENCRYPTION_KEY: toB64Url(randomBytes(32)), OTP_PROVIDER: 'none' };
    const app = createApp({ env, sql: () => sql });
    const get = async (path: string, token?: string) => {
      const headers: Record<string, string> = { 'x-city': 'khairpur-tamewali', 'x-client-platform': 'android' };
      if (token) headers.authorization = `Bearer ${token}`;
      const r = await app.request(`/v1${path}`, { headers });
      if (r.status !== 200) throw new Error(`${path}: ${r.status} ${await r.text()}`);
      return r.json() as Promise<any>;
    };
    const [area] = await sql`SELECT a.id FROM areas a JOIN cities c ON c.id = a.city_id WHERE c.slug = 'khairpur-tamewali' AND a.name_en = 'Main Bazaar'`;
    if (!area) throw new Error('Demo data not found: run seed-demo first');

    const search = await get('/search?limit=50');
    const products: Record<string, unknown> = {};
    for (const it of search.items) products[it.slug] = await get(`/products/${it.slug}?area=${area.id}`);

    const customers: Record<string, unknown> = {};
    for (const phone of ['+923000000001', '+923000000002']) {
      const r = await app.request('/v1/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ identifier: phone, password }) });
      if (r.status !== 200) throw new Error(`login ${phone}: ${r.status}`);
      const token = ((await r.json()) as { accessToken: string }).accessToken;
      const me = await get('/auth/me', token).catch(() => null);
      const orders = await get('/orders', token);
      const details: Record<string, unknown> = {};
      for (const o of orders.orders) details[o.id] = await get(`/orders/${o.id}`, token);
      customers[phone] = { user: me?.user ?? null, addresses: (await get('/me/addresses', token)).addresses, orders: orders.orders, orderDetails: details };
    }
    // The app bundles the demo pictures (assets/demo/images/<slug>.jpg) and shows them from there: 'demo:<slug>'.
    for (const it of search.items) it.image_key = `demo:${demoImageSlug(it.title_en)}`;
    for (const p of Object.values(products) as any[]) p.media = [{ storage_key: `demo:${demoImageSlug(p.product.title_en)}`, kind: 'image', variant_id: null }];
    const data = { capturedAt: new Date().toISOString(), note: 'Demo data only. Not real shops, products or people. Pictures are illustrations marked "Demo image".',
      cities: await get('/cities'), home: await get('/home'), search, products, customers };
    writeFileSync(out, JSON.stringify(data));
    console.log(`Wrote ${out}: ${search.items.length} products, ${Object.keys(customers).length} customers`);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
