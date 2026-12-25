// Demo data for the STAGING (test) site only: test shops, test products, test customers and a few test orders,
// so the owner can click through the whole app. Everything goes through the real API (same rules as real users).
//
//   DATABASE_URL=... DEMO_PASSWORD=... pnpm --filter ./apps/api seed-demo
//
// Refuses to run when APP_ENV=production. Safe to run twice: it stops if the demo shops already exist.
// All demo names start with "Demo" and every demo product says it is a test item, so nobody mistakes them for real.
export { DEMO_PHONES };
import { createApp } from '../app';
import { createSql } from './client';
import { hashPassword, randomBytes, toB64Url, totpAt } from '../lib/crypto';
import type { Env, ObjectBucket } from '../env';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DEMO_PHONES = { setup: '+923000000099', owners: ['+923000000011', '+923000000012', '+923000000013', '+923000000014'],
  customers: ['+923000000001', '+923000000002'], offlineAdmin: '+923000000090' };

interface P { en: string; ur: string; cat: string; price: number; sale?: number; stock: number; sizes?: string[] }
const SHOPS: { name: string; nameUr: string; owner: string; business: string; desc: string; products: P[] }[] = [
  { name: 'Demo Kiryana Store', nameUr: 'ڈیمو کریانہ اسٹور', owner: 'Demo Owner Aslam', business: 'Demo Kiryana Traders',
    desc: 'Test shop for groceries (demo data).', products: [
      { en: 'Basmati Rice 5 kg', ur: 'باسمتی چاول 5 کلو', cat: 'grocery', price: 185_000, stock: 40 },
      { en: 'Cooking Oil 1 litre', ur: 'کوکنگ آئل 1 لیٹر', cat: 'grocery', price: 56_000, sale: 53_000, stock: 60 },
      { en: 'Sugar 1 kg', ur: 'چینی 1 کلو', cat: 'grocery', price: 16_000, stock: 100 },
      { en: 'Black Tea 950 g', ur: 'پتی 950 گرام', cat: 'grocery', price: 165_000, stock: 25 },
      { en: 'Daal Masoor 1 kg', ur: 'دال مسور 1 کلو', cat: 'grocery', price: 34_000, stock: 50 },
      { en: 'Mineral Water 1.5 litre', ur: 'منرل واٹر 1.5 لیٹر', cat: 'drinking-water', price: 9_000, stock: 200 },
    ] },
  { name: 'Demo Mobile Zone', nameUr: 'ڈیمو موبائل زون', owner: 'Demo Owner Bilal', business: 'Demo Mobile Traders',
    desc: 'Test shop for mobile accessories (demo data).', products: [
      { en: 'Fast Charger 25W', ur: 'فاسٹ چارجر 25 واٹ', cat: 'mobiles', price: 150_000, stock: 30 },
      { en: 'USB Type-C Cable 1 m', ur: 'یو ایس بی ٹائپ سی کیبل', cat: 'mobiles', price: 45_000, stock: 80 },
      { en: 'Wireless Earbuds', ur: 'وائرلیس ایئربڈز', cat: 'mobiles', price: 280_000, sale: 249_900, stock: 15 },
      { en: 'Power Bank 10000 mAh', ur: 'پاور بینک 10000', cat: 'mobiles', price: 320_000, stock: 12 },
      { en: 'Phone Back Cover', ur: 'موبائل کور', cat: 'mobiles', price: 35_000, stock: 70 },
    ] },
  { name: 'Demo Fashion House', nameUr: 'ڈیمو فیشن ہاؤس', owner: 'Demo Owner Kamran', business: 'Demo Cloth House',
    desc: 'Test shop for clothes (demo data).', products: [
      { en: "Men's Shalwar Kameez Wash & Wear", ur: 'مردانہ شلوار قمیض', cat: 'fashion', price: 350_000, stock: 8, sizes: ['M', 'L', 'XL'] },
      { en: 'Ladies Lawn 3 Piece', ur: 'لیڈیز لان تھری پیس', cat: 'fashion', price: 420_000, sale: 379_900, stock: 20 },
      { en: 'Kids Cotton Kurta', ur: 'بچوں کا کاٹن کرتا', cat: 'baby-kids', price: 120_000, stock: 6, sizes: ['2-3 Y', '4-5 Y', '6-7 Y'] },
    ] },
  { name: 'Demo Home Store', nameUr: 'ڈیمو ہوم اسٹور', owner: 'Demo Owner Danish', business: 'Demo Home Traders',
    desc: 'Test shop for home and kitchen items (demo data).', products: [
      { en: 'Pressure Cooker 5 litre', ur: 'پریشر ککر 5 لیٹر', cat: 'home-kitchen', price: 550_000, stock: 10 },
      { en: 'Non-stick Frying Pan', ur: 'نان اسٹک فرائی پین', cat: 'home-kitchen', price: 240_000, stock: 14 },
      { en: 'LED Bulb 12W', ur: 'ایل ای ڈی بلب 12 واٹ', cat: 'electronics', price: 38_000, stock: 90 },
      { en: 'School Notebook Pack (5)', ur: 'اسکول کاپیاں (5)', cat: 'books-stationery', price: 60_000, stock: 40 },
    ] },
];
const OFFICIAL: P[] = [
  { en: 'Zahi Bazaar Tote Bag', ur: 'زاہی بازار تھیلا', cat: 'fashion', price: 60_000, stock: 50 },
  { en: 'Zahi Bazaar Water Bottle', ur: 'زاہی بازار پانی کی بوتل', cat: 'home-kitchen', price: 90_000, stock: 30 },
];
const AREAS: [string, string][] = [['Main Bazaar', 'مین بازار'], ['Railway Road', 'ریلوے روڈ'], ['Ghalla Mandi', 'غلہ منڈی'],
  ['Model Town', 'ماڈل ٹاؤن'], ['Eidgah Road', 'عیدگاہ روڈ']];
const OFFICIAL_SELLER = 'a0000000-0000-4000-8000-000000000001';

export interface SeedDemoOptions { url?: string; password: string; appEnv?: string; hashIterations?: string; offlineAdmin?: boolean; encryptionKey?: string; log?: (s: string) => void;
  /** File storage for the demo pictures. Without it the demo products have no pictures (e.g. a test site without R2). */
  media?: { public: ObjectBucket; private: ObjectBucket };
  /** Folder with the illustrated demo pictures (db/seed/demo-images), one <slug>.jpg per product title. */
  imagesDir?: string }

/** File name of a demo picture for a product title, e.g. "Basmati Rice 5 kg" -> "basmati-rice-5-kg". */
export const demoImageSlug = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export async function seedDemo(o: SeedDemoOptions) {
  const url = o.url;
  const password = o.password ?? '';
  const log = o.log ?? console.log;
  if (!url) throw new Error('Set DATABASE_URL');
  if ((o.appEnv ?? '') === 'production') throw new Error('Demo data is for the test (staging) site only, not production');
  if (password.length < 10) throw new Error('Set DEMO_PASSWORD (at least 10 characters). It is the password of every demo account.');

  const sql = createSql(url, { max: 4 });
  try {
    const [done] = await sql`SELECT 1 FROM users WHERE phone = ANY(${DEMO_PHONES.owners}::text[]) LIMIT 1`;
    if (done) { log('Demo data already exists; nothing changed.'); return { created: false }; }

    // In-process app with throwaway secrets: tokens made here are never used outside this script.
    const env: Env = { APP_ENV: 'staging', JWT_SECRET: toB64Url(randomBytes(48)), DATA_ENCRYPTION_KEY: o.encryptionKey ?? toB64Url(randomBytes(32)), OTP_PROVIDER: 'none',
      PASSWORD_HASH_ITERATIONS: o.hashIterations, MEDIA_PUBLIC: o.media?.public, MEDIA_PRIVATE: o.media?.private };
    const app = createApp({ env, sql: () => sql });
    const call = async (method: string, path: string, o: { token?: string; body?: unknown; raw?: Uint8Array; headers?: Record<string, string> } = {}) => {
      const headers: Record<string, string> = { 'content-type': o.raw ? 'application/octet-stream' : 'application/json', ...(o.headers ?? {}) };
      if (o.token) headers.authorization = `Bearer ${o.token}`;
      const res = await app.request(path, { method, headers, body: (o.raw as BodyInit | undefined) ?? (o.body === undefined ? undefined : JSON.stringify(o.body)) });
      const text = await res.text(); let json: any = null; try { json = JSON.parse(text); } catch { /* not json */ }
      return { status: res.status, json, text };
    };
    const must = <R extends { status: number; text: string }>(r: R, ok: number, what: string): R => { if (r.status !== ok) throw new Error(`${what}: ${r.status} ${r.text}`); return r; };
    const login = async (phone: string, pw: string) => must(await call('POST', '/v1/auth/login', { body: { identifier: phone, password: pw } }), 200, `login ${phone}`).json;
    const newUser = async (phone: string, name: string, pw: string, role?: string) => {
      const [u] = await sql`INSERT INTO users (phone, full_name, password_hash, phone_verified_at, preferred_locale)
        VALUES (${phone}, ${name}, ${await hashPassword(pw)}, now(), 'ur') RETURNING id`;
      if (role) await sql`INSERT INTO user_roles (user_id, role_code) VALUES (${u.id as string}, ${role})`;
      return u.id as string;
    };

    // 1. Pilot city open for test orders, with a few areas.
    const [kpt] = await sql`SELECT id FROM cities WHERE slug = 'khairpur-tamewali'`;
    const kptId = kpt.id as string;
    await sql`UPDATE cities SET launch_state = 'soft_launch', checkout_enabled = true, seller_registration = true, local_shopping = true,
      seller_self_delivery = true, store_pickup = true WHERE id = ${kptId}`;
    for (const [en, ur] of AREAS) await sql`INSERT INTO areas (city_id, kind, name_en, name_ur) VALUES (${kptId}, 'area', ${en}, ${ur}) ON CONFLICT DO NOTHING`;
    const areas = await sql`SELECT id FROM areas WHERE city_id = ${kptId} AND is_serviceable ORDER BY name_en`;
    const cats = Object.fromEntries((await sql`SELECT slug, id FROM categories`).map((r) => [r.slug as string, r.id as string]));

    // 2. A temporary setup account approves the demo shops and products, then is switched off.
    const setupPw = toB64Url(randomBytes(24));
    const setupId = await newUser(DEMO_PHONES.setup, 'Demo data setup (system, disabled)', setupPw, 'super_admin');
    let admin = await login(DEMO_PHONES.setup, setupPw);
    let adminToken = admin.accessToken as string;
    if (admin.mfaRequired) {
      const s = must(await call('POST', '/v1/auth/mfa/setup', { token: adminToken }), 200, 'mfa setup').json;
      const v = must(await call('POST', '/v1/auth/mfa/verify', { token: adminToken, body: { code: await totpAt(s.secret, Date.now()) } }), 200, 'mfa verify').json;
      adminToken = v.accessToken;
    }

    let sku = 0;
    let pictures = 0;
    const addProducts = async (sellerId: string, token: string, list: P[]) => {
      for (const p of list) {
        const variants = (p.sizes ?? [null]).map((size) => ({ sku: `DEMO-${++sku}`, options: size ? { size } : {}, price: p.price,
          salePrice: p.sale ?? null, stock: size ? Math.max(2, Math.round(p.stock / (p.sizes!.length))) : p.stock }));
        const r = must(await call('POST', `/v1/seller/${sellerId}/products`, { token, body: { categoryId: cats[p.cat], titleEn: p.en, titleUr: p.ur,
          descriptionEn: 'Demo product for testing Zahi Bazaar. Not a real offer.', descriptionUr: 'یہ آزمائشی (ڈیمو) پروڈکٹ ہے، اصل پیشکش نہیں۔',
          variants } }), 201, `product ${p.en}`);
        // Demo picture (an illustration marked "Demo image"), uploaded through the same upload route as a seller's photo.
        const img = o.media && o.imagesDir ? join(o.imagesDir, `${demoImageSlug(p.en)}.jpg`) : '';
        if (img && existsSync(img)) {
          const up = must(await call('POST', `/v1/media/upload?purpose=product&sellerId=${sellerId}`, { token, raw: new Uint8Array(readFileSync(img)) }), 201, `picture ${p.en}`);
          must(await call('POST', `/v1/seller/${sellerId}/products/${r.json.id}/media`, { token, body: { mediaId: up.json.id, sortOrder: 0 } }), 201, `link picture ${p.en}`);
          pictures++;
        }
        const sub = must(await call('POST', `/v1/seller/${sellerId}/products/${r.json.id}/submit`, { token }), 200, `submit ${p.en}`);
        if (sub.json?.status !== 'published') must(await call('POST', `/v1/admin/products/${r.json.id}/moderate`, { token: adminToken, body: { action: 'approve' } }), 200, `approve ${p.en}`);
      }
    };

    // 3. Demo shops in Khairpur Tamewali.
    const shops: { sellerId: string; token: string }[] = [];
    for (const [i, s] of SHOPS.entries()) {
      const phone = DEMO_PHONES.owners[i];
      await newUser(phone, s.owner, password);
      const token = (await login(phone, password)).accessToken as string;
      const reg = must(await call('POST', '/v1/seller/register', { token, body: { businessName: s.business, ownerName: s.owner, contactPhone: phone,
        cityId: kptId, areaId: areas[i % areas.length].id, shopAddress: `Shop ${i + 1}, ${AREAS[i % AREAS.length][0]}, Khairpur Tamewali (demo)`,
        storeName: s.name } }), 201, `register ${s.name}`);
      const sellerId = reg.json.sellerId as string;
      for (const doc of ['cnic_front', 'cnic_back'])
        await sql`INSERT INTO seller_documents (seller_id, doc_type, storage_key, status) VALUES (${sellerId}, ${doc}, ${`private/sellers/${sellerId}/demo-${doc}.jpg`}, 'accepted')`;
      const ag = must(await call('GET', `/v1/seller/${sellerId}/agreement`, { token }), 200, `agreement ${s.name}`);
      if (ag.json.missing) must(await call('POST', `/v1/seller/${sellerId}/agreement`, { token, body: { version: ag.json.text.version, name: s.owner, agree: true, adult: true, path: 'M10 40 L30 12 L48 44 L70 20 L96 38' } }), 201, `sign ${s.name}`);
      must(await call('POST', `/v1/admin/sellers/${sellerId}/decision`, { token: adminToken, body: { action: 'approve' } }), 200, `approve ${s.name}`);
      must(await call('PATCH', `/v1/seller/${sellerId}/store`, { token, body: { nameUr: s.nameUr, description: s.desc, descriptionUr: 'آزمائشی (ڈیمو) دکان',
        pickupEnabled: true, pickupAddress: `Shop ${i + 1}, ${AREAS[i % AREAS.length][0]}, Khairpur Tamewali` } }), 200, `store ${s.name}`);
      must(await call('PUT', `/v1/seller/${sellerId}/delivery-settings`, { token, body: { selfDeliveryEnabled: true, defaultCharge: 10_000,
        freeDeliveryAbove: 300_000, minimumOrder: 0, estimatedMinutes: 120, workingHours: { start: '09:00', end: '21:00' }, weeklyHolidays: [],
        paused: false, dailyCapacity: null, preferredMethods: ['seller_delivery', 'pickup'] } }), 200, `delivery ${s.name}`);
      must(await call('PUT', `/v1/seller/${sellerId}/coverage`, { token, body: { entries: areas.map((a) => ({ areaId: a.id as string })) } }), 200, `coverage ${s.name}`);
      await addProducts(sellerId, token, s.products);
      shops.push({ sellerId, token });
    }

    // 4. Two items in the Official Store (added by the setup account on the store's behalf).
    await addProducts(OFFICIAL_SELLER, adminToken, OFFICIAL);

    // 5. Demo customers with a delivery address, and a few orders so the seller and admin screens have data.
    const customers: { token: string; addressId: string }[] = [];
    for (const [i, name] of ['Demo Customer Ahmed', 'Demo Customer Sana'].entries()) {
      const phone = DEMO_PHONES.customers[i];
      await newUser(phone, name, password, 'customer');
      const token = (await login(phone, password)).accessToken as string;
      const a = must(await call('POST', '/v1/me/addresses', { token, body: { label: 'home', recipientName: name, phone, cityId: kptId,
        areaId: areas[i].id, line1: `House ${10 + i}, Street ${i + 2} (demo address)`, isDefault: true } }), 201, `address ${name}`);
      customers.push({ token, addressId: a.json.id as string });
    }
    const variantOf = async (sellerId: string, n: number) =>
      (await sql`SELECT v.id FROM product_variants v JOIN products p ON p.id = v.product_id WHERE p.seller_id = ${sellerId} ORDER BY p.created_at, v.sku LIMIT 1 OFFSET ${n}`)[0].id as string;
    const place = async (c: { token: string; addressId: string }, items: { variantId: string; qty: number; method: string }[], key: string) =>
      must(await call('POST', '/v1/checkout/place', { token: c.token, headers: { 'idempotency-key': key }, body: { addressId: c.addressId, items, paymentMethod: 'cod' } }), 201, `order ${key}`).json;

    // Order 1: delivered (full flow including the customer's delivery code).
    const o1 = await place(customers[0], [{ variantId: await variantOf(shops[0].sellerId, 0), qty: 1, method: 'seller_delivery' },
      { variantId: await variantOf(shops[0].sellerId, 2), qty: 2, method: 'seller_delivery' }], 'demo-order-1');
    const d1 = must(await call('GET', `/v1/orders/${o1.orderId}`, { token: customers[0].token }), 200, 'order 1').json;
    const so1 = d1.sellerOrders[0];
    for (const to of ['confirmed', 'preparing', 'assigned_for_delivery', 'out_for_delivery'])
      must(await call('POST', `/v1/seller/${shops[0].sellerId}/orders/${so1.id}/status`, { token: shops[0].token, body: { to } }), 200, `order 1 ${to}`);
    must(await call('POST', `/v1/seller/${shops[0].sellerId}/orders/${so1.id}/status`, { token: shops[0].token, body: { to: 'delivered', code: so1.confirmationCode } }), 200, 'order 1 delivered');
    // Order 2: new, waiting for the shop to confirm.
    await place(customers[1], [{ variantId: await variantOf(shops[1].sellerId, 0), qty: 1, method: 'seller_delivery' }], 'demo-order-2');
    // Order 3: confirmed and being prepared.
    const o3 = await place(customers[0], [{ variantId: await variantOf(shops[3].sellerId, 1), qty: 1, method: 'seller_delivery' }], 'demo-order-3');
    const d3 = must(await call('GET', `/v1/orders/${o3.orderId}`, { token: customers[0].token }), 200, 'order 3').json;
    for (const to of ['confirmed', 'preparing'])
      must(await call('POST', `/v1/seller/${shops[3].sellerId}/orders/${d3.sellerOrders[0].id}/status`, { token: shops[3].token, body: { to } }), 200, `order 3 ${to}`);

    // 6. Switch the setup account off: no role, no sessions, cannot log in.
    await sql`DELETE FROM user_roles WHERE user_id = ${setupId}`;
    await sql`DELETE FROM sessions WHERE user_id = ${setupId}`;
    await sql`UPDATE users SET status = 'suspended', password_hash = NULL WHERE id = ${setupId}`;

    let offlineAdminMfaSecret: string | undefined;
    // 7. Offline demo on one computer only (the Windows demo app): a Super Admin login so the admin screens can be tried.
    //    Never on the shared test site: there the first Super Admin is created by the owner with his own password.
    if (o.offlineAdmin) {
      if ((o.appEnv ?? '') !== 'development') throw new Error('DEMO_OFFLINE_ADMIN is only for the offline demo (APP_ENV=development)');
      await newUser(DEMO_PHONES.offlineAdmin, 'Demo Super Admin', password, 'super_admin');
      // Two-step sign-in is set up here, and the demo app shows the current code on the login screen (this computer only).
      const t = (await login(DEMO_PHONES.offlineAdmin, password)).accessToken as string;
      const s = must(await call('POST', '/v1/auth/mfa/setup', { token: t }), 200, 'demo admin mfa setup').json;
      must(await call('POST', '/v1/auth/mfa/verify', { token: t, body: { code: await totpAt(s.secret, Date.now()) } }), 200, 'demo admin mfa verify');
      // a code counts once; forget this one, so the code on the demo's login screen works at once
      await sql`UPDATE users SET mfa_last_step = NULL WHERE phone = ${DEMO_PHONES.offlineAdmin}`;
      offlineAdminMfaSecret = s.secret as string;
      log(`Demo Super Admin (offline demo only): ${DEMO_PHONES.offlineAdmin}`);
    }

    const nProducts = SHOPS.reduce((n, s) => n + s.products.length, 0) + OFFICIAL.length;
    log(`Demo data ready: ${SHOPS.length} shops, ${nProducts} products (${pictures} with a demo picture), ${customers.length} customers, 3 orders.`);
    log(`Demo customers: ${DEMO_PHONES.customers.join(', ')}`);
    log(`Demo shop owners: ${SHOPS.map((s, i) => `${s.name} ${DEMO_PHONES.owners[i]}`).join('; ')}`);
    log('Every demo account uses the DEMO_PASSWORD you set.');
    return { created: true, offlineAdminMfaSecret, pictures };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

