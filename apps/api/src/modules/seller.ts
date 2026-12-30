// Seller Center API: registration, store, delivery settings, catalog, inventory, bulk import, orders, finance, returns.
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppVars, Db, Principal } from '../env';
import { fail } from '../lib/errors';
import { audit, can, customerRecordSql, flagEnabled, notifyStaff, requireFlag, requirePerm, requireSeller, requireUser, type SellerRole } from '../services/core';
import { openState, type Hours } from '../services/hours';
import { salesReport } from '../services/report';
import { getSetting } from '../services/settings';
import { countedStock, isOfficialVariant } from '../services/official';
import { normalizePhone } from '../services/auth';
import { cancelItemQty, transition, withCodeLimit, type SubStatus } from '../services/orders';
import { commissionStatus, resolveReturn, sellerBalances, submitCommissionPayment } from '../services/finance';
import { body, codeSecret, inTx, patchOf, page, param, paisa, slug as slugSchema, toSlug, type C } from './util';
import { randomDigits } from '../lib/crypto';
import { csv } from '../lib/csv';
import { brandByName, categoryFacts, cleanFacts } from '../services/facts';
import { agreementMissing } from '../services/agreement';

export const sellerRoutes = new Hono<{ Variables: AppVars }>();

export const OFFICIAL_SELLER_ID = 'a0000000-0000-4000-8000-000000000001';
const OWNER: SellerRole[] = ['seller_owner'];
const MANAGERS: SellerRole[] = ['seller_owner', 'seller_manager'];
const CATALOG: SellerRole[] = ['seller_owner', 'seller_manager', 'seller_catalog'];
const ORDERS: SellerRole[] = ['seller_owner', 'seller_manager', 'seller_delivery'];

async function sellerCity(db: Db, sellerId: string): Promise<string> {
  const [s] = await db`SELECT city_id FROM sellers WHERE id = ${sellerId}`;
  if (!s) fail('not_found', 'Store not found');
  return s.city_id as string;
}

/** Access for seller users; Zahi staff with sellers.manage_catalog may also act (audited). */
export async function gate(c: C, roles: SellerRole[], staffPerm?: string): Promise<{ p: Principal; sellerId: string; cityId: string; staff: boolean }> {
  const sellerId = param(c, 'sellerId');
  const cityId = await sellerCity(c.get('db'), sellerId);
  // the Official Store has no outside owner: staff with the Official Store permission run it like their own shop
  if (sellerId === OFFICIAL_SELLER_ID && c.get('principal') && can(c.get('principal')!, 'official_store.manage'))
    return { p: requirePerm(c.get('principal'), 'official_store.manage'), sellerId, cityId, staff: true };
  const p = requireSeller(c.get('principal'), sellerId, roles, staffPerm, cityId);
  const staff = !p.grants.some((g) => g.sellerId === sellerId);
  return { p, sellerId, cityId, staff };
}

// ---------------------------------------------------------------- registration
sellerRoutes.post('/seller/register', async (c) => {
  const p = requireUser(c.get('principal'));
  const b = await body(c, z.object({
    businessName: z.string().trim().min(2).max(120), ownerName: z.string().trim().min(2).max(80), contactPhone: z.string().max(20),
    contactEmail: z.string().email().optional(), businessCategory: z.string().max(80).optional(), cityId: z.string().uuid(),
    areaId: z.string().uuid().optional(), shopAddress: z.string().trim().min(5).max(300), storeName: z.string().trim().min(2).max(80),
    storeSlug: slugSchema.optional(), managementModel: z.enum(['self_managed', 'zahi_managed', 'hybrid']).default('self_managed'),
    latitude: z.number().min(-90).max(90).optional(), longitude: z.number().min(-180).max(180).optional(),
  }).refine((v) => (v.latitude === undefined) === (v.longitude === undefined), { message: 'Send both latitude and longitude', path: ['latitude'] }));
  const r = await inTx(c, async (tx) => {
    if (!(await flagEnabled(tx, 'seller_registration', b.cityId))) fail('feature_disabled', 'Seller registration is closed');
    const [city] = await tx`SELECT seller_registration, name_en FROM cities WHERE id = ${b.cityId}`;
    if (!city) fail('city_unavailable', 'City not found');
    if (!city.seller_registration) fail('feature_disabled', `Seller registration is not open yet in ${city.name_en}`);
    const [dupe] = await tx`SELECT 1 FROM sellers WHERE owner_user_id = ${p.userId} AND city_id = ${b.cityId} AND status NOT IN ('rejected', 'removed')`;
    if (dupe) fail('conflict', 'You already have a store application in this city');
    const [s] = await tx`INSERT INTO sellers (owner_user_id, business_name, owner_name, contact_phone, contact_email, business_category,
        city_id, area_id, shop_address, status, management_model, created_by, latitude, longitude, location_updated_at)
      VALUES (${p.userId}, ${b.businessName}, ${b.ownerName}, ${normalizePhone(b.contactPhone)}, ${b.contactEmail ?? null}, ${b.businessCategory ?? null},
              ${b.cityId}, ${b.areaId ?? null}, ${b.shopAddress}, 'pending_verification', ${b.managementModel}, ${p.userId},
              ${b.latitude ?? null}, ${b.longitude ?? null}, ${b.latitude === undefined ? null : new Date()}) RETURNING id`;
    let storeSlug = b.storeSlug ?? toSlug(b.storeName);
    const [taken] = await tx`SELECT 1 FROM stores WHERE slug = ${storeSlug}`;
    if (taken) storeSlug = `${storeSlug}-${randomDigits(4)}`;
    await tx`INSERT INTO stores (seller_id, slug, name) VALUES (${s.id as string}, ${storeSlug}, ${b.storeName})`;
    // starting values for a new shop come from the Settings Center (a city can have its own)
    const ctx = { cityId: b.cityId };
    await tx`UPDATE sellers SET commission_credit_limit = ${Number(await getSetting(tx, 'seller.default_credit_limit', ctx, 2000000))},
               commission_due_days = ${Number(await getSetting(tx, 'seller.default_commission_due_days', ctx, 7))} WHERE id = ${s.id as string}`;
    await tx`INSERT INTO seller_delivery_settings (seller_id, default_charge) VALUES (${s.id as string}, ${Number(await getSetting(tx, 'delivery.default_seller_charge', ctx, 10000))})`;
    await tx`INSERT INTO user_roles (user_id, role_code, seller_id) VALUES (${p.userId}, 'seller_owner', ${s.id as string})`;
    await notifyStaff(tx, 'alert_new_sellers', 'sellers.view', 'Nayi dukaan ki darkhwast', `${b.businessName}, ${city.name_en}`, '/admin/sellers');
    await audit(tx, p, 'seller.register', 'seller', s.id as string, { sellerId: s.id as string, cityId: b.cityId });
    return { sellerId: s.id, storeSlug, status: 'pending_verification' };
  });
  return c.json(r, 201);
});

sellerRoutes.get('/seller/mine', async (c) => {
  const p = requireUser(c.get('principal'));
  const official = can(p, 'official_store.manage');
  const ids = [...new Set([...p.grants.filter((g) => g.sellerId).map((g) => g.sellerId as string), ...(official ? [OFFICIAL_SELLER_ID] : [])])];
  if (!ids.length) return c.json({ sellers: [] });
  const rows = await c.get('db')`SELECT s.id, s.business_name, s.status, s.city_id, s.new_orders_restricted, s.restriction_reason, s.rejection_reason,
      s.shop_address, s.latitude::float8 AS latitude, s.longitude::float8 AS longitude, st.slug AS store_slug, st.name AS store_name, ci.name_en AS city_name FROM sellers s JOIN stores st ON st.seller_id = s.id
      JOIN cities ci ON ci.id = s.city_id WHERE s.id = ANY(${ids}::uuid[])`;
  return c.json({ sellers: rows.map((r) => ({ ...r, myRoles: official && r.id === OFFICIAL_SELLER_ID ? ['seller_owner'] : p.grants.filter((g) => g.sellerId === r.id).map((g) => g.role), official: r.id === OFFICIAL_SELLER_ID })) });
});

sellerRoutes.get('/seller/:sellerId/dashboard', async (c) => {
  const { sellerId } = await gate(c, ['seller_owner', 'seller_manager', 'seller_catalog', 'seller_delivery'], 'sellers.view');
  const db = c.get('db');
  const [counts] = await db`SELECT
      count(*) FILTER (WHERE status = 'pending')::int AS new_orders,
      count(*) FILTER (WHERE status IN ('confirmed','preparing','ready_for_pickup','assigned_for_delivery','shipped','out_for_delivery'))::int AS in_progress,
      count(*) FILTER (WHERE status IN ('delivered','completed') AND status_changed_at > now() - interval '30 days')::int AS delivered_30d,
      coalesce(sum(items_total) FILTER (WHERE status IN ('delivered','completed') AND status_changed_at > now() - interval '30 days'), 0) AS sales_30d,
      coalesce(sum(items_total) FILTER (WHERE status NOT IN ('cancelled','returned') AND created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Karachi') AT TIME ZONE 'Asia/Karachi'), 0) AS sales_today,
      (SELECT count(*) FROM products p WHERE p.seller_id = ${sellerId} AND p.status = 'published' AND p.deleted_at IS NULL)::int AS products_live,
      (SELECT coalesce(sum(seller_unread), 0) FROM chats ch WHERE ch.seller_id = ${sellerId})::int AS unread_chats
      FROM seller_orders WHERE seller_id = ${sellerId}`;
  const [lowStock] = await db`SELECT count(*)::int AS n FROM inventory i JOIN product_variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id
                               WHERE p.seller_id = ${sellerId} AND p.status = 'published' AND i.on_hand - i.reserved <= i.low_stock_threshold`;
  const [seller] = await db`SELECT status, new_orders_restricted, restriction_reason, commission_free_until FROM sellers WHERE id = ${sellerId}`;
  return c.json({ seller, counts, lowStock: lowStock.n, balances: await sellerBalances(db, sellerId), commission: await commissionStatus(db, sellerId),
    setup: await setupSteps(db, sellerId) });
});

/** Weekly report for a shop: sales, orders, commission, top products, day by day (Pakistan days). */
sellerRoutes.get('/seller/:sellerId/report', async (c) => {
  const { sellerId } = await gate(c, ['seller_owner', 'seller_manager'], 'sellers.view');
  await requireFlag(c.get('db'), 'seller_reports');
  const days = Math.min(90, Math.max(1, Number(c.req.query('days') ?? 7) || 7));
  return c.json(await salesReport(c.get('db'), { sellerId, days }));
});

/** "Getting started" checklist for a shop: each step done or not, in the order a new seller does them. */
async function setupSteps(db: Db, sellerId: string) {
  const [r] = await db`SELECT s.status, s.latitude IS NOT NULL AS located,
      (SELECT count(*) FROM verification_requirements vr WHERE vr.is_required AND NOT EXISTS (SELECT 1 FROM seller_documents d
          WHERE d.seller_id = s.id AND d.doc_type = vr.doc_type AND d.purged_at IS NULL AND d.status IN ('submitted','accepted')))::int AS docs_missing,
      EXISTS (SELECT 1 FROM audit_logs al WHERE al.action = 'seller.delivery_settings' AND al.entity_id::text = s.id::text) AS delivery_saved,
      (SELECT count(*) FROM products p WHERE p.seller_id = s.id AND p.deleted_at IS NULL)::int AS products,
      (SELECT count(*) FROM products p WHERE p.seller_id = s.id AND p.status = 'published' AND p.deleted_at IS NULL)::int AS live_products,
      st.pickup_enabled, s.city_id
    FROM sellers s JOIN stores st ON st.seller_id = s.id WHERE s.id = ${sellerId}`;
  const pickupOn = await flagEnabled(db, 'store_pickup', r.city_id as string, { sellerId });
  return [
    { key: 'documents', done: r.docs_missing === 0 },
    ...(sellerId !== OFFICIAL_SELLER_ID && await flagEnabled(db, 'seller_agreement') ? [{ key: 'agreement', done: !(await agreementMissing(db, sellerId)) }] : []),
    { key: 'approved', done: r.status === 'approved' },
    { key: 'location', done: !!r.located },
    { key: 'delivery', done: !!r.delivery_saved || (!!r.pickup_enabled && pickupOn) },
    { key: 'first_product', done: r.products > 0 },
    { key: 'live', done: r.live_products > 0 },
  ];
}
sellerRoutes.get('/seller/:sellerId/setup', async (c) => {
  const { sellerId } = await gate(c, ['seller_owner', 'seller_manager', 'seller_catalog', 'seller_delivery'], 'sellers.view');
  return c.json({ steps: await setupSteps(c.get('db'), sellerId) });
});

// ---------------------------------------------------------------- store, delivery settings, staff, documents
/** Shop location on the map (owner/manager, or Zahi staff with sellers.manage_catalog, audited). */
sellerRoutes.put('/seller/:sellerId/location', async (c) => {
  const { p, sellerId, staff, cityId } = await gate(c, MANAGERS, 'sellers.manage_catalog');
  const b = await body(c, z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180),
    shopAddress: z.string().trim().min(5).max(300).optional() }));
  const lat = Math.round(b.latitude * 1e6) / 1e6, lng = Math.round(b.longitude * 1e6) / 1e6;
  await c.get('db')`UPDATE sellers SET latitude = ${lat}, longitude = ${lng}, location_updated_at = now(),
      shop_address = coalesce(${b.shopAddress ?? null}, shop_address), updated_at = now() WHERE id = ${sellerId}`;
  await audit(c.get('db'), p, staff ? 'seller.location_by_staff' : 'seller.location', 'seller', sellerId, { sellerId, cityId, after: { latitude: lat, longitude: lng } });
  return c.json({ ok: true, latitude: lat, longitude: lng });
});

sellerRoutes.patch('/seller/:sellerId/store', async (c) => {
  const { p, sellerId, staff, cityId } = await gate(c, MANAGERS, 'sellers.manage_catalog');
  // a picture must be one that was uploaded for this very shop
  const own = z.string().max(200).refine((k) => k.startsWith(`public/sellers/${sellerId}/`) || (sellerId === OFFICIAL_SELLER_ID && k.startsWith('public/platform/')), 'Upload the picture first');
  const b = await body(c, z.object({ name: z.string().trim().min(2).max(80).optional(), nameUr: z.string().max(80).optional(),
    description: z.string().max(2000).optional(), descriptionUr: z.string().max(2000).optional(), logoKey: own.optional(),
    bannerKey: own.nullable().optional(), photoKeys: z.array(own).max(12).optional(), notice: z.string().trim().max(160).optional(),
    color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
    pickupEnabled: z.boolean().optional(), pickupAddress: z.string().max(300).optional(), pickupHours: z.record(z.string(), z.string()).optional() }));
  if (b.bannerKey || b.photoKeys?.length || b.notice || b.color) await requireFlag(c.get('db'), 'shop_look');
  const most = b.photoKeys?.length ? Number(await getSetting(c.get('db'), 'seller.max_shop_photos', {}, 6)) : 0;
  if ((b.photoKeys?.length ?? 0) > most) fail('validation_failed', `A shop can show at most ${most} pictures`);
  await c.get('db')`UPDATE stores SET name = coalesce(${b.name ?? null}, name), name_ur = coalesce(${b.nameUr ?? null}, name_ur),
      description = coalesce(${b.description ?? null}, description), description_ur = coalesce(${b.descriptionUr ?? null}, description_ur),
      logo_key = coalesce(${b.logoKey ?? null}, logo_key), pickup_enabled = coalesce(${b.pickupEnabled ?? null}, pickup_enabled),
      banner_key = CASE WHEN ${b.bannerKey !== undefined} THEN ${b.bannerKey ?? null} ELSE banner_key END,
      photo_keys = coalesce(${b.photoKeys ?? null}::text[], photo_keys),
      notice = CASE WHEN ${b.notice !== undefined} THEN ${b.notice || null} ELSE notice END,
      theme = CASE WHEN ${b.color !== undefined} THEN theme || jsonb_build_object('primary', ${b.color ?? null}::text) ELSE theme END,
      pickup_address = coalesce(${b.pickupAddress ?? null}, pickup_address),
      pickup_hours = coalesce(${b.pickupHours ? c.get('db').json(b.pickupHours as never) : null}, pickup_hours) WHERE seller_id = ${sellerId}`;
  if (staff) await audit(c.get('db'), p, 'store.update_by_staff', 'store', sellerId, { sellerId, cityId, after: b });
  return c.json({ ok: true });
});

/** Current delivery settings, the areas the shop delivers to (with any special charge), and all areas of the shop's city. */
sellerRoutes.get('/seller/:sellerId/delivery', async (c) => {
  const { sellerId, cityId } = await gate(c, MANAGERS, 'sellers.view');
  const db = c.get('db');
  const [settings] = await db`SELECT self_delivery_enabled, default_charge, free_delivery_above, minimum_order, estimated_minutes, working_hours,
      weekly_holidays, paused, daily_capacity, updated_at FROM seller_delivery_settings WHERE seller_id = ${sellerId}`;
  const coverage = await db`SELECT area_id, zone_id, charge FROM seller_delivery_coverage WHERE seller_id = ${sellerId}`;
  const areas = await db`SELECT id, name_en, name_ur, kind FROM areas WHERE city_id = ${cityId} AND is_serviceable AND deleted_at IS NULL ORDER BY name_en`;
  const [store] = await db`SELECT pickup_enabled, pickup_address FROM stores WHERE seller_id = ${sellerId}`;
  return c.json({ settings: settings ?? null, coverage, areas, store });
});

sellerRoutes.put('/seller/:sellerId/delivery-settings', async (c) => {
  const { p, sellerId, cityId } = await gate(c, MANAGERS, 'sellers.manage_catalog');
  const b = await body(c, z.object({ selfDeliveryEnabled: z.boolean(), defaultCharge: paisa, freeDeliveryAbove: paisa.nullable(),
    minimumOrder: paisa, estimatedMinutes: z.number().int().min(10).max(10080), workingHours: z.object({ start: z.string().regex(/^\d\d:\d\d$/), end: z.string().regex(/^\d\d:\d\d$/) }),
    weeklyHolidays: z.array(z.number().int().min(0).max(6)).max(7), paused: z.boolean(), dailyCapacity: z.number().int().positive().nullable(),
    preferredMethods: z.array(z.enum(['seller_delivery', 'zahi_rider', 'courier', 'pickup'])).min(1).optional() }));
  const db = c.get('db');
  await db`INSERT INTO seller_delivery_settings (seller_id, self_delivery_enabled, default_charge, free_delivery_above, minimum_order, estimated_minutes,
      working_hours, weekly_holidays, paused, daily_capacity, updated_at)
    VALUES (${sellerId}, ${b.selfDeliveryEnabled}, ${b.defaultCharge}, ${b.freeDeliveryAbove}, ${b.minimumOrder}, ${b.estimatedMinutes},
            ${db.json(b.workingHours)}, ${b.weeklyHolidays}::int[], ${b.paused}, ${b.dailyCapacity}, now())
    ON CONFLICT (seller_id) DO UPDATE SET self_delivery_enabled = EXCLUDED.self_delivery_enabled, default_charge = EXCLUDED.default_charge,
      free_delivery_above = EXCLUDED.free_delivery_above, minimum_order = EXCLUDED.minimum_order, estimated_minutes = EXCLUDED.estimated_minutes,
      working_hours = EXCLUDED.working_hours, weekly_holidays = EXCLUDED.weekly_holidays, paused = EXCLUDED.paused,
      daily_capacity = EXCLUDED.daily_capacity, updated_at = now()`;
  if (b.preferredMethods) await db`UPDATE sellers SET preferred_delivery_methods = ${b.preferredMethods}::text[] WHERE id = ${sellerId}`;
  await audit(db, p, 'seller.delivery_settings', 'seller', sellerId, { sellerId, cityId, after: b });
  return c.json({ ok: true });
});

sellerRoutes.put('/seller/:sellerId/coverage', async (c) => {
  const { sellerId, cityId } = await gate(c, MANAGERS, 'sellers.manage_catalog');
  const b = await body(c, z.object({ entries: z.array(z.object({ zoneId: z.string().uuid().optional(), areaId: z.string().uuid().optional(),
    charge: paisa.nullable().optional() }).refine((e) => !!e.zoneId !== !!e.areaId, 'Give either a zone or an area')).max(500) }));
  await inTx(c, async (tx) => {
    await tx`DELETE FROM seller_delivery_coverage WHERE seller_id = ${sellerId}`;
    for (const e of b.entries) {
      const [ok] = e.zoneId ? await tx`SELECT 1 FROM delivery_zones WHERE id = ${e.zoneId} AND city_id = ${cityId}`
                            : await tx`SELECT 1 FROM areas WHERE id = ${e.areaId!} AND city_id = ${cityId}`;
      if (!ok) fail('validation_failed', 'Coverage must be inside your own city');
      await tx`INSERT INTO seller_delivery_coverage (seller_id, zone_id, area_id, charge) VALUES (${sellerId}, ${e.zoneId ?? null}, ${e.areaId ?? null}, ${e.charge ?? null})`;
    }
  });
  return c.json({ ok: true, entries: b.entries.length });
});

/** The seller's verification checklist: which documents are needed, and the latest upload of each with its review status. */
sellerRoutes.get('/seller/:sellerId/documents', async (c) => {
  const { sellerId } = await gate(c, OWNER, 'sellers.view');
  const db = c.get('db');
  const requirements = await db`SELECT doc_type, label_en, label_ur, is_required FROM verification_requirements ORDER BY is_required DESC, doc_type`;
  const documents = await db`SELECT DISTINCT ON (doc_type) id, doc_type, status, created_at, reviewed_at FROM seller_documents
                              WHERE seller_id = ${sellerId} AND purged_at IS NULL ORDER BY doc_type, created_at DESC`;
  return c.json({ requirements, documents });
});

sellerRoutes.post('/seller/:sellerId/documents', async (c) => {
  const { p, sellerId } = await gate(c, OWNER);
  const b = await body(c, z.object({ docType: z.enum(['cnic_front', 'cnic_back', 'shop_photo', 'ntn', 'other']), storageKey: z.string().min(5).max(300) }));
  if (!b.storageKey.startsWith(`private/sellers/${sellerId}/`)) fail('validation_failed', 'Upload the document through the secure upload first');
  const [d] = await c.get('db')`INSERT INTO seller_documents (seller_id, doc_type, storage_key) VALUES (${sellerId}, ${b.docType}, ${b.storageKey}) RETURNING id`;
  await audit(c.get('db'), p, 'seller.document_submitted', 'seller_document', d.id as string, { sellerId });
  return c.json({ id: d.id }, 201);
});

sellerRoutes.post('/seller/:sellerId/staff', async (c) => {
  const { p, sellerId } = await gate(c, OWNER);
  await requireFlag(c.get('db'), 'seller_team');
  const b = await body(c, z.object({ phoneOrEmail: z.string().min(5).max(120), role: z.enum(['manager', 'catalog', 'delivery']) }));
  const r = await inTx(c, async (tx) => {
    const key = b.phoneOrEmail.includes('@') ? b.phoneOrEmail.toLowerCase() : normalizePhone(b.phoneOrEmail);
    const [u] = await tx`SELECT id FROM users WHERE phone = ${key} OR email = ${key}`;
    if (!u) fail('not_found', 'Ask this person to create a Zahi Bazaar account first');
    await tx`INSERT INTO seller_staff (seller_id, user_id, staff_role) VALUES (${sellerId}, ${u.id as string}, ${b.role})
             ON CONFLICT (seller_id, user_id) DO UPDATE SET staff_role = EXCLUDED.staff_role, is_active = true`;
    await tx`DELETE FROM user_roles WHERE user_id = ${u.id as string} AND seller_id = ${sellerId} AND role_code <> 'seller_owner'`;
    await tx`INSERT INTO user_roles (user_id, role_code, seller_id, granted_by) VALUES (${u.id as string}, ${'seller_' + b.role}, ${sellerId}, ${p.userId})`;
    await audit(tx, p, 'seller.staff_added', 'seller', sellerId, { sellerId, after: { userId: u.id, role: b.role } });
    return { userId: u.id };
  });
  return c.json(r, 201);
});

sellerRoutes.delete('/seller/:sellerId/staff/:userId', async (c) => {
  const { p, sellerId } = await gate(c, OWNER);
  const userId = param(c, 'userId');
  await inTx(c, async (tx) => {
    await tx`UPDATE seller_staff SET is_active = false WHERE seller_id = ${sellerId} AND user_id = ${userId}`;
    await tx`DELETE FROM user_roles WHERE user_id = ${userId} AND seller_id = ${sellerId} AND role_code <> 'seller_owner'`;
    await audit(tx, p, 'seller.staff_removed', 'seller', sellerId, { sellerId, after: { userId } });
  });
  return c.json({ ok: true });
});

sellerRoutes.post('/seller/:sellerId/appeals', async (c) => {
  const { sellerId } = await gate(c, OWNER);
  const b = await body(c, z.object({ subject: z.string().min(3).max(150), message: z.string().min(5).max(3000) }));
  const [a] = await c.get('db')`INSERT INTO seller_appeals (seller_id, subject, message) VALUES (${sellerId}, ${b.subject}, ${b.message}) RETURNING id`;
  await notifyStaff(c.get('db'), 'alert_support', 'support.handle', 'Dukaandar ki appeal', b.subject, '/admin/support');
  return c.json({ id: a.id }, 201);
});

// ---------------------------------------------------------------- catalog
const variantSchema = z.object({
  sku: z.string().trim().min(1).max(60), barcode: z.string().max(60).optional(), options: z.record(z.string(), z.string().max(40)).default({}),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), price: paisa.refine((v) => v > 0, 'Price must be above zero'),
  salePrice: paisa.nullable().optional(), stock: z.number().int().min(0).max(1_000_000).default(0), lowStockThreshold: z.number().int().min(0).max(10000).optional(),
}).refine((v) => v.salePrice == null || v.salePrice <= v.price, 'Sale price cannot be above the price');

const productSchema = z.object({
  categoryId: z.string().uuid(), brandId: z.string().uuid().optional(), titleEn: z.string().trim().min(3).max(150), titleUr: z.string().max(150).optional(),
  descriptionEn: z.string().max(10000).optional(), descriptionUr: z.string().max(10000).optional(), searchAliases: z.string().max(300).optional(),
  condition: z.enum(['new', 'used', 'refurbished']).default('new'), warranty: z.string().max(200).optional(),
  brandName: z.string().trim().max(60).optional(), warrantyKind: z.enum(['company', 'shop', 'none']).nullable().optional(), warrantyMonths: z.number().int().min(1).max(240).nullable().optional(), pta: z.enum(['approved', 'not_approved']).nullable().optional(), returnable: z.boolean().default(true),
  attributes: z.record(z.string(), z.unknown()).default({}), allowSellerDelivery: z.boolean().default(true), allowCourier: z.boolean().default(false),
  allowPickup: z.boolean().default(true), allowRider: z.boolean().default(true), codAllowed: z.boolean().default(true),
  weightGrams: z.number().int().min(1).max(100_000).optional(),
  publishAt: z.string().datetime().nullable().optional(), unpublishAt: z.string().datetime().nullable().optional(), seoTitle: z.string().max(70).optional(), seoDescription: z.string().max(170).optional(),
  variants: z.array(variantSchema).min(1).max(100),
});

/** Does this listing wait for approval? Settings Center: product.require_moderation (can differ per shop or category). Restricted categories always wait. */
async function needsReview(db: Db, sellerId: string, categoryId: string): Promise<boolean> {
  if (sellerId === OFFICIAL_SELLER_ID) return false;   // the owner does not have to approve his own items
  const [cat] = await db`SELECT is_restricted FROM categories WHERE id = ${categoryId}`;
  return !!cat?.is_restricted || Boolean(await getSetting(db, 'product.require_moderation', { sellerId, categoryId }, true));
}
/** An approved listing with a future start time is kept hidden until then; the scheduled job shows it. */
export const liveStatus = (publishAt: unknown) => (publishAt && new Date(publishAt as string) > new Date() ? 'archived' : 'published');

export async function checkCategory(db: Db, categoryId: string, sellerId: string) {
  const [cat] = await db`SELECT is_prohibited, is_active, returns_allowed FROM categories WHERE id = ${categoryId}`;
  if (!cat || !cat.is_active) fail('validation_failed', 'Category not found');
  if (cat.is_prohibited) fail('validation_failed', 'Products in this category cannot be listed on Zahi Bazaar');
  const [off] = await db`SELECT 1 FROM city_categories cc JOIN sellers s ON s.city_id = cc.city_id
                          WHERE s.id = ${sellerId} AND cc.category_id = ${categoryId} AND NOT cc.enabled`;
  if (off) fail('validation_failed', 'This category is not open in your city yet');
  return cat;
}

async function createProduct(tx: Db, p: Principal, sellerId: string, b: z.infer<typeof productSchema>) {
  const cat = await checkCategory(tx, b.categoryId, sellerId);
  const [store] = await tx`SELECT id FROM stores WHERE seller_id = ${sellerId}`;
  const facts = await categoryFacts(tx, b.categoryId), f = cleanFacts(facts, b);
  const brandId = b.brandId ?? (facts.brand && b.brandName ? await brandByName(tx, b.brandName) : null);
  const slugBase = toSlug(b.titleEn);
  const [prod] = await tx`INSERT INTO products (seller_id, store_id, category_id, brand_id, slug, title_en, title_ur, description_en, description_ur,
      search_aliases, condition, warranty, returnable, attributes, allow_seller_delivery, allow_courier, allow_pickup, allow_rider, cod_allowed,
      weight_grams, seo_title, seo_description, publish_at, unpublish_at, warranty_kind, warranty_months, pta)
    VALUES (${sellerId}, ${store.id as string}, ${b.categoryId}, ${brandId}, ${`${slugBase}-${randomDigits(6)}`}, ${b.titleEn}, ${b.titleUr ?? null},
      ${b.descriptionEn ?? null}, ${b.descriptionUr ?? null}, ${b.searchAliases ?? null}, ${f.condition ?? 'new'}, ${b.warranty ?? null},
      ${b.returnable && (cat.returns_allowed as boolean)}, ${tx.json((f.attributes ?? {}) as never)}, ${b.allowSellerDelivery}, ${b.allowCourier}, ${b.allowPickup},
      ${b.allowRider}, ${b.codAllowed}, ${b.weightGrams ?? Number(await getSetting(tx, 'courier.default_weight_grams', {}, 500))}, ${b.seoTitle ?? null}, ${b.seoDescription ?? null},
      ${b.publishAt ?? null}, ${b.unpublishAt ?? null}, ${f.warrantyKind ?? null}, ${f.warrantyMonths}, ${f.pta ?? null}) RETURNING id, slug`;
  for (const v of b.variants) await addVariant(tx, p, prod.id as string, v);
  return prod;
}

async function addVariant(tx: Db, p: Principal, productId: string, v: z.infer<typeof variantSchema>) {
  const [dupe] = await tx`SELECT 1 FROM product_variants pv JOIN products pr ON pr.id = pv.product_id
                           WHERE pv.sku = ${v.sku} AND pr.seller_id = (SELECT seller_id FROM products WHERE id = ${productId})`;
  if (dupe) fail('conflict', `SKU ${v.sku} is already used in your store`);
  const [row] = await tx`INSERT INTO product_variants (product_id, sku, barcode, options, color_hex, price, sale_price)
    VALUES (${productId}, ${v.sku}, ${v.barcode ?? null}, ${tx.json(v.options as never)}, ${v.colorHex ?? null}, ${v.price}, ${v.salePrice ?? null}) RETURNING id`;
  await tx`INSERT INTO inventory (variant_id, on_hand, low_stock_threshold) VALUES (${row.id as string}, ${v.stock}, ${v.lowStockThreshold ?? Number(await getSetting(tx, 'product.low_stock_default', {}, 5))})`;
  if (v.stock > 0) await tx`INSERT INTO inventory_movements (variant_id, kind, qty_delta, reason, actor_id)
                            VALUES (${row.id as string}, 'stock_in', ${v.stock}, 'initial stock', ${p.userId})`;
  if (await isOfficialVariant(tx, row.id as string)) await countedStock(tx, row.id as string, v.stock, p.userId, 'initial stock');
  return row.id as string;
}

sellerRoutes.get('/seller/:sellerId/products', async (c) => {
  const { sellerId } = await gate(c, CATALOG, 'sellers.view');
  const { limit, offset } = page(c);
  const status = c.req.query('status') ?? null;
  const rows = await c.get('db')`SELECT p.id, p.slug, p.title_en, p.status, p.moderation_note, p.updated_at, p.pinned_at IS NOT NULL AS pinned,
      (SELECT json_agg(json_build_object('id', v.id, 'sku', v.sku, 'price', v.price, 'salePrice', v.sale_price, 'onHand', i.on_hand, 'reserved', i.reserved, 'options', v.options))
         FROM product_variants v LEFT JOIN inventory i ON i.variant_id = v.id WHERE v.product_id = p.id) AS variants
      , (SELECT ma.storage_key FROM product_media pm JOIN media_assets ma ON ma.id = pm.media_id WHERE pm.product_id = p.id ORDER BY pm.sort_order LIMIT 1) AS image_key
      FROM products p WHERE p.seller_id = ${sellerId} AND p.deleted_at IS NULL AND (${status}::text IS NULL OR p.status = ${status})
      ORDER BY p.updated_at DESC LIMIT ${limit} OFFSET ${offset}`;
  const photos = sellerId !== OFFICIAL_SELLER_ID && await flagEnabled(c.get('db'), 'product_photo_rule') ? Number(await getSetting(c.get('db'), 'product.min_photos', {}, 1)) : 0;
  return c.json({ products: rows, minPhotos: photos });
});

sellerRoutes.post('/seller/:sellerId/products', async (c) => {
  const { p, sellerId, staff, cityId } = await gate(c, CATALOG, 'sellers.manage_catalog');
  const b = await body(c, productSchema);
  const prod = await inTx(c, async (tx) => {
    const r = await createProduct(tx, p, sellerId, b);
    await audit(tx, p, staff ? 'product.create_by_staff' : 'product.create', 'product', r.id as string, { sellerId, cityId });
    return r;
  });
  return c.json(prod, 201);
});

sellerRoutes.patch('/seller/:sellerId/products/:productId', async (c) => {
  const { p, sellerId, staff, cityId } = await gate(c, CATALOG, 'sellers.manage_catalog');
  const productId = param(c, 'productId');
  const b = await body(c, patchOf(productSchema.omit({ variants: true })));
  await inTx(c, async (tx) => {
    const [cur] = await tx`SELECT status, category_id, title_en FROM products WHERE id = ${productId} AND seller_id = ${sellerId} FOR UPDATE`;
    if (!cur) fail('not_found', 'Product not found');
    if (b.categoryId) await checkCategory(tx, b.categoryId, sellerId);
    // content edits to a live listing send it back to review; price/stock edits are on variants and stay live
    const contentKeys = ['categoryId', 'brandId', 'brandName', 'warrantyKind', 'warrantyMonths', 'pta', 'titleEn', 'titleUr', 'descriptionEn', 'descriptionUr', 'searchAliases', 'warranty', 'attributes', 'condition', 'seoTitle', 'seoDescription'];
    const content = contentKeys.some((k) => (b as Record<string, unknown>)[k] !== undefined);
    const review = content && await needsReview(tx, sellerId, (b.categoryId ?? cur.category_id) as string);
    const back = review && (cur.status === 'published' || cur.status === 'rejected') ? 'pending_review' : cur.status;
    // the facts of the item (brand, warranty, PTA, new or used, specifications) are sent together
    if (['brandName', 'warrantyKind', 'warrantyMonths', 'pta', 'condition', 'attributes', 'categoryId'].some((k) => (b as Record<string, unknown>)[k] !== undefined)) {
      const [o] = await tx`SELECT condition, warranty_kind, warranty_months, pta, attributes, brand_id FROM products WHERE id = ${productId}`;
      const facts = await categoryFacts(tx, (b.categoryId ?? cur.category_id) as string);
      const f = cleanFacts(facts, { condition: b.condition ?? o.condition as string, warrantyKind: b.warrantyKind === undefined ? o.warranty_kind as string | null : b.warrantyKind,
        warrantyMonths: b.warrantyMonths === undefined ? o.warranty_months as number | null : b.warrantyMonths, pta: b.pta === undefined ? o.pta as string | null : b.pta, attributes: b.attributes ?? o.attributes as Record<string, unknown> });
      const brand = b.brandName === undefined ? o.brand_id as string | null : facts.brand ? await brandByName(tx, b.brandName) : null;
      await tx`UPDATE products SET condition = ${f.condition ?? 'new'}, warranty_kind = ${f.warrantyKind ?? null}, warranty_months = ${f.warrantyMonths}, pta = ${f.pta ?? null}, attributes = ${tx.json((f.attributes ?? {}) as never)}, brand_id = ${brand} WHERE id = ${productId}`;
    }
    await tx`UPDATE products SET category_id = coalesce(${b.categoryId ?? null}, category_id), title_en = coalesce(${b.titleEn ?? null}, title_en),
        title_ur = coalesce(${b.titleUr ?? null}, title_ur), description_en = coalesce(${b.descriptionEn ?? null}, description_en),
        description_ur = coalesce(${b.descriptionUr ?? null}, description_ur), search_aliases = coalesce(${b.searchAliases ?? null}, search_aliases),
        warranty = coalesce(${b.warranty ?? null}, warranty), returnable = coalesce(${b.returnable ?? null}, returnable),
        allow_seller_delivery = coalesce(${b.allowSellerDelivery ?? null}, allow_seller_delivery), allow_courier = coalesce(${b.allowCourier ?? null}, allow_courier),
        allow_pickup = coalesce(${b.allowPickup ?? null}, allow_pickup), allow_rider = coalesce(${b.allowRider ?? null}, allow_rider),
        cod_allowed = coalesce(${b.codAllowed ?? null}, cod_allowed), weight_grams = coalesce(${b.weightGrams ?? null}, weight_grams),
        seo_title = coalesce(${b.seoTitle ?? null}, seo_title), seo_description = coalesce(${b.seoDescription ?? null}, seo_description),
        publish_at = CASE WHEN ${b.publishAt !== undefined} THEN ${b.publishAt ?? null}::timestamptz ELSE publish_at END,
        unpublish_at = CASE WHEN ${b.unpublishAt !== undefined} THEN ${b.unpublishAt ?? null}::timestamptz ELSE unpublish_at END,
        status = ${back}, updated_at = now() WHERE id = ${productId}`;
    if (back === 'pending_review' && cur.status !== back) await notifyStaff(tx, 'alert_products', 'products.moderate', 'Badla hua saman check karein', (b.titleEn ?? cur.title_en) as string, '/admin/products');
    await audit(tx, p, staff ? 'product.update_by_staff' : 'product.update', 'product', productId, { sellerId, cityId, after: b });
  });
  return c.json({ ok: true });
});

sellerRoutes.post('/seller/:sellerId/products/:productId/submit', async (c) => {
  const { sellerId } = await gate(c, CATALOG, 'sellers.manage_catalog');
  const db = c.get('db');
  const [s] = await db`SELECT status FROM sellers WHERE id = ${sellerId}`;
  const [cur] = await db`SELECT category_id, publish_at FROM products WHERE id = ${param(c, 'productId')} AND seller_id = ${sellerId} AND deleted_at IS NULL`;
  if (!cur) fail('not_found', 'Product not found');
  const min = sellerId !== OFFICIAL_SELLER_ID && await flagEnabled(db, 'product_photo_rule') ? Number(await getSetting(db, 'product.min_photos', {}, 1)) : 0;
  if (min) {
    const [n] = await db`SELECT count(*)::int AS n FROM product_media WHERE product_id = ${param(c, 'productId')}`;
    if (Number(n.n) < min) fail('validation_failed', `Is saman ki kam se kam ${min} tasveer zaroori hai. Abhi ${n.n} hai.`);
  }
  // with "review new products" switched off, a listing of an approved shop goes live at once (or at its chosen time)
  const direct = s.status === 'approved' && !(await needsReview(db, sellerId, cur.category_id as string));
  const to = !direct ? 'pending_review' : liveStatus(cur.publish_at);
  const [r] = await db`UPDATE products SET status = ${to}, published_at = CASE WHEN ${direct} THEN coalesce(published_at, now()) ELSE published_at END, updated_at = now()
                                 WHERE id = ${param(c, 'productId')} AND seller_id = ${sellerId} AND status IN ('draft','rejected') RETURNING id, title_en`;
  if (!r) fail('conflict', 'Only draft or rejected products can be submitted');
  if (direct) return c.json({ status: to });
  await notifyStaff(db, 'alert_products', 'products.moderate', 'Naya saman check karein', r.title_en as string, '/admin/products');
  return c.json({ status: 'pending_review', note: s.status === 'approved' ? undefined : 'Products go live after your store is approved' });
});

sellerRoutes.post('/seller/:sellerId/products/:productId/archive', async (c) => {
  const { sellerId } = await gate(c, CATALOG, 'sellers.manage_catalog');
  await c.get('db')`UPDATE products SET status = 'archived', updated_at = now() WHERE id = ${param(c, 'productId')} AND seller_id = ${sellerId} AND deleted_at IS NULL`;
  return c.json({ ok: true });
});

/** Shows a hidden product again: one that was live before goes straight back live (nothing in it changed); others go to review. */
sellerRoutes.post('/seller/:sellerId/products/:productId/unarchive', async (c) => {
  const { sellerId } = await gate(c, CATALOG, 'sellers.manage_catalog');
  const [r] = await c.get('db')`UPDATE products SET status = CASE WHEN published_at IS NOT NULL THEN 'published' ELSE 'draft' END, updated_at = now()
                                 WHERE id = ${param(c, 'productId')} AND seller_id = ${sellerId} AND status = 'archived' AND deleted_at IS NULL RETURNING status`;
  if (!r) fail('conflict', 'Only a hidden product can be shown again');
  return c.json({ status: r.status });
});

/** Full product for the edit screen: texts, category, prices, stock and photos. */
sellerRoutes.get('/seller/:sellerId/products/:productId', async (c) => {
  const { sellerId } = await gate(c, CATALOG, 'sellers.view');
  const db = c.get('db');
  const [prod] = await db`SELECT condition, warranty_kind, warranty_months, pta, attributes, (SELECT name FROM brands b WHERE b.id = products.brand_id) AS brand_name, id, slug, status, title_en, title_ur, description_en, description_ur, category_id, moderation_note, allow_courier, publish_at, unpublish_at,
      published_at IS NOT NULL AS was_live FROM products WHERE id = ${param(c, 'productId')} AND seller_id = ${sellerId} AND deleted_at IS NULL`;
  if (!prod) fail('not_found', 'Product not found');
  const variants = await db`SELECT v.id, v.sku, v.barcode, v.price, v.sale_price, v.is_active, v.options, i.on_hand, i.reserved FROM product_variants v
                             LEFT JOIN inventory i ON i.variant_id = v.id WHERE v.product_id = ${prod.id as string} ORDER BY v.created_at`;
  const images = await db`SELECT pm.id, ma.storage_key FROM product_media pm JOIN media_assets ma ON ma.id = pm.media_id
                           WHERE pm.product_id = ${prod.id as string} ORDER BY pm.sort_order, pm.id`;
  return c.json({ product: prod, variants, images });
});

/** Removes a product from the shop. Past orders keep their own copy of it; a product in an open order cannot be removed yet. */
sellerRoutes.delete('/seller/:sellerId/products/:productId', async (c) => {
  const { p, sellerId, cityId } = await gate(c, CATALOG, 'sellers.manage_catalog');
  const productId = param(c, 'productId');
  await inTx(c, async (tx) => {
    const [prod] = await tx`SELECT id FROM products WHERE id = ${productId} AND seller_id = ${sellerId} AND deleted_at IS NULL FOR UPDATE`;
    if (!prod) fail('not_found', 'Product not found');
    const [open] = await tx`SELECT count(*)::int AS n FROM order_items oi JOIN product_variants v ON v.id = oi.variant_id
        JOIN seller_orders so ON so.id = oi.seller_order_id
       WHERE v.product_id = ${productId} AND so.status NOT IN ('delivered','completed','cancelled','returned')`;
    if ((open.n as number) > 0) fail('conflict', 'This product is in an open order. Finish or cancel that order first, or hide the product for now.');
    await tx`UPDATE products SET deleted_at = now(), status = 'archived', updated_at = now() WHERE id = ${productId}`;
    await audit(tx, p, 'product.delete', 'product', productId, { sellerId, cityId });
  });
  return c.json({ ok: true });
});

sellerRoutes.delete('/seller/:sellerId/products/:productId/media/:pmId', async (c) => {
  const { sellerId } = await gate(c, CATALOG, 'sellers.manage_catalog');
  const [r] = await c.get('db')`DELETE FROM product_media pm USING products p WHERE pm.id = ${param(c, 'pmId')} AND pm.product_id = p.id
                                 AND p.id = ${param(c, 'productId')} AND p.seller_id = ${sellerId} RETURNING pm.id`;
  if (!r) fail('not_found', 'Photo not found');
  return c.json({ ok: true });
});

/** Shop details the owner can change: contact mobile and shop address (the shop name shown to customers is on the store). */
sellerRoutes.patch('/seller/:sellerId/profile', async (c) => {
  const { p, sellerId, cityId } = await gate(c, OWNER);
  const b = await body(c, z.object({ contactPhone: z.string().max(20).optional(), shopAddress: z.string().trim().min(5).max(300).optional(),
    contactEmail: z.string().email().nullable().optional() }));
  await c.get('db')`UPDATE sellers SET contact_phone = coalesce(${b.contactPhone ? normalizePhone(b.contactPhone) : null}, contact_phone),
      shop_address = coalesce(${b.shopAddress ?? null}, shop_address),
      contact_email = CASE WHEN ${b.contactEmail === undefined} THEN contact_email ELSE ${b.contactEmail ?? null} END, updated_at = now() WHERE id = ${sellerId}`;
  await audit(c.get('db'), p, 'seller.profile', 'seller', sellerId, { sellerId, cityId, after: b });
  return c.json({ ok: true });
});

sellerRoutes.get('/seller/:sellerId/shop', async (c) => {
  const { sellerId } = await gate(c, MANAGERS, 'sellers.view');
  const [r] = await c.get('db')`SELECT s.business_name, s.owner_name, s.contact_phone, s.contact_email, s.shop_address, st.name, st.name_ur, st.slug,
      st.description, st.description_ur, st.logo_key, st.banner_key, st.photo_keys, st.notice, st.theme->>'primary' AS color, st.pickup_enabled, st.pickup_address,
      to_char(st.opens_at, 'HH24:MI') AS opens_at, to_char(st.closes_at, 'HH24:MI') AS closes_at, st.closed_days, st.is_closed_now
      FROM sellers s JOIN stores st ON st.seller_id = s.id WHERE s.id = ${sellerId}`;
  return c.json({ shop: r, open: openState(r as Hours) });
});

/** Opening hours and the "closed for now" switch. A closed shop takes no new orders; customers see when it opens. */
sellerRoutes.put('/seller/:sellerId/hours', async (c) => {
  const { p, sellerId } = await gate(c, MANAGERS, 'sellers.manage_catalog');
  const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 09:00');
  const b = await body(c, z.object({ opensAt: hhmm.nullable().optional(), closesAt: hhmm.nullable().optional(),
    closedDays: z.array(z.number().int().min(0).max(6)).max(6).optional(), closedNow: z.boolean().optional() }));
  if ((b.opensAt == null) !== (b.closesAt == null) && (b.opensAt !== undefined || b.closesAt !== undefined))
    fail('validation_failed', 'Give both the opening and the closing time, or leave both empty for open all day');
  const db = c.get('db');
  const [r] = await db`UPDATE stores SET
      opens_at = CASE WHEN ${b.opensAt !== undefined} THEN ${b.opensAt ?? null}::time ELSE opens_at END,
      closes_at = CASE WHEN ${b.closesAt !== undefined} THEN ${b.closesAt ?? null}::time ELSE closes_at END,
      closed_days = coalesce(${b.closedDays ?? null}::smallint[], closed_days),
      is_closed_now = coalesce(${b.closedNow ?? null}, is_closed_now)
    WHERE seller_id = ${sellerId} RETURNING to_char(opens_at, 'HH24:MI') AS opens_at, to_char(closes_at, 'HH24:MI') AS closes_at, closed_days, is_closed_now`;
  if (!r) fail('not_found', 'Shop not found');
  await audit(db, p, 'store.hours', 'seller', sellerId, { sellerId, after: r });
  return c.json({ hours: r, open: openState(r as Hours) });
});

sellerRoutes.post('/seller/:sellerId/products/:productId/variants', async (c) => {
  const { p, sellerId } = await gate(c, CATALOG, 'sellers.manage_catalog');
  const v = await body(c, variantSchema);
  const id = await inTx(c, async (tx) => {
    const [prod] = await tx`SELECT 1 FROM products WHERE id = ${param(c, 'productId')} AND seller_id = ${sellerId}`;
    if (!prod) fail('not_found', 'Product not found');
    return addVariant(tx, p, param(c, 'productId'), v);
  });
  return c.json({ id }, 201);
});

sellerRoutes.patch('/seller/:sellerId/variants/:variantId', async (c) => {
  const { p, sellerId } = await gate(c, CATALOG, 'sellers.manage_catalog');
  const b = await body(c, z.object({ price: paisa.optional(), salePrice: paisa.nullable().optional(), isActive: z.boolean().optional(),
    sku: z.string().trim().min(1).max(60).optional(), barcode: z.string().trim().max(60).nullable().optional() }));
  await inTx(c, async (tx) => {
    const [v] = await tx`SELECT v.price, v.sale_price, v.sku, v.barcode FROM product_variants v JOIN products p ON p.id = v.product_id
                          WHERE v.id = ${param(c, 'variantId')} AND p.seller_id = ${sellerId} FOR UPDATE OF v`;
    if (!v) fail('not_found', 'Variant not found');
    const price = b.price ?? (v.price as number);
    const sale = b.salePrice === undefined ? (v.sale_price as number | null) : b.salePrice;
    if (price <= 0 || (sale != null && sale > price)) fail('validation_failed', 'Sale price cannot be above the price');
    await tx`UPDATE product_variants SET price = ${price}, sale_price = ${sale}, is_active = coalesce(${b.isActive ?? null}, is_active),
              sku = ${b.sku ?? (v.sku as string)}, barcode = ${b.barcode === undefined ? (v.barcode as string | null) : b.barcode || null} WHERE id = ${param(c, 'variantId')}`;
    await audit(tx, p, 'variant.price_change', 'product_variant', param(c, 'variantId'), { sellerId, before: v, after: { price, sale, sku: b.sku ?? v.sku, barcode: b.barcode === undefined ? v.barcode : b.barcode } });
  });
  return c.json({ ok: true });
});

sellerRoutes.post('/seller/:sellerId/inventory/:variantId/adjust', async (c) => {
  const { p, sellerId } = await gate(c, CATALOG, 'sellers.manage_catalog');
  const b = await body(c, z.object({ delta: z.number().int().min(-1_000_000).max(1_000_000).refine((d) => d !== 0), reason: z.string().trim().min(2).max(200),
    kind: z.enum(['stock_in', 'adjustment', 'damage']).default('adjustment') }));
  const r = await inTx(c, async (tx) => {
    const [inv] = await tx`SELECT i.* FROM inventory i JOIN product_variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id
                            WHERE i.variant_id = ${param(c, 'variantId')} AND p.seller_id = ${sellerId} FOR UPDATE OF i`;
    if (!inv) fail('not_found', 'Variant not found');
    const next = (inv.on_hand as number) + b.delta;
    if (next < (inv.reserved as number)) fail('validation_failed', `Stock cannot go below the ${inv.reserved} units reserved for open orders`);
    await tx`UPDATE inventory SET on_hand = ${next}, damaged = damaged + ${b.kind === 'damage' ? Math.abs(b.delta) : 0}, updated_at = now() WHERE variant_id = ${inv.variant_id as string}`;
    await tx`INSERT INTO inventory_movements (variant_id, kind, qty_delta, reason, actor_id) VALUES (${inv.variant_id as string}, ${b.kind}, ${b.delta}, ${b.reason}, ${p.userId})`;
    if (await isOfficialVariant(tx, inv.variant_id as string)) await countedStock(tx, inv.variant_id as string, b.delta, p.userId, b.reason, b.kind === 'damage');
    return { onHand: next, available: next - (inv.reserved as number) };
  });
  return c.json(r);
});

/**
 * Bulk import (CSV). Columns: category_slug,title_en,title_ur,sku,price,sale_price,stock,weight_grams,description_en
 * Every row is validated first; nothing is written unless all rows are valid. Rows become drafts.
 */
sellerRoutes.post('/seller/:sellerId/products/import', async (c) => {
  const { p, sellerId } = await gate(c, CATALOG, 'sellers.manage_catalog');
  await requireFlag(c.get('db'), 'product_import');
  const b = await body(c, z.object({ csv: z.string().min(10).max(2_000_000) }));
  const rows = parseCsv(b.csv);
  const header = rows.shift()?.map((h) => h.trim().toLowerCase()) ?? [];
  const need = ['category_slug', 'title_en', 'sku', 'price', 'stock'];
  const missing = need.filter((h) => !header.includes(h));
  if (missing.length) fail('validation_failed', `Missing columns: ${missing.join(', ')}`);
  if (rows.length > 2000) fail('validation_failed', 'At most 2000 rows per file');
  const col = (r: string[], k: string) => (header.indexOf(k) >= 0 ? (r[header.indexOf(k)] ?? '').trim() : '');
  const db = c.get('db');
  const cats = Object.fromEntries((await db`SELECT slug, id, is_prohibited FROM categories WHERE is_active`).map((x) => [x.slug as string, x]));
  const errors: { row: number; error: string }[] = [];
  const parsed: z.infer<typeof productSchema>[] = [];
  const skus = new Set<string>();
  rows.forEach((r, i) => {
    if (r.every((x) => !x.trim())) return;
    const cat = cats[col(r, 'category_slug')];
    if (!cat) return errors.push({ row: i + 2, error: 'Unknown category_slug' });
    if (cat.is_prohibited) return errors.push({ row: i + 2, error: 'Prohibited category' });
    const sku = col(r, 'sku');
    if (skus.has(sku)) return errors.push({ row: i + 2, error: 'Duplicate SKU in file' });
    skus.add(sku);
    const rupees = (s: string) => (s === '' ? null : Math.round(Number(s) * 100));
    const res = productSchema.safeParse({
      categoryId: cat.id, titleEn: col(r, 'title_en'), titleUr: col(r, 'title_ur') || undefined, descriptionEn: col(r, 'description_en') || undefined,
      weightGrams: col(r, 'weight_grams') ? Number(col(r, 'weight_grams')) : undefined,
      variants: [{ sku, price: rupees(col(r, 'price')), salePrice: rupees(col(r, 'sale_price')), stock: Number(col(r, 'stock') || 0) }],
    });
    if (!res.success) return errors.push({ row: i + 2, error: res.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ') });
    parsed.push(res.data);
  });
  if (errors.length) return c.json({ imported: 0, errors }, 422);
  const created = await inTx(c, async (tx) => {
    const out: string[] = [];
    for (const pr of parsed) out.push((await createProduct(tx, p, sellerId, pr)).id as string);
    await audit(tx, p, 'product.bulk_import', 'seller', sellerId, { sellerId, after: { count: out.length } });
    return out;
  });
  return c.json({ imported: created.length, errors: [] }, 201);
});

export function parseCsv(text: string): string[][] {
  const out: string[][] = []; let row: string[] = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); out.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  return out;
}

// ---------------------------------------------------------------- orders
sellerRoutes.get('/seller/:sellerId/orders', async (c) => {
  const { sellerId } = await gate(c, ORDERS, 'orders.view_all');
  const { limit, offset } = page(c);
  const status = c.req.query('status') ?? null;
  const rows = await c.get('db')`SELECT so.id, so.sub_number, so.status, so.delivery_method, so.items_total, so.shipping_charge, so.cod_amount,
      so.created_at, o.order_number, o.payment_method, coalesce(o.address_snapshot->>'recipientName', o.address_snapshot->>'name') AS customer_name, o.address_snapshot->>'phone' AS customer_phone,
      o.address_snapshot->>'line1' AS address_line, o.address_snapshot->>'landmark' AS landmark, ar.name_en AS area_name,
      (SELECT json_agg(json_build_object('title', oi.title_snapshot, 'options', oi.options_snapshot, 'qty', oi.qty - oi.cancelled_qty, 'unit', oi.unit_price, 'total', oi.line_total,
          'image', (SELECT ma.storage_key FROM product_variants v JOIN product_media pm ON pm.product_id = v.product_id JOIN media_assets ma ON ma.id = pm.media_id WHERE v.id = oi.variant_id ORDER BY pm.sort_order LIMIT 1)))
         FROM order_items oi WHERE oi.seller_order_id = so.id) AS items,
      -- how this customer's earlier orders ended, on all of Zahi Bazaar: two numbers only, never where or what
      ${customerRecordSql(c.get('db'))},
      EXISTS (SELECT 1 FROM seller_blocks sb WHERE sb.seller_id = so.seller_id AND sb.customer_id = o.customer_id) AS blocked,
      (SELECT da.assignee_user_id FROM delivery_assignments da JOIN shipments sh ON sh.id = da.shipment_id WHERE sh.seller_order_id = so.id AND da.assignee_type = 'seller_staff' AND da.status <> 'reassigned' ORDER BY da.created_at DESC LIMIT 1) AS staff_id
      FROM seller_orders so JOIN orders o ON o.id = so.order_id LEFT JOIN areas ar ON ar.id = o.dest_area_id
      WHERE so.seller_id = ${sellerId} AND (${status}::text IS NULL OR so.status = ${status})
      ORDER BY so.created_at DESC LIMIT ${limit} OFFSET ${offset}`;
  return c.json({ orders: rows });
});

/** "No more orders from this customer": the shop's own decision, for its own shop only. Undone the same way. */
sellerRoutes.post('/seller/:sellerId/orders/:soId/block', async (c) => {
  const { p, sellerId, cityId } = await gate(c, MANAGERS);
  const b = await body(c, z.object({ blocked: z.boolean() })), db = c.get('db');
  if (b.blocked) await requireFlag(db, 'customer_block');
  const [o] = await db`SELECT o.customer_id FROM seller_orders so JOIN orders o ON o.id = so.order_id WHERE so.id = ${param(c, 'soId')} AND so.seller_id = ${sellerId}`;
  if (!o?.customer_id) fail('not_found', 'Order not found');
  if (b.blocked) await db`INSERT INTO seller_blocks (seller_id, customer_id) VALUES (${sellerId}, ${o!.customer_id as string}) ON CONFLICT DO NOTHING`;
  else await db`DELETE FROM seller_blocks WHERE seller_id = ${sellerId} AND customer_id = ${o!.customer_id as string}`;
  await audit(db, p, b.blocked ? 'seller.block_customer' : 'seller.unblock_customer', 'user', o!.customer_id as string, { sellerId, cityId });
  return c.json({ blocked: b.blocked });
});

/** The shop's best items stand first on its page. */
sellerRoutes.post('/seller/:sellerId/products/:productId/pin', async (c) => {
  const { sellerId } = await gate(c, CATALOG);
  const b = await body(c, z.object({ pinned: z.boolean() })), db = c.get('db'), id = param(c, 'productId'); let most = 8;
  if (b.pinned && Number((await db`SELECT count(*)::int AS n FROM products WHERE seller_id = ${sellerId} AND pinned_at IS NOT NULL AND deleted_at IS NULL AND id <> ${id}`)[0].n) >= (most = Number(await getSetting(db, 'seller.max_first_items', {}, 8))))
    fail('conflict', `${most} items are already first. Take one down before adding another.`);
  const [r] = await db`UPDATE products SET pinned_at = ${b.pinned ? db`now()` : null} WHERE id = ${id} AND seller_id = ${sellerId} AND deleted_at IS NULL RETURNING id`;
  if (!r) fail('not_found', 'Product not found');
  return c.json({ pinned: b.pinned });
});

sellerRoutes.get('/seller/:sellerId/orders/:soId', async (c) => {
  const { sellerId } = await gate(c, ORDERS, 'orders.view_all');
  const db = c.get('db');
  const [so] = await db`SELECT so.*, o.order_number, o.payment_method, o.address_snapshot, o.placed_at FROM seller_orders so JOIN orders o ON o.id = so.order_id
                         WHERE so.id = ${param(c, 'soId')} AND so.seller_id = ${sellerId}`;
  if (!so) fail('not_found', 'Order not found');
  const items = await db`SELECT id, title_snapshot, options_snapshot, sku_snapshot, unit_price, qty, line_total, discount_amount, commission_amount, cancelled_qty, returned_qty
                          FROM order_items WHERE seller_order_id = ${so.id as string}`;
  const events = await db`SELECT from_status, to_status, event, note, created_at FROM order_events WHERE seller_order_id = ${so.id as string} ORDER BY created_at`;
  const assignments = await db`SELECT da.id, da.assignee_type, da.status, u.full_name FROM delivery_assignments da JOIN shipments sh ON sh.id = da.shipment_id
                                JOIN users u ON u.id = da.assignee_user_id WHERE sh.seller_order_id = ${so.id as string} ORDER BY da.created_at`;
  return c.json({ order: so, items, events, assignments });
});

const SELLER_ALLOWED: SubStatus[] = ['confirmed', 'preparing', 'ready_for_pickup', 'assigned_for_delivery', 'shipped', 'out_for_delivery',
  'delivered', 'cancelled', 'delivery_failed', 'returned'];

sellerRoutes.post('/seller/:sellerId/orders/:soId/status', async (c) => {
  const { p, sellerId } = await gate(c, ORDERS);
  const b = await body(c, z.object({ to: z.enum(SELLER_ALLOWED as [SubStatus, ...SubStatus[]]), code: z.string().regex(/^\d{4,6}$/).optional(),
    note: z.string().max(300).optional(), failedReason: z.string().max(200).optional() }));
  const soId = param(c, 'soId');
  const [mine] = await c.get('db')`SELECT 1 FROM seller_orders WHERE id = ${soId} AND seller_id = ${sellerId}`;
  if (!mine) fail('not_found', 'Order not found');
  const go = () => inTx(c, async (tx) => {
    const [so] = await tx`SELECT delivery_method FROM seller_orders WHERE id = ${soId} AND seller_id = ${sellerId}`;
    if (so.delivery_method === 'courier' && ['delivered'].includes(b.to)) fail('forbidden', 'Courier deliveries are confirmed from courier tracking');
    if (so.delivery_method === 'zahi_rider' && ['out_for_delivery', 'delivered', 'delivery_failed'].includes(b.to))
      fail('forbidden', 'Zahi rider deliveries are updated by the rider');
    return transition(tx, codeSecret(c), soId, p, { to: b.to, code: b.code, note: b.note, failedReason: b.failedReason });
  });
  return c.json(await (b.to === 'delivered' ? withCodeLimit(c.get('db'), soId, p.userId, go) : go()));
});

sellerRoutes.post('/seller/:sellerId/orders/:soId/assign', async (c) => {
  const { p, sellerId } = await gate(c, ['seller_owner', 'seller_manager']);
  const b = await body(c, z.object({ staffUserId: z.string().uuid() }));
  const soId = param(c, 'soId');
  const r = await inTx(c, async (tx) => {
    const [so] = await tx`SELECT so.delivery_method, so.status, sh.id AS shipment_id FROM seller_orders so JOIN shipments sh ON sh.seller_order_id = so.id
                           WHERE so.id = ${soId} AND so.seller_id = ${sellerId}`;
    if (!so) fail('not_found', 'Order not found');
    if (so.delivery_method !== 'seller_delivery') fail('validation_failed', 'Only seller-delivery orders are assigned to your staff');
    const [staff] = await tx`SELECT 1 FROM user_roles WHERE user_id = ${b.staffUserId} AND seller_id = ${sellerId}
                              AND role_code IN ('seller_owner','seller_manager','seller_delivery')`;
    if (!staff) fail('validation_failed', 'This person is not delivery staff of your store');
    await tx`UPDATE delivery_assignments SET status = 'reassigned', updated_at = now() WHERE shipment_id = ${so.shipment_id as string} AND status IN ('assigned','picked_up')`;
    const [a] = await tx`INSERT INTO delivery_assignments (shipment_id, assignee_type, assignee_user_id, assigned_by)
                         VALUES (${so.shipment_id as string}, 'seller_staff', ${b.staffUserId}, ${p.userId}) RETURNING id`;
    await tx`UPDATE shipments SET status = 'assigned' WHERE id = ${so.shipment_id as string} AND status = 'pending'`;
    if (so.status === 'confirmed') await transition(tx, codeSecret(c), soId, p, { to: 'preparing' });   // the order goes through every step
    if (['confirmed', 'preparing'].includes(so.status as string))
      await transition(tx, codeSecret(c), soId, p, { to: 'assigned_for_delivery', note: 'Assigned to delivery staff' });
    return { assignmentId: a.id };
  });
  return c.json(r, 201);
});

sellerRoutes.post('/seller/:sellerId/items/:itemId/cancel', async (c) => {
  const { p, sellerId } = await gate(c, ['seller_owner', 'seller_manager']);
  const b = await body(c, z.object({ qty: z.number().int().min(1) }));
  return c.json(await inTx(c, async (tx) => {
    const [it] = await tx`SELECT 1 FROM order_items oi JOIN seller_orders so ON so.id = oi.seller_order_id WHERE oi.id = ${param(c, 'itemId')} AND so.seller_id = ${sellerId}`;
    if (!it) fail('not_found', 'Item not found');
    return cancelItemQty(tx, param(c, 'itemId'), b.qty, p);
  }));
});

// ---------------------------------------------------------------- finance
sellerRoutes.get('/seller/:sellerId/finance', async (c) => {
  const { sellerId } = await gate(c, MANAGERS, 'finance.view');
  const db = c.get('db');
  const settlements = await db`SELECT id, status, payable_before, receivable_before, netted_amount, payout_amount, payout_reference, created_at, paid_at
                                FROM settlements WHERE seller_id = ${sellerId} ORDER BY created_at DESC LIMIT 50`;
  const payments = await db`SELECT id, amount, method, reference, status, note, created_at FROM commission_payments WHERE seller_id = ${sellerId} ORDER BY created_at DESC LIMIT 50`;
  const entries = await db`SELECT t.kind, t.memo, t.posted_at, e.debit, e.credit, a.code FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.txn_id
                            JOIN financial_accounts a ON a.id = e.account_id
                           WHERE a.code IN (${'seller:' + sellerId + ':payable'}, ${'seller:' + sellerId + ':commission_receivable'})
                           ORDER BY t.posted_at DESC LIMIT 100`;
  const accounts = await flagEnabled(db, 'commission_accounts') ? await db`SELECT id, kind, holder_name, account_no, bank_name, note FROM payment_accounts WHERE is_active AND deleted_at IS NULL ORDER BY kind, created_at` : [];
  return c.json({ balances: await sellerBalances(db, sellerId), commission: await commissionStatus(db, sellerId), settlements, payments, statement: entries, accounts,
    receiptNeeded: await flagEnabled(db, 'commission_receipt_required') });
});

sellerRoutes.post('/seller/:sellerId/commission-payments', async (c) => {
  const { p, sellerId } = await gate(c, OWNER);
  const b = await body(c, z.object({ amount: paisa.refine((v) => v > 0), method: z.enum(['bank_transfer', 'jazzcash', 'easypaisa', 'cash']),
    reference: z.string().max(100).optional(), receiptKey: z.string().max(300).optional() }));
  const id = await inTx(c, (tx) => submitCommissionPayment(tx, p, sellerId, b));
  return c.json({ id, status: 'submitted', note: 'Finance will verify this payment before it is applied.' }, 201);
});

// ---------------------------------------------------------------- returns (seller first response)
sellerRoutes.get('/seller/:sellerId/returns', async (c) => {
  const { sellerId } = await gate(c, MANAGERS, 'orders.view_all');
  return c.json({ returns: await c.get('db')`SELECT rr.*, so.sub_number,
        (SELECT json_agg(json_build_object('title', oi.title_snapshot, 'qty', ri.qty, 'price', oi.unit_price)) FROM return_items ri JOIN order_items oi ON oi.id = ri.order_item_id WHERE ri.return_id = rr.id) AS items,
        (SELECT rf.status FROM refunds rf WHERE rf.return_id = rr.id LIMIT 1) AS refund_status, (SELECT rf.amount FROM refunds rf WHERE rf.return_id = rr.id LIMIT 1) AS refund_amount
      FROM return_requests rr JOIN seller_orders so ON so.id = rr.seller_order_id
                                              WHERE so.seller_id = ${sellerId} ORDER BY rr.created_at DESC LIMIT 100` });
});

sellerRoutes.post('/seller/:sellerId/returns/:returnId/respond', async (c) => {
  const { p, sellerId } = await gate(c, MANAGERS);
  const b = await body(c, z.object({ accept: z.boolean(), note: z.string().max(500).optional(), restock: z.boolean().optional(),
    refundMethod: z.enum(['manual', 'bank_transfer', 'jazzcash', 'easypaisa', 'cash']).optional() }));
  return c.json(await inTx(c, async (tx) => {
    const [r] = await tx`SELECT rr.status FROM return_requests rr JOIN seller_orders so ON so.id = rr.seller_order_id
                          WHERE rr.id = ${param(c, 'returnId')} AND so.seller_id = ${sellerId} FOR UPDATE OF rr`;
    if (!r) fail('not_found', 'Return not found');
    if (r.status !== 'requested') fail('conflict', 'This return is no longer waiting for your answer');
    if (b.accept) return resolveReturn(tx, p, param(c, 'returnId'), { approve: true, note: b.note, restock: b.restock, refundMethod: b.refundMethod, fundedBy: 'seller' });
    // a seller rejection goes to Zahi support for a final decision; the customer is never left with only the seller's no
    await tx`UPDATE return_requests SET status = 'support_review', seller_response = ${b.note ?? null}, updated_at = now() WHERE id = ${param(c, 'returnId')}`;
    return { status: 'support_review' };
  }));
});

sellerRoutes.post('/seller/:sellerId/reviews/:reviewId/respond', async (c) => {
  const { sellerId } = await gate(c, MANAGERS);
  const b = await body(c, z.object({ response: z.string().trim().min(2).max(1000) }));
  const [r] = await c.get('db')`UPDATE reviews SET seller_response = ${b.response} WHERE id = ${param(c, 'reviewId')} AND seller_id = ${sellerId} RETURNING id`;
  if (!r) fail('not_found', 'Review not found');
  return c.json({ ok: true });
});

/** Settings Center: marketing.max_discount_bps is the highest % any coupon may give. */
export async function checkCouponLimit(db: Db, bps: number | undefined, cityId?: string | null) {
  const max = Number(await getSetting(db, 'marketing.max_discount_bps', { cityId }, 5000));
  if (bps && bps > max) fail('validation_failed', `A coupon can give at most ${max / 100}% off (Settings Center)`);
}
sellerRoutes.post('/seller/:sellerId/coupons', async (c) => {
  const { p, sellerId, cityId } = await gate(c, OWNER);
  const b = await body(c, z.object({ code: z.string().trim().min(3).max(30).regex(/^[A-Za-z0-9_-]+$/), kind: z.enum(['percentage', 'fixed', 'free_delivery']),
    valueBps: z.number().int().min(1).max(9000).optional(), valueAmount: paisa.optional(), maxDiscount: paisa.optional(), minOrder: paisa.default(0),
    isPublic: z.boolean().default(false), usageLimit: z.number().int().positive().optional(), perUserLimit: z.number().int().min(1).max(10).default(1),
    startsAt: z.string().datetime().optional(), endsAt: z.string().datetime().optional() }));
  if (b.kind === 'percentage' && !b.valueBps) fail('validation_failed', 'Percentage is required');
  if (b.kind === 'fixed' && !b.valueAmount) fail('validation_failed', 'Amount is required');
  if (!(await flagEnabled(c.get('db'), 'coupons', cityId))) fail('feature_disabled', 'Coupons are not enabled');
  await checkCouponLimit(c.get('db'), b.valueBps, cityId);
  const [r] = await c.get('db')`INSERT INTO coupons (code, funded_by, seller_id, city_id, kind, value_bps, value_amount, max_discount, min_order, usage_limit, per_user_limit, starts_at, ends_at, is_public)
    VALUES (${b.code}, 'seller', ${sellerId}, ${cityId}, ${b.kind}, ${b.valueBps ?? null}, ${b.valueAmount ?? null}, ${b.maxDiscount ?? null}, ${b.minOrder},
            ${b.usageLimit ?? null}, ${b.perUserLimit}, ${b.startsAt ?? null}, ${b.endsAt ?? null}, ${b.isPublic}) RETURNING id`;
  await audit(c.get('db'), p, 'coupon.create', 'coupon', r.id as string, { sellerId, cityId });
  return c.json({ id: r.id }, 201);
});

/** The shop's own coupons, with an on/off switch. */
sellerRoutes.get('/seller/:sellerId/coupons', async (c) => {
  const { sellerId } = await gate(c, MANAGERS, 'coupons.manage');
  return c.json({ coupons: await c.get('db')`SELECT id, code, kind, value_bps, value_amount, max_discount, min_order, usage_limit, per_user_limit, used_count, ends_at, is_active, is_public, created_at
      FROM coupons WHERE seller_id = ${sellerId} AND source = 'manual' AND deleted_at IS NULL ORDER BY is_active DESC, created_at DESC LIMIT 100` });
});
sellerRoutes.patch('/seller/:sellerId/coupons/:couponId', async (c) => {
  const { p, sellerId, cityId } = await gate(c, OWNER);
  const b = await body(c, z.object({ isActive: z.boolean() }));
  const [r] = await c.get('db')`UPDATE coupons SET is_active = ${b.isActive} WHERE id = ${param(c, 'couponId')} AND seller_id = ${sellerId} AND deleted_at IS NULL RETURNING id`;
  if (!r) fail('not_found', 'Coupon not found');
  await audit(c.get('db'), p, b.isActive ? 'coupon.on' : 'coupon.off', 'coupon', r.id as string, { sellerId, cityId });
  return c.json({ ok: true });
});
sellerRoutes.get('/seller/:sellerId/staff', async (c) => {
  const { sellerId } = await gate(c, MANAGERS, 'sellers.view');
  return c.json({ staff: await c.get('db')`SELECT ur.user_id, ur.role_code, u.full_name, u.phone FROM user_roles ur JOIN users u ON u.id = ur.user_id
      WHERE ur.seller_id = ${sellerId} ORDER BY ur.role_code = 'seller_owner' DESC, u.full_name` });
});
sellerRoutes.get('/seller/:sellerId/appeals', async (c) => {
  const { sellerId } = await gate(c, OWNER, 'sellers.view');
  return c.json({ appeals: await c.get('db')`SELECT id, subject, message, status, response, created_at FROM seller_appeals WHERE seller_id = ${sellerId} ORDER BY created_at DESC LIMIT 50` });
});
sellerRoutes.get('/seller/:sellerId/reviews', async (c) => {
  const { sellerId } = await gate(c, MANAGERS, 'sellers.view');
  return c.json({ reviews: await c.get('db')`SELECT r.id, r.product_rating, r.seller_rating, r.delivery_rating, r.body, r.seller_response, r.created_at, p.title_en, p.slug, split_part(u.full_name, ' ', 1) AS reviewer
      FROM reviews r JOIN products p ON p.id = r.product_id JOIN users u ON u.id = r.user_id WHERE r.seller_id = ${sellerId} AND r.status = 'published' ORDER BY r.created_at DESC LIMIT 100` });
});
/** The shop's products as a CSV file, in the same columns the import reads. */
sellerRoutes.get('/seller/:sellerId/products-export', async (c) => {
  const { p, sellerId } = await gate(c, CATALOG, 'sellers.manage_catalog');
  const rows = await c.get('db')`SELECT ca.slug AS category_slug, p.title_en, p.title_ur, v.sku, (v.price / 100.0)::float8 AS price, (v.sale_price / 100.0)::float8 AS sale_price, i.on_hand AS stock,
        p.weight_grams, p.description_en, p.status FROM products p JOIN product_variants v ON v.product_id = p.id JOIN categories ca ON ca.id = p.category_id LEFT JOIN inventory i ON i.variant_id = v.id
      WHERE p.seller_id = ${sellerId} AND p.deleted_at IS NULL ORDER BY p.title_en, v.sku LIMIT 10000`;
  await audit(c.get('db'), p, 'product.export', 'seller', sellerId, { sellerId, after: { rows: rows.length } });
  c.header('Content-Type', 'text/csv; charset=utf-8');
  return c.body('\ufeff' + csv(rows));
});

// ---------------------------------------------------------------- flash sales of the shop's own products
sellerRoutes.get('/seller/:sellerId/flash-sales', async (c) => {
  const { sellerId } = await gate(c, CATALOG, 'sellers.view');
  return c.json({ sales: await c.get('db')`SELECT p.id AS product_id, p.title_en, min(pr.promo_price) AS promo_price, min(v.price) AS price, pr.starts_at, pr.ends_at, pr.starts_at <= now() AS running
      FROM promotions pr JOIN product_variants v ON v.id = pr.variant_id JOIN products p ON p.id = v.product_id
     WHERE p.seller_id = ${sellerId} AND pr.kind = 'flash_sale' AND pr.is_active AND pr.deleted_at IS NULL AND pr.ends_at > now() GROUP BY p.id, pr.starts_at, pr.ends_at ORDER BY pr.starts_at` });
});
/** A lower price for some hours or days, on every size of a product. The usual price comes back by itself. */
sellerRoutes.post('/seller/:sellerId/products/:productId/flash-sale', async (c) => {
  const { p, sellerId, cityId } = await gate(c, ['seller_owner', 'seller_manager'], 'sellers.manage_catalog');
  const productId = param(c, 'productId');
  const b = await body(c, z.object({ percentOff: z.number().int().min(1).max(90), startsAt: z.string().datetime().optional(), endsAt: z.string().datetime() }));
  const from = b.startsAt ? new Date(b.startsAt) : new Date(), to = new Date(b.endsAt);
  if (to <= from || to.getTime() <= Date.now()) fail('validation_failed', 'The sale must end after it starts');
  if (to.getTime() - from.getTime() > 31 * 86_400_000) fail('validation_failed', 'A flash sale can run for at most 31 days');
  await checkCouponLimit(c.get('db'), b.percentOff * 100, cityId);
  return c.json(await inTx(c, async (tx) => {
    if (!(await flagEnabled(tx, 'flash_sales', cityId, { sellerId }))) fail('feature_disabled', 'Flash sales are switched off');
    const vs = await tx`SELECT v.id, coalesce(v.sale_price, v.price) AS price FROM product_variants v JOIN products p ON p.id = v.product_id WHERE p.id = ${productId} AND p.seller_id = ${sellerId} AND p.deleted_at IS NULL AND v.is_active`;
    if (!vs.length) fail('not_found', 'Product not found');
    await tx`UPDATE promotions SET is_active = false WHERE kind = 'flash_sale' AND is_active AND variant_id = ANY(${vs.map((v) => v.id as string)}::uuid[])`;
    for (const v of vs) await tx`INSERT INTO promotions (kind, seller_id, product_id, variant_id, promo_price, funded_by, starts_at, ends_at)
      VALUES ('flash_sale', ${sellerId}, ${productId}, ${v.id as string}, ${Math.max(100, Math.round((Number(v.price) * (100 - b.percentOff)) / 10_000) * 100)}, 'seller', ${from}, ${to})`;
    await audit(tx, p, 'flash_sale.created', 'product', productId, { sellerId, cityId, after: b });
    return { ok: true, items: vs.length };
  }), 201);
});
sellerRoutes.delete('/seller/:sellerId/products/:productId/flash-sale', async (c) => {
  const { p, sellerId, cityId } = await gate(c, ['seller_owner', 'seller_manager'], 'sellers.manage_catalog');
  const productId = param(c, 'productId');
  await c.get('db')`UPDATE promotions SET is_active = false WHERE kind = 'flash_sale' AND is_active AND variant_id IN (SELECT v.id FROM product_variants v JOIN products p ON p.id = v.product_id WHERE p.id = ${productId} AND p.seller_id = ${sellerId})`;
  await audit(c.get('db'), p, 'flash_sale.ended', 'product', productId, { sellerId, cityId });
  return c.json({ ok: true });
});
/** A copy of a product to change a little: same texts, prices and photos, no stock, saved as a draft. */
sellerRoutes.post('/seller/:sellerId/products/:productId/duplicate', async (c) => {
  const { p, sellerId, cityId } = await gate(c, CATALOG, 'sellers.manage_catalog');
  const from = param(c, 'productId');
  return c.json(await inTx(c, async (tx) => {
    const tag = randomDigits(5);
    const [n] = await tx`INSERT INTO products (seller_id, store_id, category_id, brand_id, slug, title_en, title_ur, description_en, description_ur, search_aliases, condition, warranty, returnable, attributes,
          allow_seller_delivery, allow_courier, allow_pickup, allow_rider, cod_allowed, weight_grams, seo_title, seo_description, warranty_kind, warranty_months, pta)
      SELECT seller_id, store_id, category_id, brand_id, left(slug, 60) || '-' || ${tag}, left(title_en, 140) || ' (copy)', title_ur, description_en, description_ur, search_aliases, condition, warranty, returnable, attributes,
          allow_seller_delivery, allow_courier, allow_pickup, allow_rider, cod_allowed, weight_grams, seo_title, seo_description, warranty_kind, warranty_months, pta
        FROM products WHERE id = ${from} AND seller_id = ${sellerId} AND deleted_at IS NULL RETURNING id`;
    if (!n) fail('not_found', 'Product not found');
    const vs = await tx`INSERT INTO product_variants (product_id, sku, barcode, options, color_hex, price, sale_price)
      SELECT ${n.id as string}, left(sku, 50) || '-' || ${tag}, NULL, options, color_hex, price, sale_price FROM product_variants WHERE product_id = ${from} AND is_active ORDER BY created_at RETURNING id`;
    for (const v of vs) await tx`INSERT INTO inventory (variant_id, on_hand) VALUES (${v.id as string}, 0)`;
    await tx`INSERT INTO product_media (product_id, media_id, sort_order) SELECT ${n.id as string}, media_id, sort_order FROM product_media WHERE product_id = ${from}`;
    await audit(tx, p, 'product.duplicate', 'product', n.id as string, { sellerId, cityId, before: { from } });
    return { id: n.id };
  }), 201);
});
