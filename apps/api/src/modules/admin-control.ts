// Super Admin control system: Settings Center, Feature Manager, versioned configuration (branding, official store,
// website builder, homepage), custom pages, banners, Trash Bin, custom roles, audit search with rollback, fee rules,
// global search, CSV export. Every route is permission-checked on the server; sensitive changes need a recent password
// confirmation; everything is audited.
import { csv } from '../lib/csv';
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppVars, Db, Principal } from '../env';
import { AppError, fail } from '../lib/errors';
import { audit, can, requirePerm, requireReauth, requireUser } from '../services/core';
import * as cfg from '../services/config';
import * as settings from '../services/settings';
import * as outside from '../services/outside';
import { hashPassword } from '../lib/crypto';
import { rateLimit } from '../middleware';
import { checkPasswordStrength, normalizePhone, revokeAllSessions } from '../services/auth';
import { listFeatures, setFeature, type FlagScope } from '../services/features';
import * as trash from '../services/trash';
import { body, inTx, patchOf, page, param, slug, uuid, type C } from './util';

export const adminControlRoutes = new Hono<{ Variables: AppVars }>();
const reason = z.string().trim().min(3, 'Please give a short reason').max(500);
const optReason = z.string().trim().max(500).optional();

adminControlRoutes.use('*', async (c, next) => {
  const p = requireUser(c.get('principal'));
  if (!p.grants.some((g) => !g.sellerId && !['customer', 'rider'].includes(g.role))) throw new AppError('forbidden', 'Staff only');
  await next();
});
const P = (c: C) => c.get('principal') as Principal;

// ---------------------------------------------------------------- global search + quick overview
adminControlRoutes.get('/search', async (c) => {
  const p = P(c);
  const q = (c.req.query('q') ?? '').trim().slice(0, 80);
  if (q.length < 2) return c.json({ results: [] });
  const like = `%${q.toLowerCase()}%`;
  const db = c.get('db');
  const out: { type: string; id: string; title: string; subtitle?: string }[] = [];
  if (can(p, 'settings.view')) {
    for (const s of await db`SELECT key, label_en, section FROM setting_definitions
                              WHERE lower(key || ' ' || label_en || ' ' || help_en || ' ' || coalesce(label_ur,'')) LIKE ${like} LIMIT 10`)
      out.push({ type: 'setting', id: s.key as string, title: s.label_en as string, subtitle: `Settings › ${s.section}` });
  }
  if (can(p, 'features.manage') || can(p, 'flags.manage')) {
    for (const f of await db`SELECT key, name_en FROM feature_flags WHERE lower(key || ' ' || coalesce(name_en,'') || ' ' || description) LIKE ${like} LIMIT 10`)
      out.push({ type: 'feature', id: f.key as string, title: (f.name_en ?? f.key) as string, subtitle: 'Feature Manager' });
  }
  if (can(p, 'sellers.view')) {
    for (const s of await db`SELECT s.id, st.name, s.business_name FROM sellers s LEFT JOIN stores st ON st.seller_id = s.id
                              WHERE lower(s.business_name || ' ' || coalesce(st.name,'')) LIKE ${like} LIMIT 10`)
      out.push({ type: 'seller', id: s.id as string, title: (s.name ?? s.business_name) as string });
  }
  if (can(p, 'products.moderate')) {
    for (const r of await db`SELECT id, title_en, status FROM products WHERE lower(title_en) LIKE ${like} AND deleted_at IS NULL LIMIT 10`)
      out.push({ type: 'product', id: r.id as string, title: r.title_en as string, subtitle: r.status as string });
  }
  if (can(p, 'orders.view_all')) {
    for (const r of await db`SELECT id, order_number, status FROM orders WHERE lower(order_number) LIKE ${like} LIMIT 10`)
      out.push({ type: 'order', id: r.id as string, title: r.order_number as string, subtitle: r.status as string });
  }
  if (can(p, 'pages.manage')) {
    for (const r of await db`SELECT id, title_en, slug FROM cms_pages WHERE lower(title_en || ' ' || slug) LIKE ${like} AND deleted_at IS NULL LIMIT 10`)
      out.push({ type: 'page', id: r.id as string, title: r.title_en as string, subtitle: `/pages/${r.slug}` });
  }
  return c.json({ results: out });
});

adminControlRoutes.get('/recent', async (c) => {
  const rows = await c.get('db')`SELECT DISTINCT ON (entity_type, entity_id) entity_type, entity_id, action, created_at
                                   FROM audit_logs WHERE actor_id = ${P(c).userId} ORDER BY entity_type, entity_id, created_at DESC`;
  return c.json({ recent: rows.sort((a, b) => +new Date(b.created_at as string) - +new Date(a.created_at as string)).slice(0, 20) });
});

// ---------------------------------------------------------------- Settings Center
adminControlRoutes.get('/settings', async (c) => {
  requirePerm(c.get('principal'), 'settings.view');
  const rows = await settings.listSettings(c.get('db'), { section: c.req.query('section') || undefined, q: c.req.query('q') || undefined });
  return c.json({ sections: settings.SECTIONS, settings: rows });
});

adminControlRoutes.get('/settings/export', async (c) => {
  requirePerm(c.get('principal'), 'settings.view');
  const rows = await settings.listSettings(c.get('db'), {});
  return c.json({ exportedAt: new Date().toISOString(), values: Object.fromEntries(rows.map((r) => [r.key as string, r.value])) });
});

adminControlRoutes.post('/settings/import', async (c) => {
  const p = requirePerm(c.get('principal'), 'settings.manage');
  requireReauth(p);
  const b = await body(c, z.object({ values: z.record(z.string(), z.unknown()), reason }));
  const changed = await inTx(c, async (tx) => {
    const out: string[] = [];
    for (const [k, v] of Object.entries(b.values)) {
      const def = await settings.definition(tx, k);
      const [cur] = await tx`SELECT value FROM platform_settings WHERE key = ${k}`;
      if (JSON.stringify(cur?.value ?? def.default_value) === JSON.stringify(v)) continue;
      await settings.setGlobal(tx, p, k, v, `Import: ${b.reason}`); out.push(k);
    }
    return out;     // all-or-nothing: one invalid value rolls back the whole import
  });
  return c.json({ changed });
});

adminControlRoutes.get('/settings/:key/history', async (c) => {
  requirePerm(c.get('principal'), 'settings.view');
  const rows = await c.get('db')`SELECT * FROM setting_history WHERE key = ${c.req.param('key')} ORDER BY changed_at DESC LIMIT 100`;
  return c.json({ history: rows });
});

adminControlRoutes.put('/settings/:key', async (c) => {
  const p = requirePerm(c.get('principal'), 'settings.manage');
  const b = await body(c, z.object({ value: z.unknown(), reason: optReason }));
  return c.json(await inTx(c, async (tx) => {
    const def = await settings.definition(tx, c.req.param('key'));
    if (def.requires_reauth) requireReauth(p);
    return settings.setGlobal(tx, p, def.key, b.value, b.reason);
  }));
});

adminControlRoutes.put('/settings/:key/override', async (c) => {
  const p = requireUser(c.get('principal'));
  const b = await body(c, z.object({ scopeType: z.enum(['city', 'seller', 'category', 'product']), scopeId: uuid,
    value: z.unknown().optional(), remove: z.boolean().default(false), reason: optReason }));
  // city managers may set city-scoped values for their own city only
  requirePerm(p, 'settings.manage', b.scopeType === 'city' ? b.scopeId : null);
  return c.json(await inTx(c, async (tx) => {
    const def = await settings.definition(tx, c.req.param('key'));
    if (def.requires_reauth) requireReauth(p);
    await settings.setOverride(tx, p, def.key, b.scopeType, b.scopeId, b.remove ? undefined : b.value, b.reason);
    return { ok: true };
  }));
});

adminControlRoutes.post('/settings/:key/reset', async (c) => {
  const p = requirePerm(c.get('principal'), 'settings.manage');
  const b = await body(c, z.object({ reason: optReason }));
  return c.json(await inTx(c, async (tx) => {
    const def = await settings.definition(tx, c.req.param('key'));
    if (def.requires_reauth) requireReauth(p);
    return settings.resetToDefault(tx, p, def.key, b.reason);
  }));
});

// ---------------------------------------------------------------- Feature Manager
adminControlRoutes.get('/features', async (c) => {
  const p = requireUser(c.get('principal'));
  if (!can(p, 'features.manage') && !can(p, 'flags.manage')) fail('forbidden', 'You do not have permission for this action');
  return c.json({ features: await listFeatures(c.get('db')) });
});

const SENSITIVE_FLAGS = new Set(['maintenance_mode', 'cod', 'online_payments', 'bank_transfer', 'second_approval', 'commission_accounts', 'seller_registration', 'customer_registration']);
adminControlRoutes.put('/features/:key', async (c) => {
  const b = await body(c, z.object({ enabled: z.boolean().nullable(), scope: z.enum(['global', 'city', 'seller', 'category', 'platform', 'role']).default('global'),
    scopeValue: z.string().max(80).optional(), force: z.boolean().default(false), reason: optReason }));
  const key = c.req.param('key');
  // a city manager may switch features for their own city; everything else needs the global permission
  const p = requirePerm(c.get('principal'), b.scope === 'city' && !can(c.get('principal'), 'features.manage') ? 'flags.manage' : 'features.manage',
    b.scope === 'city' ? b.scopeValue : null);
  if (SENSITIVE_FLAGS.has(key) && b.scope === 'global') requireReauth(p);
  return c.json(await inTx(c, (tx) => setFeature(tx, p, key, { ...b, scope: b.scope as FlagScope })));
});

// ---------------------------------------------------------------- versioned configuration documents
function docPerm(docKey: string): string {
  if (docKey.startsWith('store:')) return 'official_store.manage';
  if (docKey === 'branding' || docKey.endsWith('_branding')) return 'branding.manage';
  return 'website.manage';
}
function docKeyParam(c: C): string {
  const k = c.req.param('doc');
  if (!k || !/^[a-z0-9_.:-]{2,80}$/.test(k)) throw new AppError('not_found', 'Unknown configuration document');
  cfg.schemaFor(k);
  return k;
}

adminControlRoutes.get('/config', async (c) => {
  requireUser(c.get('principal'));
  const rows = await c.get('db')`SELECT doc_key, max(version_no) AS latest, bool_or(status = 'draft') AS has_draft,
                                        max(published_at) AS published_at FROM config_versions GROUP BY doc_key ORDER BY doc_key`;
  return c.json({ docs: rows.filter((r) => can(c.get('principal'), docPerm(r.doc_key as string))) });
});

adminControlRoutes.get('/config/:doc', async (c) => {
  const k = docKeyParam(c); requirePerm(c.get('principal'), docPerm(k));
  const db = c.get('db');
  return c.json({ docKey: k, default: (await cfg.getVersion(db, k, 'default'))?.data ?? null,
    draft: await cfg.getVersion(db, k, 'draft'), published: await cfg.getVersion(db, k, 'published') });
});

adminControlRoutes.put('/config/:doc/draft', async (c) => {
  const k = docKeyParam(c); const p = requirePerm(c.get('principal'), docPerm(k));
  const b = await body(c, z.object({ data: z.unknown(), note: z.string().max(300).optional() }));
  return c.json(await inTx(c, (tx) => cfg.saveDraft(tx, p, k, b.data, b.note)));
});

adminControlRoutes.get('/config/:doc/preview', async (c) => {
  const k = docKeyParam(c); requirePerm(c.get('principal'), docPerm(k));
  return c.json(await cfg.preview(c.get('db'), k));
});

adminControlRoutes.post('/config/:doc/publish', async (c) => {
  const k = docKeyParam(c); const p = requirePerm(c.get('principal'), docPerm(k));
  const b = await body(c, z.object({ reason: optReason }));
  return c.json(await inTx(c, (tx) => cfg.publish(tx, p, k, b.reason)));
});

adminControlRoutes.post('/config/:doc/restore-default', async (c) => {
  const k = docKeyParam(c); const p = requirePerm(c.get('principal'), docPerm(k));
  return c.json(await inTx(c, (tx) => cfg.restoreToDraft(tx, p, k, 'default')));
});

adminControlRoutes.post('/config/:doc/rollback', async (c) => {
  const k = docKeyParam(c); const p = requirePerm(c.get('principal'), docPerm(k));
  requirePerm(p, 'config.rollback');
  const b = await body(c, z.object({ versionNo: z.number().int().min(1) }));
  return c.json(await inTx(c, (tx) => cfg.restoreToDraft(tx, p, k, b.versionNo)));
});

adminControlRoutes.delete('/config/:doc/draft', async (c) => {
  const k = docKeyParam(c); const p = requirePerm(c.get('principal'), docPerm(k));
  return c.json({ discarded: await inTx(c, (tx) => cfg.discardDraft(tx, p, k)) });
});

adminControlRoutes.get('/config/:doc/history', async (c) => {
  const k = docKeyParam(c); requirePerm(c.get('principal'), docPerm(k));
  return c.json({ versions: await cfg.history(c.get('db'), k) });
});

/** Homepage builder helpers: they edit the draft (starting from the live version), never the live page directly. */
async function homepageDraft(tx: Db) {
  const d = await cfg.getVersion(tx, 'homepage', 'draft') ?? await cfg.getVersion(tx, 'homepage', 'published');
  return structuredClone((d?.data ?? { sections: [] }) as { sections: Record<string, unknown>[] });
}
adminControlRoutes.post('/homepage/sections/reorder', async (c) => {
  const p = requirePerm(c.get('principal'), 'website.manage');
  const b = await body(c, z.object({ ids: z.array(z.string()).min(1).max(40) }));
  return c.json(await inTx(c, async (tx) => {
    const d = await homepageDraft(tx);
    const byId = new Map(d.sections.map((s) => [s.id as string, s]));
    if (b.ids.length !== d.sections.length || !b.ids.every((i) => byId.has(i))) fail('validation_failed', 'Send every section id exactly once');
    return cfg.saveDraft(tx, p, 'homepage', { sections: b.ids.map((i) => byId.get(i)) }, 'Reordered sections');
  }));
});
adminControlRoutes.post('/homepage/sections/:id/duplicate', async (c) => {
  const p = requirePerm(c.get('principal'), 'website.manage');
  return c.json(await inTx(c, async (tx) => {
    const d = await homepageDraft(tx);
    const i = d.sections.findIndex((s) => s.id === c.req.param('id'));
    if (i < 0) fail('not_found', 'Section not found');
    const copy = { ...d.sections[i], id: `${String(d.sections[i].id).slice(0, 30)}-copy-${Date.now().toString(36).slice(-4)}`, visible: false };
    d.sections.splice(i + 1, 0, copy);
    return cfg.saveDraft(tx, p, 'homepage', d, 'Duplicated section');
  }));
});
adminControlRoutes.post('/homepage/sections/:id/visibility', async (c) => {
  const p = requirePerm(c.get('principal'), 'website.manage');
  const b = await body(c, z.object({ visible: z.boolean() }));
  return c.json(await inTx(c, async (tx) => {
    const d = await homepageDraft(tx);
    const s = d.sections.find((x) => x.id === c.req.param('id'));
    if (!s) fail('not_found', 'Section not found');
    s!.visible = b.visible;
    return cfg.saveDraft(tx, p, 'homepage', d, b.visible ? 'Showed section' : 'Hid section');
  }));
});

// ---------------------------------------------------------------- Official Store (permanent internal id, editable branding)
adminControlRoutes.get('/official-store', async (c) => {
  requirePerm(c.get('principal'), 'official_store.manage');
  const db = c.get('db');
  const id = cfg.OFFICIAL_STORE_ID, k = cfg.storeDocKey(id);
  const [store] = await db`SELECT st.id, st.seller_id, st.slug, st.name, st.is_active, st.is_official, st.show_badge,
                                  st.name_ur, st.description, st.description_ur, st.logo_key, st.banner_key, st.theme->>'primary' AS color,
                                  (SELECT count(*)::int FROM products WHERE store_id = st.id AND deleted_at IS NULL) AS products,
                                  (SELECT count(*)::int FROM seller_orders WHERE store_id = st.id) AS orders
                             FROM stores st WHERE st.id = ${id}`;
  return c.json({ store, docKey: k, default: (await cfg.getVersion(db, k, 'default'))?.data,
    draft: await cfg.getVersion(db, k, 'draft'), published: await cfg.getVersion(db, k, 'published'),
    note: 'Store id, seller id, products, inventory, orders and financial records never change when branding changes.' });
});

// ---------------------------------------------------------------- custom pages
const pageSchema = z.object({
  slug, titleEn: z.string().trim().min(2).max(120), titleUr: z.string().max(120).nullable().optional(),
  blocks: z.array(z.object({ type: z.enum(['heading', 'text', 'image', 'button', 'faq', 'divider']) }).passthrough()).max(60).default([]),
  seoTitle: z.string().max(70).nullable().optional(), seoDescription: z.string().max(170).nullable().optional(),
  sortOrder: z.number().int().min(0).max(10000).default(100),
}).strict();

adminControlRoutes.get('/pages', async (c) => {
  requirePerm(c.get('principal'), 'pages.manage');
  const st = c.req.query('status');
  const rows = await c.get('db')`SELECT id, slug, title_en, status, sort_order, updated_at, published_at FROM cms_pages
                                  WHERE deleted_at IS NULL AND (${st ?? null}::text IS NULL OR status = ${st ?? null}) ORDER BY sort_order, title_en`;
  return c.json({ pages: rows });
});
adminControlRoutes.post('/pages', async (c) => {
  const p = requirePerm(c.get('principal'), 'pages.manage');
  const b = await body(c, pageSchema);
  cfg.assertNoSecrets(b.blocks);
  return c.json(await inTx(c, async (tx) => {
    const [r] = await tx`INSERT INTO cms_pages (slug, title_en, title_ur, blocks, seo_title, seo_description, sort_order, created_by)
      VALUES (${b.slug}, ${b.titleEn}, ${b.titleUr ?? null}, ${tx.json(b.blocks as never)}, ${b.seoTitle ?? null}, ${b.seoDescription ?? null}, ${b.sortOrder}, ${p.userId})
      RETURNING id, slug, status`;
    await audit(tx, p, 'page.created', 'cms_page', r.id as string, { after: b });
    return r;
  }), 201);
});
adminControlRoutes.patch('/pages/:id', async (c) => {
  const p = requirePerm(c.get('principal'), 'pages.manage');
  const id = param(c, 'id');
  const b = await body(c, patchOf(pageSchema));
  if (b.blocks) cfg.assertNoSecrets(b.blocks);
  return c.json(await inTx(c, async (tx) => {
    const [old] = await tx`SELECT * FROM cms_pages WHERE id = ${id} AND deleted_at IS NULL FOR UPDATE`;
    if (!old) fail('not_found', 'Page not found');
    const [r] = await tx`UPDATE cms_pages SET slug = ${b.slug ?? old.slug}, title_en = ${b.titleEn ?? old.title_en},
        title_ur = ${b.titleUr === undefined ? old.title_ur : b.titleUr}, blocks = ${tx.json((b.blocks ?? old.blocks) as never)},
        seo_title = ${b.seoTitle === undefined ? old.seo_title : b.seoTitle}, seo_description = ${b.seoDescription === undefined ? old.seo_description : b.seoDescription},
        sort_order = ${b.sortOrder ?? old.sort_order} WHERE id = ${id} RETURNING id, slug, status`;
    await audit(tx, p, 'page.updated', 'cms_page', id, { before: old, after: b });
    return r;
  }));
});
adminControlRoutes.post('/pages/:id/:action{publish|unpublish|archive|duplicate}', async (c) => {
  const p = requirePerm(c.get('principal'), 'pages.manage');
  const id = param(c, 'id'); const action = c.req.param('action');
  return c.json(await inTx(c, async (tx) => {
    const [old] = await tx`SELECT * FROM cms_pages WHERE id = ${id} AND deleted_at IS NULL FOR UPDATE`;
    if (!old) fail('not_found', 'Page not found');
    if (action === 'duplicate') {
      const [r] = await tx`INSERT INTO cms_pages (slug, title_en, title_ur, blocks, seo_title, seo_description, sort_order, created_by)
        VALUES (${`${old.slug}-copy-${Date.now().toString(36).slice(-4)}`}, ${`${old.title_en} (copy)`}, ${old.title_ur}, ${tx.json(old.blocks as never)},
                ${old.seo_title}, ${old.seo_description}, ${old.sort_order}, ${p.userId}) RETURNING id, slug, status`;
      await audit(tx, p, 'page.duplicated', 'cms_page', r.id as string, { before: { from: id } });
      return r;
    }
    const status = action === 'publish' ? 'published' : action === 'unpublish' ? 'unpublished' : 'archived';
    const [r] = await tx`UPDATE cms_pages SET status = ${status}, published_at = CASE WHEN ${status} = 'published' THEN now() ELSE published_at END
                          WHERE id = ${id} RETURNING id, slug, status`;
    await audit(tx, p, `page.${action}`, 'cms_page', id, { before: { status: old.status }, after: { status } });
    await cfg.bumpRevision(tx);
    return r;
  }));
});

// ---------------------------------------------------------------- banners
const bannerSchema = z.object({ cityId: uuid.nullable().optional(), placement: z.string().regex(/^[a-z_]{3,30}$/).default('home_hero'),
  imageKey: z.string().max(300).regex(/^(public\/|\/brand\/)[A-Za-z0-9._\/-]+$/), linkUrl: z.string().max(500).regex(/^(\/|https:\/\/)/).nullable().optional(),
  altEn: z.string().max(160).nullable().optional(), altUr: z.string().max(160).nullable().optional(),
  startsAt: z.string().datetime().nullable().optional(), endsAt: z.string().datetime().nullable().optional(),
  isActive: z.boolean().default(true), sortOrder: z.number().int().min(0).max(10000).default(100) }).strict();

adminControlRoutes.get('/banners', async (c) => {
  const p = requirePerm(c.get('principal'), 'banners.manage', c.req.query('city') ?? null);
  const cities = can(p, 'banners.manage') ? null : p.grants.filter((g) => g.cityId).map((g) => g.cityId as string);
  const rows = await c.get('db')`SELECT * FROM banners WHERE deleted_at IS NULL
      AND (${c.req.query('archived') === '1'} OR archived_at IS NULL)
      AND (${cities}::uuid[] IS NULL OR city_id = ANY(${cities}::uuid[])) ORDER BY placement, sort_order`;
  return c.json({ banners: rows });
});
adminControlRoutes.post('/banners', async (c) => {
  const b = await body(c, bannerSchema);
  const p = requirePerm(c.get('principal'), 'banners.manage', b.cityId ?? null);
  return c.json(await inTx(c, async (tx) => {
    const [r] = await tx`INSERT INTO banners (city_id, placement, image_key, link_url, alt_en, alt_ur, starts_at, ends_at, is_active, sort_order)
      VALUES (${b.cityId ?? null}, ${b.placement}, ${b.imageKey}, ${b.linkUrl ?? null}, ${b.altEn ?? null}, ${b.altUr ?? null},
              ${b.startsAt ?? null}, ${b.endsAt ?? null}, ${b.isActive}, ${b.sortOrder}) RETURNING *`;
    await audit(tx, p, 'banner.created', 'banner', r.id as string, { after: r, cityId: b.cityId ?? null });
    await cfg.bumpRevision(tx);
    return r;
  }), 201);
});
adminControlRoutes.patch('/banners/:id', async (c) => {
  const id = param(c, 'id');
  const b = await body(c, patchOf(bannerSchema).extend({ archived: z.boolean().optional() }));
  return c.json(await inTx(c, async (tx) => {
    const [old] = await tx`SELECT * FROM banners WHERE id = ${id} AND deleted_at IS NULL FOR UPDATE`;
    if (!old) fail('not_found', 'Banner not found');
    const p = requirePerm(c.get('principal'), 'banners.manage', (old.city_id as string) ?? null);
    if (b.cityId !== undefined) requirePerm(p, 'banners.manage', b.cityId ?? null);
    const [r] = await tx`UPDATE banners SET city_id = ${b.cityId === undefined ? old.city_id : b.cityId}, placement = ${b.placement ?? old.placement},
        image_key = ${b.imageKey ?? old.image_key}, link_url = ${b.linkUrl === undefined ? old.link_url : b.linkUrl},
        alt_en = ${b.altEn === undefined ? old.alt_en : b.altEn}, alt_ur = ${b.altUr === undefined ? old.alt_ur : b.altUr},
        starts_at = ${b.startsAt === undefined ? old.starts_at : b.startsAt}, ends_at = ${b.endsAt === undefined ? old.ends_at : b.endsAt},
        is_active = ${b.isActive ?? old.is_active}, sort_order = ${b.sortOrder ?? old.sort_order},
        archived_at = ${b.archived === undefined ? old.archived_at : b.archived ? new Date() : null}
      WHERE id = ${id} RETURNING *`;
    await audit(tx, p, 'banner.updated', 'banner', id, { before: old, after: r, cityId: (old.city_id as string) ?? null });
    await cfg.bumpRevision(tx);
    return r;
  }));
});
adminControlRoutes.post('/banners/:id/duplicate', async (c) => {
  const id = param(c, 'id');
  return c.json(await inTx(c, async (tx) => {
    const [old] = await tx`SELECT * FROM banners WHERE id = ${id} AND deleted_at IS NULL`;
    if (!old) fail('not_found', 'Banner not found');
    const p = requirePerm(c.get('principal'), 'banners.manage', (old.city_id as string) ?? null);
    const [r] = await tx`INSERT INTO banners (city_id, placement, image_key, link_url, alt_en, alt_ur, starts_at, ends_at, is_active, sort_order)
      VALUES (${old.city_id}, ${old.placement}, ${old.image_key}, ${old.link_url}, ${old.alt_en}, ${old.alt_ur}, ${old.starts_at}, ${old.ends_at},
              false, ${old.sort_order}) RETURNING *`;
    await audit(tx, p, 'banner.duplicated', 'banner', r.id as string, { before: { from: id } });
    return r;
  }), 201);
});
adminControlRoutes.post('/banners/reorder', async (c) => {
  const p = requirePerm(c.get('principal'), 'banners.manage');
  const b = await body(c, z.object({ ids: z.array(uuid).min(1).max(200) }));
  await inTx(c, async (tx) => {
    for (let i = 0; i < b.ids.length; i++) await tx`UPDATE banners SET sort_order = ${(i + 1) * 10} WHERE id = ${b.ids[i]}`;
    await audit(tx, p, 'banner.reordered', 'banner', null, { after: b.ids });
    await cfg.bumpRevision(tx);
  });
  return c.json({ ok: true });
});
adminControlRoutes.post('/banners/bulk', async (c) => {
  const p = requirePerm(c.get('principal'), 'banners.manage');
  const b = await body(c, z.object({ ids: z.array(uuid).min(1).max(200), action: z.enum(['enable', 'disable', 'archive', 'unarchive']) }));
  const n = await inTx(c, async (tx) => {
    const r = b.action === 'enable' ? await tx`UPDATE banners SET is_active = true WHERE id = ANY(${b.ids}::uuid[]) AND deleted_at IS NULL RETURNING id`
      : b.action === 'disable' ? await tx`UPDATE banners SET is_active = false WHERE id = ANY(${b.ids}::uuid[]) AND deleted_at IS NULL RETURNING id`
      : b.action === 'archive' ? await tx`UPDATE banners SET archived_at = now() WHERE id = ANY(${b.ids}::uuid[]) AND deleted_at IS NULL RETURNING id`
      : await tx`UPDATE banners SET archived_at = NULL WHERE id = ANY(${b.ids}::uuid[]) AND deleted_at IS NULL RETURNING id`;
    await audit(tx, p, `banner.bulk_${b.action}`, 'banner', null, { after: b.ids });
    await cfg.bumpRevision(tx);
    return r.length;
  });
  return c.json({ updated: n });
});

// ---------------------------------------------------------------- Trash Bin
adminControlRoutes.get('/trash', async (c) => {
  requirePerm(c.get('principal'), 'trash.view');
  return c.json({ items: await trash.listTrash(c.get('db'), c.req.query('type') || undefined),
    retentionDays: await settings.getSetting(c.get('db'), 'backup.trash_retention_days', {}, 30) });
});
adminControlRoutes.get('/trash/:type/:id/dependencies', async (c) => {
  const e = trash.entity(c.req.param('type'));
  requirePerm(c.get('principal'), e.perm);
  return c.json({ blockers: await trash.dependencyReport(c.get('db'), c.req.param('type'), c.req.param('id'), c.req.query('purge') === '1') });
});
adminControlRoutes.post('/trash/:type/:id/delete', async (c) => {
  const type = c.req.param('type'); const e = trash.entity(type);
  const p = requirePerm(c.get('principal'), e.perm);
  const b = await body(c, z.object({ reason, confirm: z.literal(true, { message: 'Please confirm the deletion' }) }));
  return c.json(await inTx(c, (tx) => trash.softDelete(tx, p, type, c.req.param('id'), b.reason)));
});
adminControlRoutes.post('/trash/:type/:id/restore', async (c) => {
  const type = c.req.param('type'); const e = trash.entity(type);
  const p = requirePerm(c.get('principal'), 'trash.restore'); requirePerm(p, e.perm);
  const b = await body(c, z.object({ reason: optReason }));
  return c.json(await inTx(c, (tx) => trash.restore(tx, p, type, c.req.param('id'), b.reason)));
});
adminControlRoutes.post('/trash/:type/:id/purge', async (c) => {
  const type = c.req.param('type'); trash.entity(type);
  const p = requirePerm(c.get('principal'), 'trash.purge');
  requireReauth(p);
  const b = await body(c, z.object({ reason, confirmText: z.literal('DELETE PERMANENTLY', { message: 'Type DELETE PERMANENTLY to confirm' }) }));
  return c.json(await inTx(c, (tx) => trash.purge(tx, p, type, c.req.param('id'), b.reason)));
});

// ---------------------------------------------------------------- custom roles
const roleCode = z.string().regex(/^[a-z][a-z0-9_]{2,40}$/);
adminControlRoutes.get('/roles', async (c) => {
  requirePerm(c.get('principal'), 'roles.manage');
  const db = c.get('db');
  const roles = await db`SELECT r.*, coalesce(array_agg(rp.permission_code ORDER BY rp.permission_code) FILTER (WHERE rp.permission_code IS NOT NULL), '{}') AS permissions,
                               (SELECT count(*)::int FROM user_roles ur WHERE ur.role_code = r.code) AS members
                          FROM roles r LEFT JOIN role_permissions rp ON rp.role_code = r.code GROUP BY r.code ORDER BY r.is_system DESC, r.code`;
  const permissions = await db`SELECT code, description FROM permissions ORDER BY code`;
  return c.json({ roles, permissions });
});

function assertCanGrant(p: Principal, perms: string[]) {
  const isSuper = p.grants.some((g) => g.role === 'super_admin');
  if (isSuper) return;
  const held = new Set(p.grants.filter((g) => !g.cityId && !g.sellerId).flatMap((g) => g.permissions));
  const extra = perms.filter((x) => !held.has(x));
  if (extra.length) throw new AppError('forbidden', `You cannot give permissions you do not have: ${extra.join(', ')}`);
}
const MFA_PERMS = /^(documents\.|sellers\.verify|official_store\.finance|finance\.|settlements\.|refunds\.|roles\.|trash\.purge|backups\.|settings\.manage|features\.manage|staff\.manage)/;

adminControlRoutes.post('/roles', async (c) => {
  const p = requirePerm(c.get('principal'), 'roles.manage'); requireReauth(p);
  const b = await body(c, z.object({ code: roleCode, nameEn: z.string().min(2).max(60), nameUr: z.string().max(60).optional(),
    description: z.string().max(300).optional(), permissions: z.array(z.string()).max(200), requiresMfa: z.boolean().default(false), copyFrom: roleCode.optional() }));
  return c.json(await inTx(c, async (tx) => {
    let perms = b.permissions;
    if (b.copyFrom) perms = [...new Set([...perms, ...(await tx`SELECT permission_code FROM role_permissions WHERE role_code = ${b.copyFrom}`).map((r) => r.permission_code as string)])];
    const known = new Set((await tx`SELECT code FROM permissions`).map((r) => r.code as string));
    const unknown = perms.filter((x) => !known.has(x));
    if (unknown.length) fail('validation_failed', `Unknown permissions: ${unknown.join(', ')}`);
    assertCanGrant(p, perms);
    const mfa = b.requiresMfa || perms.some((x) => MFA_PERMS.test(x));   // powerful roles always need two-factor
    await tx`INSERT INTO roles (code, name_en, name_ur, requires_mfa, is_system, description, created_by)
             VALUES (${b.code}, ${b.nameEn}, ${b.nameUr ?? null}, ${mfa}, false, ${b.description ?? null}, ${p.userId})`;
    for (const x of perms) await tx`INSERT INTO role_permissions (role_code, permission_code) VALUES (${b.code}, ${x})`;
    await audit(tx, p, 'role.created', 'role', b.code, { after: { ...b, permissions: perms, requiresMfa: mfa } });
    return { code: b.code, permissions: perms, requiresMfa: mfa };
  }), 201);
});

adminControlRoutes.patch('/roles/:code', async (c) => {
  const p = requirePerm(c.get('principal'), 'roles.manage'); requireReauth(p);
  const code = c.req.param('code');
  const b = await body(c, z.object({ nameEn: z.string().min(2).max(60).optional(), description: z.string().max(300).optional(),
    permissions: z.array(z.string()).max(200).optional(), requiresMfa: z.boolean().optional(), archived: z.boolean().optional() }));
  return c.json(await inTx(c, async (tx) => {
    const [r] = await tx`SELECT * FROM roles WHERE code = ${code} FOR UPDATE`;
    if (!r) fail('not_found', 'Role not found');
    if (r.is_system && (b.permissions || b.archived !== undefined || b.requiresMfa === false))
      fail('forbidden', 'Built-in roles keep their permissions. Duplicate the role to make a custom version.');
    const before = (await tx`SELECT permission_code FROM role_permissions WHERE role_code = ${code}`).map((x) => x.permission_code as string);
    if (b.permissions) {
      assertCanGrant(p, b.permissions);
      await tx`DELETE FROM role_permissions WHERE role_code = ${code}`;
      for (const x of b.permissions) await tx`INSERT INTO role_permissions (role_code, permission_code) VALUES (${code}, ${x})`;
    }
    const mfa = (b.requiresMfa ?? r.requires_mfa) || (b.permissions ?? before).some((x) => MFA_PERMS.test(x));
    await tx`UPDATE roles SET name_en = ${b.nameEn ?? r.name_en}, description = ${b.description ?? r.description}, requires_mfa = ${mfa},
              archived_at = ${b.archived === undefined ? r.archived_at : b.archived ? new Date() : null} WHERE code = ${code}`;
    if (b.archived) await tx`DELETE FROM user_roles WHERE role_code = ${code}`;   // archived roles grant nothing
    await audit(tx, p, 'role.updated', 'role', code, { before: { ...r, permissions: before }, after: b });
    return { code, requiresMfa: mfa };
  }));
});

const NOT_STAFF = ['customer', 'rider', 'seller_owner', 'seller_manager', 'seller_catalog', 'seller_delivery'];
adminControlRoutes.get('/staff', async (c) => {
  const p = requirePerm(c.get('principal'), 'staff.manage');
  const db = c.get('db');
  return c.json({ me: p.userId, staff: await db`SELECT u.id, (SELECT coalesce(array_agg(DISTINCT rp.permission_code), '{}') FROM user_roles x JOIN role_permissions rp ON rp.role_code = x.role_code WHERE x.user_id = u.id AND x.seller_id IS NULL) AS permissions, u.full_name, u.phone, u.email, u.mfa_enabled, u.last_login_at, u.status,
      jsonb_agg(jsonb_build_object('code', r.code, 'name', r.name_en, 'mfa', r.requires_mfa, 'cityId', ur.city_id, 'city', ci.name_en) ORDER BY r.code) AS roles
    FROM user_roles ur JOIN users u ON u.id = ur.user_id JOIN roles r ON r.code = ur.role_code LEFT JOIN cities ci ON ci.id = ur.city_id
    WHERE ur.seller_id IS NULL AND ur.role_code <> ALL(${NOT_STAFF}) GROUP BY u.id ORDER BY bool_or(r.code = 'super_admin') DESC, u.full_name` });
});
/** One account by its full number or email, to make it staff. Says why it cannot be, before anything is chosen. */
adminControlRoutes.get('/staff/find', async (c) => {
  requirePerm(c.get('principal'), 'staff.manage');
  const q = (c.req.query('q') ?? '').trim(); if (q.length < 5) fail('validation_failed', 'Enter the full mobile number or email');
  const who = q.includes('@') ? q.toLowerCase() : normalizePhone(q);
  const [u] = await c.get('db')`SELECT u.id, u.full_name, u.phone, u.email, u.status,
      EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id AND (ur.seller_id IS NOT NULL OR ur.role_code = 'rider' OR ur.role_code LIKE 'seller\\_%')) AS shop_or_rider
    FROM users u WHERE u.phone = ${who} OR u.email = ${who}`;
  if (!u) fail('not_found', 'No account with this number or email');
  return c.json({ person: u });
});
/** Only staff, and nobody with more rights than one's own. */
async function mayTouch(tx: Db, p: Principal, userId: string) {
  const roles = await tx`SELECT ur.role_code, coalesce(array_agg(rp.permission_code) FILTER (WHERE rp.permission_code IS NOT NULL), '{}') AS perms
                           FROM user_roles ur LEFT JOIN role_permissions rp ON rp.role_code = ur.role_code WHERE ur.user_id = ${userId} AND ur.role_code <> ALL(${NOT_STAFF}) GROUP BY ur.role_code`;
  if (!roles.length) fail('not_found', 'This person is not staff');
  if (roles.some((r) => r.role_code === 'super_admin') && !p.grants.some((g) => g.role === 'super_admin')) fail('forbidden', 'Only a Super Admin can do this for a Super Admin');
  assertCanGrant(p, roles.flatMap((r) => r.perms as string[]));
}
/** A staff member lost the phone with the authenticator: at the next login a new QR code is shown. */
adminControlRoutes.post('/staff/:userId/new-authenticator', async (c) => {
  const p = requirePerm(c.get('principal'), 'staff.manage'); requireReauth(p);
  const userId = param(c, 'userId');
  if (userId === p.userId) fail('forbidden', 'You cannot do this for your own account');
  return c.json(await inTx(c, async (tx) => {
    await mayTouch(tx, p, userId);
    await tx`UPDATE users SET mfa_enabled = false, mfa_secret_enc = NULL, mfa_last_step = NULL WHERE id = ${userId}`;
    await tx`UPDATE sessions SET revoked_at = now() WHERE user_id = ${userId} AND revoked_at IS NULL`; await tx`DELETE FROM device_watch WHERE user_id = ${userId}`;
    await audit(tx, p, 'staff.authenticator_reset', 'user', userId);
    return { ok: true };
  }));
});

/** The job, when `p` may give it to somebody. */
async function grantable(tx: Db, p: Principal, b: { roleCode: string; cityId?: string | null }) {
  const [r] = await tx`SELECT r.*, coalesce(array_agg(rp.permission_code) FILTER (WHERE rp.permission_code IS NOT NULL), '{}') AS perms
                         FROM roles r LEFT JOIN role_permissions rp ON rp.role_code = r.code WHERE r.code = ${b.roleCode} GROUP BY r.code`;
  if (!r || r.archived_at) fail('not_found', 'Role not found');
  if (NOT_STAFF.includes(b.roleCode))
    fail('validation_failed', 'This role is managed from its own screen');
  if (b.roleCode === 'super_admin' && !p.grants.some((g) => g.role === 'super_admin')) fail('forbidden', 'Only a Super Admin can add another Super Admin');
  if (b.roleCode === 'city_manager' && !b.cityId) fail('validation_failed', 'Choose the city this manager is responsible for');
  assertCanGrant(p, r!.perms as string[]);
  return r!;
}
/** Ticks for one person: kept as a role that belongs to that person alone and takes the place of the jobs given before. */
const ticks = z.array(z.string().max(60)).min(1).max(200);
async function setTicks(tx: Db, p: Principal, userId: string, name: string, perms: string[], cityId: string | null) {
  const known = new Set((await tx`SELECT code FROM permissions`).map((r) => r.code as string)), want = [...new Set(perms)], bad = want.filter((x) => !known.has(x));
  if (bad.length) fail('validation_failed', `Unknown permissions: ${bad.join(', ')}`);
  assertCanGrant(p, want);
  const code = `person_${userId.replace(/-/g, '')}`, mfa = want.some((x) => MFA_PERMS.test(x));
  await tx`INSERT INTO roles (code, name_en, requires_mfa, is_system, created_by) VALUES (${code}, ${name}, ${mfa}, false, ${p.userId}) ON CONFLICT (code) DO UPDATE SET name_en = excluded.name_en, requires_mfa = excluded.requires_mfa, archived_at = NULL`;
  await tx`DELETE FROM role_permissions WHERE role_code = ${code}`;
  await tx`INSERT INTO role_permissions (role_code, permission_code) SELECT ${code}, x FROM unnest(${want}::text[]) x`;
  await tx`DELETE FROM user_roles WHERE user_id = ${userId} AND seller_id IS NULL AND role_code <> 'customer'`;
  await tx`INSERT INTO user_roles (user_id, role_code, city_id, granted_by) VALUES (${userId}, ${code}, ${cityId}, ${p.userId})`;
  return mfa;
}
adminControlRoutes.put('/staff/:userId/permissions', async (c) => {
  const p = requirePerm(c.get('principal'), 'staff.manage'); requireReauth(p);
  const userId = param(c, 'userId'), b = await body(c, z.object({ permissions: ticks, cityId: uuid.nullable().optional() }));
  if (userId === p.userId) fail('forbidden', 'You cannot change your own roles');
  return c.json(await inTx(c, async (tx) => {
    await mayTouch(tx, p, userId);
    const now = await tx`SELECT ur.role_code, ur.city_id, u.full_name FROM user_roles ur JOIN users u ON u.id = ur.user_id WHERE ur.user_id = ${userId} AND ur.role_code <> ALL(${NOT_STAFF})`;
    if (now.some((r) => r.role_code === 'super_admin')) fail('conflict', 'A Super Admin has every permission. Take that role back first.');
    const before = await tx`SELECT DISTINCT rp.permission_code FROM user_roles ur JOIN role_permissions rp ON rp.role_code = ur.role_code WHERE ur.user_id = ${userId}`;
    const mfa = await setTicks(tx, p, userId, now[0]!.full_name as string, b.permissions, b.cityId === undefined ? (now[0]!.city_id as string | null) : b.cityId);
    await revokeAllSessions(tx, userId);   // the new ticks apply at the next login
    await audit(tx, p, 'staff.permissions_set', 'user', userId, { before: { permissions: before.map((r) => r.permission_code) }, after: b });
    return { ok: true, needsAuthenticator: mfa };
  }));
});
// ---------------------------------------------------------------- who sends our emails, and the keys for Google login
// Whoever chooses the sender can read the codes for new passwords, so this is for the Super Admin alone and no tick can give it away.
const owner = (c: C) => { const p = requirePerm(c.get('principal'), 'settings.manage'); if (!p.grants.some((g) => g.role === 'super_admin')) fail('forbidden', 'Only a Super Admin can do this'); return p; };
const service = (c: C) => { const s = c.req.param('service') as outside.ServiceCode; if (s !== 'google' && !outside.MAIL.includes(s)) fail('not_found', 'Unknown service'); return s; };
const myEmail = async (c: C, id: string) => (await c.get('db')`SELECT email FROM users WHERE id = ${id}`)[0]?.email as string | null;
adminControlRoutes.get('/outside', async (c) => {
  const p = owner(c), db = c.get('db'), saved = await outside.rows(db);
  return c.json({ usage: await outside.usage(db), limits: Object.fromEntries(outside.MAIL.map((m) => [m, outside.limits(m, saved.find((r) => r.code === m))])), from: await outside.mailFrom(db), to: await myEmail(c, p.userId), services: saved.map((r) => ({ code: r.code, enabled: r.enabled, publicId: r.public_id, testedAt: r.tested_at })) });   // never the secret
});
adminControlRoutes.put('/outside/from', async (c) => {
  const p = owner(c); requireReauth(p); const b = await body(c, z.object({ email: z.string().trim().toLowerCase().max(120).pipe(z.email()) }));
  return c.json(await inTx(c, async (tx) => { const was = await outside.mailFrom(tx); await tx`INSERT INTO platform_settings (key, value) VALUES ('mail.from', to_jsonb(${b.email}::text)) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now()`; await audit(tx, p, 'outside.from', 'setting', 'mail.from', { before: { from: was }, after: { from: b.email } }); return { ok: true }; }));
});
adminControlRoutes.put('/outside/:service/plan', async (c) => {
  const p = owner(c), code = service(c), n = z.number().int().min(0).max(100_000_000), b = await body(c, z.object({ day: n, month: n })); if (code === 'google') fail('not_found', 'Unknown service');
  return c.json(await inTx(c, async (tx) => { const [r] = await tx`UPDATE outside_services SET day_limit = ${b.day}, month_limit = ${b.month} WHERE code = ${code} RETURNING code`; if (!r) fail('bad_request', 'Save the key first'); await audit(tx, p, 'outside.plan', 'service', code, { after: b }); return { ok: true }; }));
});
adminControlRoutes.put('/outside/:service', async (c) => {
  const p = owner(c); requireReauth(p); const code = service(c), part = z.string().trim().min(8).max(500).regex(/^\S+$/, 'A key has no spaces');
  const b = await body(c, z.object({ publicId: part.nullable().optional(), secret: part }));
  return c.json(await inTx(c, async (tx) => { await outside.saveKeys(tx, c.get('env'), code, b.publicId ?? null, b.secret); await cfg.bumpRevision(tx); await audit(tx, p, 'outside.key_saved', 'service', code); return { ok: true }; }));
});
adminControlRoutes.post('/outside/:service/switch', rateLimit('outside', 20, 3600), async (c) => {
  const p = owner(c); requireReauth(p); const code = service(c), b = await body(c, z.object({ on: z.boolean() })), to = await myEmail(c, p.userId);
  if (b.on) await outside.tryOut(c.get('db'), c.get('env'), code, to);   // nothing goes on that has not just worked
  return c.json(await inTx(c, async (tx) => { await outside.turn(tx, code, b.on); await cfg.bumpRevision(tx); await audit(tx, p, b.on ? 'outside.on' : 'outside.off', 'service', code); return { ok: true, sentTo: b.on && code !== 'google' ? to : null }; }));
});
adminControlRoutes.delete('/outside/:service', async (c) => {
  const p = owner(c); requireReauth(p); const code = service(c);
  return c.json(await inTx(c, async (tx) => { await tx`DELETE FROM outside_services WHERE code = ${code}`; await cfg.bumpRevision(tx); await audit(tx, p, 'outside.key_removed', 'service', code); return { ok: true }; }));
});

const staffPassword = z.string().min(8).max(128);
/** The owner makes the account of a new helper himself and hands over number and password. The authenticator is each person's own: its QR code is shown at that person's first login. */
adminControlRoutes.post('/staff', rateLimit('staff-new', 30, 3600), async (c) => {
  const p = requirePerm(c.get('principal'), 'staff.manage'); requireReauth(p);
  const b = await body(c, z.object({ fullName: z.string().trim().min(2).max(80), login: z.string().trim().min(5).max(120), password: staffPassword, roleCode: roleCode.optional(), permissions: ticks.optional(), cityId: uuid.nullable().optional() }).refine((x) => !!x.roleCode !== !!x.permissions, 'Choose a job or tick the permissions'));
  const email = b.login.includes('@') ? z.email().safeParse(b.login.toLowerCase()).data ?? fail('validation_failed', 'Enter a valid email address') : null, phone = email ? null : normalizePhone(b.login);
  checkPasswordStrength(b.password);
  return c.json(await inTx(c, async (tx) => {
    const r = b.roleCode ? await grantable(tx, p, { roleCode: b.roleCode, cityId: b.cityId }) : null;
    const [has] = await tx`SELECT 1 FROM users WHERE phone = ${phone} OR email = ${email}`; if (has) fail('conflict', 'An account with this number or email exists already. Look it up and give it the job.');
    const [u] = await tx`INSERT INTO users (phone, email, full_name, password_hash, preferred_locale) VALUES (${phone}, ${email}, ${b.fullName}, ${await hashPassword(b.password)}, 'en') RETURNING id`, id = u!.id as string;
    await tx`INSERT INTO user_roles (user_id, role_code, city_id, granted_by) VALUES (${id}, 'customer', NULL, ${p.userId})`;
    if (b.roleCode) await tx`INSERT INTO user_roles (user_id, role_code, city_id, granted_by) VALUES (${id}, ${b.roleCode}, ${b.cityId ?? null}, ${p.userId})`;
    const mfa = b.permissions ? await setTicks(tx, p, id, b.fullName, b.permissions, b.cityId ?? null) : r!.requires_mfa as boolean;
    await tx`INSERT INTO notification_preferences (user_id) VALUES (${id})`;
    await audit(tx, p, 'staff.created', 'user', id, { after: { roleCode: b.roleCode, permissions: b.permissions, cityId: b.cityId ?? null }, cityId: b.cityId ?? null });   // never the password
    return { id, needsAuthenticator: mfa };
  }), 201);
});
/** A staff member forgot the password: the owner sets a new one. The authenticator stays, so the password alone still opens nothing where it is needed. */
adminControlRoutes.post('/staff/:userId/password', async (c) => {
  const p = requirePerm(c.get('principal'), 'staff.manage'); requireReauth(p);
  const userId = param(c, 'userId'), b = await body(c, z.object({ password: staffPassword })); checkPasswordStrength(b.password);
  if (userId === p.userId) fail('forbidden', 'You cannot do this for your own account');
  return c.json(await inTx(c, async (tx) => {
    await mayTouch(tx, p, userId);
    await tx`UPDATE users SET password_hash = ${await hashPassword(b.password)}, failed_login_count = 0, locked_until = NULL WHERE id = ${userId}`; await revokeAllSessions(tx, userId);
    await audit(tx, p, 'staff.password_set', 'user', userId);
    return { ok: true };
  }));
});

adminControlRoutes.post('/staff/:userId/roles', async (c) => {
  const p = requirePerm(c.get('principal'), 'staff.manage'); requireReauth(p);
  const userId = param(c, 'userId');
  const b = await body(c, z.object({ roleCode, cityId: uuid.nullable().optional(), remove: z.boolean().default(false) }));
  return c.json(await inTx(c, async (tx) => {
    if (NOT_STAFF.includes(b.roleCode)) fail('validation_failed', 'This role is managed from its own screen');
    if (!b.remove) await grantable(tx, p, b);
    const [r] = await tx`SELECT coalesce(array_agg(permission_code), '{}') AS perms FROM role_permissions WHERE role_code = ${b.roleCode}`;
    if (b.remove && b.roleCode === 'super_admin' && !p.grants.some((g) => g.role === 'super_admin')) fail('forbidden', 'Only a Super Admin can do this for a Super Admin');
    if (userId === p.userId && !b.remove) fail('forbidden', 'You cannot change your own roles');
    assertCanGrant(p, (r!.perms as (string | null)[]).filter((x): x is string => !!x));
    if (b.remove) {
      if (b.roleCode === 'super_admin') {
        const [cnt] = await tx`SELECT count(*)::int AS n FROM user_roles WHERE role_code = 'super_admin'`;
        if ((cnt.n as number) <= 1) fail('conflict', 'At least one Super Admin must remain');
      }
      await tx`DELETE FROM user_roles WHERE user_id = ${userId} AND role_code = ${b.roleCode} AND city_id IS NOT DISTINCT FROM ${b.cityId ?? null}`;
    } else {
      const [u] = await tx`SELECT status, EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = users.id AND (ur.seller_id IS NOT NULL OR ur.role_code = 'rider')) AS busy FROM users WHERE id = ${userId}`;
      if (!u || u.status !== 'active') fail('not_found', 'No active account');
      if (u.busy) fail('conflict', 'This account belongs to a shop or a rider. Staff need an account of their own.');   // a staff account can no longer log in on the shop side
      await tx`INSERT INTO user_roles (user_id, role_code, city_id, granted_by) VALUES (${userId}, ${b.roleCode}, ${b.cityId ?? null}, ${p.userId})
               ON CONFLICT DO NOTHING`;
    }
    await tx`UPDATE sessions SET revoked_at = now() WHERE user_id = ${userId} AND revoked_at IS NULL`; await tx`DELETE FROM device_watch WHERE user_id = ${userId}`;  // new permissions apply at next login
    await audit(tx, p, b.remove ? 'staff.role_removed' : 'staff.role_added', 'user', userId, { after: b, cityId: b.cityId ?? null });
    return { ok: true };
  }));
});

// ---------------------------------------------------------------- audit log search + rollback
adminControlRoutes.get('/audit', async (c) => {
  const p = requirePerm(c.get('principal'), 'audit.view');
  const cities = can(p, 'audit.view') ? null : p.grants.filter((g) => g.cityId).map((g) => g.cityId as string);
  const { limit, offset } = page(c);
  const q = c.req.query('q') ? `%${c.req.query('q')!.toLowerCase()}%` : null;
  const rows = await c.get('db')`SELECT a.*, u.full_name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
    WHERE (${c.req.query('entityType') ?? null}::text IS NULL OR a.entity_type = ${c.req.query('entityType') ?? null})
      AND (${c.req.query('action') ?? null}::text IS NULL OR a.action LIKE ${(c.req.query('action') ?? '') + '%'})
      AND (${c.req.query('actor') ?? null}::uuid IS NULL OR a.actor_id = ${c.req.query('actor') ?? null}::uuid)
      AND (${c.req.query('entityId') ?? null}::text IS NULL OR a.entity_id = ${c.req.query('entityId') ?? null})
      AND (${c.req.query('from') ?? null}::timestamptz IS NULL OR a.created_at >= ${c.req.query('from') ?? null}::timestamptz)
      AND (${c.req.query('to') ?? null}::timestamptz IS NULL OR a.created_at < ${c.req.query('to') ?? null}::timestamptz)
      AND (${q}::text IS NULL OR lower(a.action || ' ' || a.entity_type || ' ' || coalesce(a.entity_id,'') || ' ' || coalesce(a.reason,'')) LIKE ${q})
      AND (${cities}::uuid[] IS NULL OR a.city_id = ANY(${cities}::uuid[]))
    ORDER BY a.id DESC LIMIT ${limit} OFFSET ${offset}`;
  return c.json({ entries: rows });
});

/** Roll back an eligible configuration change from the audit log. Financial and order records are never rolled back here. */
adminControlRoutes.post('/audit/:id/rollback', async (c) => {
  const p = requirePerm(c.get('principal'), 'config.rollback'); requireReauth(p);
  const id = Number(c.req.param('id'));
  if (!Number.isSafeInteger(id)) fail('not_found', 'Not found');
  const b = await body(c, z.object({ reason }));
  return c.json(await inTx(c, async (tx) => {
    const [a] = await tx`SELECT * FROM audit_logs WHERE id = ${id}`;
    if (!a) fail('not_found', 'Audit entry not found');
    const before = a.before as Record<string, unknown> | null;
    if (a.action === 'setting.changed') {
      requirePerm(p, 'settings.manage');
      return settings.setGlobal(tx, p, a.entity_id as string, before, `Rollback of audit #${id}: ${b.reason}`);
    }
    if (a.action === 'feature.changed' && (a.after as { scope?: string })?.scope === 'global' && before) {
      requirePerm(p, 'features.manage');
      return setFeature(tx, p, a.entity_id as string, { enabled: before.enabled as boolean, scope: 'global', force: true, reason: `Rollback of audit #${id}: ${b.reason}` });
    }
    if (a.action === 'config.published' && before) {
      requirePerm(p, docPerm(a.entity_id as string));
      const row = await cfg.saveDraft(tx, p, a.entity_id as string, before, `Rollback of audit #${id}`);
      return { ...row, next: 'Review the draft and press Publish to make the rollback live.' };
    }
    throw new AppError('conflict', 'This change cannot be rolled back automatically. Financial and order records use reversals instead.');
  }));
});

// ---------------------------------------------------------------- fee rules (history preserved: amounts are never edited)
adminControlRoutes.get('/fees', async (c) => {
  requirePerm(c.get('principal'), 'fees.manage');
  return c.json({ rules: await c.get('db')`SELECT * FROM fee_rules ORDER BY fee_type, scope, created_at DESC` });
});
adminControlRoutes.post('/fees', async (c) => {
  const p = requirePerm(c.get('principal'), 'fees.manage'); requireReauth(p);
  const b = await body(c, z.object({ feeType: z.enum(['seller_subscription', 'seller_registration', 'featured_product', 'featured_store', 'advertising', 'sponsored_click']),
    scope: z.enum(['platform', 'city', 'category', 'seller']).default('platform'), cityId: uuid.optional(), categoryId: uuid.optional(), sellerId: uuid.optional(),
    amount: z.number().int().min(0).max(100_000_000_00), period: z.enum(['one_time', 'daily', 'weekly', 'monthly', 'yearly', 'per_unit']).default('one_time'),
    startsAt: z.string().datetime().optional(), endsAt: z.string().datetime().optional(), note: z.string().max(300).optional(), replaces: uuid.optional() }));
  return c.json(await inTx(c, async (tx) => {
    if (b.replaces) await tx`UPDATE fee_rules SET is_active = false, ends_at = coalesce(ends_at, now()) WHERE id = ${b.replaces}`;
    const [r] = await tx`INSERT INTO fee_rules (fee_type, scope, city_id, category_id, seller_id, amount, period, starts_at, ends_at, note, created_by)
      VALUES (${b.feeType}, ${b.scope}, ${b.cityId ?? null}, ${b.categoryId ?? null}, ${b.sellerId ?? null}, ${b.amount}, ${b.period},
              ${b.startsAt ?? null}, ${b.endsAt ?? null}, ${b.note ?? null}, ${p.userId}) RETURNING *`;
    await audit(tx, p, 'fee_rule.created', 'fee_rule', r.id as string, { after: r });
    return r;
  }), 201);
});
adminControlRoutes.post('/fees/:id/end', async (c) => {
  const p = requirePerm(c.get('principal'), 'fees.manage');
  const id = param(c, 'id');
  return c.json(await inTx(c, async (tx) => {
    const [r] = await tx`UPDATE fee_rules SET is_active = false, ends_at = coalesce(ends_at, now()) WHERE id = ${id} RETURNING *`;
    if (!r) fail('not_found', 'Rule not found');
    await audit(tx, p, 'fee_rule.ended', 'fee_rule', id, { after: r });
    return r;
  }));
});

// ---------------------------------------------------------------- CSV export (no secrets, phone numbers masked unless finance)
adminControlRoutes.get('/export/:what{products|sellers|orders|settings|audit|categories|tax}', async (c) => {
  const p = requirePerm(c.get('principal'), 'data.export');
  const db = c.get('db'); const what = c.req.param('what');
  const cities = can(p, 'data.export') ? null : p.grants.filter((g) => g.cityId).map((g) => g.cityId as string);
  let rows: readonly Record<string, unknown>[] = [];
  if (what === 'products') { requirePerm(p, 'products.moderate', cities?.[0] ?? null);
    rows = await db`SELECT p.id, p.slug, p.title_en, p.status, p.category_id, p.seller_id, s.city_id, p.created_at FROM products p JOIN sellers s ON s.id = p.seller_id
                     WHERE p.deleted_at IS NULL AND (${cities}::uuid[] IS NULL OR s.city_id = ANY(${cities}::uuid[])) ORDER BY p.created_at LIMIT 50000`; }
  if (what === 'sellers') { requirePerm(p, 'sellers.view', cities?.[0] ?? null);
    rows = await db`SELECT id, business_name, status, city_id, management_model, created_at FROM sellers
                     WHERE (${cities}::uuid[] IS NULL OR city_id = ANY(${cities}::uuid[])) ORDER BY created_at LIMIT 50000`; }
  if (what === 'orders') { requirePerm(p, 'orders.view_all', cities?.[0] ?? null);
    rows = await db`SELECT so.sub_number, so.status, so.delivery_method, so.items_total, so.shipping_charge, so.commission_total, so.origin_city_id, so.created_at
                      FROM seller_orders so WHERE (${cities}::uuid[] IS NULL OR so.origin_city_id = ANY(${cities}::uuid[])) ORDER BY so.created_at LIMIT 50000`; }
  if (what === 'settings') { requirePerm(p, 'settings.view'); rows = await settings.listSettings(db, {}) as unknown as Record<string, unknown>[];
    rows = rows.map((r) => ({ key: r.key, section: r.section, label: r.label_en, value: r.value })); }
  if (what === 'audit') { requirePerm(p, 'audit.view');
    rows = await db`SELECT id, created_at, actor_id, action, entity_type, entity_id, reason FROM audit_logs
                     WHERE (${cities}::uuid[] IS NULL OR city_id = ANY(${cities}::uuid[])) ORDER BY id DESC LIMIT 50000`; }
  if (what === 'tax') { requirePerm(p, 'finance.view', cities?.[0] ?? null);
    // one month, one line per shop: what the owner's tax adviser needs for the monthly statement
    const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(c.req.query('month') ?? '') ? c.req.query('month')! : fail('bad_request', 'Choose a month');
    rows = await db`SELECT s.business_name AS shop, s.owner_name AS owner, s.shop_address AS address, ci.name_en AS city, s.contact_phone AS phone, coalesce(s.ntn, '') AS ntn, coalesce(s.strn, '') AS strn, ${m}::text AS month,
          count(*)::int AS orders, (sum(so.items_total - so.seller_discount) / 100.0)::numeric(14,2) AS sales_rs, (sum(so.tax_amount) / 100.0)::numeric(14,2) AS tax_added_rs, (sum(so.commission_total) / 100.0)::numeric(14,2) AS commission_rs,
          (coalesce(sum(so.cod_amount) FILTER (WHERE so.cod_collector = 'seller'), 0) / 100.0)::numeric(14,2) AS cash_taken_by_shop_rs,
          (coalesce(sum(so.cod_amount) FILTER (WHERE so.cod_collector IN ('rider','courier')), 0) / 100.0)::numeric(14,2) AS cash_taken_by_rider_or_courier_rs,
          (coalesce(sum((SELECT coalesce(sum(r.amount), 0) FROM refunds r JOIN return_requests q ON q.id = r.return_id WHERE q.seller_order_id = so.id AND r.status = 'paid')), 0) / 100.0)::numeric(14,2) AS refunded_rs
        FROM seller_orders so JOIN sellers s ON s.id = so.seller_id JOIN cities ci ON ci.id = s.city_id JOIN shipments sh ON sh.seller_order_id = so.id
       WHERE sh.delivered_at >= (${m + '-01'}::timestamp AT TIME ZONE 'Asia/Karachi') AND sh.delivered_at < ((${m + '-01'}::timestamp + interval '1 month') AT TIME ZONE 'Asia/Karachi')
         AND (${cities}::uuid[] IS NULL OR s.city_id = ANY(${cities}::uuid[])) GROUP BY s.id, ci.name_en ORDER BY s.business_name`; }
  if (what === 'categories') { requirePerm(p, 'categories.manage');
    rows = await db`SELECT id, parent_id, slug, name_en, name_ur, return_window_days, is_active FROM categories WHERE deleted_at IS NULL ORDER BY sort_order`; }
  await audit(db, p, 'data.exported', what, null, { after: { rows: rows.length } });
  c.header('Content-Type', 'text/csv; charset=utf-8');
  c.header('Content-Disposition', `attachment; filename="zahi-bazaar-${what}-${new Date().toISOString().slice(0, 10)}.csv"`);
  return c.body('﻿' + csv(rows));
});
