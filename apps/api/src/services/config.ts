// Versioned configuration documents: branding, official store, website header/footer/menus, homepage builder,
// mobile app and invoice/email/notification branding. Every document has a protected default, at most one draft
// and one published version; older versions are archived and can be restored. Publishing bumps config_revision so
// website, Android app and portals refresh without a redeploy.
import { z, type ZodTypeAny } from 'zod';
import type { Db, Principal } from '../env';
import { AppError, fail } from '../lib/errors';
import { audit } from './core';

const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Use a colour like #1649A5');
const assetKey = z.string().max(300).regex(/^(\/brand\/|public\/|https:\/\/)[A-Za-z0-9._\/-]+$/, 'Use an uploaded image').nullable();
const href = z.string().max(500).regex(/^(\/[A-Za-z0-9._~\/?=&%-]*|https:\/\/[^\s<>"']+)$/, 'Links must start with / or https://');
const shortText = (max = 120) => z.string().trim().max(max);
const bilingual = { labelEn: shortText(60), labelUr: shortText(60).optional() };

const link = z.object({ ...bilingual, href, visible: z.boolean().default(true), id: shortText(40).optional() }).strict();

const brandingSchema = z.object({
  brandName: shortText(60).min(2), shortName: shortText(10).min(1), brandNameUr: shortText(60).min(1), wordmark: shortText(60),
  company: shortText(80), ownership: shortText(120), taglineEn: shortText(120), taglineUr: shortText(120),
  logoKey: assetKey, logoSquareKey: assetKey, faviconKey: assetKey,
  colors: z.object({ primary: hex, navy: hex, white: hex, lightGrey: hex, promo: hex }).strict(),
  typography: z.object({ latin: shortText(60), urdu: shortText(60), baseSizePx: z.number().int().min(12).max(22) }).strict(),
  productCardStyle: z.enum(['standard', 'compact', 'large']),
  social: z.partialRecord(z.enum(['facebook', 'instagram', 'tiktok', 'youtube', 'whatsapp', 'x', 'linkedin']), href.nullable()),
  contact: z.object({ phone: shortText(20).nullable(), email: z.string().email().nullable(), address: shortText(200).nullable() }).strict(),
  seo: z.object({ title: shortText(70), description: shortText(170), siteUrl: z.string().url() }).strict(),
  appNames: z.record(z.string(), shortText(60)),
}).strict();

export const storeBrandingSchema = z.object({
  name: shortText(80).min(2), nameUr: shortText(80).nullable(), logoKey: assetKey, bannerKey: assetKey,
  description: shortText(600).nullable(), descriptionUr: shortText(600).nullable(),
  colors: z.object({ primary: hex, secondary: hex, accent: hex, background: hex }).strict(),
  badge: z.object({ visible: z.boolean(), labelEn: shortText(30), labelUr: shortText(30) }).strict(),
  homepage: z.object({ visible: z.boolean(), position: z.number().int().min(0).max(1000) }).strict(),
  isActive: z.boolean(),
}).strict();

const SECTION_TEMPLATES = ['banners', 'official_store', 'categories', 'flash_sale', 'local_stores', 'product_showcase',
  'featured_stores', 'recently_viewed', 'promo_block', 'free_delivery', 'custom_html_free_text'] as const;
const homepageSection = z.object({
  id: z.string().regex(/^[a-z0-9-]{2,40}$/), template: z.enum(SECTION_TEMPLATES), visible: z.boolean(),
  titleEn: shortText(80).optional(), titleUr: shortText(80).optional(),
  layout: z.enum(['carousel', 'grid', 'row', 'strip', 'banner']).default('grid'),
  showOn: z.enum(['all', 'desktop', 'mobile']).default('all'),
  source: z.enum(['popular', 'nationwide', 'new_arrivals', 'local', 'category', 'free_delivery']).optional(),
  categoryId: z.string().uuid().optional(), storeId: z.string().uuid().optional(),
  limit: z.number().int().min(1).max(48).optional(),
  cityIds: z.array(z.string().uuid()).max(50).optional(),        // empty/missing = all cities
  textEn: shortText(500).optional(), textUr: shortText(500).optional(), imageKey: assetKey.optional(), href: href.optional(),
  button: z.object(bilingual).extend({ href }).strict().optional(),
}).strict();

const DOC_SCHEMAS: Record<string, ZodTypeAny> = {
  branding: brandingSchema,
  'website.header': z.object({ showLogo: z.boolean(), showSearch: z.boolean(), showCitySelector: z.boolean(), showCart: z.boolean(),
    sticky: z.boolean(), links: z.array(link).max(12) }).strict(),
  'website.footer': z.object({
    columns: z.array(z.object({ titleEn: shortText(60), titleUr: shortText(60).optional(), links: z.array(link).max(12) }).strict()).max(6),
    showSocial: z.boolean(), copyrightEn: shortText(160), ownershipLine: shortText(120) }).strict(),
  'website.menus': z.object({ main: z.array(link).max(15) }).catchall(z.array(link).max(15)),
  'website.announcement': z.object({ visible: z.boolean(), textEn: shortText(200), textUr: shortText(200), href: href.nullable(),
    background: hex, textColor: hex, startsAt: z.string().datetime().optional(), endsAt: z.string().datetime().optional() }).strict(),
  homepage: z.object({ sections: z.array(homepageSection).max(40) }).strict()
    .refine((d) => new Set(d.sections.map((s) => s.id)).size === d.sections.length, 'Section ids must be unique'),
  mobile_app: z.object({ bottomTabs: z.array(z.enum(['home', 'categories', 'cart', 'orders', 'account', 'wishlist', 'stores'])).min(3).max(5),
    splashBackground: hex, note: shortText(300).optional() }).strict(),
  invoice_branding: z.object({ showLogo: z.boolean(), headerEn: shortText(80), footerEn: shortText(300), showSellerDetails: z.boolean() }).strict(),
  email_branding: z.object({ fromName: shortText(60), headerColor: hex, footerEn: shortText(300) }).strict(),
  notification_branding: z.object({ senderName: shortText(40), prefixEn: shortText(30), prefixUr: shortText(30) }).strict(),
};

export const OFFICIAL_STORE_ID = 'a0000000-0000-4000-8000-000000000002';
export const storeDocKey = (storeId: string) => `store:${storeId}`;

export function schemaFor(docKey: string): ZodTypeAny {
  if (docKey.startsWith('store:')) return storeBrandingSchema;
  const s = DOC_SCHEMAS[docKey];
  if (!s) throw new AppError('not_found', 'Unknown configuration document');
  return s;
}
export const knownDocs = () => Object.keys(DOC_SCHEMAS);

const SECRET_KEY = /pass(word)?|secret|api[_-]?key|token|private[_-]?key|service[_-]?role/i;
/** Ordinary settings must never carry credentials: reject any field whose name looks like one. */
export function assertNoSecrets(v: unknown, path = ''): void {
  if (Array.isArray(v)) return v.forEach((x, i) => assertNoSecrets(x, `${path}[${i}]`));
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) {
    if (SECRET_KEY.test(k)) fail('validation_failed', `"${path}${k}" looks like a credential. Credentials are kept in server secrets, not in settings.`);
    assertNoSecrets(x, `${path}${k}.`);
  }
}

export function validateDoc(docKey: string, data: unknown): Record<string, unknown> {
  assertNoSecrets(data);
  const r = schemaFor(docKey).safeParse(data);
  if (!r.success) throw new AppError('validation_failed', 'Some values are not valid', r.error.flatten());
  return r.data as Record<string, unknown>;
}

export async function bumpRevision(db: Db): Promise<number> {
  const [r] = await db`UPDATE platform_settings SET value = to_jsonb((value #>> '{}')::bigint + 1), updated_at = now()
                        WHERE key = 'config_revision' RETURNING (value #>> '{}')::bigint AS rev`;
  return Number(r?.rev ?? 0);
}

export async function getVersion(db: Db, docKey: string, status: 'default' | 'draft' | 'published') {
  const [row] = await db`SELECT id, version_no, status, data, note, created_by, created_at, published_at, published_by
                           FROM config_versions WHERE doc_key = ${docKey} AND status = ${status}`;
  return row ?? null;
}

export async function getPublished<T = Record<string, unknown>>(db: Db, docKey: string): Promise<T | null> {
  const row = await getVersion(db, docKey, 'published');
  return (row?.data as T) ?? null;
}

async function nextVersion(db: Db, docKey: string): Promise<number> {
  const [r] = await db`SELECT coalesce(max(version_no), 0) + 1 AS n FROM config_versions WHERE doc_key = ${docKey}`;
  return Number(r.n);
}

async function ensureDoc(db: Db, docKey: string) {
  schemaFor(docKey);
  const [r] = await db`SELECT 1 FROM config_versions WHERE doc_key = ${docKey} LIMIT 1`;
  if (!r) fail('not_found', 'This configuration has no protected default yet');
}

/** Save Draft — validates and replaces the single working draft. Nothing changes for customers yet. */
export async function saveDraft(db: Db, p: Principal, docKey: string, data: unknown, note?: string) {
  await ensureDoc(db, docKey);
  const clean = validateDoc(docKey, data);
  await db`SELECT pg_advisory_xact_lock(hashtext(${'cfg:' + docKey}))`;
  const draft = await getVersion(db, docKey, 'draft');
  let row;
  if (draft) {
    [row] = await db`UPDATE config_versions SET data = ${db.json(clean as never)}, note = ${note ?? null}, created_by = ${p.userId},
                       created_at = now() WHERE id = ${draft.id as string} RETURNING id, version_no, status`;
  } else {
    [row] = await db`INSERT INTO config_versions (doc_key, version_no, status, data, note, created_by)
                     VALUES (${docKey}, ${await nextVersion(db, docKey)}, 'draft', ${db.json(clean as never)}, ${note ?? null}, ${p.userId})
                     RETURNING id, version_no, status`;
  }
  await audit(db, p, 'config.draft_saved', 'config', docKey, { before: draft?.data ?? null, after: clean });
  return row;
}

/** Preview — what the storefront would show if the draft were published (draft merged over nothing; full doc). */
export async function preview(db: Db, docKey: string) {
  const draft = await getVersion(db, docKey, 'draft');
  const published = await getVersion(db, docKey, 'published');
  return { draft: draft?.data ?? null, published: published?.data ?? null, changedFields: diffKeys(published?.data, draft?.data) };
}

export function diffKeys(a: unknown, b: unknown, path = ''): string[] {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const keys = new Set([...Object.keys(a as object), ...Object.keys(b as object)]);
    return [...keys].flatMap((k) => diffKeys((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], path ? `${path}.${k}` : k));
  }
  return [path || '(whole document)'];
}

type PublishHook = (db: Db, docKey: string, data: Record<string, unknown>) => Promise<void>;
const publishHooks: PublishHook[] = [];
export function onPublish(h: PublishHook) { publishHooks.push(h); }

/** Publish — the draft becomes live; the previous live version is archived (kept for rollback). */
export async function publish(db: Db, p: Principal, docKey: string, reason?: string) {
  await db`SELECT pg_advisory_xact_lock(hashtext(${'cfg:' + docKey}))`;
  const draft = await getVersion(db, docKey, 'draft');
  if (!draft) fail('conflict', 'There is no draft to publish. Save a draft first.');
  const data = validateDoc(docKey, draft!.data);          // re-validate: schema may have tightened since saving
  const before = await getVersion(db, docKey, 'published');
  if (before) await db`UPDATE config_versions SET status = 'archived' WHERE id = ${before.id as string}`;
  await db`UPDATE config_versions SET status = 'published', published_at = now(), published_by = ${p.userId}
            WHERE id = ${draft!.id as string}`;
  for (const h of publishHooks) await h(db, docKey, data);
  const revision = await bumpRevision(db);
  await audit(db, p, 'config.published', 'config', docKey, { before: before?.data ?? null, after: data, reason });
  return { versionNo: draft!.version_no as number, revision };
}

/** Restore Default / Roll back — copies the protected default (or an archived version) into the draft. */
export async function restoreToDraft(db: Db, p: Principal, docKey: string, versionNo: number | 'default') {
  const [src] = versionNo === 'default'
    ? await db`SELECT data FROM config_versions WHERE doc_key = ${docKey} AND status = 'default'`
    : await db`SELECT data FROM config_versions WHERE doc_key = ${docKey} AND version_no = ${versionNo}`;
  if (!src) fail('not_found', 'That version does not exist');
  const row = await saveDraft(db, p, docKey, src.data,
    versionNo === 'default' ? 'Restored from protected default' : `Restored from version ${versionNo}`);
  await audit(db, p, versionNo === 'default' ? 'config.restore_default' : 'config.rollback', 'config', docKey, { after: { versionNo } });
  return row;
}

export async function discardDraft(db: Db, p: Principal, docKey: string) {
  const draft = await getVersion(db, docKey, 'draft');
  if (!draft) return false;
  await db`UPDATE config_versions SET status = 'archived', note = coalesce(note,'') || ' (discarded)' WHERE id = ${draft.id as string}`;
  await audit(db, p, 'config.draft_discarded', 'config', docKey, { before: draft.data });
  return true;
}

export async function history(db: Db, docKey: string) {
  return db`SELECT version_no, status, note, created_by, created_at, published_at, published_by
              FROM config_versions WHERE doc_key = ${docKey} ORDER BY version_no DESC LIMIT 100`;
}

// The official store's live row mirrors its published branding, so products, orders and finance keep pointing at
// the same permanent store id while name/logo/colours/badge/status change.
onPublish(async (db, docKey, d) => {
  if (!docKey.startsWith('store:')) return;
  const storeId = docKey.slice(6);
  const b = storeBrandingSchema.parse(d);
  await db`UPDATE stores SET name = ${b.name}, name_ur = ${b.nameUr}, description = ${b.description}, description_ur = ${b.descriptionUr}, logo_key = ${b.logoKey},
             banner_key = ${b.bannerKey}, show_badge = ${b.badge.visible}, is_active = ${b.isActive},
             theme = ${db.json({ colors: b.colors, badge: b.badge, homepage: b.homepage, descriptionUr: b.descriptionUr } as never)}
            WHERE id = ${storeId}`;
});
