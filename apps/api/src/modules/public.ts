// Public storefront endpoints: cities, branding, flags, categories, homepage, search, product, store, legal.
import { APPS } from '../lib/app-versions';
import { switchedOn } from '../services/outside';
import { googlePublic } from '../services/google';
import { Hono } from 'hono';
import type { AppVars, Db } from '../env';
import { fail } from '../lib/errors';
import { allFlags, flagEnabled } from '../services/core';
import { getPublished, OFFICIAL_STORE_ID, storeDocKey } from '../services/config';
import { getSetting, publicSettings } from '../services/settings';
import { platformOf } from '../middleware';
import { deliverableSql, deliveryOptions } from '../services/shipping';
import { body, page, uuid, type C } from './util';
import { openState, type Hours } from '../services/hours';
import { correctQuery } from '../lib/fuzzy';
import { categoryFacts } from '../services/facts';
import { shopOffers } from './offers';
import { z } from 'zod';

export const publicRoutes = new Hono<{ Variables: AppVars }>();

const PUBLIC_CITY_COLS = ['id', 'slug', 'name_en', 'name_ur', 'launch_state', 'latitude', 'longitude', 'seller_registration', 'customer_registration',
  'local_shopping', 'seller_self_delivery', 'zahi_rider_service', 'nationwide_outbound', 'nationwide_inbound', 'store_pickup', 'checkout_enabled'];

async function cityFrom(c: C, required = false) {
  const v = c.req.query('city') ?? c.req.header('x-city');
  if (!v) { if (required) fail('bad_request', 'Please choose your city'); return null; }
  const db = c.get('db');
  const [city] = /^[0-9a-f-]{36}$/.test(v) ? await db`SELECT * FROM cities WHERE id = ${v} AND is_visible`
                                           : await db`SELECT * FROM cities WHERE slug = ${v} AND is_visible`;
  if (!city) fail('city_unavailable', 'This city is not available');
  return city;
}

publicRoutes.get('/health', async (c) => {
  const [r] = await c.get('db')`SELECT 1 AS ok`;
  return c.json({ ok: r.ok === 1, service: 'zahi-bazaar-api', env: c.get('env').APP_ENV });
});

/** The newest version of the Android apps; each app compares it with its own. */
publicRoutes.get('/apps', (c) => { c.header('cache-control', 'public, max-age=300'); return c.json(APPS); });
publicRoutes.get('/cities', async (c) => {
  const rows = await c.get('db')`SELECT ${c.get('db')(PUBLIC_CITY_COLS)} FROM cities WHERE is_visible ORDER BY sort_order, name_en`;
  return c.json({ cities: rows });
});

publicRoutes.get('/cities/:slug/areas', async (c) => {
  const rows = await c.get('db')`SELECT a.id, a.name_en, a.name_ur, a.kind, a.latitude, a.longitude FROM areas a JOIN cities ci ON ci.id = a.city_id
                                  WHERE ci.slug = ${c.req.param('slug')} AND a.is_serviceable AND a.deleted_at IS NULL ORDER BY a.name_en`;
  return c.json({ areas: rows });
});

publicRoutes.get('/branding', async (c) => {
  const [b] = await c.get('db')`SELECT data, published_at FROM config_versions WHERE doc_key = 'branding' AND status = 'published'`;
  c.header('Cache-Control', 'public, max-age=60');
  return c.json(b ?? { data: null });
});

/** Everything website, Android app and portals need to render, in one call. Clients poll `revision` and refetch
 *  when it changes, so published changes appear without a redeploy. Never contains secrets. */
const PUBLIC_DOCS = ['branding', 'website.header', 'website.footer', 'website.menus', 'website.announcement', 'mobile_app',
  'invoice_branding', 'email_branding', 'notification_branding'];
publicRoutes.get('/config', async (c) => {
  const db = c.get('db');
  const city = await cityFrom(c);
  const rows = await db`SELECT doc_key, data, version_no FROM config_versions WHERE status = 'published' AND doc_key = ANY(${PUBLIC_DOCS}::text[])`;
  const [rev] = await db`SELECT value FROM platform_settings WHERE key = 'config_revision'`;
  const officialStore = await getPublished(db, storeDocKey(OFFICIAL_STORE_ID));
  const out = await switchedOn(db, c.get('env'));
  c.header('Cache-Control', 'public, max-age=30');
  return c.json({
    revision: Number(rev?.value ?? 0),
    emailCodes: out.mail,   // whether the website can offer codes by email
    google: googlePublic(c.get('env'), out.googleId),        // null until the owner's Google keys are on the server; the switch `google_login` hides it too
    docs: Object.fromEntries(rows.map((r) => [r.doc_key as string, r.data])),
    // documents the owner has published himself (versions 1 and 2 are the factory text); the website keeps its own design for the others
    edited: rows.filter((r) => (r.version_no as number) > 2).map((r) => r.doc_key as string),
    officialStore: officialStore && (officialStore as { isActive: boolean }).isActive ? { id: OFFICIAL_STORE_ID, slug: 'official', ...officialStore } : null,
    settings: await publicSettings(db, (city?.id as string) ?? null),
    flags: await allFlags(db, (city?.id as string) ?? null, { platform: platformOf(c) }),
  });
});

publicRoutes.get('/config/revision', async (c) => {
  const [rev] = await c.get('db')`SELECT value FROM platform_settings WHERE key = 'config_revision'`;
  c.header('Cache-Control', 'no-store');
  return c.json({ revision: Number(rev?.value ?? 0) });
});

publicRoutes.get('/pages/:slug', async (c) => {
  const [pg] = await c.get('db')`SELECT slug, title_en, title_ur, blocks, seo_title, seo_description, published_at FROM cms_pages
                                  WHERE slug = ${c.req.param('slug')} AND status = 'published' AND deleted_at IS NULL`;
  if (!pg) fail('not_found', 'Page not found');
  return c.json(pg);
});

/** Shops the owner keeps out of search engines: the last part of their address. */
async function shopsOutOfGoogle(db: Db): Promise<string[]> {
  if (!await flagEnabled(db, 'seo_hide_shops')) return [];
  return (await getSetting<string | null>(db, 'seo.hidden_shops', {}, '') ?? '').toLowerCase().split(/[\s,]+/).map((s) => s.split('/').pop()!).filter(Boolean);
}
/** Titles and texts for search engines, as the owner has set them. */
publicRoutes.get('/seo', async (c) => {
  const db = c.get('db'), text = async (k: string) => (await getSetting<string | null>(db, `seo.${k}`, {}, '')) ?? '';
  const [texts, brand, homeTitle, homeDescription, categoryTitle, categoryDescription, hiddenShops, branding, pageText, homeEn, homeUr, cityEn, cityUr, categories] = await Promise.all([flagEnabled(db, 'seo_texts'), flagEnabled(db, 'seo_brand'),
    text('home_title'), text('home_description'), text('category_title'), text('category_description'), shopsOutOfGoogle(db), getPublished<{ social?: Record<string, string | null> }>(db, 'branding'),
    flagEnabled(db, 'seo_page_text'), text('home_text_en'), text('home_text_ur'), text('city_text_en'), text('city_text_ur'),
    db`SELECT id, parent_id, slug, name_en, name_ur, seo_title, seo_text_en, seo_text_ur FROM categories WHERE id NOT IN (SELECT zb_categories_off()) ORDER BY sort_order, name_en`]);
  c.header('Cache-Control', 'public, max-age=60');
  return c.json({ pageText, homeText: { en: homeEn, ur: homeUr }, cityText: { en: cityEn, ur: cityUr }, categories, texts, brand, homeTitle, homeDescription, categoryTitle, categoryDescription, hiddenShops,
    social: Object.entries(branding?.social ?? {}).filter(([k, v]) => k !== 'whatsapp' && v?.startsWith('https://')).map(([, v]) => v) });
});

/** Addresses for search engines (the website turns them into /sitemap.xml). Only what every visitor can already see. */
publicRoutes.get('/sitemap', async (c) => {
  const db = c.get('db'), hidden = await shopsOutOfGoogle(db);
  const [products, stores, categories, cities, pages] = await Promise.all([
    db`SELECT p.slug, p.updated_at AS at FROM products p JOIN sellers s ON s.id = p.seller_id JOIN stores st ON st.id = p.store_id
        WHERE p.status = 'published' AND p.deleted_at IS NULL AND s.status = 'approved' AND st.is_active AND p.category_id NOT IN (SELECT zb_categories_off()) AND st.slug <> ALL(${hidden}::text[]) ORDER BY p.updated_at DESC LIMIT 5000`,
    db`SELECT st.slug FROM stores st JOIN sellers s ON s.id = st.seller_id WHERE s.status = 'approved' AND st.is_active AND st.slug <> ALL(${hidden}::text[]) LIMIT 5000`,
    db`SELECT slug FROM categories WHERE id NOT IN (SELECT zb_categories_off()) LIMIT 500`,
    db`SELECT slug FROM cities WHERE is_visible LIMIT 500`,
    db`SELECT slug, updated_at AS at FROM cms_pages WHERE status = 'published' AND deleted_at IS NULL LIMIT 500`]);
  c.header('Cache-Control', 'public, max-age=3600');
  return c.json({ products, stores, categories, cities, pages });
});

publicRoutes.get('/flags', async (c) => {
  const city = await cityFrom(c);
  return c.json({ flags: await allFlags(c.get('db'), (city?.id as string) ?? null, { platform: platformOf(c) }) });
});

publicRoutes.get('/categories', async (c) => {
  // With ?city= (or x-city), categories switched off for that city are left out.
  const city = await cityFrom(c).catch(() => null);
  const cityId = (city?.id as string) ?? null;
  const rows = await c.get('db')`SELECT id, parent_id, slug, name_en, name_ur, icon_key, returns_allowed, return_window_days
                                  FROM categories ca WHERE id NOT IN (SELECT zb_categories_off(${cityId}::uuid))
                                 ORDER BY sort_order, name_en`;
  return c.json({ categories: rows });
});

publicRoutes.get('/legal/:slug', async (c) => {
  const [p] = await c.get('db')`SELECT slug, title_en, title_ur, body_en, body_ur, is_draft_template, version, updated_at FROM legal_pages WHERE slug = ${c.req.param('slug')} AND deleted_at IS NULL`;
  if (!p) fail('not_found', 'Page not found');
  return c.json(p);
});

publicRoutes.get('/home', async (c) => {
  const db = c.get('db');
  const city = await cityFrom(c);
  const cityId = (city?.id as string) ?? null;
  const [flags, homeDoc] = await Promise.all([allFlags(db, cityId, { platform: platformOf(c) }),
    getPublished<{ sections: Record<string, unknown>[] }>(db, 'homepage')]);
  const home = homeDoc ?? { sections: [] };
  const sectionOn: Record<string, string> = { official_store: 'official_store', flash_sale: 'flash_sales', featured_stores: 'featured_stores',
    local_stores: 'local_marketplace' };
  const sections = home.sections.filter((s) => s.visible
    && (!s.cityIds || (s.cityIds as string[]).length === 0 || (cityId && (s.cityIds as string[]).includes(cityId)))
    && (!sectionOn[s.template as string] || flags[sectionOn[s.template as string]]));
  // Display switches (Feature Manager → Website & app display): hidden parts are simply not sent, so web and app follow at once.
  const bannersQ = flags.show_home_banners === false ? Promise.resolve([]) : db`SELECT id, placement, image_key, link_url, alt_en, alt_ur FROM banners
                            WHERE is_active AND deleted_at IS NULL AND archived_at IS NULL AND (city_id IS NULL OR city_id = ${cityId})
                              AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now()) ORDER BY sort_order`;
  const localQ: Promise<readonly unknown[]> = city && city.local_shopping && flags.show_local_stores !== false
    ? db`SELECT st.slug, st.name, st.name_ur, st.logo_key, st.rating_avg, st.is_verified, st.is_official FROM stores st
                            JOIN sellers s ON s.id = st.seller_id WHERE s.city_id = ${cityId} AND s.status = 'approved' AND st.is_active
                              AND NOT st.is_official
                            ORDER BY st.rating_avg DESC, st.created_at LIMIT 12` : Promise.resolve([]);
  // the owner's own items in his part of the home page: those he put first, then the best sellers
  const officialItems = async () => {
    const n = Number(await getSetting(db, 'website.official_home_items', {}, 8));
    return n > 0 ? db`SELECT ${productCard(db)} FROM products p JOIN sellers s ON s.id = p.seller_id JOIN stores st ON st.id = p.store_id
        WHERE p.store_id = ${OFFICIAL_STORE_ID} AND p.status = 'published' AND p.deleted_at IS NULL AND p.category_id NOT IN (SELECT zb_categories_off()) ORDER BY p.pinned_at IS NULL, p.pinned_at DESC, p.sold_count DESC, p.created_at DESC LIMIT ${n}` : [];
  };
  const officialQ = (async () => {
    if (!(flags.official_store && sections.some((s) => s.template === 'official_store'))) return null;
    const [b, [st]] = await Promise.all([getPublished<Record<string, unknown>>(db, storeDocKey(OFFICIAL_STORE_ID)),
      db`SELECT slug, is_active, name, name_ur, description, description_ur, notice, banner_key, logo_key, theme->>'primary' AS color FROM stores WHERE id = ${OFFICIAL_STORE_ID}`]);
    return b && b.isActive && st?.is_active && (b.homepage as { visible: boolean }).visible ? { id: OFFICIAL_STORE_ID, slug: st.slug, ...b, name: st.name, nameUr: st.name_ur, description: st.description, descriptionUr: st.description_ur, notice: st.notice, bannerKey: st.banner_key, logoKey: st.logo_key, color: st.color, items: await officialItems() } : null;
  })();
  const featuredQ: Promise<readonly unknown[]> = city && sections.some((s) => s.template === 'featured_stores')
    ? db`SELECT DISTINCT st.slug, st.name, st.name_ur, st.logo_key, st.rating_avg, st.is_verified, ci.name_en AS city_name FROM promotions pr JOIN sellers s ON s.id = pr.seller_id JOIN stores st ON st.seller_id = s.id
           JOIN cities ci ON ci.id = s.city_id WHERE pr.kind = 'featured_store' AND pr.is_active AND pr.deleted_at IS NULL AND pr.starts_at <= now() AND pr.ends_at > now()
             AND (pr.city_id IS NULL OR pr.city_id = ${cityId}) AND s.status = 'approved' AND st.is_active LIMIT 12` : Promise.resolve([]);
  // the remaining lookups do not depend on each other, so they run together
  // the clock over the flash sale: when the first running sale ends
  const flashQ = flags.flash_sales ? db`SELECT min(ends_at) AS at FROM promotions WHERE kind = 'flash_sale' AND is_active AND deleted_at IS NULL AND starts_at <= now() AND ends_at > now()
      AND (city_id IS NULL OR city_id = ${cityId})` : Promise.resolve([]);
  const [banners, localStores, officialStore, featuredStores, [flash]] = await Promise.all([bannersQ, localQ, officialQ, featuredQ, flashQ]);
  return c.json({
    city: city ? Object.fromEntries(PUBLIC_CITY_COLS.map((k) => [k, city[k]])) : null,
    comingSoon: city ? city.launch_state === 'coming_soon' : false,
    sections, banners, localStores, officialStore, featuredStores, flags, flashEndsAt: flash?.at ?? null,
  });
});

export function productCard(db: Db) {
  return db`p.id, p.slug, p.title_en, p.title_ur, p.rating_avg, p.rating_count, p.sold_count, p.condition, s.city_id AS origin_city_id,
            st.name AS store_name, st.slug AS store_slug, st.is_verified AS store_verified,
            (SELECT min(zb_unit_price(v.id, v.price, v.sale_price)) FROM product_variants v WHERE v.product_id = p.id AND v.is_active) AS price,
            (SELECT min(v.price) FROM product_variants v WHERE v.product_id = p.id AND v.is_active) AS list_price,
            (SELECT ma.storage_key FROM product_media pm JOIN media_assets ma ON ma.id = pm.media_id
              WHERE pm.product_id = p.id ORDER BY pm.sort_order LIMIT 1) AS image_key`;
}

/** Search & browse. Only returns products that can actually be delivered to (or picked up in) the chosen city. */
publicRoutes.get('/search', async (c) => {
  const db = c.get('db');
  // A visitor who comes from Google has not chosen a city yet: he sees what the open cities have, instead of an error.
  const city = await cityFrom(c, !await flagEnabled(db, 'browse_without_city')), cityId = (city?.id as string) ?? null;
  const mode = (c.req.query('mode') ?? 'all') as 'all' | 'local' | 'nationwide';
  if (!['all', 'local', 'nationwide'].includes(mode)) fail('bad_request', 'mode must be all, local or nationwide');
  const areaId = c.req.query('area') && /^[0-9a-f-]{36}$/.test(c.req.query('area')!) ? c.req.query('area')! : null;
  const flags = await allFlags(db, cityId);
  const q = (c.req.query('q') ?? '').trim().slice(0, 100);
  const category = c.req.query('category') ?? null;
  const min = Number(c.req.query('minPrice') ?? '') || null, max = Number(c.req.query('maxPrice') ?? '') || null;
  const sort = c.req.query('sort') ?? (q ? 'relevance' : 'popular');
  const onSale = c.req.query('onSale') === '1';
  const flash = c.req.query('flash') === '1' ? db`AND ${flags.flash_sales}::boolean AND EXISTS (SELECT 1 FROM promotions fp JOIN product_variants fv ON fv.id = fp.variant_id WHERE fv.product_id = p.id
      AND fp.kind = 'flash_sale' AND fp.is_active AND fp.deleted_at IS NULL AND fp.starts_at <= now() AND fp.ends_at > now())` : db``;
  const slugs = (v?: string) => (v ?? '').split(',').filter((x) => /^[a-z0-9-]{1,80}$/.test(x)).slice(0, 20);
  const brands = flags.brand_price_filter ? slugs(c.req.query('brand')) : [], cond = flags.used_items ? c.req.query('condition') ?? '' : '', pta = flags.pta_badge && c.req.query('pta') === '1';
  const facts = db`${brands.length ? db`AND p.brand_id IN (SELECT id FROM brands WHERE slug = ANY(${brands}::text[]))` : db``}
    ${cond === 'new' ? db`AND p.condition = 'new'` : cond === 'used' ? db`AND p.condition <> 'new'` : db``} ${pta ? db`AND p.pta = 'approved'` : db``}`;
  const { limit, offset, page: pg } = page(c);
  const deliverable = city ? deliverableSql(db, { cityId: cityId!, areaId }, flags, city, mode)
    : db`p.status = 'published' AND s.status = 'approved' AND NOT s.new_orders_restricted AND oc.is_visible AND oc.launch_state NOT IN ('paused','coming_soon') AND st.slug <> ALL(${await shopsOutOfGoogle(db)}::text[])`;
  const textFor = (q: string) => q
    ? db`AND (p.search_vector @@ websearch_to_tsquery('simple', ${q}) OR p.title_en ILIKE ${'%' + q + '%'}
              OR p.title_ur ILIKE ${'%' + q + '%'} OR p.search_aliases ILIKE ${'%' + q + '%'})`
    : db``;
  const cat = category
    ? db`AND p.category_id IN (WITH RECURSIVE t AS (SELECT id FROM categories WHERE slug = ${category}
            UNION ALL SELECT ch.id FROM categories ch JOIN t ON ch.parent_id = t.id) SELECT id FROM t)`
    : db``;
  const orderFor = (q: string) => sort === 'price_asc' ? db`price ASC NULLS LAST` : sort === 'price_desc' ? db`price DESC NULLS LAST`
    : sort === 'newest' ? db`p.published_at DESC NULLS LAST` : sort === 'rating' ? db`p.rating_avg DESC, p.rating_count DESC`
    : sort === 'relevance' && q ? db`ts_rank(p.search_vector, websearch_to_tsquery('simple', ${q})) DESC, p.sold_count DESC`
    : db`p.is_local DESC, p.sold_count DESC`;
  const find = (q: string) => db`
    SELECT * FROM (
      SELECT ${productCard(db)}, p.published_at, p.search_vector, coalesce(s.city_id = ${cityId}::uuid, false) AS is_local
        FROM products p JOIN sellers s ON s.id = p.seller_id JOIN stores st ON st.id = p.store_id JOIN cities oc ON oc.id = s.city_id
       WHERE ${deliverable} ${textFor(q)} ${cat} ${flash} ${facts} AND p.deleted_at IS NULL AND st.is_active AND p.category_id NOT IN (SELECT zb_categories_off(${cityId}::uuid))
         AND EXISTS (SELECT 1 FROM product_variants v JOIN inventory i ON i.variant_id = v.id
                      WHERE v.product_id = p.id AND v.is_active AND i.on_hand - i.reserved > 0)
    ) p
     WHERE (${min}::bigint IS NULL OR p.price >= ${min}) AND (${max}::bigint IS NULL OR p.price <= ${max})
       AND (NOT ${onSale}::boolean OR p.price < p.list_price)
     ORDER BY ${orderFor(q)} LIMIT ${limit + 1} OFFSET ${offset}`;
  let rows = await find(q);
  // Nothing found: try again with the nearest words that exist in this marketplace ("chini" → sugar, "chrger" → charger).
  let correctedQuery: string | null = null;
  if (q && rows.length === 0 && pg === 1) {
    const texts = await db`SELECT p.title_en, p.title_ur, p.search_aliases FROM products p
                            WHERE p.status = 'published' AND p.deleted_at IS NULL ORDER BY p.sold_count DESC LIMIT 1000`;
    const better = correctQuery(q, texts.map((t) => `${t.title_en} ${t.title_ur ?? ''} ${t.search_aliases ?? ''}`));
    if (better) { rows = await find(better); if (rows.length) correctedQuery = better; }
  }
  const items = rows.slice(0, limit).map(({ search_vector: _sv, ...r }) => r);
  // what can be chosen in this category: its brands, its price steps, new or used
  let filters = null;
  if (category && pg === 1) {
    const [ca] = await db`SELECT id FROM categories WHERE slug = ${category}`;
    const f = ca ? await categoryFacts(db, ca.id as string) : {};
    const list = f.brand ? await db`SELECT b.slug, b.name, count(*)::int AS n FROM products p JOIN brands b ON b.id = p.brand_id JOIN sellers s ON s.id = p.seller_id JOIN stores st ON st.id = p.store_id JOIN cities oc ON oc.id = s.city_id
        WHERE ${deliverable} ${cat} AND p.deleted_at IS NULL AND st.is_active GROUP BY b.id ORDER BY n DESC, b.name LIMIT 30` : [];
    filters = { brands: list, prices: f.prices ?? [], condition: !!f.condition, pta: !!f.pta };
  }
  return c.json({ filters, items, page: pg, hasMore: rows.length > limit, mode, city: city?.slug ?? null, correctedQuery });
});

publicRoutes.get('/products/:slug', async (c) => {
  const db = c.get('db');
  const city = await cityFrom(c);
  const [p] = await db`SELECT p.*, st.name AS store_name, st.slug AS store_slug, st.is_verified AS store_verified, s.city_id AS origin_city_id,
                              st.opens_at, st.closes_at, st.closed_days, st.is_closed_now,
                              (SELECT b.name FROM brands b WHERE b.id = p.brand_id) AS brand_name, (SELECT b.slug FROM brands b WHERE b.id = p.brand_id) AS brand_slug,
                              ci.name_en AS origin_city_name, c.name_en AS category_name, c.slug AS category_slug, c.returns_allowed, c.return_window_days
                         FROM products p JOIN stores st ON st.id = p.store_id JOIN sellers s ON s.id = p.seller_id
                         JOIN cities ci ON ci.id = s.city_id JOIN categories c ON c.id = p.category_id
                        WHERE p.slug = ${c.req.param('slug')} AND p.status = 'published' AND s.status = 'approved' AND p.deleted_at IS NULL AND st.is_active
                          AND p.category_id NOT IN (SELECT zb_categories_off())`;
  if (!p) fail('not_found', 'Product not found');
  // notes of the people who check items are for the shop, not for everybody
  const { search_vector: _sv, moderation_note: _mn, deleted_at: _da, deleted_by: _db, delete_reason: _dr, publish_at: _pa, unpublish_at: _ua, attributes: _at, opens_at, closes_at, closed_days, is_closed_now, ...rest } = p;
  const product = { ...rest, storeOpen: openState({ opens_at, closes_at, closed_days, is_closed_now } as Hours) };
  const variants = await db`SELECT v.id, v.sku, v.options, v.color_hex, v.price, CASE WHEN zb_unit_price(v.id, v.price, v.sale_price) < v.price THEN zb_unit_price(v.id, v.price, v.sale_price) END AS sale_price, v.image_key,
                                   greatest(0, i.on_hand - i.reserved) AS available
                              FROM product_variants v LEFT JOIN inventory i ON i.variant_id = v.id
                             WHERE v.product_id = ${p.id as string} AND v.is_active ORDER BY v.created_at`;
  const media = await db`SELECT ma.storage_key, pm.kind, pm.variant_id FROM product_media pm JOIN media_assets ma ON ma.id = pm.media_id
                          WHERE pm.product_id = ${p.id as string} ORDER BY pm.sort_order`;
  let delivery: unknown = null;
  if (city && variants[0]) {
    const areaId = c.req.query('area') && /^[0-9a-f-]{36}$/.test(c.req.query('area')!) ? c.req.query('area')! : null;
    delivery = await deliveryOptions(db, variants[0].id as string, { cityId: city.id as string, areaId });
  }
  const flags = await allFlags(db, null, { platform: platformOf(c) });
  const facts = await categoryFacts(db, p.category_id as string), attrs = (p.attributes ?? {}) as Record<string, string>;
  const months = p.warranty_months as number | null;
  const about = {
    warranty: facts.warranty && p.warranty_kind ? { kind: p.warranty_kind, months } : null, pta: facts.pta ? p.pta ?? null : null, condition: facts.condition ? p.condition : null,
    brand: facts.brand && p.brand_name ? { name: p.brand_name, slug: p.brand_slug } : null, specs: (facts.specs ?? []).filter(([k]) => attrs[k]).map(([k, en, ur]) => ({ en, ur, value: attrs[k] })),
  };
  const [next] = flags.upcoming_sales && flags.flash_sales ? await db`SELECT fp.starts_at, min(fp.promo_price) AS price
      FROM promotions fp JOIN product_variants v ON v.id = fp.variant_id WHERE v.product_id = ${p.id as string} AND fp.kind = 'flash_sale' AND fp.is_active AND fp.deleted_at IS NULL AND fp.starts_at > now() AND fp.starts_at < now() + interval '7 days' GROUP BY fp.starts_at ORDER BY fp.starts_at LIMIT 1` : [];
  const offers = await shopOffers(db, p.seller_id as string, p.id as string);
  const returnable = !!(p.returnable && p.returns_allowed && Number(p.return_window_days) > 0);
  const [fl] = await db`SELECT max(fp.ends_at) AS ends_at FROM promotions fp JOIN product_variants v ON v.id = fp.variant_id WHERE v.product_id = ${p.id as string} AND fp.kind = 'flash_sale'
      AND fp.is_active AND fp.deleted_at IS NULL AND fp.starts_at <= now() AND fp.ends_at > now() AND (SELECT enabled FROM feature_flags WHERE key = 'flash_sales')`;
  return c.json({ flashEndsAt: fl?.ends_at ?? null, product, variants, media, deliveryOptions: delivery, about, comingSale: next ?? null, ...offers, returnPolicy: {
    promise: returnable && flags.money_back_promise && flags.returns !== false,
    returnable: p.returnable && p.returns_allowed, windowDays: p.return_window_days } });
});

publicRoutes.get('/products/:slug/reviews', async (c) => {
  const { limit, offset } = page(c);
  const rows = await c.get('db')`SELECT r.id, r.product_rating, r.seller_rating, r.delivery_rating, r.body, r.image_keys, r.seller_response,
                                         r.is_verified_purchase, r.created_at, split_part(u.full_name, ' ', 1) AS reviewer
                                    FROM reviews r JOIN products p ON p.id = r.product_id JOIN users u ON u.id = r.user_id
                                   WHERE p.slug = ${c.req.param('slug')} AND r.status = 'published'
                                   ORDER BY r.created_at DESC LIMIT ${limit} OFFSET ${offset}`;
  return c.json({ reviews: rows });
});

publicRoutes.get('/delivery-options/:variantId', async (c) => {
  const city = await cityFrom(c, true);
  const areaId = c.req.query('area') && /^[0-9a-f-]{36}$/.test(c.req.query('area')!) ? c.req.query('area')! : null;
  const v = c.req.param('variantId');
  if (!/^[0-9a-f-]{36}$/.test(v)) fail('not_found', 'Not found');
  return c.json({ options: await deliveryOptions(c.get('db'), v, { cityId: city!.id as string, areaId }) });
});

/** Delivery choices for a whole cart in one question (the cart asks again whenever the area changes). */
publicRoutes.post('/delivery-options', async (c) => {
  const city = await cityFrom(c, true);
  const b = await body(c, z.object({ variantIds: z.array(uuid).min(1).max(50), areaId: uuid.nullable().optional() }));
  const db = c.get('db');
  const ids = [...new Set(b.variantIds)];
  const all = await Promise.all(ids.map((v) => deliveryOptions(db, v, { cityId: city!.id as string, areaId: b.areaId ?? null })));
  return c.json({ options: Object.fromEntries(ids.map((v, i) => [v, all[i]])) });
});

publicRoutes.get('/stores/:slug', async (c) => {
  const db = c.get('db');
  const [st] = await db`SELECT st.id, st.slug, st.name, st.name_ur, st.description, st.description_ur, st.logo_key, st.banner_key, st.photo_keys, st.notice, st.is_verified,
                               st.is_official, st.show_badge, st.theme, st.is_active,
                               st.pickup_enabled, st.pickup_address, st.pickup_hours, st.rating_avg, st.rating_count,
                               st.opens_at, st.closes_at, st.closed_days, st.is_closed_now,
                               ci.name_en AS city_name, ci.slug AS city_slug, s.status
                          FROM stores st JOIN sellers s ON s.id = st.seller_id JOIN cities ci ON ci.id = s.city_id
                         WHERE st.slug = ${c.req.param('slug')}`;
  if (!st || st.status !== 'approved' || !st.is_active) fail('not_found', 'Store not found');
  const flags = await allFlags(db, null, { platform: platformOf(c) });
  if (st.is_official && !flags.official_store) fail('not_found', 'Store not found');
  if (flags.shop_look === false && !st.is_official) Object.assign(st, { banner_key: null, photo_keys: [], notice: null, theme: {} });
  const { limit, offset } = page(c);
  const products = await db`SELECT ${productCard(db)} FROM products p JOIN sellers s ON s.id = p.seller_id JOIN stores st ON st.id = p.store_id
                             WHERE p.store_id = ${st.id as string} AND p.status = 'published' AND p.deleted_at IS NULL AND p.category_id NOT IN (SELECT zb_categories_off()) ORDER BY p.pinned_at IS NULL, p.pinned_at DESC, p.sold_count DESC LIMIT ${limit} OFFSET ${offset}`;
  const { status: _s, is_active: _a, ...store } = st;
  const [own] = await db`SELECT seller_id FROM stores WHERE id = ${st.id as string}`;
  const [f] = flags.follow_shops ? await db`SELECT count(*)::int AS followers FROM store_follows WHERE store_id = ${st.id as string}` : [];
  const offers = await shopOffers(db, own.seller_id as string);
  return c.json({ follow: f ?? null, coupons: offers.coupons.filter((x) => x.seller_id), deals: offers.deals, store: { ...store, open: openState(st as Hours) }, products });
});
