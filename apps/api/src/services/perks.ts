// Offers that touch money: deals of a shop, collected coupons, coins, friends, late orders, a price that fell after buying.
// Every amount comes from the Settings Center. Without the owner's amounts a feature does nothing, even when its switch is on.
import type { Db } from '../env';
import { randomDigits, randomToken } from '../lib/crypto';
import { percentOf } from '../lib/money';
import { flagEnabled, notify } from './core';
import { getSetting } from './settings';

export interface PerkLine { variantId: string; productId: string; unitPrice: number; qty: number }
export interface PerkSub { sellerId: string; lines: PerkLine[]; itemsTotal: number; shipping: number; sellerDiscount: number; platformDiscount: number; lineSeller: number[]; linePlatform: number[]; coinsUsed: number }
/** What is still to pay for the items of a shipment (without delivery). */
export const lineNet = (s: PerkSub) => s.lines.map((l, i) => Math.max(0, l.unitPrice * l.qty - s.lineSeller[i] - s.linePlatform[i]));
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

// ---------------------------------------------------------------- "any 3 for Rs. X"
export interface Deal { id: string; seller_id: string; title: string | null; qty: number; price: number; product_ids: string[] }
export async function runningDeals(db: Db, sellerIds: string[]): Promise<Deal[]> {
  if (!sellerIds.length || !(await flagEnabled(db, 'bundle_deals'))) return [];
  const rows = await db`SELECT d.id, d.seller_id, d.title, d.qty, d.price, array_agg(i.product_id::text) AS product_ids FROM bundle_deals d JOIN bundle_deal_items i ON i.deal_id = d.id
     WHERE d.is_active AND d.starts_at <= now() AND (d.ends_at IS NULL OR d.ends_at > now()) AND d.seller_id = ANY(${sellerIds}::uuid[]) GROUP BY d.id ORDER BY d.created_at DESC`;
  return rows.map((r) => ({ ...r, price: Number(r.price) })) as unknown as Deal[];
}
/** The dearest pieces go into the deal first, so the customer always gets the most out of it. A piece is used by one deal only. */
export function dealDiscount(lines: PerkLine[], deals: Pick<Deal, 'qty' | 'price' | 'product_ids'>[]): number[] {
  const off = lines.map(() => 0), used = lines.map(() => 0);
  for (const d of deals) {
    const pieces = lines.flatMap((l, i) => d.product_ids.includes(l.productId) ? Array.from({ length: l.qty - used[i] }, () => ({ i, p: l.unitPrice })) : []).sort((a, b) => b.p - a.p);
    for (let at = 0; at + d.qty <= pieces.length; at += d.qty) {
      const set = pieces.slice(at, at + d.qty), full = sum(set.map((x) => x.p)), save = full - d.price;
      if (save <= 0) continue;
      let left = save;
      set.forEach((x, k) => { const part = k === set.length - 1 ? left : Math.min(left, Math.floor((save * x.p) / full)); off[x.i] += part; left -= part; used[x.i]++; });
    }
  }
  return off;
}

// ---------------------------------------------------------------- coupons
/** What a coupon takes off, or why it does not fit. Pure: changes nothing. `base` is the amount per line the discount is spread over. */
export function couponOffer(c: Record<string, unknown>, subs: PerkSub[]): { discount: number; bases: number[][] } | { why: string } {
  const min = Number(c.min_order ?? 0);
  const bases = subs.map((s) => c.seller_id && s.sellerId !== c.seller_id ? s.lines.map(() => 0)
    : lineNet(s).map((n, i) => c.product_id && (s.lines[i].productId !== c.product_id) ? 0 : n));
  if (c.product_id) {
    const pieces = subs.reduce((a, s) => a + sum(s.lines.map((l) => l.productId === c.product_id ? l.qty : 0)), 0);
    if (pieces < Number(c.min_qty ?? 1)) return { why: `This price is for ${c.min_qty} pieces or more` };
  }
  const total = sum(bases.map(sum));
  if (total === 0) return { why: 'No items in your cart qualify for this coupon' };
  const gross = subs.reduce((a, s) => a + (!c.seller_id || s.sellerId === c.seller_id ? s.itemsTotal : 0), 0);
  if (gross < min) return { why: `Minimum order for this coupon is Rs. ${min / 100}` };
  if (c.kind === 'free_delivery') return { discount: subs.reduce((a, s, i) => a + (sum(bases[i]) ? s.shipping - s.platformDiscount + sum(s.linePlatform) : 0), 0), bases };
  // a price for many pieces was agreed: a deal or a sale that runs meanwhile counts towards it, it does not come on top
  if (c.bulk_unit != null) {
    const pieces = subs.reduce((a, s) => a + sum(s.lines.map((l) => l.productId === c.product_id ? l.qty : 0)), 0);
    return { discount: Math.min(Number(c.value_amount), Math.max(0, total - Number(c.bulk_unit) * pieces)), bases };
  }
  let d = c.kind === 'percentage' ? percentOf(total, c.value_bps as number) : Number(c.value_amount);
  if (c.max_discount != null) d = Math.min(d, Number(c.max_discount));
  return { discount: Math.min(d, total), bases };
}
/** The coupons this customer may use without typing a code: made for him, or collected by him. */
export async function myCoupons(db: Db, userId: string, cityId: string | null, lock = false) {
  const collect = await flagEnabled(db, 'collect_coupons');
  return db`SELECT c.*, (SELECT b.unit_price FROM bulk_requests b WHERE b.coupon_id = c.id) AS bulk_unit FROM coupons c WHERE c.is_active AND c.deleted_at IS NULL AND (c.starts_at IS NULL OR c.starts_at <= now()) AND (c.ends_at IS NULL OR c.ends_at > now())
      AND (c.user_id = ${userId} OR (${collect} AND c.user_id IS NULL AND EXISTS (SELECT 1 FROM collected_coupons k WHERE k.coupon_id = c.id AND k.user_id = ${userId})))
      AND (c.city_id IS NULL OR ${cityId}::uuid IS NULL OR c.city_id = ${cityId}) AND (c.usage_limit IS NULL OR c.used_count < c.usage_limit)
      AND (SELECT count(*) FROM coupon_redemptions r WHERE r.coupon_id = c.id AND r.user_id = ${userId}) < c.per_user_limit
      AND (NOT c.is_welcome OR NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = ${userId} AND o.status <> 'cancelled'))
     ORDER BY c.id ${lock ? db`FOR UPDATE OF c` : db``}`;
}
/** A coupon only one person can use, once. `ref` makes sure it is given only once for the same reason. Returns null when it exists already. */
export async function giveCoupon(db: Db, x: { userId: string; amount: number; source: 'late' | 'price' | 'friend' | 'bulk'; ref: string; sellerId?: string | null; days?: number; productId?: string; minQty?: number }) {
  const days = x.days ?? Number(await getSetting(db, 'rewards.coupon_days', {}, 30));
  const [r] = await db`INSERT INTO coupons (code, funded_by, seller_id, kind, value_amount, per_user_limit, usage_limit, user_id, source, source_ref, product_id, min_qty, starts_at, ends_at)
    VALUES (${`Z${randomToken(6).replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 5)}${randomDigits(4)}`}, ${x.sellerId ? 'seller' : 'platform'}, ${x.sellerId ?? null}, 'fixed', ${x.amount}, 1, 1, ${x.userId}, ${x.source}, ${x.ref},
            ${x.productId ?? null}, ${x.minQty ?? null}, now(), now() + make_interval(days => ${days})) ON CONFLICT DO NOTHING RETURNING id, code`;
  return (r as { id: string; code: string } | undefined) ?? null;
}

// ---------------------------------------------------------------- coins
export async function coinRules(db: Db) {
  if (!(await flagEnabled(db, 'loyalty_program'))) return null;
  const [value, per100, most] = await Promise.all(['loyalty.coin_value', 'loyalty.coins_per_100', 'loyalty.max_percent'].map((k) => getSetting<number | null>(db, k, {}, null)));
  return value && per100 && most ? { value: Number(value), per100: Number(per100), most: Number(most) } : null;
}
export async function coinBalance(db: Db, userId: string): Promise<number> {
  const [r] = await db`SELECT coalesce(sum(delta), 0)::int AS n FROM loyalty_points WHERE user_id = ${userId}`;
  return r.n as number;
}
export async function moveCoins(db: Db, userId: string, delta: number, reason: string, ref: string) {
  if (delta) await db`INSERT INTO loyalty_points (user_id, delta, reason, ref_id) VALUES (${userId}, ${delta}, ${reason}, ${ref}) ON CONFLICT DO NOTHING`;
}

/** Rs. in a message, from paisa. */
const rs = (n: number) => `Rs. ${Math.round(n / 100).toLocaleString('en')}`;

// ---------------------------------------------------------------- what happens to an order
/** An order arrived: coins, the friend's reward, something back when it was late. Runs inside the delivery's transaction. */
export async function afterDelivered(db: Db, so: Record<string, unknown>) {
  const soId = so.id as string;
  const [o] = await db`SELECT id, customer_id, address_snapshot->>'phone' AS phone FROM orders WHERE id = ${so.order_id as string}`;
  const user = o?.customer_id as string | null;
  if (!user) return;
  const coins = await coinRules(db);
  if (coins) {
    const [p] = await db`SELECT coalesce(sum((unit_price - discount_amount / qty) * (qty - cancelled_qty)), 0)::bigint AS paid FROM order_items WHERE seller_order_id = ${soId}`;
    const n = Math.floor(Number(p.paid) / 10_000) * coins.per100;
    if (n > 0) {
      await moveCoins(db, user, n, 'order', soId);
      await db`UPDATE seller_orders SET coins_earned = ${n} WHERE id = ${soId}`;
      await notify(db, user, 'offer.coins', 'You got coins', `${n} coins for your order. Use them on the next one.`, { page: '/account/offers' });
    }
  }
  if (await flagEnabled(db, 'referral_system')) {
    const [r] = await db`SELECT r.*, u.phone AS inviter_phone FROM referrals r JOIN users u ON u.id = r.referrer_id WHERE r.referee_id = ${user} AND r.status = 'pending' FOR UPDATE OF r`;
    const mine = await getSetting<number | null>(db, 'referral.reward_inviter', {}, null), his = await getSetting<number | null>(db, 'referral.reward_friend', {}, null);
    if (r && mine != null && his != null) {
      const [m] = await db`SELECT count(*)::int AS n FROM referrals WHERE referrer_id = ${r.referrer_id as string} AND status = 'rewarded' AND rewarded_at > now() - interval '30 days'`;
      // the same mobile number on both sides is one person with two accounts
      const same = !!o.phone && String(o.phone).replace(/\D/g, '').slice(-10) === String(r.inviter_phone ?? '').replace(/\D/g, '').slice(-10);
      if (same || m.n >= Number(await getSetting(db, 'referral.max_per_month', {}, 10))) await db`UPDATE referrals SET status = 'void' WHERE id = ${r.id as string}`;
      else {
        await db`UPDATE referrals SET status = 'rewarded', rewarded_at = now() WHERE id = ${r.id as string}`;
        for (const [to, amount, text] of [[r.referrer_id as string, Number(mine), 'Your friend received the first order.'], [user, Number(his), 'Thank you for your first order.']] as [string, number, string][])
          if (amount > 0 && await giveCoupon(db, { userId: to, amount, source: 'friend', ref: r.id as string }))
            await notify(db, to, 'offer.coupon', `You got a coupon of ${rs(amount)}`, `${text} It is used by itself on your next order.`, { page: '/account/offers' });
      }
    }
  }
  if (so.promised_at && ['seller_delivery', 'zahi_rider', 'courier'].includes(so.delivery_method as string) && await flagEnabled(db, 'late_credit')) {
    const [amount, grace, by] = [await getSetting<number | null>(db, 'late.amount', {}, null), await getSetting<number | null>(db, 'late.grace_minutes', {}, null), await getSetting<string | null>(db, 'late.paid_by', {}, null)];
    if (amount && grace != null && by && Date.now() > new Date(so.promised_at as string).getTime() + Number(grace) * 60_000
      && await giveCoupon(db, { userId: user, amount: Number(amount), source: 'late', ref: soId, sellerId: by === 'shop' ? so.seller_id as string : null }))
      await notify(db, user, 'offer.coupon', `Sorry, your order was late: ${rs(Number(amount))} back`, by === 'shop' ? 'A coupon for your next order from this shop.' : 'A coupon for your next order. It is used by itself.', { page: '/account/offers' });
  }
}

/** Not delivered (cancelled, or came back): the coins of this shipment return; the coupon too when nothing of the order is left. */
export async function afterUndone(db: Db, so: Record<string, unknown>) {
  const [o] = await db`SELECT id, customer_id FROM orders WHERE id = ${so.order_id as string}`;
  if (!o?.customer_id) return;
  await moveCoins(db, o.customer_id as string, Number(so.coins_used ?? 0), 'order_undone', so.id as string);
  const [left] = await db`SELECT count(*)::int AS n FROM seller_orders WHERE order_id = ${o.id as string} AND status NOT IN ('cancelled','returned')`;
  if (left.n === 0) for (const r of await db`DELETE FROM coupon_redemptions WHERE order_id = ${o.id as string} RETURNING coupon_id`)
    await db`UPDATE coupons SET used_count = greatest(0, used_count - 1) WHERE id = ${r.coupon_id as string}`;
}
/** A refund was paid: the coins earned with the returned things go, the coins spent on them come back. */
export async function afterRefund(db: Db, soId: string, refundId: string, amount: number) {
  const [so] = await db`SELECT so.coins_used, so.coins_earned, o.customer_id, (SELECT coalesce(sum((unit_price - discount_amount / qty) * (qty - cancelled_qty)), 0) FROM order_items WHERE seller_order_id = so.id)::bigint AS paid
      FROM seller_orders so JOIN orders o ON o.id = so.order_id WHERE so.id = ${soId}`;
  if (!so?.customer_id || !Number(so.paid)) return;
  const part = Math.min(1, amount / Number(so.paid));
  await moveCoins(db, so.customer_id as string, -Math.floor(Number(so.coins_earned) * part), 'refund_earned', refundId);
  await moveCoins(db, so.customer_id as string, Math.floor(Number(so.coins_used) * part), 'refund_used', refundId);
}

/** The price fell within the owner's days after delivery: the difference comes back once, as a coupon. */
export async function priceProtection(db: Db): Promise<number> {
  if (!(await flagEnabled(db, 'price_protection'))) return 0;
  const [days, most, by] = [await getSetting<number | null>(db, 'price_protect.days', {}, null), await getSetting<number | null>(db, 'price_protect.max_amount', {}, null), await getSetting<string | null>(db, 'price_protect.paid_by', {}, null)];
  if (!days || !most || !by) return 0;
  const rows = await db`SELECT oi.id, oi.title_snapshot, so.seller_id, o.customer_id, (oi.unit_price - oi.discount_amount / oi.qty - zb_unit_price(v.id, v.price, v.sale_price)) * (oi.qty - oi.cancelled_qty - oi.returned_qty) AS diff
      FROM shipments sh JOIN seller_orders so ON so.id = sh.seller_order_id JOIN orders o ON o.id = so.order_id JOIN order_items oi ON oi.seller_order_id = so.id JOIN product_variants v ON v.id = oi.variant_id
     WHERE sh.delivered_at > now() - make_interval(days => ${Number(days)}) AND so.status IN ('delivered','completed') AND o.customer_id IS NOT NULL
       AND oi.unit_price - oi.discount_amount / oi.qty >= zb_unit_price(v.id, v.price, v.sale_price) + 1000
       AND NOT EXISTS (SELECT 1 FROM coupons c WHERE c.source = 'price' AND c.source_ref = oi.id::text) LIMIT 200`;
  let n = 0;
  for (const r of rows) {
    const amount = Math.min(Number(most), Math.floor(Number(r.diff) / 100) * 100);
    if (amount < 100) continue;
    if (await giveCoupon(db, { userId: r.customer_id as string, amount, source: 'price', ref: r.id as string, sellerId: by === 'shop' ? r.seller_id as string : null })) {
      n++; await notify(db, r.customer_id as string, 'offer.coupon', `The price fell: ${rs(amount)} back`, `${r.title_snapshot}. ${by === 'shop' ? 'A coupon for your next order from this shop.' : 'A coupon for your next order.'}`, { page: '/account/offers' });
    }
  }
  return n;
}

// ---------------------------------------------------------------- news for customers
/** A wished item got cheaper than when it was wished (or than at the last message). A price that only went up and down again is no news. */
export async function priceDrops(db: Db): Promise<number> {
  if (!(await flagEnabled(db, 'price_alerts'))) return 0;
  await db`UPDATE wishlists w SET price_seen = x.price FROM (SELECT v.product_id, min(zb_unit_price(v.id, v.price, v.sale_price)) AS price FROM product_variants v WHERE v.is_active GROUP BY v.product_id) x
            WHERE w.price_seen IS NULL AND x.product_id = w.product_id`;
  const rows = await db`SELECT w.user_id, w.product_id, w.price_seen, x.price, p.title_en, p.slug FROM wishlists w JOIN products p ON p.id = w.product_id
      JOIN LATERAL (SELECT min(zb_unit_price(v.id, v.price, v.sale_price)) AS price FROM product_variants v JOIN inventory i ON i.variant_id = v.id WHERE v.product_id = p.id AND v.is_active AND i.on_hand > i.reserved) x ON x.price < w.price_seen
     WHERE p.status = 'published' AND p.deleted_at IS NULL LIMIT 500`;
  for (const r of rows) {
    await db`UPDATE wishlists SET price_seen = ${r.price as number} WHERE user_id = ${r.user_id as string} AND product_id = ${r.product_id as string}`;
    await notify(db, r.user_id as string, 'offer.price', 'Price drop', `${r.title_en}: now ${rs(Number(r.price))}, it was ${rs(Number(r.price_seen))}`, { page: `/p/${r.slug}` });
  }
  return rows.length;
}
/** Sold out before, on the shelf now: one message, then the wish is done. */
export async function stockAlerts(db: Db): Promise<number> {
  if (!(await flagEnabled(db, 'stock_alerts'))) return 0;
  const rows = await db`DELETE FROM stock_alerts a USING product_variants v, products p, inventory i, stores st, sellers s WHERE v.id = a.variant_id AND p.id = v.product_id AND i.variant_id = v.id AND st.id = p.store_id AND s.id = p.seller_id
      AND v.is_active AND p.status = 'published' AND p.deleted_at IS NULL AND st.is_active AND s.status = 'approved' AND i.on_hand > i.reserved RETURNING a.user_id, p.title_en, p.slug`;
  for (const r of rows) await notify(db, r.user_id as string, 'offer.stock', 'It is back', `${r.title_en} is available again`, { page: `/p/${r.slug}` });
  return rows.length;
}
export async function saleReminders(db: Db): Promise<number> {
  if (!(await flagEnabled(db, 'upcoming_sales'))) return 0;
  const rows = await db`UPDATE sale_reminders s SET sent = true FROM products p WHERE p.id = s.product_id AND NOT s.sent AND s.starts_at <= now() AND s.starts_at > now() - interval '1 day'
     AND EXISTS (SELECT 1 FROM promotions pr JOIN product_variants v ON v.id = pr.variant_id WHERE v.product_id = p.id AND pr.kind = 'flash_sale' AND pr.is_active AND pr.starts_at <= now() AND pr.ends_at > now())
     RETURNING s.user_id, p.title_en, p.slug`;
  for (const r of rows) await notify(db, r.user_id as string, 'offer.sale', 'The sale has started', r.title_en as string, { page: `/p/${r.slug}` });
  return rows.length;
}
/** Once a day, one message per followed shop, only when it has something new. */
export async function followNews(db: Db): Promise<number> {
  if (!(await flagEnabled(db, 'follow_shops'))) return 0;
  const rows = await db`SELECT f.user_id, st.name, st.slug, x.items, x.offers FROM store_follows f JOIN stores st ON st.id = f.store_id JOIN sellers s ON s.id = st.seller_id
      JOIN LATERAL (SELECT (SELECT count(*)::int FROM products p WHERE p.store_id = st.id AND p.status = 'published' AND p.deleted_at IS NULL AND p.published_at > now() - interval '1 day') AS items,
        ((SELECT count(DISTINCT v.product_id) FROM promotions pr JOIN product_variants v ON v.id = pr.variant_id JOIN products p ON p.id = v.product_id WHERE p.store_id = st.id AND pr.kind = 'flash_sale' AND pr.is_active AND pr.starts_at <= now() AND pr.starts_at > now() - interval '1 day' AND pr.ends_at > now())
         + (SELECT count(*) FROM coupons c WHERE c.seller_id = s.id AND c.is_public AND c.user_id IS NULL AND c.is_active AND c.created_at > now() - interval '1 day')
         + (SELECT count(*) FROM bundle_deals d WHERE d.seller_id = s.id AND d.is_active AND d.created_at > now() - interval '1 day'))::int AS offers) x ON x.items + x.offers > 0
     WHERE s.status = 'approved' AND st.is_active LIMIT 5000`;
  for (const r of rows) await notify(db, r.user_id as string, 'offer.shop', `News from ${r.name}`, [r.items ? `${r.items} new item${r.items > 1 ? 's' : ''}` : '', r.offers ? `${r.offers} new offer${r.offers > 1 ? 's' : ''}` : ''].filter(Boolean).join(', '), { page: `/store/${r.slug}` });
  return rows.length;
}

/** Amounts a money feature needs before it can be switched on. */
export const NEEDS: Record<string, string[]> = {
  loyalty_program: ['loyalty.coin_value', 'loyalty.coins_per_100', 'loyalty.max_percent'], referral_system: ['referral.reward_inviter', 'referral.reward_friend'],
  late_credit: ['late.amount', 'late.grace_minutes', 'late.paid_by'], price_protection: ['price_protect.days', 'price_protect.max_amount', 'price_protect.paid_by'], one_trip: ['delivery.one_trip_extra_shop'],
};
