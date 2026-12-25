// Secure uploads. Files are type-checked by their magic bytes (not by name or declared type), size-limited,
// stored under a server-chosen key, and recorded in media_assets. Public images go to the public bucket;
// seller documents and payment receipts go to the private bucket and are only readable by the seller or
// authorized staff. SVG/HTML are never accepted (script injection risk).
import { getSetting } from '../services/settings';
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppVars, Db, ObjectBucket } from '../env';
import { fail } from '../lib/errors';
import { dbBucket } from '../lib/db-bucket';
import { sha256Hex } from '../lib/crypto';
import { audit, can, requirePerm, requireSeller, requireUser } from '../services/core';
import { body, param, type C } from './util';

export const mediaRoutes = new Hono<{ Variables: AppVars }>();
export const mediaPublicRoutes = new Hono<{ Variables: AppVars }>();

const PURPOSES = {
  product: { bucket: 'public', seller: true, roles: ['seller_owner', 'seller_manager', 'seller_catalog'], pdf: false, max: 5 << 20 },
  store_logo: { bucket: 'public', seller: true, roles: ['seller_owner', 'seller_manager'], pdf: false, max: 2 << 20 },
  store_banner: { bucket: 'public', seller: true, roles: ['seller_owner', 'seller_manager'], pdf: false, max: 5 << 20 },
  store_photo: { bucket: 'public', seller: true, roles: ['seller_owner', 'seller_manager'], pdf: false, max: 5 << 20 },
  seller_document: { bucket: 'private', seller: true, roles: ['seller_owner'], pdf: true, max: 8 << 20 },
  receipt: { bucket: 'private', seller: true, roles: ['seller_owner', 'seller_manager'], pdf: true, max: 8 << 20 },
  banner: { bucket: 'public', seller: false, perm: 'banners.manage', pdf: false, max: 5 << 20 },
  branding: { bucket: 'public', seller: false, perm: 'branding.manage', pdf: false, max: 5 << 20 },
  official_store: { bucket: 'public', seller: false, perm: 'official_store.manage', pdf: false, max: 5 << 20 },
  rider_document: { bucket: 'private', seller: false, perm: null, pdf: false, max: 8 << 20 }, // the applicant's own identity card
  review: { bucket: 'public', seller: false, perm: null, pdf: false, max: 5 << 20 }, // any signed-in customer, for review photos
} as const;
type Purpose = keyof typeof PURPOSES;

/** Detects the real file type from its first bytes. Returns null for anything not allowed. */
export function sniff(b: Uint8Array, allowPdf: boolean): { mime: string; ext: string } | null {
  const at = (i: number, ...xs: number[]) => xs.every((x, k) => b[i + k] === x);
  if (b.length < 12) return null;
  if (at(0, 0xff, 0xd8, 0xff)) return { mime: 'image/jpeg', ext: 'jpg' };
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { mime: 'image/png', ext: 'png' };
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return { mime: 'image/webp', ext: 'webp' };
  if (allowPdf && at(0, 0x25, 0x50, 0x44, 0x46, 0x2d)) return { mime: 'application/pdf', ext: 'pdf' };
  return null;
}

/** Largest single file kept in the database fallback (photos are resized by the website before upload). */
const DB_FILE_MAX = 2 << 20;

/** The R2 bucket, or (cloud without R2) the database fallback, or null when neither is set up. */
export function storageFor(c: C, which: 'public' | 'private'): ObjectBucket | null {
  const env = c.get('env');
  const b = which === 'public' ? env.MEDIA_PUBLIC : env.MEDIA_PRIVATE;
  if (b) return b;
  if (env.MEDIA_FALLBACK === 'database') return dbBucket(c.get('db'), which, Math.max(1, Number(env.MEDIA_DB_MAX_MB ?? '300')) * 1048576);
  return null;
}

function bucketFor(c: C, which: 'public' | 'private'): ObjectBucket {
  const b = storageFor(c, which);
  if (!b) fail('storage_unavailable', 'File storage is not configured yet. The owner must connect the storage bucket first.');
  return b!;
}
const usesDbFallback = (c: C, which: 'public' | 'private') =>
  !(which === 'public' ? c.get('env').MEDIA_PUBLIC : c.get('env').MEDIA_PRIVATE) && c.get('env').MEDIA_FALLBACK === 'database';

mediaRoutes.post('/media/upload', async (c) => {
  const purpose = c.req.query('purpose') as Purpose;
  const spec = PURPOSES[purpose];
  if (!spec) fail('bad_request', `purpose must be one of: ${Object.keys(PURPOSES).join(', ')}`);
  const db = c.get('db');
  let sellerId: string | null = null;
  const principal = requireUser(c.get('principal'));
  if (spec.seller) {
    sellerId = c.req.query('sellerId') ?? '';
    if (!/^[0-9a-f-]{36}$/.test(sellerId)) fail('bad_request', 'sellerId is required');
    const [s] = await db`SELECT city_id FROM sellers WHERE id = ${sellerId}`;
    if (!s) fail('not_found', 'Store not found');
    requireSeller(principal, sellerId, [...(spec as { roles: readonly string[] }).roles] as never, 'sellers.manage_catalog', s.city_id as string);
  } else if ((spec as { perm: string | null }).perm) {
    requirePerm(principal, (spec as { perm: string }).perm);
  }
  const declared = Number(c.req.header('content-length') ?? '0');
  if (declared > spec.max) fail('payload_too_large', `File is too large (max ${Math.round(spec.max / 1048576)} MB)`);
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (bytes.byteLength === 0) fail('bad_request', 'Empty file');
  if (bytes.byteLength > spec.max) fail('payload_too_large', `File is too large (max ${Math.round(spec.max / 1048576)} MB)`);
  if (usesDbFallback(c, spec.bucket) && bytes.byteLength > DB_FILE_MAX)
    fail('payload_too_large', 'Photo is too large for the free storage (max 2 MB). Please use a smaller photo.');
  const type = sniff(bytes, spec.pdf);
  if (!type) fail('validation_failed', spec.pdf ? 'Only JPG, PNG, WEBP or PDF files are allowed' : 'Only JPG, PNG or WEBP images are allowed');
  const sha = await sha256Hex(bytes);
  // de-duplicate identical files from the same owner
  const [dup] = await db`SELECT id, storage_key, bucket FROM media_assets
                          WHERE sha256 = ${sha} AND owner_seller_id IS NOT DISTINCT FROM ${sellerId} AND bucket = ${spec.bucket} AND status = 'ready'
                            AND storage_key LIKE ${keyPrefix(purpose, sellerId, principal.userId) + '%'} LIMIT 1`;
  if (dup) return c.json({ id: dup.id, key: dup.storage_key, bucket: dup.bucket, deduplicated: true });
  const key = `${keyPrefix(purpose, sellerId, principal.userId)}${crypto.randomUUID()}.${type!.ext}`;
  await bucketFor(c, spec.bucket).put(key, bytes, { httpMetadata: { contentType: type!.mime } });
  const [m] = await db`INSERT INTO media_assets (owner_seller_id, bucket, storage_key, mime_type, byte_size, sha256, status)
                       VALUES (${sellerId}, ${spec.bucket}, ${key}, ${type!.mime}, ${bytes.byteLength}, ${sha}, 'ready') RETURNING id`;
  await audit(db, principal, 'media.uploaded', 'media_asset', m.id as string, { sellerId, after: { key, purpose, bytes: bytes.byteLength } });
  return c.json({ id: m.id, key, bucket: spec.bucket }, 201);
});

function keyPrefix(purpose: Purpose, sellerId: string | null, userId?: string): string {
  switch (purpose) {
    case 'review': return `public/reviews/${userId}/`;
    case 'seller_document': return `private/sellers/${sellerId}/docs/`;
    case 'rider_document': return `private/riders/${userId}/docs/`;
    case 'receipt': return `private/sellers/${sellerId}/receipts/`;
    case 'product': case 'store_logo': case 'store_banner': case 'store_photo': return `public/sellers/${sellerId}/${purpose}/`;
    default: return `public/platform/${purpose}/`;
  }
}

/** Link an uploaded image to a product (seller catalog roles). */
mediaRoutes.post('/seller/:sellerId/products/:productId/media', async (c) => {
  const sellerId = param(c, 'sellerId'), productId = param(c, 'productId');
  const db = c.get('db');
  const [s] = await db`SELECT city_id FROM sellers WHERE id = ${sellerId}`;
  if (!s) fail('not_found', 'Store not found');
  requireSeller(c.get('principal'), sellerId, ['seller_owner', 'seller_manager', 'seller_catalog'], 'sellers.manage_catalog', s.city_id as string);
  const b = await body(c, z.object({ mediaId: z.string().uuid(), variantId: z.string().uuid().optional(), sortOrder: z.number().int().min(0).max(100).default(0) }));
  const [m] = await db`SELECT id FROM media_assets WHERE id = ${b.mediaId} AND owner_seller_id = ${sellerId} AND bucket = 'public' AND status = 'ready'`;
  const [p] = await db`SELECT id, category_id FROM products WHERE id = ${productId} AND seller_id = ${sellerId} AND deleted_at IS NULL`;
  if (!m || !p) fail('not_found', 'Image or product not found');
  const [n] = await db`SELECT count(*)::int AS n FROM product_media WHERE product_id = ${productId}`;
  const max = Number(await getSetting(db, 'product.max_images', { categoryId: p.category_id as string }, 8));
  if ((n.n as number) >= max) fail('validation_failed', `A product can have at most ${max} photos`);
  const [row] = await db`INSERT INTO product_media (product_id, variant_id, media_id, sort_order)
                         VALUES (${productId}, ${b.variantId ?? null}, ${b.mediaId}, ${b.sortOrder}) RETURNING id`;
  return c.json({ id: row.id }, 201);
});

/** Private files (seller documents, receipts): the owning seller or staff who may review sellers/finance. */
mediaRoutes.get('/media/private', async (c) => {
  const key = c.req.query('key') ?? '';
  const p = requireUser(c.get('principal'));
  const db: Db = c.get('db');
  const rider = /^private\/riders\/([0-9a-f-]{36})\/docs\/[0-9a-f-]{36}\.(jpg|png|webp)$/.exec(key);
  if (rider) {
    const [a] = await db`SELECT city_id FROM rider_applications WHERE user_id = ${rider[1]} AND (id_front = ${key} OR id_back = ${key}) ORDER BY created_at DESC LIMIT 1`;
    if (rider[1] !== p.userId && !(a && can(p, 'riders.manage', a.city_id as string))) fail('not_found', 'File not found');
    return sendPrivate(c, key);
  }
  const m = /^private\/sellers\/([0-9a-f-]{36})\/(docs|receipts)\/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/.exec(key);
  if (!m) fail('not_found', 'File not found');
  const [s] = await db`SELECT city_id FROM sellers WHERE id = ${m![1]}`;
  if (!s) fail('not_found', 'File not found');
  const staffPerm = m![2] === 'docs' ? 'sellers.verify' : 'finance.view';
  if (!p.grants.some((g) => g.sellerId === m![1] && g.role === 'seller_owner') && !can(p, staffPerm, s.city_id as string)) {
    fail('forbidden', 'You do not have permission for this action');
  }
  return sendPrivate(c, key);
});
async function sendPrivate(c: C, key: string) {
  const obj = await bucketFor(c, 'private').get(key);
  if (!obj) fail('not_found', 'File not found');
  return new Response(await obj!.arrayBuffer(), { headers: {
    'content-type': obj!.httpMetadata?.contentType ?? 'application/octet-stream', 'cache-control': 'private, no-store',
    'content-disposition': 'inline', 'x-content-type-options': 'nosniff' } });
}

/** Public images. In production the R2 public domain (PUBLIC_MEDIA_BASE_URL) serves them directly. */
mediaPublicRoutes.get('/media/*', async (c) => {
  const key = decodeURIComponent(c.req.path.slice('/media/'.length));
  if (!/^public\/[a-z0-9_/-]+\.(jpg|png|webp)$/.test(key) || key.includes('..')) return c.json({ error: { code: 'not_found', message: 'Not found' } }, 404);
  const base = c.get('env').PUBLIC_MEDIA_BASE_URL;
  if (base) return c.redirect(`${base.replace(/\/$/, '')}/${key}`, 302);
  // On Cloudflare, photos are kept in the edge cache after the first view, so the database (or R2) is read once.
  const edge = (globalThis as { caches?: { default?: Cache } }).caches?.default;
  const hit = edge ? await edge.match(c.req.url).catch(() => undefined) : undefined;
  if (hit) return hit;
  const b = storageFor(c, 'public');
  const obj = b ? await b.get(key) : null;
  if (!obj) return c.json({ error: { code: 'not_found', message: 'Not found' } }, 404);
  const res = new Response(await obj.arrayBuffer(), { headers: { 'content-type': obj.httpMetadata?.contentType ?? 'application/octet-stream',
    'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } });
  if (edge) { const put = edge.put(c.req.url, res.clone()).catch(() => {}); try { c.executionCtx.waitUntil(put); } catch { /* not in Workers */ } }
  return res;
});
