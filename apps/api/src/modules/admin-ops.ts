// Marketplace operations for Super Admin, Admin staff, Finance, Support and City Managers.
// City Managers are limited on the server to records of their assigned city (requirePerm with the record's city).
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppVars, Principal } from '../env';
import { AppError, fail } from '../lib/errors';
import type { Db } from '../env';
import { allFlags, audit, can, citiesFor, enqueueJob, flagEnabled, notify, notifyStaff, requirePerm, requireReauth, requireUser } from '../services/core';
import { transition, type SubStatus } from '../services/orders';
import * as fin from '../services/finance';
import { trialBalance } from '../services/ledger';
import { announceRates, createRule, stopRule } from '../services/commission';
import { cashFull } from '../services/riders';
import { bumpRevision } from '../services/config';
import { normalizePhone, revokeAllSessions, staffResetCode } from '../services/auth';
import { salesReport } from '../services/report';
import { agreementMissing, lastSignature } from '../services/agreement';
import { factsSchema } from '../services/facts';
import { purgeOlder } from '../services/papers';
import { getSetting } from '../services/settings';
import { checkCouponLimit, liveStatus } from './seller';
import { body, inTx, patchOf, page, param, paisa, slug, uuid, codeSecret, type C } from './util';

export const adminOpsRoutes = new Hono<{ Variables: AppVars }>();
adminOpsRoutes.use('*', async (c, next) => {
  const p = requireUser(c.get('principal'));
  if (!p.grants.some((g) => !g.sellerId && !['customer', 'rider'].includes(g.role))) throw new AppError('forbidden', 'Staff only');
  await next();
});
const reason = z.string().trim().min(3).max(500);
const scopeList = (c: C, perm: string) => { const s = citiesFor(c.get('principal'), perm); return s === 'all' ? null : s; };

// ---------------------------------------------------------------- dashboard
adminOpsRoutes.get('/dashboard', async (c) => {
  const p = c.get('principal') as Principal;
  const cities = scopeList(c, 'orders.view_all') ?? null;
  if (cities && cities.length === 0 && !can(p, 'reports.view')) fail('forbidden', 'You do not have permission for this action');
  const db = c.get('db');
  const [o] = await db`SELECT count(*)::int AS orders_today, coalesce(sum(items_total),0)::bigint AS gmv_today,
                              coalesce(sum(commission_total) FILTER (WHERE status <> 'cancelled'),0)::bigint AS commission_today,
                              count(*) FILTER (WHERE status = 'pending')::int AS pending
                         FROM seller_orders WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Karachi') AT TIME ZONE 'Asia/Karachi'
                          AND (${cities}::uuid[] IS NULL OR origin_city_id = ANY(${cities}::uuid[]))`;
  const [q] = await db`SELECT (SELECT count(*) FROM sellers WHERE status = 'pending_verification' AND (${cities}::uuid[] IS NULL OR city_id = ANY(${cities}::uuid[])))::int AS sellers_waiting,
                              (SELECT count(*) FROM products p JOIN sellers s ON s.id = p.seller_id WHERE p.status = 'pending_review' AND p.deleted_at IS NULL
                                 AND (${cities}::uuid[] IS NULL OR s.city_id = ANY(${cities}::uuid[])))::int AS products_waiting,
                              (SELECT count(*) FROM return_requests WHERE status IN ('requested','support_review'))::int AS returns_open,
                              (SELECT count(*) FROM support_tickets WHERE status IN ('open','assigned') AND (${cities}::uuid[] IS NULL OR city_id = ANY(${cities}::uuid[])))::int AS tickets_open,
                              (SELECT count(*) FROM fraud_flags WHERE status = 'open')::int AS fraud_open,
                              (SELECT count(DISTINCT review_id) FROM review_reports WHERE status = 'open')::int AS reviews_reported,
                              (SELECT count(*) FROM seller_orders WHERE seller_id = 'a0000000-0000-4000-8000-000000000001' AND status = 'pending' AND (${cities}::uuid[] IS NULL OR origin_city_id = ANY(${cities}::uuid[])))::int AS official_new_orders,
                              (SELECT count(*) FROM commission_payments WHERE status = 'submitted')::int AS commission_payments_waiting`;
  // the latest orders for the "Aaj" screen
  const latest = await db`SELECT so.id, so.order_id, so.sub_number, so.status, so.items_total + so.shipping_charge AS total, so.created_at,
        st.name AS store_name, coalesce(u.full_name, o.guest_contact->>'name') AS customer
      FROM seller_orders so JOIN orders o ON o.id = so.order_id JOIN stores st ON st.id = so.store_id
      LEFT JOIN users u ON u.id = o.customer_id
     WHERE (${cities}::uuid[] IS NULL OR so.origin_city_id = ANY(${cities}::uuid[]))
     ORDER BY so.created_at DESC LIMIT 8`;
  return c.json({ ...o, ...q, scope: cities ?? 'all', latest });
});

/** Weekly (or N-day) report for the owner: sales, commission, top products and top shops. */
adminOpsRoutes.get('/report', async (c) => {
  const mine = scopeList(c, 'reports.view'), one = c.req.query('cityId');   // a city manager gets the report of the own city only
  if ((mine && mine.length === 0) || (one && mine && !mine.includes(one))) fail('forbidden', 'You do not have permission for this action');
  if (one && !z.string().uuid().safeParse(one).success) fail('validation_failed', 'Choose a city from the list');
  const days = Math.min(90, Math.max(1, Number(c.req.query('days') ?? 7) || 7));
  return c.json(await salesReport(c.get('db'), { days, cities: one ? [one] : mine }));
});

// ---------------------------------------------------------------- coupons paid by Zahi Bazaar (platform)
const couponSchema = z.object({ code: z.string().trim().min(3).max(30).regex(/^[A-Za-z0-9_-]+$/, 'Use letters and numbers only, like KPT10'),
  kind: z.enum(['percentage', 'fixed', 'free_delivery']), valueBps: z.number().int().min(1).max(9000).optional(), valueAmount: paisa.optional(),
  maxDiscount: paisa.optional(), minOrder: paisa.default(0), usageLimit: z.number().int().positive().optional(), perUserLimit: z.number().int().min(1).max(10).default(1),
  firstOrderOnly: z.boolean().default(false), isPublic: z.boolean().default(false), cityId: uuid.optional(), endsAt: z.string().datetime().optional() });
adminOpsRoutes.get('/coupons', async (c) => {
  requirePerm(c.get('principal'), 'coupons.manage');
  return c.json({ coupons: await c.get('db')`SELECT c.id, c.code, c.funded_by, c.kind, c.value_bps, c.value_amount, c.max_discount, c.min_order, c.usage_limit,
      c.per_user_limit, c.used_count, c.is_welcome, c.is_public, c.ends_at, c.is_active, c.created_at, ci.name_en AS city_name, s.business_name
    FROM coupons c LEFT JOIN cities ci ON ci.id = c.city_id LEFT JOIN sellers s ON s.id = c.seller_id WHERE c.source = 'manual' ORDER BY c.is_active DESC, c.created_at DESC LIMIT 200` });
});
adminOpsRoutes.post('/coupons', async (c) => {
  const p = requirePerm(c.get('principal'), 'coupons.manage');
  const b = await body(c, couponSchema);
  if (b.kind === 'percentage' && !b.valueBps) fail('validation_failed', 'Give the % off');
  if (b.kind === 'fixed' && !b.valueAmount) fail('validation_failed', 'Give the amount off');
  const db = c.get('db');
  await checkCouponLimit(db, b.valueBps, b.cityId);
  const [dup] = await db`SELECT 1 FROM coupons WHERE code = ${b.code}`;
  if (dup) fail('conflict', 'This coupon code already exists');
  const [r] = await db`INSERT INTO coupons (code, funded_by, city_id, kind, value_bps, value_amount, max_discount, min_order, usage_limit, per_user_limit, is_welcome, starts_at, ends_at, is_public)
    VALUES (${b.code.toUpperCase()}, 'platform', ${b.cityId ?? null}, ${b.kind}, ${b.kind === 'percentage' ? b.valueBps! : null}, ${b.kind === 'fixed' ? b.valueAmount! : null},
            ${b.maxDiscount ?? null}, ${b.minOrder}, ${b.usageLimit ?? null}, ${b.perUserLimit}, ${b.firstOrderOnly}, now(), ${b.endsAt ?? null}, ${b.isPublic && !b.firstOrderOnly}) RETURNING id`;
  await audit(db, p, 'coupon.create', 'coupon', r.id as string, { after: b });
  return c.json({ id: r.id }, 201);
});
adminOpsRoutes.patch('/coupons/:id', async (c) => {
  const p = requirePerm(c.get('principal'), 'coupons.manage');
  const b = await body(c, z.object({ isActive: z.boolean() }));
  const [r] = await c.get('db')`UPDATE coupons SET is_active = ${b.isActive} WHERE id = ${param(c, 'id')} RETURNING id`;
  if (!r) fail('not_found', 'Coupon not found');
  await audit(c.get('db'), p, b.isActive ? 'coupon.on' : 'coupon.off', 'coupon', r.id as string, {});
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- cities, areas, zones
const cityPatch = z.object({ nameEn: z.string().min(2).max(60).optional(), nameUr: z.string().max(60).optional(),
  launchState: z.enum(['coming_soon', 'pilot_preparation', 'soft_launch', 'active', 'paused']).optional(), isVisible: z.boolean().optional(),
  sellerRegistration: z.boolean().optional(), customerRegistration: z.boolean().optional(), localShopping: z.boolean().optional(),
  sellerSelfDelivery: z.boolean().optional(), zahiRiderService: z.boolean().optional(), nationwideOutbound: z.boolean().optional(),
  nationwideInbound: z.boolean().optional(), storePickup: z.boolean().optional(), checkoutEnabled: z.boolean().optional(),
  sortOrder: z.number().int().optional(), latitude: z.number().min(20).max(40).nullable().optional(), longitude: z.number().min(58).max(82).nullable().optional(), reason: z.string().max(300).optional() }).strict();
const CITY_COLS: Record<string, string> = { nameEn: 'name_en', nameUr: 'name_ur', launchState: 'launch_state', isVisible: 'is_visible',
  sellerRegistration: 'seller_registration', customerRegistration: 'customer_registration', localShopping: 'local_shopping',
  sellerSelfDelivery: 'seller_self_delivery', zahiRiderService: 'zahi_rider_service', nationwideOutbound: 'nationwide_outbound',
  nationwideInbound: 'nationwide_inbound', storePickup: 'store_pickup', checkoutEnabled: 'checkout_enabled', sortOrder: 'sort_order', latitude: 'latitude', longitude: 'longitude' };

adminOpsRoutes.get('/cities', async (c) => {
  requireUser(c.get('principal'));
  const cities = scopeList(c, 'city.manage');
  return c.json({ cities: await c.get('db')`SELECT ci.*, d.name_en AS district_name, pr.name_en AS province_name,
      (SELECT count(*)::int FROM sellers s WHERE s.city_id = ci.id AND s.status = 'approved') AS approved_sellers,
      (SELECT count(*)::int FROM areas a WHERE a.city_id = ci.id AND a.deleted_at IS NULL) AS area_count
      FROM cities ci JOIN districts d ON d.id = ci.district_id JOIN provinces pr ON pr.id = d.province_id
     WHERE (${cities}::uuid[] IS NULL OR ci.id = ANY(${cities}::uuid[]))
     ORDER BY ci.is_visible DESC, ci.sort_order, pr.name_en, ci.name_en` });
});
adminOpsRoutes.get('/provinces', async (c) => {
  requireUser(c.get('principal'));
  const db = c.get('db');
  return c.json({ provinces: await db`SELECT id, name_en, name_ur FROM provinces ORDER BY name_en`,
    districts: await db`SELECT id, province_id, name_en FROM districts ORDER BY name_en` });
});

/** Which categories a city offers. A category with no row is on. */
adminOpsRoutes.get('/cities/:id/categories', async (c) => {
  const id = param(c, 'id');
  requirePerm(c.get('principal'), 'city.manage', id);
  return c.json({ categories: await c.get('db')`SELECT ca.id, ca.slug, ca.name_en, ca.name_ur, ca.parent_id, coalesce(cc.enabled, true) AS enabled
      FROM categories ca LEFT JOIN city_categories cc ON cc.category_id = ca.id AND cc.city_id = ${id}
     WHERE ca.deleted_at IS NULL AND ca.is_active AND NOT ca.is_prohibited ORDER BY ca.sort_order, ca.name_en` });
});
adminOpsRoutes.put('/cities/:id/categories/:categoryId', async (c) => {
  const id = param(c, 'id'); const categoryId = param(c, 'categoryId');
  const p = requirePerm(c.get('principal'), 'city.manage', id);
  const b = await body(c, z.object({ enabled: z.boolean() }));
  return c.json(await inTx(c, async (tx) => {
    const [ok] = await tx`SELECT 1 FROM categories WHERE id = ${categoryId} AND deleted_at IS NULL`;
    if (!ok) fail('not_found', 'Category not found');
    await tx`INSERT INTO city_categories (city_id, category_id, enabled) VALUES (${id}, ${categoryId}, ${b.enabled})
             ON CONFLICT (city_id, category_id) DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now()`;
    await audit(tx, p, 'city.category_switched', 'city', id, { after: { categoryId, enabled: b.enabled }, cityId: id });
    await bumpRevision(tx);
    return { cityId: id, categoryId, enabled: b.enabled };
  }));
});
adminOpsRoutes.get('/cities/:id/areas', async (c) => {
  const id = param(c, 'id');
  requirePerm(c.get('principal'), 'city.manage', id);
  return c.json({ areas: await c.get('db')`SELECT id, kind, name_en, name_ur, postal_code, is_serviceable, latitude, longitude FROM areas
                                             WHERE city_id = ${id} AND deleted_at IS NULL ORDER BY name_en` });
});
/** Two places of one town with the same name cannot be told apart by a buyer. */
async function freeName(tx: Db, cityId: string, name: string, but: string | null) {
  const [same] = await tx`SELECT 1 FROM areas WHERE city_id = ${cityId} AND deleted_at IS NULL AND lower(trim(name_en)) = lower(trim(${name})) AND id IS DISTINCT FROM ${but}::uuid`;
  if (same) fail('conflict', 'Is naam ka mohalla pehle se hai');
}
// Old orders and saved addresses keep the place; it only leaves the lists. A place a shop chose for its delivery stays, or that shop would suddenly deliver nowhere or everywhere.
adminOpsRoutes.delete('/cities/:id/areas/:areaId', async (c) => {
  const id = param(c, 'id'), areaId = param(c, 'areaId'), p = requirePerm(c.get('principal'), 'geo.manage', id);
  return c.json(await inTx(c, async (tx) => {
    const [used] = await tx`SELECT count(DISTINCT seller_id)::int AS n FROM seller_delivery_coverage WHERE area_id = ${areaId}`;
    if (used.n) fail('conflict', `${used.n} dukaan ne yeh mohalla apni delivery mein chuna hai. Is ko Off kar dein.`);
    const [r] = await tx`UPDATE areas SET deleted_at = now() WHERE id = ${areaId} AND city_id = ${id} AND deleted_at IS NULL RETURNING *`;
    if (!r) fail('not_found', 'Area not found');
    await tx`DELETE FROM delivery_zone_areas WHERE area_id = ${areaId}`;
    await audit(tx, p, 'area.deleted', 'area', areaId, { before: r, cityId: id });
    return { ok: true };
  }));
});
adminOpsRoutes.patch('/cities/:id/areas/:areaId', async (c) => {
  const id = param(c, 'id'); const areaId = param(c, 'areaId');
  const p = requirePerm(c.get('principal'), 'geo.manage', id);
  const b = await body(c, z.object({ isServiceable: z.boolean().optional(), nameEn: z.string().min(2).max(80).optional(), nameUr: z.string().max(80).optional(), latitude: z.number().min(20).max(40).nullable().optional(), longitude: z.number().min(58).max(82).nullable().optional() }));
  return c.json(await inTx(c, async (tx) => {
    if (b.nameEn) await freeName(tx, id, b.nameEn, areaId);
    const [r] = await tx`UPDATE areas SET is_serviceable = coalesce(${b.isServiceable ?? null}, is_serviceable),
        name_en = coalesce(${b.nameEn ?? null}, name_en), name_ur = CASE WHEN ${b.nameUr !== undefined} THEN nullif(trim(${b.nameUr ?? ''}), '') ELSE name_ur END,
        latitude = CASE WHEN ${b.latitude !== undefined} THEN ${b.latitude ?? null}::numeric ELSE latitude END, longitude = CASE WHEN ${b.longitude !== undefined} THEN ${b.longitude ?? null}::numeric ELSE longitude END
      WHERE id = ${areaId} AND city_id = ${id} AND deleted_at IS NULL RETURNING *`;
    if (!r) fail('not_found', 'Area not found');
    await audit(tx, p, 'area.updated', 'area', areaId, { after: r, cityId: id });
    return r;
  }));
});
adminOpsRoutes.post('/cities', async (c) => {
  const p = requirePerm(c.get('principal'), 'geo.manage');
  const b = await body(c, z.object({ districtId: uuid, slug, nameEn: z.string().min(2).max(60), nameUr: z.string().max(60).optional() }));
  return c.json(await inTx(c, async (tx) => {
    const [r] = await tx`INSERT INTO cities (district_id, slug, name_en, name_ur, launch_state) VALUES (${b.districtId}, ${b.slug}, ${b.nameEn}, ${b.nameUr ?? null}, 'coming_soon') RETURNING *`;
    await audit(tx, p, 'city.created', 'city', r.id as string, { after: r, cityId: r.id as string });
    return r;
  }), 201);
});
adminOpsRoutes.patch('/cities/:id', async (c) => {
  const id = param(c, 'id');
  const b = await body(c, cityPatch);
  const p = requirePerm(c.get('principal'), 'city.manage', id);
  // launch state and visibility are platform decisions; city managers can only adjust operational switches
  if ((b.launchState || b.isVisible !== undefined || b.nameEn) && !can(p, 'geo.manage')) fail('forbidden', 'Only Super Admin can change launch state, visibility or the city name');
  return c.json(await inTx(c, async (tx) => {
    const [old] = await tx`SELECT * FROM cities WHERE id = ${id} FOR UPDATE`;
    if (!old) fail('not_found', 'City not found');
    const set = Object.fromEntries(Object.entries(b).filter(([k, v]) => CITY_COLS[k] && v !== undefined).map(([k, v]) => [CITY_COLS[k], v]));
    if (!Object.keys(set).length) return old;
    const [r] = await tx`UPDATE cities SET ${tx(set)} WHERE id = ${id} RETURNING *`;
    await audit(tx, p, 'city.updated', 'city', id, { before: old, after: r, cityId: id, reason: b.reason });
    await bumpRevision(tx);
    return r;
  }));
});
adminOpsRoutes.post('/cities/:id/areas', async (c) => {
  const cityId = param(c, 'id');
  const p = requirePerm(c.get('principal'), 'geo.manage', cityId);
  const b = await body(c, z.object({ nameEn: z.string().min(2).max(80), nameUr: z.string().max(80).optional(),
    kind: z.enum(['area', 'village', 'mohalla', 'market', 'other']).default('area'), postalCode: z.string().max(10).optional() }));
  return c.json(await inTx(c, async (tx) => {
    await freeName(tx, cityId, b.nameEn, null);
    const [r] = await tx`INSERT INTO areas (city_id, kind, name_en, name_ur, postal_code) VALUES (${cityId}, ${b.kind}, ${b.nameEn}, ${b.nameUr ?? null}, ${b.postalCode ?? null}) RETURNING *`;
    await audit(tx, p, 'area.created', 'area', r.id as string, { after: r, cityId });
    return r;
  }), 201);
});
adminOpsRoutes.post('/cities/:id/zones', async (c) => {
  const cityId = param(c, 'id');
  const p = requirePerm(c.get('principal'), 'geo.manage', cityId);
  const b = await body(c, z.object({ nameEn: z.string().min(2).max(80), nameUr: z.string().max(80).optional(), areaIds: z.array(uuid).max(500).default([]) }));
  return c.json(await inTx(c, async (tx) => {
    const [z1] = await tx`INSERT INTO delivery_zones (city_id, name_en, name_ur) VALUES (${cityId}, ${b.nameEn}, ${b.nameUr ?? null}) RETURNING *`;
    for (const a of b.areaIds) {
      const [ok] = await tx`SELECT 1 FROM areas WHERE id = ${a} AND city_id = ${cityId}`;
      if (!ok) fail('validation_failed', 'Every area must belong to this city');
      await tx`INSERT INTO delivery_zone_areas (zone_id, area_id) VALUES (${z1.id as string}, ${a})`;
    }
    await audit(tx, p, 'zone.created', 'delivery_zone', z1.id as string, { after: { ...z1, areaIds: b.areaIds }, cityId });
    return z1;
  }), 201);
});

// ---------------------------------------------------------------- sellers
adminOpsRoutes.get('/sellers', async (c) => {
  requirePerm(c.get('principal'), 'sellers.view', c.req.query('city') ?? null);
  const cities = scopeList(c, 'sellers.view');
  const q = (c.req.query('q') ?? '').trim().slice(0, 80), like = `%${q}%`, digits = /^[+0-9 -]{4,}$/.test(q) ? q.replace(/\D/g, '').replace(/^(92|0)/, '') : '';
  const { limit, offset } = page(c);
  const rows = await c.get('db')`SELECT s.id, s.business_name, s.status, s.city_id, s.management_model, s.new_orders_restricted, s.created_at,
                                        s.owner_name, s.contact_phone, s.latitude::float8 AS latitude, s.longitude::float8 AS longitude,
                                        st.name AS store_name, st.slug AS store_slug, st.is_official
                                   FROM sellers s LEFT JOIN stores st ON st.seller_id = s.id
                                  WHERE (${c.req.query('status') ?? null}::text IS NULL OR s.status = ${c.req.query('status') ?? null})
                                    AND (${cities}::uuid[] IS NULL OR s.city_id = ANY(${cities}::uuid[]))
                                    AND (${q} = '' OR s.business_name ILIKE ${like} OR st.name ILIKE ${like} OR s.owner_name ILIKE ${like} OR (${digits} <> '' AND s.contact_phone LIKE ${'%' + digits + '%'}))
                                  ORDER BY s.created_at DESC LIMIT ${limit} OFFSET ${offset}`;
  return c.json({ sellers: rows });
});
adminOpsRoutes.get('/sellers/:id', async (c) => {
  const id = param(c, 'id'); const db = c.get('db');
  const [s] = await db`SELECT s.*, st.id AS store_id, st.slug AS store_slug, st.name AS store_name, st.is_verified, st.is_official FROM sellers s LEFT JOIN stores st ON st.seller_id = s.id WHERE s.id = ${id}`;
  if (!s) fail('not_found', 'Seller not found');
  const p = requirePerm(c.get('principal'), 'sellers.view', s.city_id as string);
  const docs = can(p, 'documents.view', s.city_id as string)
    ? await db`SELECT id, doc_type, status, CASE WHEN purged_at IS NULL THEN storage_key END AS storage_key, purged_at, created_at, reviewed_at FROM seller_documents WHERE seller_id = ${id} ORDER BY created_at DESC` : [];
  const requirements = await db`SELECT doc_type, label_en, label_ur, is_required FROM verification_requirements ORDER BY is_required DESC, doc_type`;
  const sig = await lastSignature(db, id);
  return c.json({ agreement: { on: !s.is_official && await flagEnabled(db, 'seller_agreement'), missing: !s.is_official && await agreementMissing(db, id), signed: sig ? { version: sig.version, name: sig.signed_name, at: sig.signed_at } : null },
    seller: s, documents: docs, requirements, balances: can(p, 'finance.view') ? await fin.sellerBalances(db, id) : null,
    commission: can(p, 'finance.view', s.city_id as string) ? await fin.commissionStatus(db, id) : null });
});
adminOpsRoutes.post('/sellers/:id/decision', async (c) => {
  const id = param(c, 'id');
  const b = await body(c, z.object({ action: z.enum(['approve', 'reject', 'suspend', 'reinstate', 'close_temporarily', 'remove']), reason: z.string().max(500).optional() }));
  return c.json(await inTx(c, async (tx) => {
    const [s] = await tx`SELECT * FROM sellers WHERE id = ${id} FOR UPDATE`;
    if (!s) fail('not_found', 'Seller not found');
    const p = requirePerm(c.get('principal'), 'sellers.verify', s.city_id as string);
    if (s.is_platform_owned && b.action !== 'reinstate') fail('forbidden', 'The official store is managed from Official Store settings');
    if (b.action !== 'approve' && !b.reason) fail('validation_failed', 'Please give a reason the seller can read');
    const to = { approve: 'approved', reject: 'rejected', suspend: 'suspended', reinstate: 'approved', close_temporarily: 'temporarily_closed', remove: 'removed' }[b.action];
    const allowed: Record<string, string[]> = { approve: ['pending_verification', 'rejected'], reject: ['pending_verification'],
      suspend: ['approved', 'temporarily_closed'], reinstate: ['suspended', 'temporarily_closed'], close_temporarily: ['approved'],
      remove: ['pending_verification', 'rejected', 'approved', 'suspended', 'temporarily_closed'] };
    if (!allowed[b.action].includes(s.status as string)) fail('invalid_transition', `A ${s.status} seller cannot be moved to ${to}`);
    if (b.action === 'remove') {
      // the shop goes away for customers and for its people; orders and money records stay
      const [open] = await tx`SELECT count(*)::int AS n FROM seller_orders WHERE seller_id = ${id} AND status NOT IN ('delivered','completed','cancelled','refunded','returned')`;
      if (Number(open.n)) fail('conflict', `This shop still has ${open.n} open order(s). Finish or cancel them first.`);
      await tx`UPDATE stores SET is_active = false WHERE seller_id = ${id}`;
      await tx`UPDATE products SET status = 'archived', updated_at = now() WHERE seller_id = ${id} AND deleted_at IS NULL`;
      await tx`DELETE FROM user_roles WHERE seller_id = ${id}`;
    }
    if (b.action === 'approve') {
      const missing = await tx`SELECT vr.label_en FROM verification_requirements vr
         WHERE vr.is_required
           AND NOT EXISTS (SELECT 1 FROM seller_documents d WHERE d.seller_id = ${id} AND d.doc_type = vr.doc_type AND d.status = 'accepted' AND d.purged_at IS NULL)`;
      if (missing.length) fail('conflict', `Accept these documents first: ${missing.map((m) => m.label_en).join(', ')}`);
      if (await agreementMissing(tx, id)) fail('conflict', 'The shop has not signed the agreement yet');
      if (!s.ntn && await flagEnabled(tx, 'require_ntn')) fail('conflict', 'The tax number (NTN) of the shop is missing');
    }
    await tx`UPDATE sellers SET status = ${to}, rejection_reason = ${b.action === 'reject' ? b.reason! : null},
              approved_at = CASE WHEN ${to} = 'approved' AND approved_at IS NULL THEN now() ELSE approved_at END,
              approved_by = CASE WHEN ${to} = 'approved' THEN ${p.userId}::uuid ELSE approved_by END WHERE id = ${id}`;
    const trial = b.action === 'approve' && !s.approved_at ? Number(await getSetting(tx, 'seller.commission_free_trial_days', { cityId: s.city_id as string }, 0)) : 0;
    if (trial > 0) await tx`UPDATE sellers SET commission_free_until = coalesce(commission_free_until, now() + make_interval(days => ${trial})) WHERE id = ${id}`;
    await audit(tx, p, `seller.${b.action}`, 'seller', id, { before: { status: s.status }, after: { status: to }, sellerId: id, cityId: s.city_id as string, reason: b.reason });
    const DID: Record<string, string> = { approve: 'manzoor hui', reject: 'manzoor nahi hui', suspend: 'rok di gayi', reinstate: 'dobara khul gayi', close_temporarily: 'filhal band', remove: 'hata di gayi' };
    await notifyStaff(tx, b.action === 'remove' ? 'alert_deletes' : 'alert_seller_changes', 'sellers.view', `Dukaan ${DID[b.action]}`, `${s.business_name}${b.reason ? `. ${b.reason}` : ''}`, '/admin/sellers');
    await notify(tx, s.owner_user_id as string, `seller.${b.action}`, 'Seller account update', b.action === 'approve'
      ? 'Your store has been approved on Zahi Bazaar.' : `Your store status changed to ${to}. ${b.reason ?? ''}`.trim(), { sellerId: id });
    return { id, status: to };
  }));
});
adminOpsRoutes.post('/sellers/:id/documents/:docId', async (c) => {
  const id = param(c, 'id'); const docId = param(c, 'docId');
  const b = await body(c, z.object({ accept: z.boolean() }));
  return c.json(await inTx(c, async (tx) => {
    const [s] = await tx`SELECT city_id FROM sellers WHERE id = ${id}`;
    if (!s) fail('not_found', 'Seller not found');
    const p = requirePerm(c.get('principal'), 'sellers.verify', s.city_id as string);
    const [d] = await tx`UPDATE seller_documents SET status = ${b.accept ? 'accepted' : 'rejected'}, reviewed_by = ${p.userId}, reviewed_at = now()
                          WHERE id = ${docId} AND seller_id = ${id} AND purged_at IS NULL RETURNING id, doc_type, status`;
    if (!d) fail('not_found', 'Document not found');
    if (b.accept) await purgeOlder(tx, c.get('env'), docId);
    await audit(tx, p, 'seller.document_reviewed', 'seller_document', docId, { after: d, sellerId: id, cityId: s.city_id as string });
    return d;
  }));
});
/** The "checked shop" badge: given only by a person who has really looked at the shop, and taken away again. */
adminOpsRoutes.put('/sellers/:id/badge', async (c) => {
  const id = param(c, 'id'), b = await body(c, z.object({ on: z.boolean() }));
  return c.json(await inTx(c, async (tx) => {
    const [s] = await tx`SELECT city_id, status, owner_user_id FROM sellers WHERE id = ${id}`;
    if (!s) fail('not_found', 'Seller not found');
    const p = requirePerm(c.get('principal'), 'sellers.verify', s.city_id as string);
    if (b.on && s.status !== 'approved') fail('conflict', 'Approve the shop first');
    await tx`UPDATE stores SET is_verified = ${b.on} WHERE seller_id = ${id}`;
    await audit(tx, p, b.on ? 'seller.badge_given' : 'seller.badge_taken', 'seller', id, { sellerId: id, cityId: s.city_id as string });
    if (b.on) await notify(tx, s.owner_user_id as string, 'seller.badge', 'Your shop has the "Checked shop" badge', 'Customers now see it on your shop and your items.', { sellerId: id });
    return { on: b.on };
  }));
});
adminOpsRoutes.post('/sellers/:id/restriction', async (c) => {
  const id = param(c, 'id');
  const b = await body(c, z.object({ restricted: z.boolean(), reason }));
  return c.json(await inTx(c, async (tx) => {
    const [s] = await tx`SELECT city_id FROM sellers WHERE id = ${id}`;
    if (!s) fail('not_found', 'Seller not found');
    const p = requirePerm(c.get('principal'), 'commission.manage', s.city_id as string);
    return fin.setSellerRestriction(tx, p, id, b.restricted, b.reason);
  }));
});

// ---------------------------------------------------------------- commission rules (new rule instead of editing history)
adminOpsRoutes.get('/commission-rules', async (c) => {
  requirePerm(c.get('principal'), 'commission.manage');
  return c.json({ rules: await c.get('db')`SELECT * FROM commission_rules ORDER BY is_active DESC, scope, created_at DESC` });
});
const ruleSchema = z.object({ scope: z.enum(['platform', 'city', 'category', 'seller', 'promotional']), cityId: uuid.optional(), categoryId: uuid.optional(),
  sellerId: uuid.optional(), calcType: z.enum(['percentage', 'fixed']).describe('fixed = fixed amount per item'), rateBps: z.number().int().min(0).max(5000).default(0),
  fixedAmount: paisa.default(0), includeShipping: z.boolean().optional(), priority: z.number().int().min(0).max(1000).default(0),
  startsAt: z.string().datetime().optional(), endsAt: z.string().datetime().optional(), note: z.string().max(300).optional(), replaces: uuid.optional() });
adminOpsRoutes.post('/commission-rules', async (c) => {
  const p = requirePerm(c.get('principal'), 'commission.manage'); requireReauth(p);
  const b = await body(c, ruleSchema);
  return c.json(await inTx(c, async (tx) => {
    const r = await createRule(tx, p, b);
    await announceRates(tx, [r]);
    return { rule: r, note: 'Existing orders keep the commission recorded when they were placed.' };
  }), 201);
});
/** Many rates in one go, all from the same day; either all of them count or none. */
adminOpsRoutes.post('/commission-rules/bulk', async (c) => {
  const p = requirePerm(c.get('principal'), 'commission.manage'); requireReauth(p);
  const b = await body(c, z.object({ startsAt: z.string().datetime().optional(), note: z.string().max(300).optional(),
    items: z.array(z.object({ scope: z.enum(['platform', 'city', 'category', 'seller']), cityId: uuid.optional(), categoryId: uuid.optional(), sellerId: uuid.optional(), rateBps: z.number().int().min(0).max(5000) })).min(1).max(200) }));
  return c.json(await inTx(c, async (tx) => {
    const rules = [];
    for (const i of b.items) rules.push(await createRule(tx, p, { ...i, calcType: 'percentage', fixedAmount: 0, priority: 0, startsAt: b.startsAt, note: b.note }));
    await announceRates(tx, rules);
    return { saved: rules.length };
  }), 201);
});

/** Everything the Commission page needs in one call: categories, shops, shown cities, the rules in force and what was earned. */
adminOpsRoutes.get('/commission/overview', async (c) => {
  requirePerm(c.get('principal'), 'commission.manage');
  const db = c.get('db');
  const [categories, sellers, cities, rules, [earned], perShop, [real], [moving], flags, noticeDays, trialDays] = await Promise.all([
    db`SELECT id, parent_id, slug, name_en, name_ur, is_active FROM categories WHERE deleted_at IS NULL ORDER BY sort_order, name_en`,
    db`SELECT s.id, s.business_name, ci.name_en AS city_name, s.commission_free_until FROM sellers s JOIN cities ci ON ci.id = s.city_id
        WHERE s.status = 'approved' ORDER BY s.business_name`,
    db`SELECT id, name_en FROM cities WHERE is_visible ORDER BY sort_order, name_en`,
    db`SELECT r.id, r.scope, r.city_id, r.category_id, r.seller_id, r.calc_type, r.rate_bps, r.fixed_amount, r.starts_at, r.ends_at, r.note, r.created_at, r.starts_at > now() AS waiting
         FROM commission_rules r WHERE r.is_active AND (r.ends_at IS NULL OR r.ends_at > now()) ORDER BY r.created_at DESC`,
    db`SELECT coalesce(sum(so.commission_total), 0)::bigint AS total,
              coalesce(sum(so.commission_total) FILTER (WHERE so.created_at >= date_trunc('month', now())), 0)::bigint AS this_month,
              coalesce(sum(so.commission_total) FILTER (WHERE so.created_at >= date_trunc('day', now())), 0)::bigint AS today,
              count(*)::int AS orders
         FROM seller_orders so WHERE so.status NOT IN ('cancelled')`,
    db`SELECT s.id, s.business_name, coalesce(sum(so.commission_total), 0)::bigint AS commission,
              coalesce(sum(so.commission_total) FILTER (WHERE so.cod_collector = 'seller' AND so.status IN ('delivered','completed')), 0)::bigint AS owed_from_cash,
              coalesce((SELECT sum(cp.amount) FROM commission_payments cp WHERE cp.seller_id = s.id AND cp.status = 'verified'), 0)::bigint AS paid
         FROM sellers s JOIN seller_orders so ON so.seller_id = s.id AND so.status NOT IN ('cancelled')
        GROUP BY s.id ORDER BY commission DESC LIMIT 50`,
    // the books know what is really earned: posted on delivery, taken back on a refund
    db`SELECT coalesce(sum(e.credit - e.debit), 0)::bigint AS total,
              coalesce(sum(e.credit - e.debit) FILTER (WHERE t.posted_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Karachi') AT TIME ZONE 'Asia/Karachi'), 0)::bigint AS this_month,
              coalesce(sum(e.credit - e.debit) FILTER (WHERE t.posted_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Karachi') AT TIME ZONE 'Asia/Karachi'), 0)::bigint AS today
         FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.txn_id JOIN financial_accounts a ON a.id = e.account_id WHERE a.code = 'platform:commission_revenue'`,
    db`SELECT coalesce(sum(so.commission_total), 0)::bigint AS amount, count(*)::int AS orders FROM seller_orders so JOIN sellers s ON s.id = so.seller_id
        WHERE NOT s.is_platform_owned AND so.status IN ('pending','confirmed','preparing','ready_for_pickup','assigned_for_delivery','shipped','out_for_delivery','delivery_failed')`,
    allFlags(db), getSetting<number>(db, 'commission.notice_days', {}, 7), getSetting<number>(db, 'seller.commission_free_trial_days', {}, 0),
  ]);
  return c.json({ categories, sellers, cities, rules: rules.filter((r) => !r.waiting), upcoming: rules.filter((r) => r.waiting), earned, perShop, delivered: real, moving,
    split: !!flags.commission_split, notice: !!flags.commission_notice, history: !!flags.commission_history, noticeDays: Number(noticeDays), trialDays: Number(trialDays) });
});

/** Stops a commission rule (orders already placed keep the commission they were charged). */
adminOpsRoutes.delete('/commission-rules/:id', async (c) => {
  const p = requirePerm(c.get('principal'), 'commission.manage'); requireReauth(p);
  const id = param(c, 'id');
  return c.json(await inTx(c, async (tx) => {
    const { rule, waiting } = await stopRule(tx, p, id);
    if (waiting) await announceRates(tx, [rule], true);
    return { ok: true };
  }));
});

// ---------------------------------------------------------------- categories
const categorySchema = z.object({ parentId: uuid.nullable().optional(), slug, nameEn: z.string().min(2).max(80), nameUr: z.string().max(80).optional(),
  iconKey: z.string().max(300).optional(), returnsAllowed: z.boolean().default(true), returnWindowDays: z.number().int().min(0).max(60).optional(),
  acceptMinutes: z.number().int().min(0).max(2880).nullable().optional(), isRestricted: z.boolean().default(false), localOnly: z.boolean().default(false), isProhibited: z.boolean().default(false), isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10000).default(100), attributeSchema: factsSchema.default({}),
  seoTitle: z.string().trim().max(90).nullable().optional(), seoTextEn: z.string().trim().max(4000).nullable().optional(), seoTextUr: z.string().trim().max(4000).nullable().optional() }).strict();
adminOpsRoutes.get('/categories', async (c) => {
  requirePerm(c.get('principal'), 'categories.manage');
  return c.json({ categories: await c.get('db')`SELECT ca.*, (SELECT count(*)::int FROM products p WHERE p.category_id = ca.id AND p.status = 'published' AND p.deleted_at IS NULL) AS live_items
      FROM categories ca WHERE deleted_at IS NULL ORDER BY sort_order, name_en` });
});
adminOpsRoutes.post('/categories', async (c) => {
  const p = requirePerm(c.get('principal'), 'categories.manage');
  const b = await body(c, categorySchema);
  return c.json(await inTx(c, async (tx) => {
    const days = b.returnWindowDays ?? Number(await getSetting(tx, 'category.default_return_days', {}, 7));
    const [r] = await tx`INSERT INTO categories (parent_id, slug, name_en, name_ur, icon_key, returns_allowed, return_window_days, is_restricted, local_only, is_prohibited, is_active, sort_order, accept_minutes, attribute_schema, seo_title, seo_text_en, seo_text_ur)
      VALUES (${b.parentId ?? null}, ${b.slug}, ${b.nameEn}, ${b.nameUr ?? null}, ${b.iconKey ?? null}, ${b.returnsAllowed}, ${days}, ${b.isRestricted}, ${b.localOnly},
              ${b.isProhibited}, ${b.isActive}, ${b.sortOrder}, ${b.acceptMinutes ?? null}, ${tx.json(b.attributeSchema as never)}, ${b.seoTitle || null}, ${b.seoTextEn || null}, ${b.seoTextUr || null}) RETURNING *`;
    await audit(tx, p, 'category.created', 'category', r.id as string, { after: r });
    await bumpRevision(tx);
    return r;
  }), 201);
});
adminOpsRoutes.patch('/categories/:id', async (c) => {
  const p = requirePerm(c.get('principal'), 'categories.manage');
  const id = param(c, 'id');
  const b = await body(c, patchOf(categorySchema));
  return c.json(await inTx(c, async (tx) => {
    const [old] = await tx`SELECT * FROM categories WHERE id = ${id} AND deleted_at IS NULL FOR UPDATE`;
    if (!old) fail('not_found', 'Category not found');
    if (b.parentId === id) fail('validation_failed', 'A category cannot be its own parent');
    if (b.parentId) {
      const [loop] = await tx`WITH RECURSIVE up AS (SELECT id, parent_id FROM categories WHERE id = ${b.parentId}
                               UNION ALL SELECT c.id, c.parent_id FROM categories c JOIN up ON c.id = up.parent_id) SELECT 1 FROM up WHERE id = ${id}`;
      if (loop) fail('validation_failed', 'That would put the category inside itself');
    }
    const map: Record<string, string> = { parentId: 'parent_id', slug: 'slug', nameEn: 'name_en', nameUr: 'name_ur', iconKey: 'icon_key', returnsAllowed: 'returns_allowed',
      returnWindowDays: 'return_window_days', isRestricted: 'is_restricted', localOnly: 'local_only', isProhibited: 'is_prohibited', isActive: 'is_active', sortOrder: 'sort_order', acceptMinutes: 'accept_minutes', seoTitle: 'seo_title', seoTextEn: 'seo_text_en', seoTextUr: 'seo_text_ur' };
    const set: Record<string, unknown> = Object.fromEntries(Object.entries(b).filter(([k, v]) => map[k] && v !== undefined).map(([k, v]) => [map[k], v]));
    if (b.attributeSchema) set.attribute_schema = tx.json(b.attributeSchema as never);
    if (!Object.keys(set).length) return old;
    const [r] = await tx`UPDATE categories SET ${tx(set)} WHERE id = ${id} RETURNING *`;
    await audit(tx, p, 'category.updated', 'category', id, { before: old, after: r });
    await bumpRevision(tx);
    return r;
  }));
});

// ---------------------------------------------------------------- product moderation
adminOpsRoutes.get('/products/review-queue', async (c) => {
  requireUser(c.get('principal'));
  const cities = scopeList(c, 'products.moderate');
  const { limit, offset } = page(c);
  return c.json({ products: await c.get('db')`SELECT p.id, p.slug, p.title_en, p.status, p.category_id, c.is_restricted, s.business_name, s.city_id, p.updated_at
      FROM products p JOIN sellers s ON s.id = p.seller_id JOIN categories c ON c.id = p.category_id
     WHERE p.status = 'pending_review' AND p.deleted_at IS NULL AND (${cities}::uuid[] IS NULL OR s.city_id = ANY(${cities}::uuid[]))
     ORDER BY p.updated_at LIMIT ${limit} OFFSET ${offset}` });
});
adminOpsRoutes.post('/products/:id/moderate', async (c) => {
  const id = param(c, 'id');
  const b = await body(c, z.object({ action: z.enum(['approve', 'reject', 'unpublish']), note: z.string().max(500).optional() }));
  return c.json(await inTx(c, async (tx) => {
    const [pr] = await tx`SELECT p.*, s.city_id, s.owner_user_id FROM products p JOIN sellers s ON s.id = p.seller_id WHERE p.id = ${id} AND p.deleted_at IS NULL FOR UPDATE OF p`;
    if (!pr) fail('not_found', 'Product not found');
    const p = requirePerm(c.get('principal'), 'products.moderate', pr.city_id as string);
    if (b.action !== 'approve' && !b.note) fail('validation_failed', 'Please tell the seller what to fix');
    const ok = { approve: ['pending_review'], reject: ['pending_review'], unpublish: ['published'] }[b.action];
    if (!ok.includes(pr.status as string)) fail('invalid_transition', `A ${pr.status} product cannot be ${b.action}d`);
    const to = b.action === 'approve' ? liveStatus(pr.publish_at) : b.action === 'reject' ? 'rejected' : 'draft';
    await tx`UPDATE products SET status = ${to}, moderation_note = ${b.note ?? null},
              published_at = CASE WHEN ${b.action === 'approve'} THEN coalesce(published_at, now()) ELSE published_at END WHERE id = ${id}`;
    await audit(tx, p, `product.${b.action}`, 'product', id, { before: { status: pr.status }, after: { status: to }, sellerId: pr.seller_id as string, cityId: pr.city_id as string, reason: b.note });
    await notify(tx, pr.owner_user_id as string, `product.${b.action}`, `Product ${b.action === 'approve' ? 'approved' : 'needs changes'}`,
      `${pr.title_en}: ${b.action === 'approve' ? (to === 'published' ? 'now live on Zahi Bazaar' : 'approved, it will go live at the time you chose') : b.note}`, { productId: id });
    return { id, status: to };
  }));
});

// ---------------------------------------------------------------- orders
adminOpsRoutes.get('/orders', async (c) => {
  requireUser(c.get('principal'));
  const cities = scopeList(c, 'orders.view_all');
  if (cities && cities.length === 0) fail('forbidden', 'You do not have permission for this action');
  const { limit, offset } = page(c);
  return c.json({ orders: await c.get('db')`SELECT so.id, so.sub_number, so.status, so.delivery_method, so.items_total, so.shipping_charge, so.cod_amount,
        so.origin_city_id, so.created_at, o.order_number, o.payment_method, st.name AS store_name
      FROM seller_orders so JOIN orders o ON o.id = so.order_id JOIN stores st ON st.id = so.store_id
     WHERE (${c.req.query('status') ?? null}::text IS NULL OR so.status = ${c.req.query('status') ?? null})
       AND (${cities}::uuid[] IS NULL OR so.origin_city_id = ANY(${cities}::uuid[]))
     ORDER BY so.created_at DESC LIMIT ${limit} OFFSET ${offset}` });
});
adminOpsRoutes.get('/orders/:soId', async (c) => {
  const soId = param(c, 'soId'); const db = c.get('db');
  const [so] = await db`SELECT so.*, o.order_number, o.payment_method, o.address_snapshot, o.customer_id FROM seller_orders so JOIN orders o ON o.id = so.order_id WHERE so.id = ${soId}`;
  if (!so) fail('not_found', 'Order not found');
  requirePerm(c.get('principal'), 'orders.view_all', so.origin_city_id as string);
  const { pickup_code_hash: _a, delivery_otp_hash: _b, ...safe } = so;
  return c.json({ order: safe, items: await db`SELECT * FROM order_items WHERE seller_order_id = ${soId}`,
    events: await db`SELECT * FROM order_events WHERE seller_order_id = ${soId} ORDER BY created_at`,
    shipments: await db`SELECT * FROM shipments WHERE seller_order_id = ${soId}` });
});
adminOpsRoutes.post('/orders/:soId/override', async (c) => {
  const soId = param(c, 'soId');
  const b = await body(c, z.object({ to: z.string() as unknown as z.ZodType<SubStatus>, reason, failedReason: z.string().max(200).optional() }));
  return c.json(await inTx(c, async (tx) => {
    const [so] = await tx`SELECT origin_city_id FROM seller_orders WHERE id = ${soId}`;
    if (!so) fail('not_found', 'Order not found');
    const p = requirePerm(c.get('principal'), 'orders.manage', so.origin_city_id as string);
    requireReauth(p);
    return transition(tx, codeSecret(c), soId, p, { to: b.to, note: b.reason, failedReason: b.failedReason, adminOverride: true });
  }));
});

// ---------------------------------------------------------------- riders + shipments
adminOpsRoutes.post('/riders', async (c) => {
  const b = await body(c, z.object({ userId: uuid.optional(), phone: z.string().max(20).optional(), cityId: uuid, vehicle: z.string().max(60).optional() }));
  const p = requirePerm(c.get('principal'), 'riders.manage', b.cityId);
  return c.json(await inTx(c, async (tx) => {
    if (!b.userId && !b.phone) fail('validation_failed', 'Enter the mobile number of the rider');
    const [u] = b.userId ? await tx`SELECT id FROM users WHERE id = ${b.userId} AND status = 'active'`
      : await tx`SELECT id FROM users WHERE phone = ${normalizePhone(b.phone!)} AND status = 'active'`;
    if (!u) fail('not_found', 'No account with this number. Ask the rider to create an account first.');
    const userId = u.id as string;
    const [was] = await tx`SELECT 1 FROM riders WHERE user_id = ${userId}`;
    if (was) fail('conflict', 'This person is already a rider');
    const [r] = await tx`INSERT INTO riders (user_id, city_id, status, vehicle) VALUES (${userId}, ${b.cityId}, 'active', ${b.vehicle ?? null}) RETURNING *`;
    await tx`INSERT INTO user_roles (user_id, role_code, city_id, granted_by) VALUES (${userId}, 'rider', ${b.cityId}, ${p.userId}) ON CONFLICT DO NOTHING`;
    await audit(tx, p, 'rider.created', 'rider', r.id as string, { after: r, cityId: b.cityId });
    return r;
  }), 201);
});
adminOpsRoutes.get('/riders', async (c) => {
  requireUser(c.get('principal'));
  const manage = scopeList(c, 'riders.manage'), ship = scopeList(c, 'shipments.manage');
  const cities = manage === null || ship === null ? null : [...new Set([...manage, ...ship])];
  if (cities && cities.length === 0) fail('forbidden', 'You do not have permission for this action');
  return c.json({ riders: await c.get('db')`SELECT r.id, r.status, r.is_available, r.vehicle, r.city_id, r.pay_per_delivery, r.cash_limit, ci.name_en AS city_name, u.full_name, u.phone,
        (SELECT count(*)::int FROM delivery_assignments da WHERE da.assignee_user_id = r.user_id AND da.status IN ('assigned','picked_up','out_for_delivery')) AS active_deliveries
      FROM riders r JOIN users u ON u.id = r.user_id JOIN cities ci ON ci.id = r.city_id
     WHERE (${cities}::uuid[] IS NULL OR r.city_id = ANY(${cities}::uuid[])) ORDER BY r.status, u.full_name LIMIT 200` });
});
/** People who asked to become riders. */
adminOpsRoutes.get('/rider-applications', async (c) => {
  const cities = scopeList(c, 'riders.manage');
  if (cities && !cities.length) fail('forbidden', 'You do not have permission for this action');
  return c.json({ applications: await c.get('db')`SELECT a.id, a.vehicle, a.note, a.id_front, a.id_back, a.status, a.reason, a.created_at, u.full_name, u.phone, ci.name_en AS city_name
      FROM rider_applications a JOIN users u ON u.id = a.user_id JOIN cities ci ON ci.id = a.city_id
     WHERE a.status = 'pending' AND (${cities}::uuid[] IS NULL OR a.city_id = ANY(${cities}::uuid[])) ORDER BY a.created_at LIMIT 100` });
});
adminOpsRoutes.post('/rider-applications/:id', async (c) => {
  const id = param(c, 'id'), b = await body(c, z.object({ approve: z.boolean(), reason: z.string().trim().max(300).optional() }));
  if (!b.approve && !b.reason) fail('validation_failed', 'Write the reason; the applicant will read it');
  return c.json(await inTx(c, async (tx) => {
    const [a] = await tx`SELECT * FROM rider_applications WHERE id = ${id} FOR UPDATE`;
    if (!a) fail('not_found', 'Application not found');
    const p = requirePerm(c.get('principal'), 'riders.manage', a.city_id as string), uid = a.user_id as string;
    if (a.status !== 'pending') fail('conflict', 'This application was already answered');
    await tx`UPDATE rider_applications SET status = ${b.approve ? 'approved' : 'rejected'}, reason = ${b.approve ? null : b.reason!}, decided_by = ${p.userId}, decided_at = now() WHERE id = ${id}`;
    if (b.approve) {
      await tx`INSERT INTO riders (user_id, city_id, status, vehicle) VALUES (${uid}, ${a.city_id as string}, 'active', ${a.vehicle as string})
               ON CONFLICT (user_id) DO UPDATE SET status = 'active', city_id = excluded.city_id, vehicle = excluded.vehicle`;
      await tx`INSERT INTO user_roles (user_id, role_code, city_id, granted_by) VALUES (${uid}, 'rider', ${a.city_id as string}, ${p.userId}) ON CONFLICT DO NOTHING`;
    }
    await notify(tx, uid, b.approve ? 'rider.approved' : 'rider.rejected', b.approve ? 'Aap Zahi rider ban gaye' : 'Rider ki darkhwast manzoor nahi hui', b.approve ? 'Duty On karein, naya kaam yahin aayega.' : b.reason!, {});
    await audit(tx, p, `rider.application_${b.approve ? 'approved' : 'rejected'}`, 'rider_application', id, { after: { approve: b.approve }, cityId: a.city_id as string });
    return { ok: true };
  }));
});
adminOpsRoutes.patch('/riders/:id', async (c) => {
  const id = param(c, 'id');
  const b = await body(c, z.object({ status: z.enum(['active', 'suspended']) }));
  return c.json(await inTx(c, async (tx) => {
    const [r] = await tx`SELECT * FROM riders WHERE id = ${id} FOR UPDATE`;
    if (!r) fail('not_found', 'Rider not found');
    const p = requirePerm(c.get('principal'), 'riders.manage', r.city_id as string);
    await tx`UPDATE riders SET status = ${b.status}, is_available = is_available AND ${b.status === 'active'} WHERE id = ${id}`;
    await audit(tx, p, `rider.${b.status}`, 'rider', id, { before: { status: r.status }, after: b, cityId: r.city_id as string });
    return { ok: true };
  }));
});

// ---------------------------------------------------------------- policy pages (terms, privacy, returns ...)
adminOpsRoutes.get('/legal', async (c) => {
  requirePerm(c.get('principal'), 'legal.manage', null);
  return c.json({ pages: await c.get('db')`SELECT slug, title_en, title_ur, body_en, body_ur, is_draft_template, version, updated_at FROM legal_pages
                                            WHERE deleted_at IS NULL ORDER BY slug` });
});
adminOpsRoutes.put('/legal/:slug', async (c) => {
  const p = requirePerm(c.get('principal'), 'legal.manage', null);
  const b = await body(c, z.object({ bodyEn: z.string().trim().min(20).max(60_000), bodyUr: z.string().trim().max(60_000).optional(), approved: z.boolean() }));
  const key = c.req.param('slug');
  return c.json(await inTx(c, async (tx) => {
    const [was] = await tx`SELECT version, is_draft_template FROM legal_pages WHERE slug = ${key} AND deleted_at IS NULL FOR UPDATE`;
    if (!was) fail('not_found', 'Page not found');
    if (b.approved && b.bodyEn.startsWith('DRAFT TEMPLATE')) fail('validation_failed', 'Write the text of this page before approving it');
    const [r] = await tx`UPDATE legal_pages SET body_en = ${b.bodyEn}, body_ur = ${b.bodyUr || null}, is_draft_template = ${!b.approved}, version = version + 1, updated_at = now()
                          WHERE slug = ${key} RETURNING version`;
    await audit(tx, p, 'legal.updated', 'legal_page', key, { before: was, after: { version: r.version, approved: b.approved } });
    return { ok: true, version: r.version };
  }));
});

// ---------------------------------------------------------------- people: forgotten passwords and account deletion (no paid SMS needed)
const CUSTOMER_SIDE = ['customer', 'rider', 'seller_owner', 'seller_manager', 'seller_catalog', 'seller_delivery'];

/** Finds one account by its full mobile number or email. There is no browsing of customers. */
adminOpsRoutes.get('/people/find', async (c) => {
  requirePerm(c.get('principal'), 'support.handle', null);
  const q = (c.req.query('q') ?? '').trim();
  if (q.length < 5) fail('validation_failed', 'Enter the full mobile number or email');
  const who = q.includes('@') ? q.toLowerCase() : normalizePhone(q);
  const [u] = await c.get('db')`SELECT u.id, u.full_name, u.phone, u.email, u.status, u.created_at, u.locked_until,
        (SELECT count(*)::int FROM orders o WHERE o.customer_id = u.id) AS orders,
        (SELECT coalesce(array_agg(DISTINCT r.role_code), '{}') FROM user_roles r WHERE r.user_id = u.id) AS roles
      FROM users u WHERE u.phone = ${who} OR u.email = ${who}`;
  if (!u) fail('not_found', 'No account with this number or email');
  return c.json({ person: u });
});

adminOpsRoutes.post('/people/:id/reset-code', async (c) => {
  const id = param(c, 'id');
  const p = requirePerm(c.get('principal'), 'support.handle', null);
  requireReauth(p);
  return c.json(await inTx(c, async (tx) => {
    const [u] = await tx`SELECT phone, email, status FROM users WHERE id = ${id}`;
    if (!u || u.status !== 'active') fail('not_found', 'No active account');
    const staff = await tx`SELECT 1 FROM user_roles WHERE user_id = ${id} AND role_code <> ALL(${CUSTOMER_SIDE}) LIMIT 1`;
    if (staff.length) fail('forbidden', 'Staff passwords cannot be reset from here');
    const destination = (u.phone ?? u.email) as string;
    const code = await staffResetCode(tx, destination);
    await audit(tx, p, 'user.reset_code_created', 'user', id);
    return { code, sendTo: destination, validHours: 24 };
  }));
});

adminOpsRoutes.get('/people/deletion-requests', async (c) => {
  requirePerm(c.get('principal'), 'support.handle', null);
  return c.json({ requests: await c.get('db')`SELECT d.id, d.reason, d.status, d.created_at, u.id AS user_id, u.full_name, u.phone, u.email,
        EXISTS (SELECT 1 FROM sellers s WHERE s.owner_user_id = u.id) AS has_shop,
        (SELECT count(*)::int FROM seller_orders so JOIN orders o ON o.id = so.order_id WHERE o.customer_id = u.id
            AND so.status NOT IN ('delivered','completed','cancelled','refunded','returned')) AS open_orders
      FROM account_deletion_requests d JOIN users u ON u.id = d.user_id WHERE d.status IN ('requested','processing') ORDER BY d.created_at` });
});

/** Carries out a customer's deletion request: personal details go, order and money records stay (they must be kept). Cannot be undone. */
adminOpsRoutes.post('/people/deletion-requests/:id/complete', async (c) => {
  const id = param(c, 'id');
  const p = requirePerm(c.get('principal'), 'support.handle', null);
  requireReauth(p);
  return c.json(await inTx(c, async (tx) => {
    const [d] = await tx`SELECT * FROM account_deletion_requests WHERE id = ${id} FOR UPDATE`;
    if (!d || !['requested', 'processing'].includes(d.status as string)) fail('not_found', 'Request not found');
    const uid = d.user_id as string;
    const [staff] = await tx`SELECT 1 FROM user_roles WHERE user_id = ${uid} AND role_code <> ALL(${CUSTOMER_SIDE}) LIMIT 1`;
    if (staff) fail('forbidden', 'Staff accounts cannot be deleted from here');
    const [shop] = await tx`SELECT 1 FROM sellers WHERE owner_user_id = ${uid} AND status <> 'removed' LIMIT 1`;
    if (shop) fail('conflict', 'This person owns a shop. Close the shop and settle its account first.');
    const [open] = await tx`SELECT 1 FROM seller_orders so JOIN orders o ON o.id = so.order_id WHERE o.customer_id = ${uid}
                              AND so.status NOT IN ('delivered','completed','cancelled','refunded','returned') LIMIT 1`;
    if (open) fail('conflict', 'This person still has an open order. Finish or cancel it first.');
    await revokeAllSessions(tx, uid);
    await tx`DELETE FROM addresses WHERE user_id = ${uid}`;
    await tx`DELETE FROM wishlists WHERE user_id = ${uid}`;
    await tx`DELETE FROM carts WHERE user_id = ${uid}`;
    await tx`DELETE FROM device_tokens WHERE user_id = ${uid}`;
    await tx`DELETE FROM notifications WHERE user_id = ${uid}`;
    await tx`DELETE FROM push_subscriptions WHERE user_id = ${uid}`;
    await tx`DELETE FROM device_watch WHERE user_id = ${uid}`;
    const cards = (await tx`DELETE FROM rider_applications WHERE user_id = ${uid} RETURNING id_front, id_back`).flatMap((r) => [r.id_front as string, r.id_back as string]);
    if (cards.length) { await tx`DELETE FROM media_assets WHERE storage_key = ANY(${cards}::text[])`; await tx`DELETE FROM media_blobs WHERE storage_key = ANY(${cards}::text[])`; }
    await tx`DELETE FROM chats WHERE customer_id = ${uid}`;
    // the policies promise it: past orders stay for the accounts, without the name and the number
    await tx`UPDATE orders SET address_snapshot = address_snapshot - ARRAY['name', 'recipientName', 'phone'] WHERE customer_id = ${uid}`;
    await tx`UPDATE users SET full_name = 'Deleted account', phone = NULL, email = ${`deleted-${uid}@deleted.invalid`}, password_hash = NULL, google_sub = NULL,
               phone_verified_at = NULL, email_verified_at = NULL, status = 'deleted' WHERE id = ${uid}`;
    await tx`UPDATE account_deletion_requests SET status = 'completed', reason = NULL WHERE id = ${id}`;
    await notifyStaff(tx, 'alert_deletes', 'support.handle', 'Account hata diya gaya', 'Naam, number aur pata mita diye gaye. Orders ka record mehfooz hai.', '/admin/people');
    await audit(tx, p, 'account.deleted', 'user', uid);
    return { ok: true };
  }));
});

adminOpsRoutes.post('/shipments/:id/assign-rider', async (c) => {
  const id = param(c, 'id');
  const b = await body(c, z.object({ riderId: uuid }));
  return c.json(await inTx(c, async (tx) => {
    const [sh] = await tx`SELECT sh.*, so.origin_city_id, so.status AS so_status, so.delivery_method FROM shipments sh JOIN seller_orders so ON so.id = sh.seller_order_id WHERE sh.id = ${id} FOR UPDATE OF sh`;
    if (!sh) fail('not_found', 'Shipment not found');
    const p = requirePerm(c.get('principal'), 'shipments.manage', sh.origin_city_id as string);
    if (sh.delivery_method !== 'zahi_rider') fail('validation_failed', 'Only Zahi rider deliveries are assigned to riders');
    const [r] = await tx`SELECT * FROM riders WHERE id = ${b.riderId} AND status = 'active' AND city_id = ${sh.origin_city_id as string}`;
    if (!r) fail('validation_failed', 'Choose an active rider in the same city');
    const full = await cashFull(tx, r);
    if (full) fail('conflict', `Is rider ke paas Rs. ${full.held / 100} cash hai, had Rs. ${full.limit / 100} hai. Pehle cash jama karayein, ya doosra rider chunein.`);
    await tx`UPDATE delivery_assignments SET status = 'reassigned', updated_at = now() WHERE shipment_id = ${id} AND status IN ('assigned','picked_up')`;
    await tx`INSERT INTO delivery_assignments (shipment_id, assignee_type, assignee_user_id, status, assigned_by) VALUES (${id}, 'rider', ${r.user_id as string}, 'assigned', ${p.userId})`;
    if (sh.so_status === 'preparing') await transition(tx, codeSecret(c), sh.seller_order_id as string, p, { to: 'assigned_for_delivery', note: 'Rider assigned' });
    // one trip: the parcels of the other shops of the same order go to the same rider
    let also = 0;
    if (await flagEnabled(tx, 'one_trip')) for (const o of await tx`SELECT sh2.id, sh2.seller_order_id, so2.status FROM shipments sh2 JOIN seller_orders so2 ON so2.id = sh2.seller_order_id
        WHERE so2.order_id = (SELECT order_id FROM seller_orders WHERE id = ${sh.seller_order_id as string}) AND sh2.id <> ${id} AND so2.delivery_method = 'zahi_rider' AND so2.origin_city_id = ${sh.origin_city_id as string}
          AND so2.status IN ('pending','confirmed','preparing') AND NOT EXISTS (SELECT 1 FROM delivery_assignments a WHERE a.shipment_id = sh2.id AND a.status IN ('assigned','picked_up','out_for_delivery')) FOR UPDATE OF sh2`) {
      await tx`INSERT INTO delivery_assignments (shipment_id, assignee_type, assignee_user_id, status, assigned_by) VALUES (${o.id as string}, 'rider', ${r.user_id as string}, 'assigned', ${p.userId})`;
      if (o.status === 'preparing') await transition(tx, codeSecret(c), o.seller_order_id as string, p, { to: 'assigned_for_delivery', note: 'Rider assigned, one trip with the other shops' });
      also++;
    }
    await audit(tx, p, 'shipment.rider_assigned', 'shipment', id, { after: { riderId: b.riderId }, cityId: sh.origin_city_id as string });
    await notify(tx, r.user_id as string, 'delivery.assigned', 'New delivery', also ? `One trip: collect from ${also + 1} shops` : 'A delivery has been assigned to you', { shipmentId: id });
    return { ok: true, also };
  }));
});
adminOpsRoutes.post('/shipments/:id/courier-booking', async (c) => {
  const id = param(c, 'id');
  const b = await body(c, z.object({ providerId: uuid, bookingRef: z.string().min(3).max(60), trackingNumber: z.string().min(3).max(60), courierCost: paisa.optional() }));
  return c.json(await inTx(c, async (tx) => {
    const [sh] = await tx`SELECT sh.*, so.origin_city_id, so.status AS so_status FROM shipments sh JOIN seller_orders so ON so.id = sh.seller_order_id WHERE sh.id = ${id} FOR UPDATE OF sh`;
    if (!sh) fail('not_found', 'Shipment not found');
    const p = requirePerm(c.get('principal'), 'shipments.manage', sh.origin_city_id as string);
    if (sh.method !== 'courier') fail('validation_failed', 'This is not a courier shipment');
    await tx`INSERT INTO courier_bookings (shipment_id, provider_id, booked_by, booking_ref, status_history)
             VALUES (${id}, ${b.providerId}, ${p.userId}, ${b.bookingRef}, ${tx.json([{ status: 'booked', at: new Date().toISOString() }] as never)})`;
    await tx`UPDATE shipments SET courier_provider_id = ${b.providerId}, tracking_number = ${b.trackingNumber}, courier_cost = coalesce(${b.courierCost ?? null}, courier_cost) WHERE id = ${id}`;
    if (sh.so_status === 'preparing') await transition(tx, codeSecret(c), sh.seller_order_id as string, p, { to: 'shipped', note: `Booked with courier, tracking ${b.trackingNumber}` });
    await audit(tx, p, 'shipment.courier_booked', 'shipment', id, { after: b, cityId: sh.origin_city_id as string });
    return { ok: true, note: 'Manual booking recorded. Automatic courier integration needs a real courier account and API credentials.' };
  }));
});

// ---------------------------------------------------------------- finance
adminOpsRoutes.get('/finance/overview', async (c) => {
  requirePerm(c.get('principal'), 'finance.view');
  const db = c.get('db');
  return c.json({ trialBalance: await trialBalance(db),
    accounts: await db`SELECT a.code, a.name, a.type, coalesce(sum(e.debit),0)::bigint AS debit, coalesce(sum(e.credit),0)::bigint AS credit
                         FROM financial_accounts a LEFT JOIN ledger_entries e ON e.account_id = a.id WHERE a.owner_type = 'platform' GROUP BY a.id ORDER BY a.code` });
});
adminOpsRoutes.get('/finance/commission-payments', async (c) => {
  requirePerm(c.get('principal'), 'finance.view');
  return c.json({ payments: await c.get('db')`SELECT cp.*, s.business_name,
        (SELECT string_agg(DISTINCT s2.business_name, ', ') FROM commission_payments x JOIN sellers s2 ON s2.id = x.seller_id WHERE x.id <> cp.id AND x.status <> 'rejected' AND cp.method <> 'cash' AND coalesce(cp.reference, '') <> ''
            AND upper(regexp_replace(x.reference, '[^A-Za-z0-9]', '', 'g')) = upper(regexp_replace(cp.reference, '[^A-Za-z0-9]', '', 'g')) AND (SELECT enabled FROM feature_flags WHERE key = 'payment_ref_check')) AS same_reference
      FROM commission_payments cp JOIN sellers s ON s.id = cp.seller_id
                                              WHERE (${c.req.query('status') ?? null}::text IS NULL OR cp.status = ${c.req.query('status') ?? null}) ORDER BY cp.created_at DESC LIMIT 200` });
});
adminOpsRoutes.post('/finance/commission-payments/:id/verify', async (c) => {
  const p = requirePerm(c.get('principal'), 'settlements.manage');
  const b = await body(c, z.object({ accept: z.boolean(), note: z.string().max(300).optional() }));
  return c.json(await inTx(c, (tx) => fin.verifyCommissionPayment(tx, p, param(c, 'id'), b.accept, b.note)));
});
adminOpsRoutes.post('/finance/settlements', async (c) => {
  const p = requirePerm(c.get('principal'), 'settlements.manage'); requireReauth(p);
  const b = await body(c, z.object({ sellerId: uuid, frequency: z.enum(['daily', 'weekly', 'manual']).default('manual') }));
  return c.json(await inTx(c, (tx) => fin.createSettlement(tx, p, b.sellerId, b.frequency)), 201);
});
adminOpsRoutes.post('/finance/settlements/:id/pay', async (c) => {
  const p = requirePerm(c.get('principal'), 'settlements.manage'); requireReauth(p);
  const b = await body(c, z.object({ reference: z.string().min(3).max(80) }));
  return c.json(await inTx(c, (tx) => fin.paySettlement(tx, p, param(c, 'id'), b.reference)));
});
adminOpsRoutes.post('/finance/rider-handover', async (c) => {
  const p = requirePerm(c.get('principal'), 'settlements.manage');
  const b = await body(c, z.object({ riderId: uuid, amount: paisa.min(1) }));
  return c.json(await inTx(c, (tx) => fin.riderCashHandover(tx, p, b.riderId, b.amount)));
});
adminOpsRoutes.post('/finance/courier-remittance', async (c) => {
  const p = requirePerm(c.get('principal'), 'settlements.manage');
  const b = await body(c, z.object({ providerId: uuid, amount: paisa.min(1), reference: z.string().min(3).max(80) }));
  return c.json(await inTx(c, (tx) => fin.courierRemittance(tx, p, b.providerId, b.amount, b.reference)));
});
adminOpsRoutes.post('/finance/adjustments', async (c) => {
  const p = requirePerm(c.get('principal'), 'finance.adjust.request');
  const b = await body(c, z.object({ account: z.string().max(120), counter: z.string().max(120), amount: paisa.min(1), direction: z.enum(['debit', 'credit']), reason }));
  return c.json({ id: await inTx(c, (tx) => fin.requestAdjustment(tx, p, b)) }, 201);
});
adminOpsRoutes.post('/finance/adjustments/:id/decision', async (c) => {
  const p = requirePerm(c.get('principal'), 'finance.adjust.approve'); requireReauth(p);
  const b = await body(c, z.object({ approve: z.boolean() }));
  return c.json(await inTx(c, (tx) => fin.approveAdjustment(tx, p, param(c, 'id'), b.approve)));
});

// ---------------------------------------------------------------- returns + refunds
adminOpsRoutes.get('/returns', async (c) => {
  requirePerm(c.get('principal'), 'support.handle');
  return c.json({ returns: await c.get('db')`SELECT r.*, so.sub_number, so.origin_city_id FROM return_requests r JOIN seller_orders so ON so.id = r.seller_order_id
                                            WHERE (${c.req.query('status') ?? null}::text IS NULL OR r.status = ${c.req.query('status') ?? null}) ORDER BY r.created_at DESC LIMIT 200` });
});
adminOpsRoutes.post('/returns/:id/resolve', async (c) => {
  const p = requirePerm(c.get('principal'), 'refunds.approve');
  const b = await body(c, z.object({ approve: z.boolean(), note: z.string().max(500).optional(), restock: z.boolean().default(true),
    refundMethod: z.enum(['manual', 'bank_transfer', 'jazzcash', 'easypaisa', 'cash']).default('bank_transfer'), fundedBy: z.enum(['seller', 'platform']).default('seller') }));
  return c.json(await inTx(c, (tx) => fin.resolveReturn(tx, p, param(c, 'id'), b)));
});
adminOpsRoutes.post('/refunds/:id/pay', async (c) => {
  const p = requirePerm(c.get('principal'), 'refunds.approve'); requireReauth(p);
  return c.json(await inTx(c, (tx) => fin.payRefund(tx, p, param(c, 'id'))));
});

// ---------------------------------------------------------------- support
adminOpsRoutes.get('/support/tickets', async (c) => {
  requireUser(c.get('principal'));
  const cities = scopeList(c, 'support.handle');
  if (cities && cities.length === 0) fail('forbidden', 'You do not have permission for this action');
  return c.json({ tickets: await c.get('db')`SELECT * FROM support_tickets WHERE (${c.req.query('status') ?? null}::text IS NULL OR status = ${c.req.query('status') ?? null})
                                             AND (${cities}::uuid[] IS NULL OR city_id = ANY(${cities}::uuid[]))
        ORDER BY CASE WHEN (SELECT enabled FROM feature_flags WHERE key = 'ticket_priority') AND status NOT IN ('resolved','closed') THEN array_position(ARRAY['urgent','high','normal','low'], priority) ELSE 9 END, created_at DESC LIMIT 200` });
});
adminOpsRoutes.post('/support/tickets/:id/reply', async (c) => {
  const id = param(c, 'id');
  const b = await body(c, z.object({ body: z.string().trim().min(1).max(4000), internal: z.boolean().default(false),
    status: z.enum(['open', 'assigned', 'waiting_customer', 'resolved', 'closed']).optional(), assignToMe: z.boolean().default(false) }));
  return c.json(await inTx(c, async (tx) => {
    const [t] = await tx`SELECT * FROM support_tickets WHERE id = ${id} FOR UPDATE`;
    if (!t) fail('not_found', 'Ticket not found');
    const p = requirePerm(c.get('principal'), 'support.handle', t.city_id as string);
    await tx`INSERT INTO ticket_messages (ticket_id, author_id, body, is_internal) VALUES (${id}, ${p.userId}, ${b.body}, ${b.internal})`;
    await tx`UPDATE support_tickets SET status = coalesce(${b.status ?? null}, status), assigned_to = CASE WHEN ${b.assignToMe} THEN ${p.userId}::uuid ELSE assigned_to END,
              updated_at = now() WHERE id = ${id}`;
    if (!b.internal) await notify(tx, t.opened_by as string, 'support.reply', `Ticket ${t.ticket_number}`, 'Zahi Bazaar support replied to your ticket', { ticketId: id });
    await audit(tx, p, 'support.replied', 'support_ticket', id, { after: { internal: b.internal, status: b.status }, cityId: t.city_id as string });
    return { ok: true };
  }));
});

// ---------------------------------------------------------------- fraud review (flags never block automatically; humans decide)
adminOpsRoutes.get('/fraud-flags', async (c) => {
  requirePerm(c.get('principal'), 'fraud.review');
  return c.json({ flags: await c.get('db')`SELECT f.*, CASE f.subject_type WHEN 'seller' THEN (SELECT business_name FROM sellers WHERE id::text = f.subject_id) ELSE (SELECT full_name FROM users WHERE id::text = f.subject_id) END AS subject_name
      FROM fraud_flags f WHERE f.status = coalesce(${c.req.query('status') ?? null}, 'open') ORDER BY f.created_at DESC LIMIT 200` });
});
adminOpsRoutes.post('/fraud-flags/:id', async (c) => {
  const p = requirePerm(c.get('principal'), 'fraud.review');
  const b = await body(c, z.object({ status: z.enum(['confirmed', 'dismissed']), note: z.string().max(300).optional() }));
  const id = param(c, 'id');
  return c.json(await inTx(c, async (tx) => {
    const [f] = await tx`UPDATE fraud_flags SET status = ${b.status}, reviewed_by = ${p.userId} WHERE id = ${id} RETURNING *`;
    if (!f) fail('not_found', 'Flag not found');
    await audit(tx, p, `fraud.${b.status}`, 'fraud_flag', id, { after: f, reason: b.note });
    return f;
  }));
});

// ---------------------------------------------------------------- reports
adminOpsRoutes.get('/reports/sales', async (c) => {
  requireUser(c.get('principal'));
  const cities = scopeList(c, 'reports.view');
  if (cities && cities.length === 0) fail('forbidden', 'You do not have permission for this action');
  const from = c.req.query('from') ?? new Date(Date.now() - 30 * 86_400_000).toISOString();
  const to = c.req.query('to') ?? new Date().toISOString();
  const rows = await c.get('db')`SELECT date_trunc('day', so.created_at AT TIME ZONE 'Asia/Karachi')::date AS day, so.origin_city_id, so.delivery_method,
        count(*)::int AS orders, sum(so.items_total)::bigint AS items_total, sum(so.shipping_charge)::bigint AS shipping, sum(so.commission_total)::bigint AS commission,
        count(*) FILTER (WHERE so.status IN ('delivered','completed'))::int AS delivered, count(*) FILTER (WHERE so.status = 'cancelled')::int AS cancelled
      FROM seller_orders so WHERE so.created_at >= ${from}::timestamptz AND so.created_at < ${to}::timestamptz
        AND (${cities}::uuid[] IS NULL OR so.origin_city_id = ANY(${cities}::uuid[]))
      GROUP BY 1, 2, 3 ORDER BY 1`;
  return c.json({ from, to, rows });
});

// ---------------------------------------------------------------- system health + backups
adminOpsRoutes.get('/system/health', async (c) => {
  requirePerm(c.get('principal'), 'system.health.view');
  const db = c.get('db');
  const [j] = await db`SELECT count(*) FILTER (WHERE status = 'queued')::int AS queued, count(*) FILTER (WHERE status = 'failed')::int AS failed,
                              count(*) FILTER (WHERE status = 'dead')::int AS dead FROM jobs`;
  const [b] = await db`SELECT max(finished_at) FILTER (WHERE status = 'succeeded') AS last_backup, count(*) FILTER (WHERE status = 'failed' AND started_at > now() - interval '7 days')::int AS failed_7d FROM backup_records`;
  const tb = await trialBalance(db);
  return c.json({ db: 'ok', jobs: j, backups: b, ledgerBalanced: tb.debit === tb.credit, time: new Date().toISOString() });
});
adminOpsRoutes.get('/backups', async (c) => {
  requirePerm(c.get('principal'), 'backups.view');
  return c.json({ backups: await c.get('db')`SELECT * FROM backup_records ORDER BY started_at DESC LIMIT 100` });
});
adminOpsRoutes.post('/backups/request', async (c) => {
  const p = requirePerm(c.get('principal'), 'backups.manage'); requireReauth(p);
  await inTx(c, async (tx) => {
    await enqueueJob(tx, 'backup.requested', { by: p.userId }, `backup:${new Date().toISOString().slice(0, 13)}`);
    await audit(tx, p, 'backup.requested', 'backup', null, {});
  });
  return c.json({ queued: true, note: 'The backup runner (scripts/backup.sh) picks this up; results appear in the backup list.' }, 202);
});
