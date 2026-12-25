// Feature Manager: switch features globally or per city / seller / category / platform / role, with dependency checks.
// Switching a feature off only stops NEW actions; existing orders, payments and ledger entries are never touched.
import type { Db, Principal } from '../env';
import { AppError, fail } from '../lib/errors';
import { audit } from './core';
import { bumpRevision } from './config';
import { NEEDS } from './perks';
import { getSetting } from './settings';

export type FlagScope = 'global' | 'city' | 'seller' | 'category' | 'platform' | 'role';
const PLATFORMS = ['web', 'android', 'seller_portal', 'admin', 'city_manager', 'rider'];

export async function listFeatures(db: Db) {
  const flags = await db`SELECT key, enabled, description, name_en, name_ur, category, depends_on, allowed_scopes, sort_order, updated_at, updated_by
                           FROM feature_flags ORDER BY sort_order, key`;
  const city = await db`SELECT o.flag_key, 'city' AS scope_type, o.city_id::text AS scope_value, c.name_en AS label, o.enabled
                          FROM feature_flag_city_overrides o JOIN cities c ON c.id = o.city_id`;
  const other = await db`SELECT flag_key, scope_type, scope_value, scope_value AS label, enabled FROM feature_flag_overrides`;
  const all = [...city, ...other];
  return flags.map((f) => ({
    ...f,
    not_built: NOT_BUILT[f.key as string] ?? null,
    needs: NEEDS[f.key as string] ?? null,
    dependents: flags.filter((x) => (x.depends_on as string[]).includes(f.key as string)).map((x) => x.key),
    overrides: all.filter((o) => o.flag_key === f.key),
  }));
}

/** Open work that keeps running under its original rules after a switch-off (shown to the admin before confirming). */
async function impact(db: Db, key: string): Promise<Record<string, number>> {
  const byMethod: Record<string, string> = { seller_self_delivery: 'seller_delivery', zahi_rider_network: 'zahi_rider',
    courier_delivery: 'courier', store_pickup: 'pickup' };
  const open = ['pending', 'confirmed', 'processing', 'packed', 'ready_for_pickup', 'out_for_delivery', 'shipped', 'in_transit'];
  if (byMethod[key]) {
    const [r] = await db`SELECT count(*)::int AS n FROM seller_orders WHERE delivery_method = ${byMethod[key]} AND status = ANY(${open}::text[])`;
    return { openOrdersUnaffected: r.n as number };
  }
  if (key === 'cod') {
    const [r] = await db`SELECT count(*)::int AS n FROM seller_orders so JOIN orders o ON o.id = so.order_id
                          WHERE o.payment_method = 'cod' AND so.status = ANY(${open}::text[])`;
    return { openOrdersUnaffected: r.n as number };
  }
  return {};
}

/** Switches of things that do not work yet. Turning them on would promise customers something that is not there. */
export const NOT_BUILT: Record<string, string> = {
  online_payments: 'Online payment needs a payment company account (JazzCash, Easypaisa or a card gateway). None is connected yet.',
  sponsored_products: 'The price of sponsored products has not been decided yet, so this feature is not built.',
  franchise_features: 'Franchise rules have not been decided yet, so this feature is not built.',
  product_videos: 'Videos need paid storage. This feature is not built yet.',
  guest_checkout: 'An order always needs an account. This is a fixed rule of Zahi Bazaar, so this stays off.',
  future_integrations: 'There is nothing to connect yet.',
};

export async function setFeature(db: Db, p: Principal, key: string, inp: {
  enabled: boolean | null; scope?: FlagScope; scopeValue?: string; force?: boolean; reason?: string;
}) {
  const scope = inp.scope ?? 'global';
  await db`SELECT pg_advisory_xact_lock(hashtext('feature_flags'))`;
  const [f] = await db`SELECT * FROM feature_flags WHERE key = ${key} FOR UPDATE`;
  if (!f) throw new AppError('not_found', 'Unknown feature');
  if (scope !== 'global' && !(f.allowed_scopes as string[]).includes(scope))
    fail('validation_failed', `${f.name_en ?? key} cannot be switched per ${scope}`);
  if (scope !== 'global' && !inp.scopeValue) fail('validation_failed', 'Choose which city, seller, category, platform or role');
  if (scope === 'platform' && !PLATFORMS.includes(inp.scopeValue!)) fail('validation_failed', `Platform must be one of ${PLATFORMS.join(', ')}`);
  if (scope === 'role') { const [r] = await db`SELECT 1 FROM roles WHERE code = ${inp.scopeValue!}`; if (!r) fail('validation_failed', 'Unknown role'); }
  if (scope === 'city') { const [r] = await db`SELECT 1 FROM cities WHERE id = ${inp.scopeValue!}::uuid`; if (!r) fail('validation_failed', 'Unknown city'); }
  if (scope === 'global' && inp.enabled === null) fail('validation_failed', 'A global switch must be on or off');

  if (inp.enabled === true && NOT_BUILT[key]) fail('conflict', NOT_BUILT[key]);
  // a feature that costs the owner money waits for his amounts
  if (inp.enabled === true && NEEDS[key]) {
    const open: string[] = [];
    for (const k of NEEDS[key]) { const v = await getSetting(db, k, {}, null); if (v === null || v === '') open.push(k); }
    if (open.length) {
      const names = await db`SELECT label_en FROM setting_definitions WHERE key = ANY(${open}::text[]) ORDER BY sort_order`;
      throw new AppError('conflict', `Write these first: ${names.map((n) => n.label_en).join(', ')}`, { settings: open });
    }
  }
  // dependency checks
  if (inp.enabled === true && (f.depends_on as string[]).length) {
    const off = await db`SELECT key, name_en FROM feature_flags WHERE key = ANY(${f.depends_on as string[]}::text[]) AND NOT enabled`;
    if (off.length && scope === 'global')
      throw new AppError('conflict', `Turn on ${off.map((o) => o.name_en ?? o.key).join(', ')} first`, { requires: off.map((o) => o.key) });
  }
  if (inp.enabled === false && scope === 'global') {
    const deps = await db`SELECT key, name_en FROM feature_flags WHERE ${key} = ANY(depends_on) AND enabled`;
    if (deps.length && !inp.force)
      throw new AppError('conflict', `${deps.map((d) => d.name_en ?? d.key).join(', ')} depend on this feature and will also stop. Confirm to continue.`,
        { dependents: deps.map((d) => d.key), confirmWith: 'force' });
  }

  const before = { enabled: f.enabled };
  if (scope === 'global') {
    await db`UPDATE feature_flags SET enabled = ${inp.enabled as boolean}, updated_by = ${p.userId}, updated_at = now() WHERE key = ${key}`;
  } else if (scope === 'city') {
    if (inp.enabled === null) await db`DELETE FROM feature_flag_city_overrides WHERE flag_key = ${key} AND city_id = ${inp.scopeValue!}::uuid`;
    else await db`INSERT INTO feature_flag_city_overrides (flag_key, city_id, enabled) VALUES (${key}, ${inp.scopeValue!}::uuid, ${inp.enabled})
                  ON CONFLICT (flag_key, city_id) DO UPDATE SET enabled = EXCLUDED.enabled`;
  } else {
    if (inp.enabled === null) await db`DELETE FROM feature_flag_overrides WHERE flag_key = ${key} AND scope_type = ${scope} AND scope_value = ${inp.scopeValue!}`;
    else await db`INSERT INTO feature_flag_overrides (flag_key, scope_type, scope_value, enabled, updated_by)
                  VALUES (${key}, ${scope}, ${inp.scopeValue!}, ${inp.enabled}, ${p.userId})
                  ON CONFLICT (flag_key, scope_type, scope_value) DO UPDATE SET enabled = EXCLUDED.enabled, updated_by = EXCLUDED.updated_by, updated_at = now()`;
  }
  const after = { enabled: inp.enabled, scope, scopeValue: inp.scopeValue ?? null };
  await audit(db, p, 'feature.changed', 'feature_flag', key,
    { before, after, reason: inp.reason, cityId: scope === 'city' ? inp.scopeValue : null, sellerId: scope === 'seller' ? inp.scopeValue : null });
  const revision = await bumpRevision(db);
  return { key, ...after, revision, impact: inp.enabled === false ? await impact(db, key) : {} };
}
