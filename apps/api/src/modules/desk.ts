// The working lists behind the admin screens: money, returns, support, appeals, couriers, zones and the whole catalogue.
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppVars } from '../env';
import { fail } from '../lib/errors';
import { audit, citiesFor, notify, requirePerm, requireReauth, requireUser } from '../services/core';
import { setSellerRestriction } from '../services/finance';
import { acct, post } from '../services/ledger';
import { getSetting } from '../services/settings';
import { bumpRevision } from '../services/config';
import { body, inTx, page, paisa, param, uuid, type C } from './util';

export const deskRoutes = new Hono<{ Variables: AppVars }>();
const scope = (c: C, perm: string) => {
  requireUser(c.get('principal'));
  const s = citiesFor(c.get('principal'), perm);
  if (s !== 'all' && s.length === 0) fail('forbidden', 'You do not have permission for this action');
  return s === 'all' ? null : s;
};

// ---------------------------------------------------------------- money lists
/** What Zahi Bazaar owes and is owed, shop by shop, with settlements waiting to be paid. */
deskRoutes.get('/finance/desk', async (c) => {
  requirePerm(c.get('principal'), 'finance.view');
  const db = c.get('db');
  const [shops, settlements, riders, couriers, adjustments, days] = await Promise.all([
    db`SELECT s.id, s.business_name, coalesce(p.balance, 0)::bigint AS payable, coalesce(r.balance, 0)::bigint AS commission_owed, s.new_orders_restricted
         FROM sellers s LEFT JOIN account_balances p ON p.code = 'seller:' || s.id || ':payable' LEFT JOIN account_balances r ON r.code = 'seller:' || s.id || ':commission_receivable'
        WHERE NOT s.is_platform_owned AND (coalesce(p.balance, 0) <> 0 OR coalesce(r.balance, 0) <> 0) ORDER BY coalesce(p.balance, 0) DESC, s.business_name LIMIT 300`,
    db`SELECT st.id, st.status, st.frequency, st.netted_amount, st.payout_amount, st.payout_reference, st.created_at, st.paid_at, st.created_by, s.business_name, u.full_name AS created_by_name
         FROM settlements st JOIN sellers s ON s.id = st.seller_id LEFT JOIN users u ON u.id = st.created_by ORDER BY st.status IN ('draft','approved') DESC, st.created_at DESC LIMIT 100`,
    db`SELECT r.id, u.full_name, u.phone, coalesce(b.balance, 0)::bigint AS cash_held FROM riders r JOIN users u ON u.id = r.user_id LEFT JOIN account_balances b ON b.code = 'rider:' || r.id || ':cash_held'
        ORDER BY coalesce(b.balance, 0) DESC, u.full_name LIMIT 200`,
    db`SELECT cp.id, cp.name, coalesce(b.balance, 0)::bigint AS receivable,
          (SELECT min(sh.delivered_at) FROM shipments sh JOIN seller_orders so ON so.id = sh.seller_order_id WHERE sh.courier_provider_id = cp.id AND so.cod_collector = 'courier' AND sh.delivered_at IS NOT NULL
              AND sh.delivered_at > coalesce((SELECT max(t.posted_at) FROM ledger_transactions t WHERE t.kind = 'courier_remittance' AND t.ref_id::text = cp.id::text), '-infinity')) AS oldest_unpaid
         FROM courier_providers cp LEFT JOIN account_balances b ON b.code = 'courier:' || cp.id || ':cod_receivable' WHERE cp.deleted_at IS NULL ORDER BY cp.name`,
    db`SELECT a.*, u.full_name AS requested_by_name FROM financial_adjustments a JOIN users u ON u.id = a.requested_by ORDER BY a.status = 'requested' DESC, a.created_at DESC LIMIT 100`,
    getSetting<number>(db, 'courier.cod_remittance_days', {}, 7),
  ]);
  return c.json({ shops, settlements, riders, adjustments, courierDays: Number(days),
    couriers: couriers.map((x) => ({ ...x, late: Number(x.receivable) > 0 && !!x.oldest_unpaid && Date.now() - new Date(x.oldest_unpaid as string).getTime() > Number(days) * 86_400_000 })) });
});
deskRoutes.post('/finance/settlements/:id/cancel', async (c) => {
  const p = requirePerm(c.get('principal'), 'settlements.manage');
  const id = param(c, 'id'), b = await body(c, z.object({ reason: z.string().trim().min(3).max(300) }));
  return c.json(await inTx(c, async (tx) => {
    const [s] = await tx`UPDATE settlements SET status = 'cancelled' WHERE id = ${id} AND status IN ('draft','approved') RETURNING seller_id`;
    if (!s) fail('conflict', 'Only a settlement that is not paid yet can be cancelled');
    await audit(tx, p, 'settlement.cancel', 'settlement', id, { sellerId: s.seller_id as string, reason: b.reason });
    return { ok: true };
  }));
});
/** Charges one fee rule to one shop. Nothing is charged by itself: a person presses the button, and the amount comes from the rule. */
deskRoutes.post('/fees/:id/charge', async (c) => {
  const p = requirePerm(c.get('principal'), 'fees.manage'); requireReauth(p);
  const id = param(c, 'id'), b = await body(c, z.object({ sellerId: uuid, units: z.number().int().min(1).max(1000).default(1), key: z.string().min(8).max(100) }));
  return c.json(await inTx(c, async (tx) => {
    const [f] = await tx`SELECT * FROM fee_rules WHERE id = ${id} AND is_active AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now())`;
    if (!f) fail('not_found', 'This fee is not in force');
    const [s] = await tx`SELECT id, city_id, owner_user_id, is_platform_owned FROM sellers WHERE id = ${b.sellerId} AND status = 'approved'`;
    if (!s) fail('not_found', 'Shop not found');
    if (s.is_platform_owned) fail('validation_failed', 'The Official Store does not pay marketplace fees');
    if ((f.scope === 'seller' && f.seller_id !== s.id) || (f.scope === 'city' && f.city_id !== s.city_id)) fail('validation_failed', 'This fee is not meant for this shop');
    const idem = `fee:${id}:${b.sellerId}:${b.key}`;
    const [was] = await tx`SELECT 1 FROM ledger_transactions WHERE idempotency_key = ${idem}`;
    if (was) return { ok: true, repeated: true };
    const amount = Number(f.amount) * (f.period === 'per_unit' ? b.units : 1);
    if (amount <= 0) fail('validation_failed', 'This fee is zero');
    await post(tx, [{ account: acct.sellerCommissionReceivable(b.sellerId), debit: amount }, { account: acct.feeRevenue, credit: amount }],
      { kind: 'seller_fee', refType: 'fee_rule', refId: id, memo: f.fee_type as string, cityId: s.city_id as string, createdBy: p.userId, idempotencyKey: idem });
    await audit(tx, p, 'fee.charged', 'seller', b.sellerId, { sellerId: b.sellerId, after: { feeType: f.fee_type, amount } });
    await notify(tx, s.owner_user_id as string, 'fee.charged', 'Fee added to your account', `Rs. ${amount / 100}: ${String(f.fee_type).replace(/_/g, ' ')}`, { sellerId: b.sellerId });
    return { ok: true, amount };
  }), 201);
});

// ---------------------------------------------------------------- bank transfers of customers
/** Payments to check in the bank account, and paid orders that were cancelled (that money must go back). */
deskRoutes.get('/finance/bank-transfers', async (c) => {
  requirePerm(c.get('principal'), 'finance.view');
  return c.json({ payments: await c.get('db')`SELECT p.id, p.amount, p.status, p.provider_ref, p.created_at, so.sub_number, so.status AS order_status, u.full_name AS customer, u.phone AS customer_phone
      FROM payments p JOIN seller_orders so ON so.id = p.seller_order_id JOIN orders o ON o.id = p.order_id LEFT JOIN users u ON u.id = o.customer_id
     WHERE p.method = 'bank_transfer' AND (p.status = 'awaiting_verification' OR (p.status = 'paid' AND so.status = 'cancelled')) ORDER BY p.created_at LIMIT 200` });
});
deskRoutes.post('/finance/bank-transfers/:id', async (c) => {
  const p = requirePerm(c.get('principal'), 'settlements.manage'); requireReauth(p);
  const id = param(c, 'id'), b = await body(c, z.object({ action: z.enum(['received', 'refunded']) }));
  return c.json(await inTx(c, async (tx) => {
    const [pay] = await tx`SELECT p.*, so.status AS order_status, so.sub_number, o.customer_id FROM payments p JOIN seller_orders so ON so.id = p.seller_order_id JOIN orders o ON o.id = p.order_id
                            WHERE p.id = ${id} AND p.method = 'bank_transfer' FOR UPDATE OF p`;
    if (!pay) fail('not_found', 'Payment not found');
    const ok = b.action === 'received' ? pay.status === 'awaiting_verification' && pay.order_status !== 'cancelled' : pay.status === 'paid' && pay.order_status === 'cancelled';
    if (!ok) fail('conflict', 'This payment is not waiting for that step');
    await tx`UPDATE payments SET status = ${b.action === 'received' ? 'paid' : 'refunded'}, verified_by = ${p.userId}, updated_at = now() WHERE id = ${id}`;
    if (pay.customer_id) await notify(tx, pay.customer_id as string, `payment.${b.action}`, `Order ${pay.sub_number}`, b.action === 'received' ? 'We received your bank payment' : 'Your bank payment was sent back', {});
    await audit(tx, p, `payment.bank_${b.action}`, 'payment', id, { after: { amount: pay.amount, reference: pay.provider_ref } });
    return { ok: true };
  }));
});

// ---------------------------------------------------------------- returns and refunds
deskRoutes.get('/returns-desk', async (c) => {
  requirePerm(c.get('principal'), 'support.handle');
  const db = c.get('db');
  const days = Number(await getSetting(db, 'financial.refund_window_days', {}, 7));
  return c.json({ targetDays: days,
    returns: await db`SELECT r.id, r.status, r.reason, r.details, r.image_keys, r.resolution, r.seller_response, r.support_note, r.created_at, so.sub_number, so.id AS seller_order_id, st.name AS store_name, u.full_name AS customer,
          (SELECT json_agg(json_build_object('title', oi.title_snapshot, 'qty', ri.qty, 'price', oi.unit_price)) FROM return_items ri JOIN order_items oi ON oi.id = ri.order_item_id WHERE ri.return_id = r.id) AS items
        FROM return_requests r JOIN seller_orders so ON so.id = r.seller_order_id JOIN stores st ON st.id = so.store_id LEFT JOIN users u ON u.id = r.customer_id
       ORDER BY r.status IN ('requested','support_review') DESC, r.created_at DESC LIMIT 200`,
    refunds: await db`SELECT rf.id, rf.amount, rf.method, rf.funded_by, rf.status, rf.created_at, so.sub_number, st.name AS store_name, u.full_name AS customer, u.phone AS customer_phone,
          rf.status = 'approved' AND rf.created_at < now() - make_interval(days => ${days}) AS late
        FROM refunds rf JOIN seller_orders so ON so.id = rf.seller_order_id JOIN stores st ON st.id = so.store_id JOIN orders o ON o.id = so.order_id LEFT JOIN users u ON u.id = o.customer_id
       ORDER BY rf.status = 'approved' DESC, rf.created_at DESC LIMIT 200` });
});

// ---------------------------------------------------------------- support ticket with its whole conversation
deskRoutes.get('/support/tickets/:id', async (c) => {
  const id = param(c, 'id'), db = c.get('db');
  const [t] = await db`SELECT t.*, u.full_name AS customer, u.phone AS customer_phone, o.order_number, a.full_name AS assigned_name FROM support_tickets t JOIN users u ON u.id = t.opened_by
                         LEFT JOIN orders o ON o.id = t.order_id LEFT JOIN users a ON a.id = t.assigned_to WHERE t.id = ${id}`;
  if (!t) fail('not_found', 'Ticket not found');
  requirePerm(c.get('principal'), 'support.handle', t.city_id as string);
  return c.json({ ticket: t, messages: await db`SELECT m.id, m.body, m.is_internal, m.created_at, m.author_id = ${t.opened_by as string} AS from_customer, u.full_name AS author
      FROM ticket_messages m LEFT JOIN users u ON u.id = m.author_id WHERE m.ticket_id = ${id} ORDER BY m.created_at` });
});

// ---------------------------------------------------------------- seller appeals
deskRoutes.get('/appeals', async (c) => {
  const cities = scope(c, 'sellers.verify');
  return c.json({ appeals: await c.get('db')`SELECT a.*, s.business_name, s.new_orders_restricted, s.restriction_reason FROM seller_appeals a JOIN sellers s ON s.id = a.seller_id
      WHERE (${cities}::uuid[] IS NULL OR s.city_id = ANY(${cities}::uuid[])) ORDER BY a.status = 'open' DESC, a.created_at DESC LIMIT 200` });
});
deskRoutes.post('/appeals/:id', async (c) => {
  const id = param(c, 'id'), b = await body(c, z.object({ accept: z.boolean(), response: z.string().trim().min(3).max(2000), liftRestriction: z.boolean().default(false) }));
  return c.json(await inTx(c, async (tx) => {
    const [a] = await tx`SELECT a.*, s.city_id, s.owner_user_id FROM seller_appeals a JOIN sellers s ON s.id = a.seller_id WHERE a.id = ${id} FOR UPDATE OF a`;
    if (!a) fail('not_found', 'Appeal not found');
    const p = requirePerm(c.get('principal'), 'sellers.verify', a.city_id as string);
    if (a.status !== 'open') fail('conflict', 'This appeal was already answered');
    await tx`UPDATE seller_appeals SET status = ${b.accept ? 'accepted' : 'rejected'}, response = ${b.response} WHERE id = ${id}`;
    if (b.accept && b.liftRestriction) { requirePerm(p, 'commission.manage', a.city_id as string); await setSellerRestriction(tx, p, a.seller_id as string, false, 'Appeal accepted'); }
    await notify(tx, a.owner_user_id as string, 'seller.appeal', 'Answer to your appeal', b.response, { appealId: id });
    await audit(tx, p, b.accept ? 'appeal.accepted' : 'appeal.rejected', 'seller_appeal', id, { sellerId: a.seller_id as string, cityId: a.city_id as string, reason: b.response });
    return { ok: true };
  }));
});

// ---------------------------------------------------------------- couriers and their rates (nationwide delivery works only with a rate)
deskRoutes.get('/couriers', async (c) => {
  requirePerm(c.get('principal'), 'couriers.manage');
  const db = c.get('db');
  return c.json({ providers: await db`SELECT id, code, name, integration, is_active, tracking_url_template, cod_supported FROM courier_providers WHERE deleted_at IS NULL ORDER BY name`,
    rates: await db`SELECT r.*, o.name_en AS origin_name, d.name_en AS dest_name FROM courier_rates r LEFT JOIN cities o ON o.id = r.origin_city_id LEFT JOIN cities d ON d.id = r.dest_city_id
                     ORDER BY r.is_active DESC, r.max_weight_grams, r.charge LIMIT 500` });
});
deskRoutes.post('/couriers', async (c) => {
  const p = requirePerm(c.get('principal'), 'couriers.manage');
  const b = await body(c, z.object({ code: z.string().regex(/^[a-z0-9_-]{2,30}$/, 'Use small letters, like tcs'), name: z.string().trim().min(2).max(60), codSupported: z.boolean().default(true),
    trackingUrl: z.string().url().startsWith('https://').includes('{tracking}', { message: 'Write {tracking} where the number goes' }).optional() }));
  return c.json(await inTx(c, async (tx) => {
    const [dup] = await tx`SELECT 1 FROM courier_providers WHERE code = ${b.code}`;
    if (dup) fail('conflict', 'This courier is already in the list');
    const [r] = await tx`INSERT INTO courier_providers (code, name, cod_supported, tracking_url_template) VALUES (${b.code}, ${b.name}, ${b.codSupported}, ${b.trackingUrl ?? null}) RETURNING *`;
    await audit(tx, p, 'courier.created', 'courier_provider', r.id as string, { after: r });
    return r;
  }), 201);
});
deskRoutes.patch('/couriers/:id', async (c) => {
  const p = requirePerm(c.get('principal'), 'couriers.manage');
  const id = param(c, 'id'), b = await body(c, z.object({ isActive: z.boolean() }));
  return c.json(await inTx(c, async (tx) => {
    const [r] = await tx`UPDATE courier_providers SET is_active = ${b.isActive} WHERE id = ${id} AND deleted_at IS NULL RETURNING id, name, is_active`;
    if (!r) fail('not_found', 'Courier not found');
    await audit(tx, p, 'courier.updated', 'courier_provider', id, { after: r });
    return r;
  }));
});
deskRoutes.post('/couriers/:id/rates', async (c) => {
  const p = requirePerm(c.get('principal'), 'couriers.manage');
  const id = param(c, 'id');
  const b = await body(c, z.object({ originCityId: uuid.optional(), destCityId: uuid.optional(), maxWeightGrams: z.number().int().min(50).max(100_000), charge: paisa, cost: paisa.default(0),
    codAllowed: z.boolean().default(true), daysMin: z.number().int().min(0).max(30).default(2), daysMax: z.number().int().min(1).max(60).default(5) }).refine((v) => v.daysMin <= v.daysMax, 'The first day must be before the last'));
  return c.json(await inTx(c, async (tx) => {
    const [cp] = await tx`SELECT 1 FROM courier_providers WHERE id = ${id} AND deleted_at IS NULL`;
    if (!cp) fail('not_found', 'Courier not found');
    // a new price for the same route and weight takes the place of the old one (orders keep the price they were placed with)
    await tx`UPDATE courier_rates SET is_active = false WHERE provider_id = ${id} AND max_weight_grams = ${b.maxWeightGrams} AND is_active
               AND origin_city_id IS NOT DISTINCT FROM ${b.originCityId ?? null} AND dest_city_id IS NOT DISTINCT FROM ${b.destCityId ?? null}`;
    const [r] = await tx`INSERT INTO courier_rates (provider_id, origin_city_id, dest_city_id, max_weight_grams, charge, cost, cod_allowed, est_days_min, est_days_max)
      VALUES (${id}, ${b.originCityId ?? null}, ${b.destCityId ?? null}, ${b.maxWeightGrams}, ${b.charge}, ${b.cost}, ${b.codAllowed}, ${b.daysMin}, ${b.daysMax}) RETURNING *`;
    await audit(tx, p, 'courier_rate.created', 'courier_rate', r.id as string, { after: r });
    return r;
  }), 201);
});
deskRoutes.delete('/courier-rates/:id', async (c) => {
  const p = requirePerm(c.get('principal'), 'couriers.manage');
  const id = param(c, 'id');
  const [r] = await c.get('db')`UPDATE courier_rates SET is_active = false WHERE id = ${id} AND is_active RETURNING id`;
  if (!r) fail('not_found', 'Rate not found');
  await audit(c.get('db'), p, 'courier_rate.stopped', 'courier_rate', id, {});
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- delivery zones of a city
deskRoutes.get('/cities/:id/zones', async (c) => {
  const id = param(c, 'id');
  requirePerm(c.get('principal'), 'geo.manage', id);
  return c.json({ zones: await c.get('db')`SELECT z.id, z.name_en, z.name_ur, z.is_active, coalesce((SELECT array_agg(area_id) FROM delivery_zone_areas a WHERE a.zone_id = z.id), '{}') AS area_ids
      FROM delivery_zones z WHERE z.city_id = ${id} AND z.deleted_at IS NULL ORDER BY z.name_en` });
});
deskRoutes.patch('/cities/:id/zones/:zoneId', async (c) => {
  const id = param(c, 'id'), zoneId = param(c, 'zoneId');
  const p = requirePerm(c.get('principal'), 'geo.manage', id);
  const b = await body(c, z.object({ nameEn: z.string().trim().min(2).max(80).optional(), isActive: z.boolean().optional(), areaIds: z.array(uuid).max(500).optional() }));
  return c.json(await inTx(c, async (tx) => {
    const [r] = await tx`UPDATE delivery_zones SET name_en = coalesce(${b.nameEn ?? null}, name_en), is_active = coalesce(${b.isActive ?? null}, is_active)
                          WHERE id = ${zoneId} AND city_id = ${id} AND deleted_at IS NULL RETURNING *`;
    if (!r) fail('not_found', 'Zone not found');
    if (b.areaIds) {
      const ids = [...new Set(b.areaIds)];
      const ok = await tx`SELECT id FROM areas WHERE city_id = ${id} AND id = ANY(${ids}::uuid[])`;
      if (ok.length !== ids.length) fail('validation_failed', 'Every area must belong to this city');
      await tx`DELETE FROM delivery_zone_areas WHERE zone_id = ${zoneId}`;
      for (const a of ids) await tx`INSERT INTO delivery_zone_areas (zone_id, area_id) VALUES (${zoneId}, ${a})`;
    }
    await audit(tx, p, 'zone.updated', 'delivery_zone', zoneId, { after: b, cityId: id });
    await bumpRevision(tx);
    return { ok: true };
  }));
});

// ---------------------------------------------------------------- the whole catalogue
deskRoutes.get('/catalogue', async (c) => {
  const cities = scope(c, 'products.moderate');
  const { limit, offset } = page(c);
  const q = (c.req.query('q') ?? '').trim().slice(0, 100), status = c.req.query('status') ?? null;
  return c.json({ products: await c.get('db')`SELECT p.id, p.slug, p.title_en, p.status, p.updated_at, p.moderation_note, s.business_name, ca.name_en AS category_name,
        (SELECT min(coalesce(v.sale_price, v.price)) FROM product_variants v WHERE v.product_id = p.id AND v.is_active) AS price,
        (SELECT sum(i.on_hand - i.reserved)::int FROM product_variants v JOIN inventory i ON i.variant_id = v.id WHERE v.product_id = p.id) AS stock
      FROM products p JOIN sellers s ON s.id = p.seller_id JOIN categories ca ON ca.id = p.category_id
     WHERE p.deleted_at IS NULL AND (${status}::text IS NULL OR p.status = ${status}) AND (${q} = '' OR p.title_en ILIKE ${'%' + q + '%'} OR s.business_name ILIKE ${'%' + q + '%'})
       AND (${cities}::uuid[] IS NULL OR s.city_id = ANY(${cities}::uuid[])) ORDER BY p.updated_at DESC LIMIT ${limit} OFFSET ${offset}` });
});

/** One custom page with its content, for the editor. */
deskRoutes.get('/pages/:id', async (c) => {
  requirePerm(c.get('principal'), 'pages.manage');
  const [r] = await c.get('db')`SELECT id, slug, title_en, title_ur, blocks, seo_title, seo_description, status, updated_at FROM cms_pages WHERE id = ${param(c, 'id')} AND deleted_at IS NULL`;
  if (!r) fail('not_found', 'Page not found');
  return c.json(r);
});

// ---------------------------------------------------------------- shops shown first on the homepage
deskRoutes.get('/featured-stores', async (c) => {
  requirePerm(c.get('principal'), 'coupons.manage');
  return c.json({ stores: await c.get('db')`SELECT pr.id, pr.seller_id, s.business_name, pr.ends_at FROM promotions pr JOIN sellers s ON s.id = pr.seller_id
      WHERE pr.kind = 'featured_store' AND pr.is_active AND pr.deleted_at IS NULL AND pr.ends_at > now() ORDER BY pr.ends_at` });
});
deskRoutes.post('/featured-stores', async (c) => {
  const p = requirePerm(c.get('principal'), 'coupons.manage');
  const b = await body(c, z.object({ sellerId: uuid, days: z.number().int().min(1).max(366) }));
  return c.json(await inTx(c, async (tx) => {
    const [s] = await tx`SELECT 1 FROM sellers WHERE id = ${b.sellerId} AND status = 'approved'`;
    if (!s) fail('not_found', 'Shop not found');
    await tx`UPDATE promotions SET is_active = false WHERE kind = 'featured_store' AND seller_id = ${b.sellerId} AND is_active`;
    const [r] = await tx`INSERT INTO promotions (kind, seller_id, funded_by, starts_at, ends_at) VALUES ('featured_store', ${b.sellerId}, 'platform', now(), now() + make_interval(days => ${b.days})) RETURNING id, ends_at`;
    await audit(tx, p, 'featured_store.added', 'seller', b.sellerId, { sellerId: b.sellerId, after: b });
    return r;
  }), 201);
});
deskRoutes.delete('/featured-stores/:id', async (c) => {
  const p = requirePerm(c.get('principal'), 'coupons.manage');
  const id = param(c, 'id');
  const [r] = await c.get('db')`UPDATE promotions SET is_active = false WHERE id = ${id} AND kind = 'featured_store' AND is_active RETURNING seller_id`;
  if (!r) fail('not_found', 'Not in the list');
  await audit(c.get('db'), p, 'featured_store.removed', 'seller', r.seller_id as string, { sellerId: r.seller_id as string });
  return c.json({ ok: true });
});
