// Commission rule resolution. Precedence (highest wins):
//   1. promotional (matching seller/category/city, inside its date window)
//   2. seller-specific   3. category-specific   4. city-specific   5. platform default
// Inside one scope: higher priority, then newest. A seller in a commission-free trial pays 0.
// Commission is calculated on eligible product value (after seller-funded discount), excluding shipping
// unless the rule sets include_shipping. The rate and amount are stored on the order item at order time.
import type { Db } from '../env';
import { percentOf } from '../lib/money';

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
