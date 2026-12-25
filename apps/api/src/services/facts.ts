// Which facts belong to a category (warranty, PTA, used, brand, price steps, specifications). A subcategory without its own follows its parent.
// What the owner has switched off is left out, so no screen has to ask twice.
import type { Db } from '../env';
import { z } from 'zod';
import { flagStates } from './core';

export interface Facts { warranty?: boolean; pta?: boolean; condition?: boolean; brand?: boolean; prices?: number[]; specs?: [string, string, string][] }
export const factsSchema = z.object({ warranty: z.boolean().optional(), pta: z.boolean().optional(), condition: z.boolean().optional(), brand: z.boolean().optional(),
  prices: z.array(z.number().int().min(1).max(10_000_000)).max(8).optional(),
  specs: z.array(z.tuple([z.string().regex(/^[a-z0-9_]{1,30}$/), z.string().min(1).max(40), z.string().max(40)])).max(20).optional() }).strict();

export function visibleFacts(f: Facts, on: Record<string, boolean>): Facts {
  const out: Facts = {};
  if (f.warranty && on.warranty_info) out.warranty = true;
  if (f.pta && on.pta_badge) out.pta = true;
  if (f.condition && on.used_items) out.condition = true;
  if (f.brand && on.brand_price_filter) out.brand = true;
  if (f.prices?.length && on.brand_price_filter) out.prices = f.prices;
  if (f.specs?.length && on.spec_table) out.specs = f.specs;
  return out;
}
export async function categoryFacts(db: Db, categoryId: string): Promise<Facts> {
  const [r] = await db`WITH RECURSIVE up AS (SELECT id, parent_id, attribute_schema, 0 AS d FROM categories WHERE id = ${categoryId}
      UNION ALL SELECT c.id, c.parent_id, c.attribute_schema, up.d + 1 FROM categories c JOIN up ON c.id = up.parent_id WHERE up.d < 6)
      SELECT attribute_schema FROM up WHERE jsonb_typeof(attribute_schema) = 'object' AND attribute_schema <> '{}'::jsonb ORDER BY d LIMIT 1`;
  return r ? visibleFacts(r.attribute_schema as Facts, await flagStates(db)) : {};
}
/** Keeps only what the category really has; a warranty text or a PTA mark never sticks to a bag of rice. */
export function cleanFacts(f: Facts, x: { condition?: string; warrantyKind?: string | null; warrantyMonths?: number | null; pta?: string | null; attributes?: Record<string, unknown> }) {
  const specs = new Set((f.specs ?? []).map((s) => s[0]));
  return {
    condition: f.condition ? x.condition : undefined,
    warrantyKind: f.warranty ? x.warrantyKind : undefined, warrantyMonths: f.warranty && x.warrantyKind && x.warrantyKind !== 'none' ? x.warrantyMonths ?? null : null,
    pta: f.pta ? x.pta : undefined,
    attributes: x.attributes && Object.fromEntries(Object.entries(x.attributes).filter(([k, v]) => specs.has(k) && typeof v === 'string' && v.trim()).map(([k, v]) => [k, String(v).trim().slice(0, 80)])),
  };
}
/** The brand by its name, however it is spelled in capitals; made when it is new. */
export async function brandByName(db: Db, name: string): Promise<string | null> {
  const n = name.trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!n) return null;
  const [old] = await db`SELECT id FROM brands WHERE lower(name) = lower(${n}) AND deleted_at IS NULL LIMIT 1`;
  if (old) return old.id as string;
  const slug = n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || `brand-${Date.now().toString(36)}`;
  const [made] = await db`INSERT INTO brands (slug, name) VALUES (${slug}, ${n}) ON CONFLICT (slug) DO UPDATE SET deleted_at = NULL RETURNING id`;
  return made.id as string;
}
