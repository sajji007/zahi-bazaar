// Pay and cash limit of Zahi riders, and choosing a rider by itself. (Imports nothing from orders.ts, which uses this file.)
import type { Db } from '../env';
import { flagEnabled, notify } from './core';
import { acct, balance, post } from './ledger';
import { getSetting } from './settings';

/** The pay of one arrived parcel. The amount is the one in force at this moment; later changes never touch it. */
export async function creditRider(db: Db, so: Record<string, unknown>, shipmentId: string, riderId: string | null, actorId: string | null) {
  if (!(await flagEnabled(db, 'rider_pay'))) return;
  const [r] = riderId ? await db`SELECT id, pay_per_delivery FROM riders WHERE id = ${riderId}`
    : await db`SELECT r.id, r.pay_per_delivery FROM delivery_assignments da JOIN riders r ON r.user_id = da.assignee_user_id
                WHERE da.shipment_id = ${shipmentId} AND da.assignee_type = 'rider' AND da.status <> 'reassigned' ORDER BY da.created_at DESC LIMIT 1`;
  if (!r) return;      // delivered by staff without a rider
  const pay = Number(r.pay_per_delivery ?? await getSetting(db, 'rider.pay_per_delivery', {}, 0));
  await post(db, [{ account: acct.deliveryExpense, debit: pay }, { account: acct.riderPay(r.id as string), credit: pay }],
    { kind: 'rider_pay', refType: 'seller_order', refId: so.id as string, memo: `Rider pay ${so.sub_number}`, cityId: so.origin_city_id as string, createdBy: actorId, idempotencyKey: `deliv:${so.id}:rider_pay` });
}

/** The limit of this rider in paisa, or null when the switch is off. */
export async function cashLimit(db: Db, rider: Record<string, unknown>): Promise<number | null> {
  if (!(await flagEnabled(db, 'rider_cash_limit'))) return null;
  return Number(rider.cash_limit ?? await getSetting(db, 'rider.cash_limit', {}, 1000000));
}
/** Is the rider full? Then he hands in his cash first. */
export async function cashFull(db: Db, rider: Record<string, unknown>): Promise<{ held: number; limit: number } | null> {
  const limit = await cashLimit(db, rider);
  if (limit === null) return null;
  const held = await balance(db, acct.riderCash(rider.id as string));
  return held >= limit ? { held, limit } : null;
}

/** A ready parcel without a rider goes to the one on duty in this city with the least work. Nobody there: staff choose, as before. */
export async function autoAssign(db: Db, so: Record<string, unknown>, shipmentId: string): Promise<string | null> {
  if (!(await flagEnabled(db, 'rider_auto_assign'))) return null;
  const [has] = await db`SELECT 1 FROM delivery_assignments WHERE shipment_id = ${shipmentId} AND status IN ('assigned','picked_up','out_for_delivery')`;
  if (has) return null;
  const riders = await db`SELECT r.* FROM riders r WHERE r.status = 'active' AND r.is_available AND r.city_id = ${so.origin_city_id as string}
     ORDER BY EXISTS (SELECT 1 FROM delivery_assignments a JOIN shipments s ON s.id = a.shipment_id JOIN seller_orders x ON x.id = s.seller_order_id
                       WHERE x.order_id = ${so.order_id as string} AND a.assignee_user_id = r.user_id AND a.status IN ('assigned','picked_up')) DESC,
              (SELECT count(*) FROM delivery_assignments a WHERE a.assignee_user_id = r.user_id AND a.status IN ('assigned','picked_up','out_for_delivery')), r.created_at LIMIT 50`;
  for (const r of riders) {
    if (await cashFull(db, r)) continue;
    await db`INSERT INTO delivery_assignments (shipment_id, assignee_type, assignee_user_id, status) VALUES (${shipmentId}, 'rider', ${r.user_id as string}, 'assigned')`;
    await notify(db, r.user_id as string, 'delivery.assigned', 'New delivery', 'A delivery has been assigned to you', { shipmentId });
    return r.id as string;
  }
  return null;
}
