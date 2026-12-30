// Follow a shop, collected coupons, "any 3" deals, coins, friends, coming sales, price for many pieces, similar items, and the shop's agreement.
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppVars, Db } from '../env';
import { fail } from '../lib/errors';
import { randomToken } from '../lib/crypto';
import { agreementFacts, agreementMissing, agreementText, lastSignature, signAgreement } from '../services/agreement';
import { audit, flagEnabled, notify, notifyStaff, requireFlag, requireUser, shopPeople } from '../services/core';
import { categoryFacts } from '../services/facts';
import { coinBalance, coinRules, giveCoupon, myCoupons } from '../services/perks';
import { getSetting } from '../services/settings';
import { rateLimit } from '../middleware';
import { productCard } from './public';
import { gate, OFFICIAL_SELLER_ID } from './seller';
import { body, inTx, page, paisa, param, uuid, type C } from './util';

export const offerRoutes = new Hono<{ Variables: AppVars }>();
const live = (db: Db) => db`p.status = 'published' AND p.deleted_at IS NULL AND s.status = 'approved' AND st.is_active AND p.category_id NOT IN (SELECT zb_categories_off())`;
/** The words a coupon is shown with; never the id of the person it belongs to. */
const couponCols = (db: Db) => db`c.id, c.code, c.kind, c.value_bps, c.value_amount, c.max_discount, c.min_order, c.ends_at, c.source, c.min_qty, c.is_welcome, c.seller_id,
  (SELECT st.name FROM stores st WHERE st.seller_id = c.seller_id LIMIT 1) AS store_name, (SELECT st.slug FROM stores st WHERE st.seller_id = c.seller_id LIMIT 1) AS store_slug,
  (SELECT p.title_en FROM products p WHERE p.id = c.product_id) AS product_title, (SELECT p.slug FROM products p WHERE p.id = c.product_id) AS product_slug`;
const openCoupon = (db: Db) => db`c.is_public AND c.user_id IS NULL AND c.is_active AND c.deleted_at IS NULL AND (c.starts_at IS NULL OR c.starts_at <= now()) AND (c.ends_at IS NULL OR c.ends_at > now())
  AND (c.usage_limit IS NULL OR c.used_count < c.usage_limit)`;

// ---------------------------------------------------------------- what the item page and the shop page show
// These pages are kept near the visitors for some seconds (deploy/pages-front). So nothing personal may be in here: that is asked separately, at /offers/state.
export async function shopOffers(db: Db, sellerId: string, productId?: string) {
  const [collect, coupons, bundles] = await Promise.all([flagEnabled(db, 'collect_coupons'), flagEnabled(db, 'coupons'), flagEnabled(db, 'bundle_deals')]);
  const cs = collect && coupons ? await db`SELECT ${couponCols(db)}
      FROM coupons c WHERE ${openCoupon(db)} AND (c.seller_id = ${sellerId} OR c.seller_id IS NULL) AND NOT c.is_welcome ORDER BY c.seller_id IS NULL, c.created_at DESC LIMIT 6` : [];
  const ds = bundles ? await db`SELECT d.id, d.title, d.qty, d.price, d.ends_at, (SELECT json_agg(x) FROM (SELECT p.id, p.slug, p.title_en, p.title_ur,
        (SELECT min(zb_unit_price(v.id, v.price, v.sale_price)) FROM product_variants v WHERE v.product_id = p.id AND v.is_active) AS price,
        (SELECT ma.storage_key FROM product_media pm JOIN media_assets ma ON ma.id = pm.media_id WHERE pm.product_id = p.id ORDER BY pm.sort_order LIMIT 1) AS image_key
        FROM bundle_deal_items i JOIN products p ON p.id = i.product_id WHERE i.deal_id = d.id AND p.status = 'published' AND p.deleted_at IS NULL LIMIT 20) x) AS items
      FROM bundle_deals d WHERE d.seller_id = ${sellerId} AND d.is_active AND d.starts_at <= now() AND (d.ends_at IS NULL OR d.ends_at > now())
        AND (${productId ?? null}::uuid IS NULL OR EXISTS (SELECT 1 FROM bundle_deal_items i WHERE i.deal_id = d.id AND i.product_id = ${productId ?? null})) ORDER BY d.created_at DESC LIMIT 5` : [];
  return { coupons: cs, deals: ds.filter((d) => (d.items as unknown[] | null)?.length) };
}

/** What is this person's own on an item or shop page: which coupons he has, whether he follows, whether he wants to be reminded. */
offerRoutes.get('/offers/state', async (c) => {
  const p = requireUser(c.get('principal')), db = c.get('db'), store = c.req.query('store') ?? '', product = uuid.safeParse(c.req.query('product')).data ?? null;
  const [[f], ks, rs, ws] = await Promise.all([db`SELECT 1 AS yes FROM store_follows f JOIN stores st ON st.id = f.store_id WHERE f.user_id = ${p.userId} AND st.slug = ${store}`,
    db`SELECT coupon_id FROM collected_coupons WHERE user_id = ${p.userId}`, product ? db`SELECT 1 FROM sale_reminders WHERE user_id = ${p.userId} AND product_id = ${product} AND NOT sent AND starts_at > now()` : [],
    product ? db`SELECT a.variant_id FROM stock_alerts a JOIN product_variants v ON v.id = a.variant_id WHERE a.user_id = ${p.userId} AND v.product_id = ${product}` : []]);
  return c.json({ following: !!f, coupons: ks.map((k) => k.coupon_id), reminded: rs.length > 0, waiting: ws.map((w) => w.variant_id) });
});

/** "More like this": the same category and words of the title, near in price, things that can be bought now. */
offerRoutes.get('/products/:slug/similar', async (c) => {
  const db = c.get('db');
  if (!(await flagEnabled(db, 'similar_items'))) return c.json({ items: [] });
  const [me] = await db`SELECT p.id, p.category_id, p.title_en, p.brand_id, p.condition, ca.parent_id, (SELECT min(zb_unit_price(v.id, v.price, v.sale_price)) FROM product_variants v WHERE v.product_id = p.id AND v.is_active) AS price
      FROM products p JOIN categories ca ON ca.id = p.category_id WHERE p.slug = ${c.req.param('slug')} AND p.status = 'published' AND p.deleted_at IS NULL`;
  if (!me) fail('not_found', 'Product not found');
  const words = [...new Set(String(me.title_en).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2))].slice(0, 8), price = Math.max(1, Number(me.price));
  // first the 60 nearest by category, brand and words (cheap), only then their prices and pictures
  const rows = await db`WITH c AS MATERIALIZED (SELECT p.id, (p.category_id = ${me.category_id as string})::int * 4 + (p.brand_id IS NOT NULL AND p.brand_id IS NOT DISTINCT FROM ${me.brand_id as string | null})::int * 2
        + (SELECT count(*) FROM unnest(${words}::text[]) w WHERE lower(p.title_en) LIKE '%' || w || '%')::int * 2 + (p.condition = ${me.condition as string})::int AS near
      FROM products p JOIN sellers s ON s.id = p.seller_id JOIN stores st ON st.id = p.store_id JOIN categories ca ON ca.id = p.category_id
     WHERE ${live(db)} AND p.id <> ${me.id as string} AND (p.category_id = ${me.category_id as string} OR ca.parent_id = ${me.category_id as string} OR ca.id = ${me.parent_id as string | null} OR ca.parent_id = ${me.parent_id as string | null})
       AND EXISTS (SELECT 1 FROM product_variants v JOIN inventory i ON i.variant_id = v.id WHERE v.product_id = p.id AND v.is_active AND i.on_hand > i.reserved) ORDER BY near DESC, p.sold_count DESC LIMIT 60)
     SELECT * FROM (SELECT ${productCard(db)}, c.near FROM c JOIN products p ON p.id = c.id JOIN sellers s ON s.id = p.seller_id JOIN stores st ON st.id = p.store_id) x
     ORDER BY near - least(3, abs(ln(greatest(1, price)::numeric / ${price}))) DESC, sold_count DESC LIMIT 12`;
  return c.json({ items: rows.map(({ near: _n, ...r }) => r) });
});

/** Flash sales of the next seven days. The coming price is shown because the shop has fixed it already. */
offerRoutes.get('/offers/coming', async (c) => {
  const db = c.get('db'), u = c.get('principal')?.userId ?? null;
  if (!(await flagEnabled(db, 'upcoming_sales')) || !(await flagEnabled(db, 'flash_sales'))) return c.json({ items: [] });
  const city = c.req.query('city') ?? '';
  const rows = await db`SELECT ${productCard(db)}, x.starts_at, x.coming_price, EXISTS (SELECT 1 FROM sale_reminders r WHERE r.product_id = p.id AND r.user_id = ${u} AND r.starts_at = x.starts_at) AS reminded
      FROM (SELECT v.product_id, pr.starts_at, min(pr.promo_price) AS coming_price, row_number() OVER (PARTITION BY v.product_id ORDER BY pr.starts_at) AS n FROM promotions pr JOIN product_variants v ON v.id = pr.variant_id
             WHERE pr.kind = 'flash_sale' AND pr.is_active AND pr.deleted_at IS NULL AND v.is_active AND pr.starts_at > now() AND pr.starts_at < now() + interval '7 days' GROUP BY v.product_id, pr.starts_at) x
      JOIN products p ON p.id = x.product_id JOIN sellers s ON s.id = p.seller_id JOIN stores st ON st.id = p.store_id JOIN cities ci ON ci.id = s.city_id
     WHERE x.n = 1 AND ${live(db)} AND (${city} = '' OR ci.slug = ${city} OR p.allow_courier) ORDER BY x.starts_at LIMIT 24`;
  return c.json({ items: rows });
});
offerRoutes.put('/offers/remind/:productId', async (c) => {
  const p = requireUser(c.get('principal')), db = c.get('db'), id = param(c, 'productId'), b = await body(c, z.object({ on: z.boolean() }));
  await requireFlag(db, 'upcoming_sales');
  if (!b.on) { await db`DELETE FROM sale_reminders WHERE user_id = ${p.userId} AND product_id = ${id} AND NOT sent`; return c.json({ on: false }); }
  const [s] = await db`SELECT min(pr.starts_at) AS at FROM promotions pr JOIN product_variants v ON v.id = pr.variant_id WHERE v.product_id = ${id} AND pr.kind = 'flash_sale' AND pr.is_active AND pr.deleted_at IS NULL AND pr.starts_at > now()`;
  if (!s?.at) fail('conflict', 'This sale has already started');
  await db`INSERT INTO sale_reminders (user_id, product_id, starts_at) SELECT ${p.userId}, ${id}, min(pr.starts_at) FROM promotions pr JOIN product_variants v ON v.id = pr.variant_id
      WHERE v.product_id = ${id} AND pr.kind = 'flash_sale' AND pr.is_active AND pr.deleted_at IS NULL AND pr.starts_at > now() HAVING min(pr.starts_at) IS NOT NULL ON CONFLICT DO NOTHING`;
  return c.json({ on: true });
});

/** "Tell me when it is back": for one size or colour that is sold out. */
offerRoutes.put('/offers/stock-alert/:variantId', async (c) => {
  const p = requireUser(c.get('principal')), db = c.get('db'), id = param(c, 'variantId'), b = await body(c, z.object({ on: z.boolean() }));
  if (!b.on) { await db`DELETE FROM stock_alerts WHERE user_id = ${p.userId} AND variant_id = ${id}`; return c.json({ on: false }); }
  await requireFlag(db, 'stock_alerts');
  const [v] = await db`SELECT coalesce(i.on_hand - i.reserved, 0) AS available, (SELECT count(*)::int FROM stock_alerts WHERE user_id = ${p.userId}) AS mine FROM product_variants v JOIN products p ON p.id = v.product_id LEFT JOIN inventory i ON i.variant_id = v.id
      WHERE v.id = ${id} AND v.is_active AND p.status = 'published' AND p.deleted_at IS NULL`;
  if (!v) fail('not_found', 'Product not found');
  if (Number(v.available) > 0) fail('conflict', 'This item is available now');
  if (Number(v.mine) >= 100) fail('validation_failed', 'You are already waiting for 100 items');
  await db`INSERT INTO stock_alerts (user_id, variant_id) VALUES (${p.userId}, ${id}) ON CONFLICT DO NOTHING`;
  return c.json({ on: true });
});

// ---------------------------------------------------------------- the customer's own offers page
offerRoutes.get('/offers/mine', async (c) => {
  const p = requireUser(c.get('principal')), db = c.get('db');
  const [couponsOn, collect, friendOn, rules] = await Promise.all([flagEnabled(db, 'coupons'), flagEnabled(db, 'collect_coupons'), flagEnabled(db, 'referral_system'), coinRules(db)]);
  const mineIds = couponsOn ? (await myCoupons(db, p.userId, null)).map((r) => r.id as string) : [];
  const mine = mineIds.length ? await db`SELECT ${couponCols(db)} FROM coupons c WHERE c.id = ANY(${mineIds}::uuid[]) ORDER BY c.ends_at NULLS LAST` : [];
  const open = couponsOn && collect ? await db`SELECT ${couponCols(db)} FROM coupons c WHERE ${openCoupon(db)} AND NOT c.is_welcome AND NOT EXISTS (SELECT 1 FROM collected_coupons k WHERE k.coupon_id = c.id AND k.user_id = ${p.userId})
      AND (c.seller_id IS NULL OR EXISTS (SELECT 1 FROM sellers s JOIN stores st ON st.seller_id = s.id WHERE s.id = c.seller_id AND s.status = 'approved' AND st.is_active)) ORDER BY c.created_at DESC LIMIT 30` : [];
  let coins = null;
  if (rules) coins = { ...rules, balance: await coinBalance(db, p.userId), history: await db`SELECT delta, reason, created_at FROM loyalty_points WHERE user_id = ${p.userId} ORDER BY id DESC LIMIT 30` };
  let friend = null;
  const [mineAmt, hisAmt] = [await getSetting<number | null>(db, 'referral.reward_inviter', {}, null), await getSetting<number | null>(db, 'referral.reward_friend', {}, null)];
  if (friendOn && mineAmt != null && hisAmt != null) {
    let [u] = await db`SELECT referral_code FROM users WHERE id = ${p.userId}`;
    for (let i = 0; !u.referral_code && i < 5; i++) {
      const code = randomToken(8).toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, '').slice(0, 6);
      if (code.length === 6) await db`UPDATE users SET referral_code = ${code} WHERE id = ${p.userId} AND referral_code IS NULL AND NOT EXISTS (SELECT 1 FROM users WHERE referral_code = ${code})`;
      [u] = await db`SELECT referral_code FROM users WHERE id = ${p.userId}`;
    }
    const [n] = await db`SELECT count(*)::int AS invited, count(*) FILTER (WHERE status = 'rewarded')::int AS rewarded FROM referrals WHERE referrer_id = ${p.userId}`;
    friend = { code: u.referral_code, forMe: Number(mineAmt), forFriend: Number(hisAmt), ...n };
  }
  return c.json({ mine, open, coins, friend });
});
offerRoutes.post('/offers/coupons/:id/collect', async (c) => {
  const p = requireUser(c.get('principal')), db = c.get('db'), id = param(c, 'id');
  await requireFlag(db, 'collect_coupons');
  const [x] = await db`SELECT c.id FROM coupons c WHERE c.id = ${id} AND ${openCoupon(db)}`;
  if (!x) fail('conflict', 'This coupon is no longer available');
  await db`INSERT INTO collected_coupons (user_id, coupon_id) VALUES (${p.userId}, ${id}) ON CONFLICT DO NOTHING`;
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- follow a shop
offerRoutes.get('/follows', async (c) => {
  const p = requireUser(c.get('principal')), db = c.get('db');
  await requireFlag(db, 'follow_shops');
  return c.json({ stores: await db`SELECT st.slug, st.name, st.name_ur, st.logo_key, st.is_verified, st.is_official, (SELECT count(*)::int FROM products x WHERE x.store_id = st.id AND x.status = 'published' AND x.deleted_at IS NULL) AS items
      FROM store_follows f JOIN stores st ON st.id = f.store_id JOIN sellers s ON s.id = st.seller_id WHERE f.user_id = ${p.userId} AND s.status = 'approved' AND st.is_active ORDER BY f.created_at DESC` });
});
offerRoutes.put('/follows/:slug', async (c) => {
  const p = requireUser(c.get('principal')), db = c.get('db'), b = await body(c, z.object({ on: z.boolean() }));
  await requireFlag(db, 'follow_shops');
  const [st] = await db`SELECT st.id FROM stores st JOIN sellers s ON s.id = st.seller_id WHERE st.slug = ${c.req.param('slug')} AND st.is_active AND s.status = 'approved'`;
  if (!st) fail('not_found', 'Store not found');
  if (b.on) await db`INSERT INTO store_follows (store_id, user_id) VALUES (${st.id as string}, ${p.userId}) ON CONFLICT DO NOTHING`;
  else await db`DELETE FROM store_follows WHERE store_id = ${st.id as string} AND user_id = ${p.userId}`;
  const [n] = await db`SELECT count(*)::int AS n FROM store_follows WHERE store_id = ${st.id as string}`;
  return c.json({ on: b.on, followers: n.n });
});

// ---------------------------------------------------------------- a price for many pieces
const bulkCols = (db: Db) => db`b.id, b.qty, b.need_by, b.note, b.status, b.unit_price, b.seller_note, b.created_at, b.updated_at, p.title_en, p.title_ur, p.slug, p.id AS product_id,
  (SELECT min(zb_unit_price(v.id, v.price, v.sale_price)) FROM product_variants v WHERE v.product_id = p.id AND v.is_active) AS usual_price,
  (SELECT ma.storage_key FROM product_media pm JOIN media_assets ma ON ma.id = pm.media_id WHERE pm.product_id = p.id ORDER BY pm.sort_order LIMIT 1) AS image_key`;
offerRoutes.post('/bulk-requests', rateLimit('bulk', 20, 86_400), async (c) => {
  const p = requireUser(c.get('principal')), db = c.get('db');
  await requireFlag(db, 'bulk_requests');
  const b = await body(c, z.object({ productId: uuid, qty: z.number().int().min(2).max(1000), needBy: z.string().regex(/^\d{4}-\d\d-\d\d$/).optional(), note: z.string().trim().max(500).optional() }));
  return c.json(await inTx(c, async (tx) => {
    const [x] = await tx`SELECT p.seller_id, p.title_en FROM products p JOIN sellers s ON s.id = p.seller_id JOIN stores st ON st.id = p.store_id WHERE p.id = ${b.productId} AND ${live(tx)}`;
    if (!x) fail('not_found', 'Product not found');
    if ((await tx`SELECT 1 FROM seller_blocks WHERE seller_id = ${x.seller_id as string} AND customer_id = ${p.userId}`).length) fail('seller_unavailable', 'This shop is not taking requests from this account.');
    if ((await tx`SELECT 1 FROM bulk_requests WHERE user_id = ${p.userId} AND product_id = ${b.productId} AND status IN ('open','quoted')`).length) fail('conflict', 'You have already asked for this item. Wait for the answer, or cancel the old request first.');
    const [r] = await tx`INSERT INTO bulk_requests (user_id, seller_id, product_id, qty, need_by, note) VALUES (${p.userId}, ${x.seller_id as string}, ${b.productId}, ${b.qty}, ${b.needBy ?? null}, ${b.note || null}) RETURNING id`;
    for (const u of await shopPeople(tx, x.seller_id as string)) await notify(tx, u, 'order.bulk', `${b.qty} pieces: what is your price?`, x.title_en as string, { sellerId: x.seller_id, bulk: r.id });
    return { id: r.id };
  }), 201);
});
offerRoutes.get('/bulk-requests', async (c) => {
  const p = requireUser(c.get('principal')), db = c.get('db');
  return c.json({ requests: await db`SELECT ${bulkCols(db)}, st.name AS store_name, st.slug AS store_slug, (SELECT co.ends_at FROM coupons co WHERE co.id = b.coupon_id) AS price_until
      FROM bulk_requests b JOIN products p ON p.id = b.product_id JOIN stores st ON st.id = p.store_id WHERE b.user_id = ${p.userId} ORDER BY b.created_at DESC LIMIT 50` });
});
/** Accepting makes a personal price for that many pieces; the order itself goes the usual way through the cart. */
offerRoutes.post('/bulk-requests/:id/:what{accept|decline}', async (c) => {
  const p = requireUser(c.get('principal')), id = param(c, 'id'), yes = c.req.param('what') === 'accept';
  return c.json(await inTx(c, async (tx) => {
    const [r] = await tx`SELECT b.*, p.title_en, p.slug, (SELECT min(zb_unit_price(v.id, v.price, v.sale_price)) FROM product_variants v WHERE v.product_id = p.id AND v.is_active) AS usual
        FROM bulk_requests b JOIN products p ON p.id = b.product_id WHERE b.id = ${id} AND b.user_id = ${p.userId} FOR UPDATE OF b`;
    if (!r) fail('not_found', 'Request not found');
    if (yes ? r.status !== 'quoted' : !['open', 'quoted'].includes(r.status as string)) fail('conflict', 'This request is already closed');
    if (yes) {
      await requireFlag(tx, 'coupons');
      const less = (Number(r.usual) - Number(r.unit_price)) * Number(r.qty);
      const co = less > 0 ? await giveCoupon(tx, { userId: p.userId, amount: less, source: 'bulk', ref: id, sellerId: r.seller_id as string, productId: r.product_id as string, minQty: r.qty as number, days: 7 }) : null;
      await tx`UPDATE bulk_requests SET status = 'accepted', coupon_id = ${co?.id ?? null}, updated_at = now() WHERE id = ${id}`;
    } else await tx`UPDATE bulk_requests SET status = 'closed', updated_at = now() WHERE id = ${id}`;
    if (r.status === 'quoted') for (const u of await shopPeople(tx, r.seller_id as string)) await notify(tx, u, 'order.bulk', yes ? 'Your price was accepted' : 'Your price was not accepted', `${r.qty} x ${r.title_en}`, { sellerId: r.seller_id, bulk: id });
    return { ok: true, slug: r.slug, qty: r.qty };
  }));
});
offerRoutes.get('/seller/:sellerId/bulk-requests', async (c) => {
  const { sellerId } = await gate(c, ['seller_owner', 'seller_manager'], 'sellers.view'), db = c.get('db');
  return c.json({ on: await flagEnabled(db, 'bulk_requests'), requests: await db`SELECT ${bulkCols(db)}, split_part(u.full_name, ' ', 1) AS customer, (SELECT coalesce(sum(i.on_hand - i.reserved), 0)::int FROM product_variants v JOIN inventory i ON i.variant_id = v.id WHERE v.product_id = p.id AND v.is_active) AS stock
      FROM bulk_requests b JOIN products p ON p.id = b.product_id JOIN users u ON u.id = b.user_id WHERE b.seller_id = ${sellerId} ORDER BY b.status = 'open' DESC, b.created_at DESC LIMIT 60` });
});
offerRoutes.post('/seller/:sellerId/bulk-requests/:id/answer', async (c) => {
  const { p, sellerId, cityId } = await gate(c, ['seller_owner', 'seller_manager']), id = param(c, 'id');
  const b = await body(c, z.object({ unitPrice: paisa.refine((v) => v > 0, 'Write the price').nullable(), note: z.string().trim().max(300).optional() }));
  return c.json(await inTx(c, async (tx) => {
    const [r] = await tx`SELECT b.*, p.title_en, (SELECT min(zb_unit_price(v.id, v.price, v.sale_price)) FROM product_variants v WHERE v.product_id = p.id AND v.is_active) AS usual FROM bulk_requests b JOIN products p ON p.id = b.product_id
        WHERE b.id = ${id} AND b.seller_id = ${sellerId} FOR UPDATE OF b`;
    if (!r) fail('not_found', 'Request not found');
    if (!['open', 'quoted'].includes(r.status as string)) fail('conflict', 'This request is already closed');
    if (b.unitPrice != null && b.unitPrice > Number(r.usual)) fail('validation_failed', `The price for one piece cannot be above the usual price, Rs. ${Number(r.usual) / 100}`);
    await tx`UPDATE bulk_requests SET status = ${b.unitPrice == null ? 'declined' : 'quoted'}, unit_price = ${b.unitPrice}, seller_note = ${b.note || null}, updated_at = now() WHERE id = ${id}`;
    await notify(tx, r.user_id as string, 'offer.bulk', b.unitPrice == null ? 'The shop cannot give a price' : `Price for ${r.qty} pieces: Rs. ${(b.unitPrice / 100).toLocaleString('en')} each`, `${r.title_en}${b.note ? `. ${b.note}` : ''}`, { page: '/account/requests' });
    await audit(tx, p, 'bulk.answered', 'bulk_request', id, { sellerId, cityId, after: b });
    return { ok: true };
  }));
});

// ---------------------------------------------------------------- the shop's "any 3 for Rs. X"
const dealSchema = z.object({ title: z.string().trim().max(60).optional(), qty: z.number().int().min(2).max(20), price: paisa.refine((v) => v > 0, 'Write the price'), productIds: z.array(uuid).min(1).max(50), endsAt: z.string().datetime().nullable().optional() });
offerRoutes.get('/seller/:sellerId/deals', async (c) => {
  const { sellerId } = await gate(c, ['seller_owner', 'seller_manager'], 'sellers.view'), db = c.get('db');
  return c.json({ on: await flagEnabled(db, 'bundle_deals'), deals: await db`SELECT d.id, d.title, d.qty, d.price, d.ends_at, d.is_active, d.is_active AND (d.ends_at IS NULL OR d.ends_at > now()) AS running,
      (SELECT array_agg(p.title_en ORDER BY p.title_en) FROM bundle_deal_items i JOIN products p ON p.id = i.product_id WHERE i.deal_id = d.id) AS items FROM bundle_deals d WHERE d.seller_id = ${sellerId} ORDER BY d.is_active DESC, d.created_at DESC LIMIT 50` });
});
offerRoutes.post('/seller/:sellerId/deals', async (c) => {
  const { p, sellerId, cityId } = await gate(c, ['seller_owner', 'seller_manager'], 'sellers.manage_catalog'), b = await body(c, dealSchema), ids = [...new Set(b.productIds)];
  return c.json(await inTx(c, async (tx) => {
    await requireFlag(tx, 'bundle_deals');
    if (b.endsAt && new Date(b.endsAt).getTime() <= Date.now()) fail('validation_failed', 'The deal must end later than now');
    const rows = await tx`SELECT p.id, p.title_en, max(zb_unit_price(v.id, v.price, v.sale_price)) AS price FROM products p JOIN product_variants v ON v.product_id = p.id AND v.is_active
        WHERE p.id = ANY(${ids}::uuid[]) AND p.seller_id = ${sellerId} AND p.deleted_at IS NULL GROUP BY p.id`;
    if (rows.length !== ids.length) fail('validation_failed', 'Choose items of your own shop');
    // a "deal" that costs as much as the pieces alone would be a false promise
    if (b.price >= Math.max(...rows.map((r) => Number(r.price))) * b.qty) fail('validation_failed', `This is not cheaper: ${b.qty} pieces cost at most Rs. ${(Math.max(...rows.map((r) => Number(r.price))) * b.qty / 100).toLocaleString('en')} without the deal`);
    const max = Number(await getSetting(tx, 'marketing.max_discount_bps', { cityId }, 5000)), full = Math.min(...rows.map((r) => Number(r.price))) * b.qty;
    if (b.price < full * (10_000 - max) / 10_000 && b.price < full) fail('validation_failed', `A deal can be at most ${max / 100}% cheaper`);
    const [d] = await tx`INSERT INTO bundle_deals (seller_id, title, qty, price, ends_at) VALUES (${sellerId}, ${b.title || null}, ${b.qty}, ${b.price}, ${b.endsAt ?? null}) RETURNING id`;
    for (const id of ids) await tx`INSERT INTO bundle_deal_items (deal_id, product_id) VALUES (${d.id as string}, ${id})`;
    await audit(tx, p, 'deal.created', 'bundle_deal', d.id as string, { sellerId, cityId, after: b });
    return { id: d.id };
  }), 201);
});
offerRoutes.patch('/seller/:sellerId/deals/:id', async (c) => {
  const { p, sellerId, cityId } = await gate(c, ['seller_owner', 'seller_manager'], 'sellers.manage_catalog'), b = await body(c, z.object({ isActive: z.boolean() }));
  const [r] = await c.get('db')`UPDATE bundle_deals SET is_active = ${b.isActive} WHERE id = ${param(c, 'id')} AND seller_id = ${sellerId} RETURNING id`;
  if (!r) fail('not_found', 'Deal not found');
  await audit(c.get('db'), p, b.isActive ? 'deal.on' : 'deal.off', 'bundle_deal', r.id as string, { sellerId, cityId });
  return c.json({ ok: true });
});
/** What a shop can fill in for a category, and the brands already known. */
offerRoutes.get('/category-facts/:id', async (c) => c.json({ facts: await categoryFacts(c.get('db'), param(c, 'id')),
  brands: (await c.get('db')`SELECT name FROM brands WHERE is_active AND deleted_at IS NULL ORDER BY name LIMIT 500`).map((b) => b.name) }));

// ---------------------------------------------------------------- agreement and tax numbers
offerRoutes.get('/seller/:sellerId/agreement', async (c) => {
  const { sellerId } = await gate(c, ['seller_owner'], 'sellers.view'), db = c.get('db');
  const t = await agreementText(db);
  return c.json({ on: sellerId !== OFFICIAL_SELLER_ID && await flagEnabled(db, 'seller_agreement'), missing: sellerId !== OFFICIAL_SELLER_ID && await agreementMissing(db, sellerId),
    text: t ?? null, facts: await agreementFacts(db, sellerId), signed: await lastSignature(db, sellerId), ntnNeeded: await flagEnabled(db, 'require_ntn') });
});
offerRoutes.post('/seller/:sellerId/agreement', async (c) => {
  // only the shop itself can sign, never the staff of Zahi Bazaar for it
  const { p, sellerId, cityId, staff } = await gate(c, ['seller_owner']);
  if (staff) fail('forbidden', 'Only the owner of the shop can sign');
  const b = await body(c, z.object({ version: z.number().int(), name: z.string().trim().min(3).max(80), agree: z.literal(true), adult: z.literal(true),
    path: z.string().min(20, 'Please sign in the box').max(30_000).regex(/^[ML0-9 .]+$/, 'Please sign in the box') }));
  return c.json(await inTx(c, async (tx) => {
    await requireFlag(tx, 'seller_agreement');
    const r = await signAgreement(tx, sellerId, p.userId, { version: b.version, name: b.name, path: b.path, agent: c.req.header('user-agent') ?? null });
    const [s] = await tx`SELECT business_name FROM sellers WHERE id = ${sellerId}`;
    await audit(tx, p, 'seller.agreement_signed', 'seller', sellerId, { sellerId, cityId, after: { version: b.version, name: b.name } });
    await notifyStaff(tx, 'alert_seller_changes', 'sellers.view', 'Agreement par dastkhat ho gaye', s.business_name as string, '/admin/sellers');
    return { ok: true, signedAt: r.signed_at };
  }), 201);
});
offerRoutes.put('/seller/:sellerId/tax', async (c) => {
  const { p, sellerId, cityId, staff } = await gate(c, ['seller_owner'], 'sellers.verify');
  const no = z.string().trim().max(20).regex(/^[0-9A-Za-z-]*$/, 'Only digits, letters and -').refine((v) => v === '' || v.replace(/\D/g, '').length >= 7, 'This number is too short');
  const b = await body(c, z.object({ ntn: no, strn: no }));
  await c.get('db')`UPDATE sellers SET ntn = ${b.ntn || null}, strn = ${b.strn || null}, updated_at = now() WHERE id = ${sellerId}`;
  await audit(c.get('db'), p, staff ? 'seller.tax_by_staff' : 'seller.tax', 'seller', sellerId, { sellerId, cityId, after: { ntn: !!b.ntn, strn: !!b.strn } });
  return c.json({ ok: true });
});
export type { C };
