// Delivery eligibility engine. One place decides whether a product can reach an address, by which
// method, at what charge. Precedence: platform flags > city switches (origin AND destination) >
// seller settings > category > product. A lower level can only narrow, never widen, what is allowed.
import type { Db } from '../env';
import { getSetting, type SettingCtx } from './settings';
import { allFlags } from './core';

export type DeliveryMethod = 'seller_delivery' | 'zahi_rider' | 'courier' | 'pickup';

export interface DeliveryOption {
  method: DeliveryMethod;
  charge: number;            // paisa, per shipment (before free-delivery threshold)
  codAllowed: boolean;
  etaMinutes?: number;
  etaDays?: [number, number];
  courierProviderId?: string;
  courierCost?: number;
  freeAbove?: number | null;
  minimumOrder?: number;
}

export interface Destination { cityId: string; areaId?: string | null }

/** Effective value of a Settings Center rule (scoped overrides > global > default). */
export async function setting<T = number>(db: Db, key: string, fallback: T, ctx: SettingCtx = {}): Promise<T> {
  const v = await getSetting<T>(db, key, ctx, fallback);
  return v === null || v === undefined ? fallback : v;
}

interface ProductCtx {
  product_id: string; seller_id: string; store_id: string; category_id: string; weight_grams: number;
  allow_seller_delivery: boolean; allow_courier: boolean; allow_pickup: boolean; allow_rider: boolean; cod_allowed: boolean;
  product_status: string; seller_status: string; new_orders_restricted: boolean; is_prohibited: boolean;
  origin_city_id: string; pickup_enabled: boolean;
}

export async function productContext(db: Db, variantId: string): Promise<ProductCtx | null> {
  const [r] = await db`
    SELECT p.id AS product_id, p.seller_id, p.store_id, p.category_id, p.weight_grams,
           p.allow_seller_delivery, (p.allow_courier AND NOT c.local_only) AS allow_courier, p.allow_pickup, p.allow_rider, p.cod_allowed,
           CASE WHEN p.deleted_at IS NOT NULL OR NOT st.is_active THEN 'archived' ELSE p.status END AS product_status, s.status AS seller_status, s.new_orders_restricted,
           (c.is_prohibited OR NOT c.is_active OR c.deleted_at IS NOT NULL) AS is_prohibited, s.city_id AS origin_city_id, st.pickup_enabled
      FROM product_variants v JOIN products p ON p.id = v.product_id
      JOIN sellers s ON s.id = p.seller_id JOIN stores st ON st.id = p.store_id
      JOIN categories c ON c.id = p.category_id
     WHERE v.id = ${variantId} AND v.is_active`;
  return (r as unknown as ProductCtx) ?? null;
}

/** Every delivery option that actually works for this variant to this destination. Empty = not deliverable. */
export async function deliveryOptions(db: Db, variantId: string, dest: Destination): Promise<DeliveryOption[]> {
  const p = await productContext(db, variantId);
  if (!p || p.product_status !== 'published' || p.seller_status !== 'approved' || p.is_prohibited || p.new_orders_restricted) return [];
  const cities = await db`SELECT * FROM cities WHERE id IN (${p.origin_city_id}, ${dest.cityId})`;
  const origin = cities.find((c) => c.id === p.origin_city_id);
  const target = cities.find((c) => c.id === dest.cityId);
  if (!origin || !target) return [];
  if (origin.launch_state === 'paused' || origin.launch_state === 'coming_soon') return [];
  const fo = await allFlags(db, p.origin_city_id, { sellerId: p.seller_id, categoryId: p.category_id });
  const fd = p.origin_city_id === dest.cityId ? fo : await allFlags(db, dest.cityId, { sellerId: p.seller_id, categoryId: p.category_id });
  const sameCity = p.origin_city_id === dest.cityId;
  const out: DeliveryOption[] = [];

  // 1. Seller self delivery (local only)
  if (sameCity && fo.local_marketplace && fo.seller_self_delivery && origin.local_shopping && origin.seller_self_delivery
      && p.allow_seller_delivery) {
    const [ds] = await db`SELECT * FROM seller_delivery_settings WHERE seller_id = ${p.seller_id}`;
    if (ds && ds.self_delivery_enabled && !ds.paused) {
      const cov = await db`SELECT zone_id, area_id, charge FROM seller_delivery_coverage WHERE seller_id = ${p.seller_id}`;
      let charge: number | null = Number(ds.default_charge);
      if (cov.length > 0) {
        charge = null;
        if (dest.areaId) {
          const direct = cov.find((c) => c.area_id === dest.areaId);
          if (direct) charge = direct.charge == null ? Number(ds.default_charge) : Number(direct.charge);
          else {
            const zoneIds = cov.filter((c) => c.zone_id).map((c) => c.zone_id as string);
            if (zoneIds.length) {
              const [z] = await db`SELECT zone_id FROM delivery_zone_areas dza JOIN delivery_zones dz ON dz.id = dza.zone_id
                                    WHERE dza.area_id = ${dest.areaId} AND dz.is_active AND dza.zone_id = ANY(${zoneIds}::uuid[]) LIMIT 1`;
              if (z) { const c = cov.find((x) => x.zone_id === z.zone_id)!; charge = c.charge == null ? Number(ds.default_charge) : Number(c.charge); }
            }
          }
        }
      }
      if (charge !== null) out.push({ method: 'seller_delivery', charge, codAllowed: p.cod_allowed && fo.cod,
        etaMinutes: ds.estimated_minutes as number, freeAbove: ds.free_delivery_above == null ? null : Number(ds.free_delivery_above),
        minimumOrder: Number(ds.minimum_order) });
    }
  }

  // 2. Optional Zahi rider (local only)
  if (sameCity && fo.local_marketplace && fo.zahi_rider_network && origin.zahi_rider_service && p.allow_rider) {
    out.push({ method: 'zahi_rider', charge: Number(await setting(db, 'rider_delivery_charge', 15000, { cityId: dest.cityId })),
      codAllowed: p.cod_allowed && fo.cod, etaMinutes: Number(await setting(db, 'rider_delivery_minutes', 90, { cityId: dest.cityId })) });
  }

  // 3. Nationwide courier
  if (fo.nationwide_marketplace && fd.nationwide_marketplace && fo.courier_delivery && fd.courier_delivery
      && origin.nationwide_outbound && target.nationwide_inbound && target.launch_state !== 'paused' && p.allow_courier) {
    const [rate] = await db`
      SELECT r.*, cp.cod_supported FROM courier_rates r JOIN courier_providers cp ON cp.id = r.provider_id
       WHERE r.is_active AND cp.is_active AND r.max_weight_grams >= ${p.weight_grams}
         AND (r.origin_city_id IS NULL OR r.origin_city_id = ${p.origin_city_id})
         AND (r.dest_city_id IS NULL OR r.dest_city_id = ${dest.cityId})
       ORDER BY (r.dest_city_id IS NOT NULL) DESC, (r.origin_city_id IS NOT NULL) DESC, r.max_weight_grams ASC, r.charge ASC
       LIMIT 1`;
    if (rate) out.push({ method: 'courier', charge: Number(rate.charge), courierCost: Number(rate.cost),
      codAllowed: p.cod_allowed && rate.cod_allowed && rate.cod_supported && fd.cod,
      etaDays: [rate.est_days_min as number, rate.est_days_max as number], courierProviderId: rate.provider_id as string });
  }

  // 4. Store pickup (customer's selected city must be the store's city)
  if (sameCity && fo.store_pickup && origin.store_pickup && p.pickup_enabled && p.allow_pickup) {
    out.push({ method: 'pickup', charge: 0, codAllowed: fo.cod });
  }
  return out;
}

/**
 * SQL predicate used by product listings, mirroring deliveryOptions() so a product is never shown as
 * deliverable when it is not. Expects aliases p (products), s (sellers), st (stores), oc (origin city).
 * Area-level seller coverage is checked when an area is given; without one, shops that deliver to some areas are listed.
 */
export function deliverableSql(db: Db, dest: Destination, flags: Record<string, boolean>, destCity: Record<string, unknown>, mode: 'all' | 'local' | 'nationwide') {
  const areaId = dest.areaId ?? null;
  const localSellerDelivery = flags.local_marketplace && flags.seller_self_delivery
    ? db`(p.allow_seller_delivery AND oc.local_shopping AND oc.seller_self_delivery AND EXISTS (
            SELECT 1 FROM seller_delivery_settings ds WHERE ds.seller_id = s.id AND ds.self_delivery_enabled AND NOT ds.paused)
          AND (NOT EXISTS (SELECT 1 FROM seller_delivery_coverage cv WHERE cv.seller_id = s.id)
               -- area not chosen yet: list the shop's items; the product page and the cart ask for the area and show the real options
               OR ${areaId}::uuid IS NULL
               OR (${areaId}::uuid IS NOT NULL AND EXISTS (
                    SELECT 1 FROM seller_delivery_coverage cv
                     LEFT JOIN delivery_zone_areas dza ON dza.zone_id = cv.zone_id
                     LEFT JOIN delivery_zones dz ON dz.id = cv.zone_id
                    WHERE cv.seller_id = s.id AND (cv.area_id = ${areaId}::uuid OR (dza.area_id = ${areaId}::uuid AND dz.is_active))))))`
    : db`false`;
  const localRider = flags.local_marketplace && flags.zahi_rider_network ? db`(p.allow_rider AND oc.zahi_rider_service)` : db`false`;
  const localPickup = flags.store_pickup ? db`(p.allow_pickup AND st.pickup_enabled AND oc.store_pickup)` : db`false`;
  const local = db`(s.city_id = ${dest.cityId} AND (${localSellerDelivery} OR ${localRider} OR ${localPickup}))`;
  const courierOk = flags.nationwide_marketplace && flags.courier_delivery && destCity.nationwide_inbound && destCity.launch_state !== 'paused';
  const nationwide = courierOk
    ? db`(p.allow_courier AND oc.nationwide_outbound AND NOT EXISTS (SELECT 1 FROM categories lc WHERE lc.id = p.category_id AND lc.local_only) AND NOT EXISTS (
            SELECT 1 FROM feature_flag_city_overrides o WHERE o.city_id = s.city_id AND o.enabled = false
              AND o.flag_key IN ('courier_delivery','nationwide_marketplace'))
          AND EXISTS (SELECT 1 FROM courier_rates r JOIN courier_providers cp ON cp.id = r.provider_id
             WHERE r.is_active AND cp.is_active AND r.max_weight_grams >= p.weight_grams
               AND (r.origin_city_id IS NULL OR r.origin_city_id = s.city_id)
               AND (r.dest_city_id IS NULL OR r.dest_city_id = ${dest.cityId})))`
    : db`false`;
  // A category switched off for the customer's city (Admin → Cities → Categories) is not offered there.
  const base = db`p.status = 'published' AND s.status = 'approved' AND NOT s.new_orders_restricted AND oc.launch_state NOT IN ('paused','coming_soon')
    AND NOT EXISTS (SELECT 1 FROM city_categories cc WHERE cc.city_id = ${dest.cityId} AND cc.category_id = p.category_id AND NOT cc.enabled)`;
  if (mode === 'local') return db`(${base} AND ${local})`;
  if (mode === 'nationwide') return db`(${base} AND s.city_id <> ${dest.cityId} AND ${nationwide})`;
  return db`(${base} AND (${local} OR ${nationwide}))`;
}
