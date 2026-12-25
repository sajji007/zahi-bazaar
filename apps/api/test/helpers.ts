// Integration test harness: every test file gets its own fresh PostgreSQL database with all
// migrations and seeds applied, and talks to the real app through HTTP requests (app.request).
import postgres from 'postgres';
import { createApp } from '../src/app';
import { createSql } from '../src/db/client';
import { migrate } from '../src/db/migrate';
import type { Env, Sql } from '../src/env';
import { memoryBucket } from '../src/lib/fs-bucket';
export { totpAt } from '../src/lib/crypto';
import { hashPassword, totpAt, toB64Url, randomBytes } from '../src/lib/crypto';

const BASE = process.env.TEST_PG_URL ?? 'postgres://zahi@127.0.0.1:54329';

export interface Harness {
  sql: Sql; env: Env; app: ReturnType<typeof createApp>; close(): Promise<void>;
  call(method: string, path: string, opts?: { token?: string; body?: unknown; headers?: Record<string, string> }): Promise<{ status: number; json: any; text: string }>;
  user(o: { name?: string; roles?: { role: string; cityId?: string | null; sellerId?: string | null }[]; password?: string }): Promise<TestUser>;
  ids: { kpt: string; bwp: string; grocery: string; electronics: string; area: string };
}
export interface TestUser { id: string; token: string; phone: string; password: string; mfaSecret?: string }

let counter = 0;
export async function setup(name: string): Promise<Harness> {
  const dbName = `zb_t_${name}_${process.pid}`;
  const admin = postgres(`${BASE}/postgres`, { max: 1, onnotice: () => {} });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${dbName}`);
  await admin.end();
  const sql = createSql(`${BASE}/${dbName}`, { max: 8 });
  await migrate(sql, { seed: true });
  const env: Env = { APP_ENV: 'test', JWT_SECRET: 'test-secret-'.padEnd(48, 'x'), DATA_ENCRYPTION_KEY: toB64Url(randomBytes(32)),
    CORS_ORIGINS: 'http://localhost:3000', OTP_PROVIDER: 'dev_console', EMAIL_PROVIDER: 'test', MEDIA_PUBLIC: memoryBucket(), MEDIA_PRIVATE: memoryBucket() };
  const app = createApp({ env, sql: () => sql });

  const call: Harness['call'] = async (method, path, opts = {}) => {
    const headers: Record<string, string> = { 'content-type': 'application/json', ...(opts.headers ?? {}) };
    if (opts.token) headers.authorization = `Bearer ${opts.token}`;
    const res = await app.request(path, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
    const text = await res.text();
    let json: any = null; try { json = JSON.parse(text); } catch { /* csv etc. */ }
    return { status: res.status, json, text };
  };

  const [kpt] = await sql`SELECT id FROM cities WHERE slug = 'khairpur-tamewali'`;
  const [bwp] = await sql`SELECT id FROM cities WHERE slug = 'bahawalpur'`;
  const [grocery] = await sql`SELECT id FROM categories WHERE slug = 'grocery'`;
  const [electronics] = await sql`SELECT id FROM categories WHERE slug <> 'grocery' AND returns_allowed AND NOT is_prohibited ORDER BY sort_order LIMIT 1`;
  let [area] = await sql`SELECT id FROM areas WHERE city_id = ${kpt.id as string} LIMIT 1`;
  if (!area) [area] = await sql`INSERT INTO areas (city_id, kind, name_en) VALUES (${kpt.id as string}, 'area', 'Test Bazaar') RETURNING id`;

  const user: Harness['user'] = async (o) => {
    counter++;
    const phone = `+92300${String(process.pid % 1000).padStart(3, '0')}${String(counter).padStart(4, '0')}`;
    const password = o.password ?? 'Strong#Pass123';
    const [u] = await sql`INSERT INTO users (phone, full_name, password_hash) VALUES (${phone}, ${o.name ?? `User ${counter}`}, ${await hashPassword(password)}) RETURNING id`;
    for (const r of o.roles ?? [{ role: 'customer' }])
      await sql`INSERT INTO user_roles (user_id, role_code, city_id, seller_id) VALUES (${u.id as string}, ${r.role}, ${r.cityId ?? null}, ${r.sellerId ?? null})`;
    const login = await call('POST', '/v1/auth/login', { body: { identifier: phone, password } });
    if (login.status !== 200) throw new Error(`login failed ${login.status} ${login.text}`);
    let token = login.json.accessToken as string; let mfaSecret: string | undefined;
    if (login.json.mfaRequired) {
      const s = await call('POST', '/v1/auth/mfa/setup', { token }); mfaSecret = s.json.secret;
      const code = await totpAt(s.json.secret, Date.now());
      const v = await call('POST', '/v1/auth/mfa/verify', { token, body: { code } });
      if (v.status !== 200) throw new Error(`mfa failed ${v.text}`);
      token = v.json.accessToken;
    }
    return { id: u.id as string, token, phone, password, mfaSecret };
  };

  return { sql, env, app, call, user, ids: { kpt: kpt.id as string, bwp: bwp.id as string, grocery: grocery.id as string, electronics: electronics.id as string, area: area.id as string },
    async close() {
      await sql.end({ timeout: 5 });
      const a = postgres(`${BASE}/postgres`, { max: 1, onnotice: () => {} });
      await a.unsafe(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`); await a.end();
    } };
}

/** The owner signs the shop's agreement. */
export async function signFor(h: Harness, owner: TestUser, sellerId: string) {
  const a = await h.call('GET', `/v1/seller/${sellerId}/agreement`, { token: owner.token });
  const s = await h.call('POST', `/v1/seller/${sellerId}/agreement`, { token: owner.token, body: { version: a.json.text.version, name: 'Shop Owner', agree: true, adult: true, path: 'M10 10 L20 20 L30 12 L44 25' } });
  if (s.status !== 201) throw new Error(`sign ${s.status} ${s.text}`);
}

/** Approved seller in KPT with one published product (stock 10, price Rs 500). */
export async function sellerWithProduct(h: Harness, admin: TestUser, opts: { price?: number; stock?: number; category?: string } = {}) {
  const owner = await h.user({ name: 'Shop Owner' });
  const reg = await h.call('POST', '/v1/seller/register', { token: owner.token, body: { businessName: 'Test Traders', ownerName: 'Shop Owner',
    contactPhone: owner.phone, cityId: h.ids.kpt, shopAddress: 'Main Bazaar, Khairpur Tamewali', storeName: `Test Store ${Math.random().toString(36).slice(2, 7)}` } });
  if (reg.status !== 201) throw new Error(`seller register ${reg.status} ${reg.text}`);
  const sellerId = reg.json.sellerId as string;
  for (const doc of ['cnic_front', 'cnic_back'])
    await h.sql`INSERT INTO seller_documents (seller_id, doc_type, storage_key, status) VALUES (${sellerId}, ${doc}, ${`private/${sellerId}/${doc}.jpg`}, 'accepted')`;
  await signFor(h, owner, sellerId);
  const ap = await h.call('POST', `/v1/admin/sellers/${sellerId}/decision`, { token: admin.token, body: { action: 'approve' } });
  if (ap.status !== 200) throw new Error(`approve ${ap.status} ${ap.text}`);
  // re-login so the new seller_owner role is in the token's grants (grants are loaded per request anyway)
  const prod = await h.call('POST', `/v1/seller/${sellerId}/products`, { token: owner.token, body: { categoryId: opts.category ?? h.ids.electronics,
    titleEn: 'Test Phone Charger', variants: [{ sku: `SKU-${Math.random().toString(36).slice(2, 8)}`, price: opts.price ?? 50_000, stock: opts.stock ?? 10 }] } });
  if (prod.status !== 201) throw new Error(`product ${prod.status} ${prod.text}`);
  await h.call('POST', `/v1/seller/${sellerId}/products/${prod.json.id}/submit`, { token: owner.token });
  const mod = await h.call('POST', `/v1/admin/products/${prod.json.id}/moderate`, { token: admin.token, body: { action: 'approve' } });
  if (mod.status !== 200) throw new Error(`moderate ${mod.status} ${mod.text}`);
  const [v] = await h.sql`SELECT id FROM product_variants WHERE product_id = ${prod.json.id as string}`;
  return { owner, sellerId, productId: prod.json.id as string, productSlug: prod.json.slug as string, variantId: v.id as string };
}

/** Opens KPT for checkout (pilot cities start closed). */
export async function openCity(h: Harness) {
  await h.sql`UPDATE cities SET checkout_enabled = true, launch_state = 'soft_launch' WHERE id = ${h.ids.kpt}`;
}

export async function customerWithAddress(h: Harness) {
  const cust = await h.user({ name: 'Customer' });
  const a = await h.call('POST', '/v1/me/addresses', { token: cust.token, body: { label: 'home', recipientName: 'Customer', phone: cust.phone,
    cityId: h.ids.kpt, areaId: h.ids.area, line1: 'House 12, Street 3', isDefault: true } });
  if (a.status !== 201) throw new Error(`address ${a.status} ${a.text}`);
  return { cust, addressId: a.json.id as string };
}
