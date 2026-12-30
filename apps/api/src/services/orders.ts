// Order state machine, delivery proof, inventory commit/release and ledger postings.
import type { Db, Principal } from '../env';
import { AppError, fail } from '../lib/errors';
import { hmacSha256, timingSafeEqual } from '../lib/crypto';
import { acct, post } from './ledger';
import { audit, flagEnabled, notify, notifyStaff, securityEvent, shopPeople } from './core';
import { getSetting } from './settings';
import { afterDelivered, afterUndone } from './perks';
import { isOfficialSeller, postOfficialSale, soldFromStock } from './official';
import { autoAssign, creditRider } from './riders';

export type SubStatus =
  | 'pending' | 'confirmed' | 'preparing' | 'ready_for_pickup' | 'assigned_for_delivery' | 'shipped'
  | 'out_for_delivery' | 'delivered' | 'completed' | 'cancelled' | 'delivery_failed' | 'return_requested'
  | 'returned' | 'refund_pending' | 'refunded';

export const TRANSITIONS: Record<SubStatus, SubStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready_for_pickup', 'assigned_for_delivery', 'shipped', 'cancelled'],
  ready_for_pickup: ['delivered', 'cancelled'],
  assigned_for_delivery: ['out_for_delivery', 'delivery_failed', 'cancelled'],
  shipped: ['out_for_delivery', 'delivered', 'delivery_failed'],
  out_for_delivery: ['delivered', 'delivery_failed'],
  delivery_failed: ['assigned_for_delivery', 'shipped', 'out_for_delivery', 'returned', 'cancelled'],
  delivered: ['completed', 'return_requested'],
  completed: ['return_requested'],
  return_requested: ['returned', 'completed', 'delivered'],
  returned: ['refund_pending', 'completed'],
  refund_pending: ['refunded'],
  refunded: [],
  cancelled: [],
};

// method-specific limits (e.g. only pickup orders can be "ready for pickup")
const METHOD_ONLY: Partial<Record<SubStatus, string[]>> = {
  ready_for_pickup: ['pickup'],
  assigned_for_delivery: ['seller_delivery', 'zahi_rider'],
  shipped: ['courier'],
};

export function canTransition(from: SubStatus, to: SubStatus, method: string): boolean {
  if (!TRANSITIONS[from]?.includes(to)) return false;
  const only = METHOD_ONLY[to];
  return !only || only.includes(method);
}

/** Customer delivery/pickup code: derived with HMAC so it never needs storing; staff cannot guess it. */
export async function deliveryCode(secret: string, sellerOrderId: string, purpose: 'delivery' | 'pickup'): Promise<string> {
  const mac = await hmacSha256(secret, `${purpose}:${sellerOrderId}`);
  const n = ((mac[0] << 24) | (mac[1] << 16) | (mac[2] << 8) | mac[3]) >>> 0;
  return String(n % 10000).padStart(4, '0');
}

export async function addEvent(db: Db, orderId: string, soId: string | null, from: string | null, to: string | null,
  event: string, actor: Principal | null, note?: string) {
  await db`INSERT INTO order_events (order_id, seller_order_id, from_status, to_status, event, note, actor_id, actor_role)
           VALUES (${orderId}, ${soId}, ${from}, ${to}, ${event}, ${note ?? null}, ${actor?.userId ?? null},
                   ${actor?.grants.map((g) => g.role).join(',') ?? 'system'})`;
}

async function releaseReservations(db: Db, soId: string, actorId: string | null, reason: string) {
  const res = await db`
    SELECT r.id, r.variant_id, r.qty FROM inventory_reservations r JOIN order_items oi ON oi.id = r.order_item_id
     WHERE oi.seller_order_id = ${soId} AND r.status = 'active' ORDER BY r.variant_id FOR UPDATE OF r`;
  for (const r of res) {
    await db`UPDATE inventory SET reserved = reserved - ${r.qty as number}, updated_at = now() WHERE variant_id = ${r.variant_id as string}`;
    await db`UPDATE inventory_reservations SET status = 'released' WHERE id = ${r.id as string}`;
    await db`INSERT INTO inventory_movements (variant_id, kind, qty_delta, reason, ref_type, ref_id, actor_id)
             VALUES (${r.variant_id as string}, 'release', ${-(r.qty as number)}, ${reason}, 'seller_order', ${soId}, ${actorId})`;
  }
}

async function commitReservations(db: Db, soId: string, actorId: string | null, official: boolean): Promise<number> {
  let cost = 0;
  const res = await db`
    SELECT r.id, r.variant_id, r.qty, oi.product_id, r.order_item_id FROM inventory_reservations r JOIN order_items oi ON oi.id = r.order_item_id
     WHERE oi.seller_order_id = ${soId} AND r.status = 'active' ORDER BY r.variant_id FOR UPDATE OF r`;
  for (const r of res) {
    const q = r.qty as number;
    await db`UPDATE inventory SET on_hand = on_hand - ${q}, reserved = reserved - ${q}, sold = sold + ${q}, updated_at = now()
             WHERE variant_id = ${r.variant_id as string}`;
    await db`UPDATE inventory_reservations SET status = 'committed' WHERE id = ${r.id as string}`;
    await db`UPDATE products SET sold_count = sold_count + ${q} WHERE id = ${r.product_id as string}`;
    await db`INSERT INTO inventory_movements (variant_id, kind, qty_delta, reason, ref_type, ref_id, actor_id)
             VALUES (${r.variant_id as string}, 'sale', ${-q}, 'delivered', 'seller_order', ${soId}, ${actorId})`;
    if (official) cost += await soldFromStock(db, r.variant_id as string, q, r.order_item_id as string);
  }
  return cost;
}

/** Ledger postings when a seller order is delivered. See ARCHITECTURE.md "Money flows". */
export async function postDeliveryLedger(db: Db, so: Record<string, unknown>, shipment: Record<string, unknown> | null, actorId: string | null, riderId?: string | null) {
  const soId = so.id as string;
  const sellerId = so.seller_id as string;
  const G = Number(so.items_total), SD = Number(so.seller_discount), PD = Number(so.platform_discount);
  const S = Number(so.shipping_charge), C = Number(so.commission_total), T = Number(so.tax_amount ?? 0);
  const collected = G + S + T - SD - PD;   // what the customer paid for this sub-order
  const collector = so.cod_collector as string;
  const method = so.delivery_method as string;
  const city = so.origin_city_id as string;
  const base = { refType: 'seller_order', refId: soId, cityId: city, createdBy: actorId };
  const payable = acct.sellerPayable(sellerId);

  if (collector === 'seller') {
    // A. seller collected the customer's cash: not Zahi money. Seller owes commission; Zahi owes any platform subsidy.
    await post(db, [{ account: acct.sellerCommissionReceivable(sellerId), debit: C }, { account: acct.commissionRevenue, credit: C }],
      { ...base, kind: 'commission_due', memo: 'Commission on seller-collected order', idempotencyKey: `deliv:${soId}:commission` });
    await post(db, [{ account: acct.discountExpense, debit: PD }, { account: payable, credit: PD }],
      { ...base, kind: 'platform_subsidy', memo: 'Platform-funded discount owed to seller', idempotencyKey: `deliv:${soId}:subsidy` });
    return;
  }

  const sellerGets = (method === 'seller_delivery' ? G - SD + S : G - SD) + T;   // seller remits its own sales tax   // shipping belongs to whoever delivered
  const platformDelivery = method === 'seller_delivery' ? 0 : S;
  let collectAccount: string;
  if (collector === 'rider') {
    if (!riderId) fail('bad_request', 'rider is required for rider-collected orders');
    collectAccount = acct.riderCash(riderId!);
  } else if (collector === 'courier') {
    collectAccount = acct.courierCod(shipment?.courier_provider_id as string);
  } else {
    collectAccount = acct.cash;   // prepaid / platform collected
  }
  await post(db, [
    { account: collectAccount, debit: collected },
    { account: acct.discountExpense, debit: PD },
    { account: payable, credit: sellerGets },
    { account: acct.deliveryRevenue, credit: platformDelivery },
  ], { ...base, kind: 'order_delivered', memo: `Delivered (${collector} collected)`, idempotencyKey: `deliv:${soId}:sale` });
  await post(db, [{ account: payable, debit: C }, { account: acct.commissionRevenue, credit: C }],
    { ...base, kind: 'commission_deducted', idempotencyKey: `deliv:${soId}:commission` });
  if (collector === 'courier' && Number(shipment?.courier_cost ?? 0) > 0) {
    await post(db, [{ account: acct.deliveryExpense, debit: Number(shipment!.courier_cost) },
                    { account: collectAccount, credit: Number(shipment!.courier_cost) }],
      { ...base, kind: 'courier_cost', idempotencyKey: `deliv:${soId}:courier_cost` });
  }
}

export interface TransitionInput {
  to: SubStatus; note?: string; code?: string; failedReason?: string; adminOverride?: boolean; riderId?: string | null;
}

/**
 * The only way a seller order changes status. Locks the row, validates the transition,
 * applies side effects (stock, ledger, notifications) and writes the event history.
 */
/** Delivery with the customer's code: every try counts before it is checked (also many at once), and too many lock the order for 6 hours. Staff can still finish it. */
export async function withCodeLimit<T>(db: Db, soId: string, actorId: string, run: () => Promise<T>): Promise<T> {
  if (!(await flagEnabled(db, 'delivery_code_limit'))) return run();
  const max = Number(await getSetting(db, 'delivery.code_tries', {}, 5));
  const [t] = await db`INSERT INTO delivery_code_tries AS d (seller_order_id) VALUES (${soId}) ON CONFLICT (seller_order_id) DO UPDATE
      SET tries = CASE WHEN d.last_at < now() - interval '6 hours' THEN 1 ELSE d.tries + 1 END, last_at = now()
      WHERE d.tries < ${max} OR d.last_at < now() - interval '6 hours' RETURNING d.tries`;
  if (!t) throw new AppError('rate_limited', 'Too many wrong codes for this order. Ask Zahi Bazaar for help or try again after 6 hours.');
  try {
    const r = await run();
    await db`DELETE FROM delivery_code_tries WHERE seller_order_id = ${soId}`;
    return r;
  } catch (e) {
    if (!(e instanceof AppError && (e.details as { wrongCode?: boolean } | undefined)?.wrongCode)) await db`UPDATE delivery_code_tries SET tries = greatest(0, tries - 1) WHERE seller_order_id = ${soId}`;
    else if (Number(t.tries) >= max) {
      const [so] = await db`SELECT so.sub_number, st.name FROM seller_orders so JOIN stores st ON st.id = so.store_id WHERE so.id = ${soId}`;
      await securityEvent(db, actorId, 'delivery_code_locked', { sellerOrderId: soId, tries: t.tries });
      await notifyStaff(db, 'alert_support', 'support.handle', 'Delivery code baar baar ghalat', `${so.name}, order ${so.sub_number}: ${t.tries} ghalat code. Order 6 ghante ke liye band hai. Gahak se pooch lein.`, '/admin/orders');
    }
    throw e;
  }
}

/** A shop that takes the cash itself and often writes "failed" may be hiding sales: shown to staff, nothing is blocked. */
async function watchFailed(db: Db, so: Record<string, unknown>) {
  if (so.cod_collector !== 'seller' || !(await flagEnabled(db, 'shop_failed_watch'))) return;
  const max = Number(await getSetting(db, 'seller.failed_flag_count', {}, 3)), id = so.seller_id as string;
  const [f] = await db`SELECT count(DISTINCT e.seller_order_id)::int AS n FROM order_events e JOIN seller_orders x ON x.id = e.seller_order_id
      WHERE x.seller_id = ${id} AND x.cod_collector = 'seller' AND e.to_status = 'delivery_failed' AND e.created_at > now() - interval '30 days'`;
  if (Number(f.n) < max || (await db`SELECT 1 FROM fraud_flags WHERE rule = 'shop_failed_often' AND subject_id = ${id} AND (status IN ('open','reviewing') OR created_at > now() - interval '30 days')`).length) return;
  await db`INSERT INTO fraud_flags (rule, subject_type, subject_id, severity, detail) VALUES ('shop_failed_often', 'seller', ${id}, 'high', ${db.json({ failed: f.n, days: 30, lastOrder: so.sub_number } as never)})`;
  await notifyStaff(db, 'alert_support', 'fraud.review', 'Dukaan ki delivery baar baar nakaam', `30 din mein ${f.n} delivery nakaam likhi gayi. Gahakon se pooch lein ke cash to nahi liya.`, '/admin/support');
}

export async function transition(db: Db, secret: string, soId: string, actor: Principal | null, inp: TransitionInput) {
  const [so] = await db`SELECT * FROM seller_orders WHERE id = ${soId} FOR UPDATE`;
  if (!so) fail('not_found', 'Order not found');
  const from = so.status as SubStatus;
  if (!canTransition(from, inp.to, so.delivery_method as string))
    throw new AppError('invalid_transition', `Cannot move order from ${from} to ${inp.to}`);
  const [shipment] = await db`SELECT * FROM shipments WHERE seller_order_id = ${soId} ORDER BY created_at LIMIT 1 FOR UPDATE`;

  if (inp.to === 'confirmed') {
    const [w] = await db`SELECT 1 FROM payments WHERE seller_order_id = ${soId} AND method = 'bank_transfer' AND status = 'awaiting_verification'`;
    if (w) fail('conflict', 'Wait until Zahi Bazaar has checked the bank payment of this order');
  }

  if (inp.to === 'delivered') {
    // proof of delivery
    const purpose = so.delivery_method === 'pickup' ? 'pickup' : 'delivery';
    if (so.delivery_method === 'courier') {
      if (!inp.adminOverride) fail('forbidden', 'Courier deliveries are confirmed from courier tracking by authorized staff');
    } else if (!inp.adminOverride) {
      const expected = await deliveryCode(secret, soId, purpose);
      if (!inp.code || !timingSafeEqual(inp.code, expected)) throw new AppError('bad_request', 'The customer confirmation code is not correct', { wrongCode: true });
    }
    const official = await isOfficialSeller(db, so.seller_id as string);
    const cost = await commitReservations(db, soId, actor?.userId ?? null, official);
    if (shipment) {
      await db`UPDATE shipments SET status = 'delivered', delivered_at = now() WHERE id = ${shipment.id as string}`;
      await db`INSERT INTO delivery_confirmations (shipment_id, method, confirmed_by, cash_collected)
               VALUES (${shipment.id as string}, ${inp.adminOverride ? (so.delivery_method === 'courier' ? 'courier_status' : 'admin_override') : purpose === 'pickup' ? 'pickup_code' : 'otp'},
                       ${actor?.userId ?? null}, ${so.cod_amount as number})
               ON CONFLICT (shipment_id) DO NOTHING`;
      await db`UPDATE delivery_assignments SET status = 'delivered', updated_at = now()
               WHERE shipment_id = ${shipment.id as string} AND status NOT IN ('reassigned','failed')`;
    }
    let riderId = inp.riderId ?? null;
    if (so.cod_collector === 'rider' && !riderId && shipment) {
      const [ra] = await db`SELECT r.id FROM delivery_assignments da JOIN riders r ON r.user_id = da.assignee_user_id
                             WHERE da.shipment_id = ${shipment.id as string} AND da.assignee_type = 'rider' ORDER BY da.created_at DESC LIMIT 1`;
      riderId = (ra?.id as string) ?? null;
    }
    await db`UPDATE payments SET status = 'paid', updated_at = now() WHERE seller_order_id = ${soId} AND status = 'pending'`;
    if (shipment && so.delivery_method === 'zahi_rider') await creditRider(db, so, shipment.id as string, riderId, actor?.userId ?? null);
    if (official) await postOfficialSale(db, so, shipment ?? null, actor?.userId ?? null, riderId, cost);
    else await postDeliveryLedger(db, so, shipment ?? null, actor?.userId ?? null, riderId);
  }

  if (inp.to === 'cancelled') {
    await releaseReservations(db, soId, actor?.userId ?? null, 'cancelled');
    await db`UPDATE order_items SET cancelled_qty = qty - returned_qty WHERE seller_order_id = ${soId}`;
    await db`UPDATE payments SET status = 'cancelled', updated_at = now() WHERE seller_order_id = ${soId} AND status IN ('pending','awaiting_verification')`;
    if (shipment) await db`UPDATE shipments SET status = 'cancelled' WHERE id = ${shipment.id as string}`;
  }

  if (inp.to === 'delivery_failed') {
    if (!inp.failedReason) fail('validation_failed', 'A failed-delivery reason is required');
    if (shipment) await db`UPDATE shipments SET status = 'failed', failed_reason = ${inp.failedReason!} WHERE id = ${shipment.id as string}`;
    if (shipment) await db`UPDATE delivery_assignments SET status = 'failed', failed_reason = ${inp.failedReason!}, updated_at = now()
                           WHERE shipment_id = ${shipment.id as string} AND status IN ('assigned','picked_up','out_for_delivery')`;
  }

  if (inp.to === 'returned' && from === 'delivery_failed') {
    // return to origin before delivery: stock never left the seller
    await releaseReservations(db, soId, actor?.userId ?? null, 'returned to origin');
    if (shipment) await db`UPDATE shipments SET status = 'returned_to_origin' WHERE id = ${shipment.id as string}`;
  }

  if (inp.to === 'out_for_delivery' && shipment) {
    await db`UPDATE shipments SET status = 'out_for_delivery' WHERE id = ${shipment.id as string}`;
    await db`UPDATE delivery_assignments SET status = 'out_for_delivery', updated_at = now()
             WHERE shipment_id = ${shipment.id as string} AND status IN ('assigned','picked_up')`;
  }

  await db`UPDATE seller_orders SET status = ${inp.to}, status_changed_at = now() WHERE id = ${soId}`;
  await addEvent(db, so.order_id as string, soId, from, inp.to, inp.adminOverride ? 'status_changed_by_staff' : 'status_changed', actor, inp.note ?? inp.failedReason);
  if (inp.adminOverride) await audit(db, actor, 'order.override_status', 'seller_order', soId, { after: { from, to: inp.to }, sellerId: so.seller_id as string, cityId: so.origin_city_id as string });
  await refreshParentStatus(db, so.order_id as string);
  if (inp.to === 'delivered') await afterDelivered(db, so);
  if (inp.to === 'cancelled' || (inp.to === 'returned' && from === 'delivery_failed')) await afterUndone(db, so);

  const [order] = await db`SELECT customer_id, order_number FROM orders WHERE id = ${so.order_id as string}`;
  if (inp.to === 'cancelled' && order.customer_id && actor?.userId === order.customer_id)
    for (const u of await shopPeople(db, so.seller_id as string)) await notify(db, u, 'order.cancel_shop', 'Order cancel ho gaya', `Gahak ne ${so.sub_number} cancel kar diya. Isay na bhejein.`, { sellerOrderId: soId, sellerId: so.seller_id });
  if (order.customer_id) {
    const msgs: Partial<Record<SubStatus, string>> = {
      confirmed: 'Your order was confirmed by the seller', preparing: 'The seller is preparing your order',
      ready_for_pickup: 'Your order is ready for pickup', shipped: 'Your order has been shipped',
      out_for_delivery: 'Your order is out for delivery', delivered: 'Your order was delivered',
      cancelled: 'Your order was cancelled', refunded: 'Your refund was processed',
    };
    if (msgs[inp.to]) await notify(db, order.customer_id as string, `order.${inp.to}`, `Order ${so.sub_number}`, msgs[inp.to]!, { sellerOrderId: soId });
  }
  if (inp.to === 'delivery_failed') {
    if (order.customer_id && await flagEnabled(db, 'failed_delivery_notice')) await notify(db, order.customer_id as string, 'order.delivery_failed', `Order ${so.sub_number}`, 'The parcel was written as not delivered. If you did receive it or paid for it, tell us under Help.', { sellerOrderId: soId });
    await watchFailed(db, so);
  }
  if (inp.to === 'preparing' && so.delivery_method === 'zahi_rider' && shipment) await autoAssign(db, so, shipment.id as string);
  // a rider was chosen before the parcel was ready (one trip for several shops): now it is his
  if (inp.to === 'preparing' && so.delivery_method === 'zahi_rider' && (await db`SELECT 1 FROM delivery_assignments a JOIN shipments x ON x.id = a.shipment_id WHERE x.seller_order_id = ${soId} AND a.assignee_type = 'rider' AND a.status = 'assigned'`).length)
    await transition(db, secret, soId, null, { to: 'assigned_for_delivery', note: 'Rider assigned' });
  return { id: soId, from, to: inp.to };
}

export async function refreshParentStatus(db: Db, orderId: string) {
  const subs = await db`SELECT status FROM seller_orders WHERE order_id = ${orderId}`;
  const st = subs.map((s) => s.status as string);
  const done = (s: string) => ['completed', 'refunded', 'returned'].includes(s);
  let status = 'in_progress';
  if (st.every((s) => s === 'cancelled')) status = 'cancelled';
  else if (st.every((s) => done(s) || s === 'cancelled' || s === 'delivered')) status = st.some((s) => s === 'cancelled') ? 'partially_cancelled' : 'completed';
  else if (st.every((s) => s === 'pending')) status = 'placed';
  await db`UPDATE orders SET status = ${status} WHERE id = ${orderId}`;
}

/** Cancel some units of one order item before dispatch (partial cancellation). */
export async function cancelItemQty(db: Db, itemId: string, qty: number, actor: Principal | null) {
  const [it] = await db`SELECT oi.*, so.status, so.order_id FROM order_items oi JOIN seller_orders so ON so.id = oi.seller_order_id
                         WHERE oi.id = ${itemId} FOR UPDATE OF oi`;
  if (!it) fail('not_found', 'Item not found');
  if (!['pending', 'confirmed', 'preparing'].includes(it.status as string)) fail('invalid_transition', 'Items can only be cancelled before dispatch');
  const remaining = (it.qty as number) - (it.cancelled_qty as number);
  if (qty <= 0 || qty > remaining) fail('validation_failed', 'Invalid quantity');
  // cancelling the last unit cancels the whole shipment (no empty order with a delivery charge stays behind)
  const [others] = await db`SELECT coalesce(sum(qty - cancelled_qty), 0)::int AS n FROM order_items WHERE seller_order_id = ${it.seller_order_id as string} AND id <> ${itemId}`;
  if (qty === remaining && others.n === 0) {
    await transition(db, '', it.seller_order_id as string, actor, { to: 'cancelled', note: 'Every item was cancelled' });
    return { remainingUnits: 0 };
  }
  const [r] = await db`SELECT id, variant_id, qty FROM inventory_reservations WHERE order_item_id = ${itemId} AND status = 'active' FOR UPDATE`;
  if (r) {
    await db`UPDATE inventory SET reserved = reserved - ${qty} WHERE variant_id = ${r.variant_id as string}`;
    if ((r.qty as number) - qty > 0) await db`UPDATE inventory_reservations SET qty = qty - ${qty} WHERE id = ${r.id as string}`;
    else await db`UPDATE inventory_reservations SET status = 'released' WHERE id = ${r.id as string}`;
    await db`INSERT INTO inventory_movements (variant_id, kind, qty_delta, reason, ref_type, ref_id, actor_id)
             VALUES (${r.variant_id as string}, 'release', ${-qty}, 'partial cancel', 'order_item', ${itemId}, ${actor?.userId ?? null})`;
  }
  await db`UPDATE order_items SET cancelled_qty = cancelled_qty + ${qty} WHERE id = ${itemId}`;
  // recompute the sub-order money from live (non-cancelled) quantities; snapshots stay as they were
  const unitCommission = Math.floor((it.commission_amount as number) / (it.qty as number));
  const unitDiscount = Math.floor((it.discount_amount as number) / (it.qty as number)), unitShop = Math.min(unitDiscount, Math.floor((it.seller_discount as number) / (it.qty as number)));
  await db`UPDATE seller_orders SET items_total = items_total - ${qty * (it.unit_price as number)},
             commission_total = GREATEST(0, commission_total - ${qty * unitCommission}),
             seller_discount = GREATEST(0, seller_discount - ${qty * unitShop}),
             platform_discount = GREATEST(0, platform_discount - ${qty * (unitDiscount - unitShop)}),
             cod_amount = GREATEST(0, cod_amount - ${qty * ((it.unit_price as number) - unitDiscount)})
           WHERE id = ${it.seller_order_id as string}`;
  // the person who collects the cash must see the new amount too
  await db`UPDATE shipments sh SET cod_amount = so.cod_amount FROM seller_orders so WHERE so.id = sh.seller_order_id AND so.id = ${it.seller_order_id as string}`;
  await db`UPDATE payments p SET amount = so.cod_amount, updated_at = now() FROM seller_orders so WHERE so.id = p.seller_order_id AND so.id = ${it.seller_order_id as string}
             AND p.status = 'pending' AND so.cod_amount > 0`;
  await addEvent(db, it.order_id as string, it.seller_order_id as string, null, null, 'item_partially_cancelled', actor, `${qty} x ${it.title_snapshot}`);
  const [left] = await db`SELECT sum(qty - cancelled_qty)::int AS n FROM order_items WHERE seller_order_id = ${it.seller_order_id as string}`;
  return { remainingUnits: left.n as number };
}
