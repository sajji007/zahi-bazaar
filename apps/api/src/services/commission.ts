// Commission rule resolution. Precedence (highest wins):
//   1. promotional (matching seller/category/city, inside its date window)
//   2. seller-specific   3. category-specific   4. city-specific   5. platform default
// Inside one scope: higher priority, then newest. A seller in a commission-free trial pays 0.
// Commission is calculated on eligible product value (after seller-funded discount), excluding shipping
// unless the rule sets include_shipping. The rate and amount are stored on the order item at order time.
import type { Db, Principal } from '../env';
import { fail } from '../lib/errors';
import { percentOf } from '../lib/money';
import { audit, flagEnabled, notify } from './core';
import { getSetting } from './settings';

export interface ResolvedCommission {
  ruleId: string | null; calcType: 'percentage' | 'fixed'; rateBps: number; fixedAmount: number; includeShipping: boolean;
}

const SCOPE_RANK: Record<string, number> = { promotional: 5, seller: 4, category: 3, city: 2, platform: 1 };

export async function resolveCommission(db: Db, a: { sellerId: string; categoryId: string; cityId: string; at?: Date }): Promise<ResolvedCommission> {
  const at = a.at ?? new Date();
  const [seller] = await db`SELECT commission_free_until FROM sellers WHERE id = ${a.sellerId}`;
  if (seller?.commission_free_until && new Date(seller.commission_free_until as string) > at)
    return { ruleId: null, calcType: 'percentage', rateBps: 0, fixedAmount: 0, includeShipping: false };

  // category rules also apply to subcategories (walk up the tree)
  const cats = await db`WITH RECURSIVE up AS (
      SELECT id, parent_id, 0 AS depth FROM categories WHERE id = ${a.categoryId}
      UNION ALL SELECT c.id, c.parent_id, up.depth + 1 FROM categories c JOIN up ON c.id = up.parent_id)
    SELECT id, depth FROM up`;
  const catIds = cats.map((c) => c.id as string);
  // the product's own category is closer than its parent: a rule on "Shoes" beats one on "Fashion"
  const depthOf = new Map(cats.map((c) => [c.id as string, c.depth as number]));
  const depth = (r: Record<string, unknown>) => (r.category_id ? depthOf.get(r.category_id as string) ?? 99 : 99);

  const rules = await db`
    SELECT * FROM commission_rules
     WHERE is_active
       AND (starts_at IS NULL OR starts_at <= ${at}) AND (ends_at IS NULL OR ends_at > ${at})
       AND (seller_id IS NULL OR seller_id = ${a.sellerId})
       AND (city_id IS NULL OR city_id = ${a.cityId})
       AND (category_id IS NULL OR category_id = ANY(${catIds}::uuid[]))`;
  if (rules.length === 0) return { ruleId: null, calcType: 'percentage', rateBps: 0, fixedAmount: 0, includeShipping: false };
  rules.sort((x, y) =>
    (SCOPE_RANK[y.scope as string] - SCOPE_RANK[x.scope as string]) ||
    (depth(x) - depth(y)) ||
    ((y.priority as number) - (x.priority as number)) ||
    (new Date(y.created_at as string).getTime() - new Date(x.created_at as string).getTime()));
  const r = rules[0];
  return {
    ruleId: r.id as string, calcType: r.calc_type as 'percentage' | 'fixed', rateBps: (r.rate_bps as number) ?? 0,
    fixedAmount: Number(r.fixed_amount ?? 0), includeShipping: r.include_shipping as boolean,
  };
}

export function commissionAmount(rule: ResolvedCommission, eligibleValue: number, qty: number, shippingShare = 0): number {
  const base = eligibleValue + (rule.includeShipping ? shippingShare : 0);
  const raw = rule.calcType === 'percentage' ? percentOf(base, rule.rateBps) : rule.fixedAmount * qty;
  return Math.max(0, Math.min(raw, base));     // never more than the value it is charged on
}

// ---------------------------------------------------------------- setting the rates (a new rule instead of editing history)
export interface NewRule { scope: 'platform' | 'city' | 'category' | 'seller' | 'promotional'; cityId?: string; categoryId?: string; sellerId?: string;
  calcType: 'percentage' | 'fixed'; rateBps: number; fixedAmount: number; includeShipping?: boolean; priority: number; startsAt?: string; endsAt?: string; note?: string; replaces?: string }

/** An announced rate is called off: the one it would have ended keeps its old end. */
async function giveBack(tx: Db, ruleId: string) {
  await tx`UPDATE commission_rules SET ends_at = prior_ends_at, superseded_by = NULL, prior_ends_at = NULL WHERE superseded_by = ${ruleId} AND is_active`;
}

export async function createRule(tx: Db, p: Principal, b: NewRule) {
  if (b.scope === 'category' && !b.categoryId) fail('validation_failed', 'Choose a category');
  if (b.scope === 'seller' && !b.sellerId) fail('validation_failed', 'Choose a shop');
  if (b.scope === 'city' && !b.cityId) fail('validation_failed', 'Choose a city');
  const includeShipping = b.includeShipping ?? Boolean(await getSetting(tx, 'commission.include_shipping_default', {}, false));
  const later = !!b.startsAt && new Date(b.startsAt) > new Date();
  if (b.endsAt && new Date(b.endsAt) <= (later ? new Date(b.startsAt!) : new Date())) fail('validation_failed', 'The end must be after the start');
  // one rule per target: a new % for the same category / shop / city / default takes the place of the old one, now or on its first day
  const old = b.replaces ? await tx`SELECT * FROM commission_rules WHERE id = ${b.replaces} AND is_active FOR UPDATE`
    : b.scope === 'promotional' ? [] : await tx`SELECT * FROM commission_rules WHERE is_active AND scope = ${b.scope} AND city_id IS NOT DISTINCT FROM ${b.cityId ?? null}
          AND category_id IS NOT DISTINCT FROM ${b.categoryId ?? null} AND seller_id IS NOT DISTINCT FROM ${b.sellerId ?? null} FOR UPDATE`;
  const waiting = old.filter((r) => r.starts_at && new Date(r.starts_at as string) > new Date()).map((r) => r.id as string);
  for (const id of waiting) { await giveBack(tx, id); await tx`UPDATE commission_rules SET is_active = false WHERE id = ${id}`; }
  const [r] = await tx`INSERT INTO commission_rules (scope, city_id, category_id, seller_id, calc_type, rate_bps, fixed_amount, include_shipping, priority, starts_at, ends_at, note, created_by)
    VALUES (${b.scope}, ${b.cityId ?? null}, ${b.categoryId ?? null}, ${b.sellerId ?? null}, ${b.calcType}, ${b.rateBps}, ${b.fixedAmount}, ${includeShipping},
            ${b.priority}, ${b.startsAt ?? new Date().toISOString()}, ${b.endsAt ?? null}, ${b.note ?? null}, ${p.userId}) RETURNING *`;
  const now = old.map((x) => x.id as string).filter((id) => !waiting.includes(id));
  if (now.length && later) await tx`UPDATE commission_rules SET prior_ends_at = ends_at, superseded_by = ${r.id as string}, ends_at = LEAST(ends_at, ${b.startsAt!}::timestamptz) WHERE id = ANY(${now}::uuid[])`;
  else if (now.length) await tx`UPDATE commission_rules SET is_active = false, ends_at = LEAST(ends_at, now()) WHERE id = ANY(${now}::uuid[])`;
  await audit(tx, p, 'commission_rule.created', 'commission_rule', r.id as string, { after: r, before: old.length ? { replaced: old.map((x) => ({ id: x.id, rate_bps: x.rate_bps })) } : undefined });
  return r;
}

export async function stopRule(tx: Db, p: Principal, id: string) {
  const [r] = await tx`SELECT * FROM commission_rules WHERE id = ${id} AND is_active FOR UPDATE`;
  if (!r) fail('not_found', 'Rule not found');
  await giveBack(tx, id);
  await tx`UPDATE commission_rules SET is_active = false, ends_at = LEAST(ends_at, now()) WHERE id = ${id}`;
  await audit(tx, p, 'commission_rule.stopped', 'commission_rule', id, { before: r });
  return { rule: r, waiting: !!r.starts_at && new Date(r.starts_at as string) > new Date() };
}

const rateText = (r: Record<string, unknown>) => (r.calc_type === 'fixed' ? `Rs ${Number(r.fixed_amount) / 100} har adad` : `${Number(r.rate_bps) / 100}%`);
/** Tells the shops a change is meant for. A shop with its own rate hears only about that one, because the others do not touch it. */
export async function announceRates(tx: Db, rules: Record<string, unknown>[], calledOff = false) {
  if (!rules.length || !(await flagEnabled(tx, 'commission_notice'))) return;
  const cats = await tx`SELECT id, name_en FROM categories WHERE id = ANY(${rules.map((r) => r.category_id).filter(Boolean) as string[]}::uuid[])`;
  const shops = await tx`SELECT s.id, s.city_id, s.owner_user_id, EXISTS (SELECT 1 FROM commission_rules c WHERE c.scope = 'seller' AND c.seller_id = s.id AND c.is_active AND (c.ends_at IS NULL OR c.ends_at > now())) AS own
      FROM sellers s WHERE s.status = 'approved' AND NOT s.is_platform_owned AND s.owner_user_id IS NOT NULL`;
  for (const s of shops) {
    const mine = rules.filter((r) => r.scope === 'seller' ? r.seller_id === s.id : !s.own && (!r.seller_id || r.seller_id === s.id) && (!r.city_id || r.city_id === s.city_id));
    if (!mine.length) continue;
    const name = (r: Record<string, unknown>) => r.category_id ? cats.find((c) => c.id === r.category_id)?.name_en as string : r.scope === 'seller' ? 'Aap ki dukaan' : r.scope === 'city' ? 'Aap ka sheher' : 'Aam rate';
    const from = mine[0].starts_at ? new Date(mine[0].starts_at as string) : new Date();
    const day = from > new Date() ? `${from.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Karachi' })} se` : 'Ab se';
    const list = mine.map((r) => `${name(r)} ${rateText(r)}`).join(', ');
    await notify(tx, s.owner_user_id as string, 'commission.changed', calledOff ? 'Commission ki tabdeeli ruk gayi' : 'Commission ka naya rate',
      (calledOff ? `${list}: yeh rate ab nahi lagega.` : `${day}: ${list}. Purane orders par koi asar nahi.`).slice(0, 600), { sellerId: s.id });
  }
}
