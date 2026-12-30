// Seller balances, settlements, commission payments, commission recovery, manual adjustments, refunds.
import type { Db, Principal } from '../env';
import { fail } from '../lib/errors';
import { acct, balance, post, reverse } from './ledger';
import { audit, flagEnabled, notify, notifyStaff, requireFlag } from './core';
import { addEvent, refreshParentStatus } from './orders';
import { percentOf } from '../lib/money';
import { getSetting } from './settings';
import { afterRefund } from './perks';
import { isOfficialSeller, payOfficialRefund, returnedToStock } from './official';

export async function sellerBalances(db: Db, sellerId: string) {
  const payable = await balance(db, acct.sellerPayable(sellerId));                 // Zahi owes seller
  const receivable = await balance(db, acct.sellerCommissionReceivable(sellerId)); // seller owes Zahi
  return { payable, commissionReceivable: receivable, net: payable - receivable };
}

/** Oldest unpaid commission age, based on commission_due postings not yet covered by payments/netting. */
export async function commissionStatus(db: Db, sellerId: string) {
  const { commissionReceivable } = await sellerBalances(db, sellerId);
  const [s] = await db`SELECT commission_credit_limit, commission_due_days, new_orders_restricted FROM sellers WHERE id = ${sellerId}`;
  // FIFO: walk receivable debits newest-first until the outstanding amount is covered; the last one is the oldest unpaid
  const rows = await db`SELECT t.posted_at, e.debit FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.txn_id
                         JOIN financial_accounts a ON a.id = e.account_id
                        WHERE a.code = ${acct.sellerCommissionReceivable(sellerId)} AND e.debit > 0 ORDER BY t.posted_at DESC`;
  let left = commissionReceivable; let oldest: Date | null = null;
  for (const r of rows) { if (left <= 0) break; left -= Number(r.debit); oldest = new Date(r.posted_at as string); }
  const dueAt = oldest ? new Date(oldest.getTime() + (s.commission_due_days as number) * 86400_000) : null;
  return {
    outstanding: commissionReceivable, creditLimit: Number(s.commission_credit_limit), dueAt,
    overdue: !!dueAt && dueAt < new Date() && commissionReceivable > 0,
    overLimit: commissionReceivable > Number(s.commission_credit_limit), restricted: s.new_orders_restricted as boolean,
  };
}

/** Restrict NEW orders only. Existing orders keep being fulfilled. Seller is told why and can appeal. */
export async function setSellerRestriction(db: Db, actor: Principal | null, sellerId: string, restricted: boolean, reason: string, auto = false) {
  const [s] = await db`UPDATE sellers SET new_orders_restricted = ${restricted}, restriction_reason = ${restricted ? reason : null},
                        restriction_auto = ${restricted && auto}
                        WHERE id = ${sellerId} RETURNING owner_user_id, city_id`;
  if (!s) fail('not_found', 'Seller not found');
  await audit(db, actor, restricted ? 'seller.restrict_new_orders' : 'seller.lift_restriction', 'seller', sellerId, { after: { reason }, sellerId, cityId: s.city_id as string });
  await notify(db, s.owner_user_id as string, 'seller.restriction', restricted ? 'New orders paused' : 'New orders resumed',
    restricted ? `New orders are paused: ${reason}. Existing orders are not affected. You can pay the due commission or appeal from Seller Center.`
               : 'Your store can receive new orders again.');
}

/**
 * Commission limit, in both directions: a shop whose cash-order commission is overdue or above its limit takes no NEW orders until it
 * is paid; as soon as it is paid the pause ends by itself. A pause set by staff is never lifted here, and a lift by staff counts for a week.
 */
export async function applyCommissionLimit(db: Db, sellerId: string): Promise<'paused' | 'resumed' | null> {
  const [s] = await db`SELECT status, is_platform_owned, new_orders_restricted, restriction_auto FROM sellers WHERE id = ${sellerId}`;
  if (!s || s.is_platform_owned || s.status !== 'approved') return null;
  const st = await commissionStatus(db, sellerId);
  const over = st.overdue || st.overLimit;
  if (over && !s.new_orders_restricted) {
    const [lifted] = await db`SELECT 1 FROM audit_logs WHERE action = 'seller.lift_restriction' AND entity_id::text = ${sellerId} AND actor_id IS NOT NULL
                               AND created_at > now() - interval '7 days' LIMIT 1`;
    if (lifted) return null;
    await setSellerRestriction(db, null, sellerId, true, `Commission of Rs. ${st.outstanding / 100} is ${st.overLimit ? 'above your limit' : 'overdue'}`, true);
    return 'paused';
  }
  if (!over && s.new_orders_restricted && s.restriction_auto) {
    await setSellerRestriction(db, null, sellerId, false, 'Commission paid');
    return 'resumed';
  }
  return null;
}

export async function submitCommissionPayment(db: Db, actor: Principal, sellerId: string, p: { amount: number; method: string; reference?: string; receiptKey?: string }) {
  if (!p.receiptKey && await flagEnabled(db, 'commission_receipt_required')) fail('validation_failed', 'Raseed ki tasveer lagana zaroori hai');
  if (p.reference?.trim() && p.method !== 'cash' && await flagEnabled(db, 'payment_ref_check') && (await db`SELECT 1 FROM commission_payments
      WHERE seller_id = ${sellerId} AND status <> 'rejected' AND upper(regexp_replace(reference, '[^A-Za-z0-9]', '', 'g')) = upper(regexp_replace(${p.reference}, '[^A-Za-z0-9]', '', 'g'))`).length)
    fail('conflict', 'Yeh transaction number aap pehle bhej chuke hain');
  const [row] = await db`INSERT INTO commission_payments (seller_id, amount, method, reference, receipt_key)
    VALUES (${sellerId}, ${p.amount}, ${p.method}, ${p.reference ?? null}, ${p.receiptKey ?? null}) RETURNING id`;
  await notifyStaff(db, 'alert_money', 'finance.view', 'Commission ki raqam', `Ek dukaan ne Rs. ${(p.amount / 100).toLocaleString('en')} bhejne ka bataya hai. Check karein.`, '/admin/finance');
  await audit(db, actor, 'commission_payment.submit', 'commission_payment', row.id as string, { sellerId, after: p });
  return row.id as string;
}

export async function verifyCommissionPayment(db: Db, actor: Principal, paymentId: string, accept: boolean, note?: string) {
  const [p] = await db`SELECT * FROM commission_payments WHERE id = ${paymentId} FOR UPDATE`;
  if (!p) fail('not_found', 'Payment not found');
  if (p.status !== 'submitted') fail('conflict', 'This payment was already reviewed');
  let txn: string | null = null;
  if (accept) {
    txn = await post(db, [{ account: acct.cash, debit: Number(p.amount) }, { account: acct.sellerCommissionReceivable(p.seller_id as string), credit: Number(p.amount) }],
      { kind: 'commission_payment', refType: 'commission_payment', refId: paymentId, createdBy: actor.userId, authorizedBy: actor.userId, idempotencyKey: `commpay:${paymentId}` });
  }
  await db`UPDATE commission_payments SET status = ${accept ? 'verified' : 'rejected'}, verified_by = ${actor.userId}, verified_at = now(),
           ledger_txn_id = ${txn}, note = ${note ?? null} WHERE id = ${paymentId}`;
  if (accept) await applyCommissionLimit(db, p.seller_id as string);
  await audit(db, actor, accept ? 'commission_payment.verify' : 'commission_payment.reject', 'commission_payment', paymentId, { sellerId: p.seller_id as string });
  return { status: accept ? 'verified' : 'rejected', ledgerTxnId: txn };
}

/** Settlement: net what Zahi owes the seller against commission the seller owes, then pay out the rest. */
export async function createSettlement(db: Db, actor: Principal | null, sellerId: string, frequency: 'daily' | 'weekly' | 'manual' = 'manual') {
  const b = await sellerBalances(db, sellerId);
  const net = Math.max(0, Math.min(b.payable, b.commissionReceivable));
  const [open] = await db`SELECT 1 FROM settlements WHERE seller_id = ${sellerId} AND status IN ('draft','approved') LIMIT 1`;
  if (open) fail('conflict', 'This shop already has a settlement waiting to be paid');
  // a very small payout waits for the next settlement (Settings Center: financial.payout_min_amount)
  const min = Number(await getSetting(db, 'financial.payout_min_amount', {}, 0));
  const due = Math.max(0, b.payable - net);
  const payout = due < min ? 0 : due;
  if (net === 0 && payout === 0) fail('validation_failed', due > 0 ? `Rs. ${due / 100} is below the minimum payout of Rs. ${min / 100}` : 'There is nothing to settle for this shop');
  const [s] = await db`INSERT INTO settlements (seller_id, frequency, payable_before, receivable_before, netted_amount, payout_amount, created_by, period_end)
    VALUES (${sellerId}, ${frequency}, ${b.payable}, ${b.commissionReceivable}, ${net}, ${payout}, ${actor?.userId ?? null}, now()) RETURNING id`;
  await audit(db, actor, 'settlement.create', 'settlement', s.id as string, { sellerId, after: { net, payout } });
  return { id: s.id as string, netted: net, payout, ...b };
}

export async function paySettlement(db: Db, actor: Principal, settlementId: string, reference: string) {
  const [s] = await db`SELECT * FROM settlements WHERE id = ${settlementId} FOR UPDATE`;
  if (!s) fail('not_found', 'Settlement not found');
  if (!['draft', 'approved'].includes(s.status as string)) fail('conflict', 'Settlement already processed');
  if (s.created_by === actor.userId && await flagEnabled(db, 'second_approval')) fail('forbidden', 'A different authorized person must pay out a settlement (maker-checker)');
  const sellerId = s.seller_id as string;
  // re-check live balances so a stale settlement can never over-pay
  const b = await sellerBalances(db, sellerId);
  const net = Math.min(Number(s.netted_amount), b.payable, b.commissionReceivable);
  const payout = Math.min(Number(s.payout_amount), Math.max(0, b.payable - net));
  const ids: string[] = [];
  const t1 = await post(db, [{ account: acct.sellerPayable(sellerId), debit: net }, { account: acct.sellerCommissionReceivable(sellerId), credit: net }],
    { kind: 'settlement_netting', refType: 'settlement', refId: settlementId, createdBy: actor.userId, authorizedBy: actor.userId, idempotencyKey: `settle:${settlementId}:net` });
  if (t1) ids.push(t1);
  const t2 = await post(db, [{ account: acct.sellerPayable(sellerId), debit: payout }, { account: acct.cash, credit: payout }],
    { kind: 'settlement_payout', refType: 'settlement', refId: settlementId, createdBy: actor.userId, authorizedBy: actor.userId, idempotencyKey: `settle:${settlementId}:pay` });
  if (t2) ids.push(t2);
  await db`UPDATE settlements SET status = 'paid', paid_at = now(), approved_by = ${actor.userId}, payout_reference = ${reference},
           netted_amount = ${net}, payout_amount = ${payout}, ledger_txn_ids = ${ids}::uuid[] WHERE id = ${settlementId}`;
  const [own] = await db`SELECT owner_user_id FROM sellers WHERE id = ${sellerId}`;
  await notify(db, own.owner_user_id as string, 'settlement.paid', 'Settlement paid', `Rs. ${payout / 100} paid. Reference ${reference}`, { settlementId });
  await audit(db, actor, 'settlement.pay', 'settlement', settlementId, { sellerId, after: { net, payout, reference } });
  return { netted: net, payout, ledgerTxnIds: ids };
}

export async function riderCashHandover(db: Db, actor: Principal, riderId: string, amount: number) {
  const held = await balance(db, acct.riderCash(riderId));
  if (amount <= 0 || amount > held) fail('validation_failed', `Rider holds Rs. ${held / 100}`);
  const [h] = await db`INSERT INTO rider_cash_handovers (rider_id, amount, received_by) VALUES (${riderId}, ${amount}, ${actor.userId}) RETURNING id`;
  const txn = await post(db, [{ account: acct.cash, debit: amount }, { account: acct.riderCash(riderId), credit: amount }],
    { kind: 'rider_handover', refType: 'rider_cash_handover', refId: h.id as string, createdBy: actor.userId, idempotencyKey: `handover:${h.id}` });
  await db`UPDATE rider_cash_handovers SET ledger_txn_id = ${txn} WHERE id = ${h.id as string}`;
  return { id: h.id as string, remaining: held - amount };
}

/** Courier remits COD for delivered shipments. Any difference is left visible as receivable for reconciliation. */
export async function courierRemittance(db: Db, actor: Principal, providerId: string, amount: number, reference: string) {
  const txn = await post(db, [{ account: acct.cash, debit: amount }, { account: acct.courierCod(providerId), credit: amount }],
    { kind: 'courier_remittance', refType: 'courier_provider', refId: providerId, memo: reference, createdBy: actor.userId, idempotencyKey: `remit:${providerId}:${reference}` });
  return { ledgerTxnId: txn, stillReceivable: await balance(db, acct.courierCod(providerId)) };
}

// ---------------------------------------------------------------- maker-checker adjustments
export async function requestAdjustment(db: Db, actor: Principal, a: { account: string; counter: string; amount: number; direction: 'debit' | 'credit'; reason: string }) {
  if (!a.reason || a.reason.length < 5) fail('validation_failed', 'A clear reason is required');
  const [r] = await db`INSERT INTO financial_adjustments (account_code, counter_account_code, amount, direction, reason, requested_by)
    VALUES (${a.account}, ${a.counter}, ${a.amount}, ${a.direction}, ${a.reason}, ${actor.userId}) RETURNING id`;
  await audit(db, actor, 'finance.adjustment.request', 'financial_adjustment', r.id as string, { after: a });
  return r.id as string;
}
export async function approveAdjustment(db: Db, actor: Principal, id: string, approve: boolean) {
  const [a] = await db`SELECT * FROM financial_adjustments WHERE id = ${id} FOR UPDATE`;
  if (!a) fail('not_found', 'Adjustment not found');
  if (a.status !== 'requested') fail('conflict', 'Already reviewed');
  if (a.requested_by === actor.userId && await flagEnabled(db, 'second_approval')) fail('forbidden', 'You cannot approve your own adjustment');
  let txn: string | null = null;
  if (approve) {
    const amt = Number(a.amount);
    const legs = a.direction === 'debit'
      ? [{ account: a.account_code as string, debit: amt }, { account: a.counter_account_code as string, credit: amt }]
      : [{ account: a.account_code as string, credit: amt }, { account: a.counter_account_code as string, debit: amt }];
    txn = await post(db, legs, { kind: 'adjustment', refType: 'financial_adjustment', refId: id, memo: a.reason as string,
      createdBy: a.requested_by as string, authorizedBy: actor.userId, idempotencyKey: `adj:${id}` });
  }
  await db`UPDATE financial_adjustments SET status = ${approve ? 'approved' : 'rejected'}, approved_by = ${actor.userId}, ledger_txn_id = ${txn} WHERE id = ${id}`;
  await audit(db, actor, approve ? 'finance.adjustment.approve' : 'finance.adjustment.reject', 'financial_adjustment', id, {});
  return { ledgerTxnId: txn };
}
export { reverse };

// ---------------------------------------------------------------- returns & refunds
export async function requestReturn(db: Db, actor: Principal, soId: string, r: { reason: string; details?: string; items: { orderItemId: string; qty: number }[]; imageKeys?: string[]; resolution?: 'refund' | 'replacement' }) {
  const [so] = await db`SELECT so.*, o.customer_id FROM seller_orders so JOIN orders o ON o.id = so.order_id WHERE so.id = ${soId} FOR UPDATE OF so`;
  if (!so || so.customer_id !== actor.userId) fail('not_found', 'Order not found');
  await requireFlag(db, 'returns');
  if (!['delivered', 'completed'].includes(so.status as string)) fail('invalid_transition', 'Returns can be requested after delivery');
  for (const it of r.items) {
    const [oi] = await db`SELECT oi.qty, oi.returned_qty, oi.cancelled_qty, p.returnable, c.returns_allowed, c.return_window_days
                            FROM order_items oi JOIN products p ON p.id = oi.product_id JOIN categories c ON c.id = p.category_id
                           WHERE oi.id = ${it.orderItemId} AND oi.seller_order_id = ${soId}`;
    if (!oi) fail('validation_failed', 'Item is not part of this order');
    if (!oi.returnable || !oi.returns_allowed) fail('validation_failed', 'This item cannot be returned under the return policy (restricted-return category)');
    const [d] = await db`SELECT delivered_at FROM shipments WHERE seller_order_id = ${soId} AND delivered_at IS NOT NULL LIMIT 1`;
    if (d && Date.now() - new Date(d.delivered_at as string).getTime() > (oi.return_window_days as number) * 86400_000)
      fail('validation_failed', 'The return window for this item has ended');
    if (it.qty < 1 || it.qty > (oi.qty as number) - (oi.returned_qty as number) - (oi.cancelled_qty as number)) fail('validation_failed', 'Invalid return quantity');
  }
  const [ret] = await db`INSERT INTO return_requests (seller_order_id, customer_id, reason, details, image_keys, resolution)
    VALUES (${soId}, ${actor.userId}, ${r.reason}, ${r.details ?? null}, ${r.imageKeys ?? []}::text[], ${r.resolution ?? 'refund'}) RETURNING id`;
  for (const it of r.items) await db`INSERT INTO return_items (return_id, order_item_id, qty) VALUES (${ret.id as string}, ${it.orderItemId}, ${it.qty})`;
  await db`UPDATE seller_orders SET status = 'return_requested', status_changed_at = now() WHERE id = ${soId}`;
  await addEvent(db, so.order_id as string, soId, so.status as string, 'return_requested', 'return_requested', actor, r.reason);
  await notifyStaff(db, 'alert_returns', 'support.handle', 'Wapsi ki darkhwast', `${so.sub_number}: ${r.reason}`, '/admin/returns');
  return ret.id as string;
}

/** Seller/support decision on a return. On approval with goods received, items restock and a refund is created. */
export async function resolveReturn(db: Db, actor: Principal, returnId: string, d: { approve: boolean; note?: string; restock?: boolean; refundMethod?: string; fundedBy?: 'seller' | 'platform' }) {
  const [ret] = await db`SELECT rr.*, so.order_id, so.seller_id, so.origin_city_id, so.cod_collector, so.status AS so_status
                           FROM return_requests rr JOIN seller_orders so ON so.id = rr.seller_order_id WHERE rr.id = ${returnId} FOR UPDATE OF rr`;
  if (!ret) fail('not_found', 'Return not found');
  if (!['requested', 'seller_accepted', 'support_review'].includes(ret.status as string)) fail('conflict', 'This return was already resolved');
  const soId = ret.seller_order_id as string;
  if (!d.approve) {
    await db`UPDATE return_requests SET status = 'rejected', support_note = ${d.note ?? null}, updated_at = now() WHERE id = ${returnId}`;
    await db`UPDATE seller_orders SET status = 'delivered', status_changed_at = now() WHERE id = ${soId} AND status = 'return_requested'`;
    await addEvent(db, ret.order_id as string, soId, 'return_requested', 'delivered', 'return_rejected', actor, d.note);
    return { status: 'rejected' };
  }
  const items = await db`SELECT ri.*, oi.unit_price, oi.qty AS item_qty, oi.discount_amount, oi.commission_amount, oi.variant_id
                           FROM return_items ri JOIN order_items oi ON oi.id = ri.order_item_id WHERE ri.return_id = ${returnId}`;
  let refundAmount = 0, commissionReversed = 0;
  const official = await isOfficialSeller(db, ret.seller_id as string);
  for (const it of items) {
    const q = it.qty as number, iq = it.item_qty as number;
    const unitNet = Math.floor(((it.unit_price as number) * iq - Number(it.discount_amount)) / iq);
    refundAmount += unitNet * q;
    commissionReversed += Math.floor(Number(it.commission_amount) * q / iq);
    await db`UPDATE order_items SET returned_qty = returned_qty + ${q} WHERE id = ${it.order_item_id as string}`;
    if (official) await returnedToStock(db, it.order_item_id as string, q, d.restock !== false, returnId, actor.userId);
    if (d.restock !== false) {
      await db`UPDATE inventory SET on_hand = on_hand + ${q}, returned = returned + ${q}, sold = GREATEST(0, sold - ${q}) WHERE variant_id = ${it.variant_id as string}`;
      await db`INSERT INTO inventory_movements (variant_id, kind, qty_delta, reason, ref_type, ref_id, actor_id)
               VALUES (${it.variant_id as string}, 'return', ${q}, 'customer return', 'return_request', ${returnId}, ${actor.userId})`;
    } else {
      await db`UPDATE inventory SET damaged = damaged + ${q}, sold = GREATEST(0, sold - ${q}) WHERE variant_id = ${it.variant_id as string}`;
      await db`INSERT INTO inventory_movements (variant_id, kind, qty_delta, reason, ref_type, ref_id, actor_id)
               VALUES (${it.variant_id as string}, 'damage', 0, 'returned damaged', 'return_request', ${returnId}, ${actor.userId})`;
    }
  }
  await db`UPDATE return_requests SET status = 'received', support_note = ${d.note ?? null}, updated_at = now() WHERE id = ${returnId}`;
  await db`UPDATE seller_orders SET status = 'refund_pending', status_changed_at = now() WHERE id = ${soId}`;
  await addEvent(db, ret.order_id as string, soId, 'return_requested', 'refund_pending', 'return_approved', actor, d.note);
  const [refund] = await db`INSERT INTO refunds (seller_order_id, return_id, amount, commission_reversed, method, funded_by, status, idempotency_key)
    VALUES (${soId}, ${returnId}, ${refundAmount}, ${commissionReversed}, ${d.refundMethod ?? 'manual'}, ${d.fundedBy ?? 'seller'}, 'approved', ${`return:${returnId}`})
    RETURNING id`;
  return { status: 'refund_pending', refundId: refund.id as string, refundAmount, commissionReversed };
}

/** Pay an approved refund: financial reversal (refund liability + commission reversal). */
export async function payRefund(db: Db, actor: Principal, refundId: string) {
  const [r] = await db`SELECT rf.*, so.seller_id, so.order_id, so.cod_collector, so.origin_city_id FROM refunds rf
                         JOIN seller_orders so ON so.id = rf.seller_order_id WHERE rf.id = ${refundId} FOR UPDATE OF rf`;
  if (!r) fail('not_found', 'Refund not found');
  if (r.status !== 'approved') fail('conflict', 'Refund is not awaiting payment');
  const sellerId = r.seller_id as string, R = Number(r.amount), CR = Number(r.commission_reversed);
  const base = { refType: 'refund', refId: refundId, cityId: r.origin_city_id as string, createdBy: actor.userId, authorizedBy: actor.userId };
  const official = await isOfficialSeller(db, sellerId);
  if (official) await payOfficialRefund(db, { id: refundId, amount: R, commission: CR, cash: r.method === 'cash' }, base);
  else {
  // 1. commission reversal: the seller no longer owes / is no longer charged commission on returned value
  const commissionSide = r.cod_collector === 'seller' ? acct.sellerCommissionReceivable(sellerId) : acct.sellerPayable(sellerId);
  await post(db, [{ account: acct.commissionRevenue, debit: CR }, { account: commissionSide, credit: CR }],
    { ...base, kind: 'commission_reversal', idempotencyKey: `refund:${refundId}:commission` });
  // 2. refund money. If the seller refunded cash directly to the customer, nothing passes through Zahi.
  if (r.method !== 'cash') {
    const bearer = r.funded_by === 'platform' ? acct.refundExpense : commissionSide;   // the shop holds the cash of its own deliveries: it owes the refund like its commission
    await post(db, [{ account: bearer, debit: R }, { account: acct.customerRefundsPayable, credit: R }],
      { ...base, kind: 'refund_liability', idempotencyKey: `refund:${refundId}:liability` });
    await post(db, [{ account: acct.customerRefundsPayable, debit: R }, { account: acct.cash, credit: R }],
      { ...base, kind: 'refund_paid', idempotencyKey: `refund:${refundId}:paid` });
  }
  }
  await db`UPDATE refunds SET status = 'paid', approved_by = ${actor.userId} WHERE id = ${refundId}`;
  await db`UPDATE return_requests SET status = 'refunded', updated_at = now() WHERE id = ${r.return_id as string}`;
  await db`UPDATE seller_orders SET status = 'refunded', status_changed_at = now() WHERE id = ${r.seller_order_id as string} AND status = 'refund_pending'`;
  await afterRefund(db, r.seller_order_id as string, refundId, R);
  await addEvent(db, r.order_id as string, r.seller_order_id as string, 'refund_pending', 'refunded', 'refund_paid', actor, `Rs. ${R / 100}`);
  await refreshParentStatus(db, r.order_id as string);
  return { refunded: R, commissionReversed: CR };
}

export const _test = { percentOf };
