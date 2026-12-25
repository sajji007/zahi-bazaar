// The shop's agreement: which text counts now, the facts printed above it, and the signature.
import type { Db } from '../env';
import { sha256Hex } from '../lib/crypto';
import { fail } from '../lib/errors';
import { flagEnabled } from './core';
import { getSetting } from './settings';

export async function agreementText(db: Db) {
  const [p] = await db`SELECT version, title_en, title_ur, body_en, body_ur FROM legal_pages WHERE slug = 'seller-agreement' AND deleted_at IS NULL`;
  return p as { version: number; title_en: string; title_ur: string | null; body_en: string; body_ur: string | null } | undefined;
}
/** Who, with whom, and the commission in force today. Nothing is invented: without a rule it says that no rate has been set. */
export async function agreementFacts(db: Db, sellerId: string) {
  const [s] = await db`SELECT s.business_name, s.owner_name, s.contact_phone, s.shop_address, s.ntn, s.strn, s.commission_free_until, s.commission_due_days, st.name AS store_name, ci.name_en AS city, ci.id AS city_id
      FROM sellers s JOIN stores st ON st.seller_id = s.id JOIN cities ci ON ci.id = s.city_id WHERE s.id = ${sellerId}`;
  const rules = await db`SELECT r.scope, r.calc_type, r.rate_bps, r.fixed_amount, r.include_shipping, c.name_en AS category_en, c.name_ur AS category_ur FROM commission_rules r LEFT JOIN categories c ON c.id = r.category_id
      WHERE r.is_active AND (r.starts_at IS NULL OR r.starts_at <= now()) AND (r.ends_at IS NULL OR r.ends_at > now())
        AND (r.seller_id IS NULL OR r.seller_id = ${sellerId}) AND (r.city_id IS NULL OR r.city_id = ${s.city_id as string}) ORDER BY array_position(ARRAY['seller','promotional','category','city','platform'], r.scope), c.sort_order`;
  const [name, address, ntn] = await Promise.all(['legal.operator_name', 'legal.operator_address', 'legal.operator_ntn'].map((k) => getSetting<string>(db, k, {}, '')));
  return { operator: { name, address, ntn },
    shop: { business: s.business_name, store: s.store_name, owner: s.owner_name, phone: s.contact_phone, address: `${s.shop_address}, ${s.city}`, ntn: s.ntn, strn: s.strn },
    commission: rules.map((r) => ({ scope: r.scope, type: r.calc_type, bps: Number(r.rate_bps), fixed: Number(r.fixed_amount), withDelivery: r.include_shipping, categoryEn: r.category_en, categoryUr: r.category_ur })),
    freeUntil: s.commission_free_until, dueDays: s.commission_due_days };
}
export async function lastSignature(db: Db, sellerId: string) {
  const [x] = await db`SELECT id, version, signed_name, signature_path, facts, body_en, body_ur, body_hash, signed_at FROM seller_agreement_signatures WHERE seller_id = ${sellerId} ORDER BY version DESC LIMIT 1`;
  return x ?? null;
}
/** Is a signature still missing? (switch on, a text there, and not signed in its newest version) */
export async function agreementMissing(db: Db, sellerId: string): Promise<boolean> {
  if (!(await flagEnabled(db, 'seller_agreement'))) return false;
  const t = await agreementText(db), s = await lastSignature(db, sellerId);
  return !!t && (!s || Number(s.version) < Number(t.version));
}
export async function signAgreement(db: Db, sellerId: string, userId: string, x: { version: number; name: string; path: string; agent: string | null }) {
  const t = await agreementText(db);
  if (!t) fail('not_found', 'The agreement is not ready yet');
  if (x.version !== Number(t!.version)) fail('conflict', 'The agreement has changed in the meantime. Please read it again.');
  const facts = await agreementFacts(db, sellerId), ur = t!.body_ur ?? '';
  const [r] = await db`INSERT INTO seller_agreement_signatures (seller_id, user_id, version, signed_name, signature_path, facts, body_en, body_ur, body_hash, user_agent)
    VALUES (${sellerId}, ${userId}, ${x.version}, ${x.name}, ${x.path}, ${db.json(facts as never)}, ${t!.body_en}, ${ur}, ${await sha256Hex(JSON.stringify([facts, t!.body_en, ur, x.name, x.path]))}, ${x.agent?.slice(0, 200) ?? null})
    ON CONFLICT (seller_id, version) DO NOTHING RETURNING id, signed_at`;
  if (!r) fail('conflict', 'This agreement is already signed');
  return r;
}
