// The Official Store as a business: goods bought from suppliers, kept in warehouses, sold, returned or lost, always at their cost.
// Rules kept by every function here (inside the caller's transaction):
//   sum(warehouse_stock.qty) = variant_costs.qty = inventory.on_hand   and   sum(variant_costs.total_value) = balance of official:inventory
// Cost is a moving average. Marketplace sellers never come through this file.
import type { Db } from '../env';
import { fail } from '../lib/errors';
import { acct, balance, post, type PostOpts } from './ledger';

const A = acct.official;

export async function isOfficialSeller(db: Db, sellerId: string): Promise<boolean> {
  const [s] = await db`SELECT is_platform_owned FROM sellers WHERE id = ${sellerId}`;
  return !!s?.is_platform_owned;
}
export async function isOfficialVariant(db: Db, variantId: string): Promise<boolean> {
  const [s] = await db`SELECT s.is_platform_owned FROM product_variants v JOIN products p ON p.id = v.product_id JOIN sellers s ON s.id = p.seller_id WHERE v.id = ${variantId}`;
  return !!s?.is_platform_owned;
}

export async function defaultWarehouse(db: Db): Promise<string> {
  const [w] = await db`SELECT id FROM warehouses WHERE is_default AND is_active`;
  if (!w) fail('conflict', 'Choose a main warehouse for the Official Store first');
  return w.id as string;
}

async function lockCost(db: Db, variantId: string) {
  await db`INSERT INTO variant_costs (variant_id) VALUES (${variantId}) ON CONFLICT DO NOTHING`;
  const [c] = await db`SELECT qty, total_value, last_unit_cost FROM variant_costs WHERE variant_id = ${variantId} FOR UPDATE`;
  return { qty: Number(c.qty), value: Number(c.total_value), last: c.last_unit_cost === null ? null : Number(c.last_unit_cost) };
}
async function costIn(db: Db, variantId: string, qty: number, value: number, unit?: number) {
  await lockCost(db, variantId);
  await db`UPDATE variant_costs SET qty = qty + ${qty}, total_value = total_value + ${value}, last_unit_cost = coalesce(${unit ?? null}, last_unit_cost), updated_at = now() WHERE variant_id = ${variantId}`;
}
/** Takes units out at average cost; the last unit takes whatever value is left, so nothing is lost to rounding. */
async function costOut(db: Db, variantId: string, qty: number): Promise<number> {
  const c = await lockCost(db, variantId);
  if (qty > c.qty) fail('conflict', 'The cost records do not match the stock of this product. Please count the stock again.');
  const value = qty === c.qty ? c.value : Math.round((c.value * qty) / c.qty);
  await db`UPDATE variant_costs SET qty = qty - ${qty}, total_value = total_value - ${value}, updated_at = now() WHERE variant_id = ${variantId}`;
  return value;
}
async function shelfIn(db: Db, warehouseId: string, variantId: string, qty: number) {
  await db`INSERT INTO warehouse_stock (warehouse_id, variant_id, qty) VALUES (${warehouseId}, ${variantId}, ${qty})
           ON CONFLICT (warehouse_id, variant_id) DO UPDATE SET qty = warehouse_stock.qty + EXCLUDED.qty`;
}
/** Takes units from one warehouse, or (without one) from the main warehouse first and then the fullest others. */
async function shelfOut(db: Db, variantId: string, qty: number, warehouseId?: string) {
  const rows = await db`SELECT ws.warehouse_id, ws.qty FROM warehouse_stock ws JOIN warehouses w ON w.id = ws.warehouse_id
     WHERE ws.variant_id = ${variantId} AND ws.qty > 0 AND (${warehouseId ?? null}::uuid IS NULL OR ws.warehouse_id = ${warehouseId ?? null}::uuid)
     ORDER BY w.is_default DESC, ws.qty DESC FOR UPDATE OF ws`;
  let left = qty;
  for (const r of rows) {
    if (left <= 0) break;
    const take = Math.min(left, r.qty as number);
    await db`UPDATE warehouse_stock SET qty = qty - ${take} WHERE warehouse_id = ${r.warehouse_id as string} AND variant_id = ${variantId}`;
    left -= take;
  }
  if (left > 0) fail('validation_failed', warehouseId ? 'This warehouse does not have that many' : 'The warehouses do not have that many');
}

/** Stock that came in by another road (demo data, a restored backup from before warehouses) is put in the main warehouse at zero cost,
 *  so a delivery can never get stuck on it. `expected` = units on hand before the change that is about to be made. */
async function align(db: Db, variantId: string, expected: number) {
  const c = await lockCost(db, variantId);
  const [w] = await db`SELECT coalesce(sum(qty), 0)::int AS n FROM warehouse_stock WHERE variant_id = ${variantId}`;
  if (w.n < expected) await shelfIn(db, await defaultWarehouse(db), variantId, expected - (w.n as number));
  if (c.qty < expected) await db`UPDATE variant_costs SET qty = ${expected}, updated_at = now() WHERE variant_id = ${variantId}`;
}
async function onHand(db: Db, variantId: string): Promise<number> {
  const [i] = await db`SELECT on_hand FROM inventory WHERE variant_id = ${variantId} FOR UPDATE`;
  return (i?.on_hand as number) ?? 0;
}

// ---------------------------------------------------------------- hooks called by orders, returns and stock changes
/** Delivered units leave the shelves; remembers their cost on the order line. Returns the cost. */
export async function soldFromStock(db: Db, variantId: string, qty: number, orderItemId: string): Promise<number> {
  await align(db, variantId, (await onHand(db, variantId)) + qty);
  await shelfOut(db, variantId, qty);
  const value = await costOut(db, variantId, qty);
  await db`UPDATE order_items SET cost_total = ${value} WHERE id = ${orderItemId}`;
  return value;
}

/** A counted or corrected stock change from the product screens. Found stock enters at the known average cost (or zero until a cost is set). */
export async function countedStock(db: Db, variantId: string, delta: number, actorId: string, why: string, damaged = false) {
  if (delta === 0) return;
  await align(db, variantId, (await onHand(db, variantId)) - delta);
  if (delta > 0) {
    const c = await lockCost(db, variantId);
    const unit = c.qty > 0 ? c.value / c.qty : c.last ?? 0;
    const value = Math.round(unit * delta), wh = await defaultWarehouse(db);
    await shelfIn(db, wh, variantId, delta);
    await costIn(db, variantId, delta, value);
    const [e] = await db`INSERT INTO official_stock_events (kind, variant_id, warehouse_id, qty, value, reason, created_by)
      VALUES ('count_up', ${variantId}, ${wh}, ${delta}, ${value}, ${why}, ${actorId}) RETURNING id`;
    await post(db, [{ account: A.inventory, debit: value }, { account: A.opening, credit: value }],
      { kind: 'official_stock_found', refType: 'official_stock_event', refId: e.id as string, memo: why, createdBy: actorId, idempotencyKey: `ostk:${e.id}` });
  } else {
    await shelfOut(db, variantId, -delta);
    await stockLost(db, variantId, await defaultWarehouse(db), -delta, damaged ? 'damage' : 'count_down', why, actorId);
  }
}
async function stockLost(db: Db, variantId: string, warehouseId: string, qty: number, kind: 'damage' | 'count_down', why: string, actorId: string, key?: string) {
  const value = await costOut(db, variantId, qty);
  const [e] = await db`INSERT INTO official_stock_events (kind, variant_id, warehouse_id, qty, value, reason, request_key, created_by)
    VALUES (${kind}, ${variantId}, ${warehouseId}, ${qty}, ${value}, ${why}, ${key ?? null}, ${actorId}) RETURNING id`;
  await post(db, [{ account: A.stockLoss, debit: value }, { account: A.inventory, credit: value }],
    { kind: 'official_stock_loss', refType: 'official_stock_event', refId: e.id as string, memo: why, createdBy: actorId, idempotencyKey: `ostk:${e.id}` });
}

/** Units a customer gave back: good ones return to the main warehouse at the cost they left with; damaged ones become a stock loss. */
export async function returnedToStock(db: Db, orderItemId: string, qty: number, good: boolean, returnId: string, actorId: string) {
  const [it] = await db`SELECT variant_id, qty - cancelled_qty AS sold, coalesce(cost_total, 0) AS cost_total FROM order_items WHERE id = ${orderItemId}`;
  const value = Math.round((Number(it.cost_total) * qty) / Math.max(1, Number(it.sold)));
  const o: PostOpts = { kind: 'official_return', refType: 'return_request', refId: returnId, createdBy: actorId, idempotencyKey: `oret:${returnId}:${orderItemId}` };
  if (good) {
    await shelfIn(db, await defaultWarehouse(db), it.variant_id as string, qty);
    await costIn(db, it.variant_id as string, qty, value);
    await post(db, [{ account: A.inventory, debit: value }, { account: A.cogs, credit: value }], o);
  } else await post(db, [{ account: A.stockLoss, debit: value }, { account: A.cogs, credit: value }], o);
}

/** Sale of the platform's own goods: the whole selling price is income and the cost of the goods is an expense (no seller payable). */
export async function postOfficialSale(db: Db, so: Record<string, unknown>, shipment: Record<string, unknown> | null, actorId: string | null, riderId: string | null, cost: number) {
  const soId = so.id as string, n = (k: string) => Number(so[k] ?? 0);
  const G = n('items_total'), S = n('shipping_charge'), T = n('tax_amount'), SD = n('seller_discount'), PD = n('platform_discount'), C = n('commission_total');
  const collector = so.cod_collector as string;
  if (collector === 'rider' && !riderId) fail('bad_request', 'rider is required for rider-collected orders');
  const where = collector === 'seller' ? A.cash : collector === 'rider' ? acct.riderCash(riderId!)
    : collector === 'courier' ? acct.courierCod(shipment?.courier_provider_id as string) : acct.cash;
  const base = { refType: 'seller_order', refId: soId, cityId: so.origin_city_id as string, createdBy: actorId };
  await post(db, [{ account: where, debit: G + S + T - SD - PD }, { account: A.discounts, debit: SD }, { account: acct.discountExpense, debit: PD },
    { account: A.sales, credit: G }, { account: so.delivery_method === 'seller_delivery' ? A.delivery : acct.deliveryRevenue, credit: S }, { account: A.tax, credit: T }],
    { ...base, kind: 'official_sale', memo: 'Official Store sale', idempotencyKey: `deliv:${soId}:sale` });
  await post(db, [{ account: A.cogs, debit: cost }, { account: A.inventory, credit: cost }], { ...base, kind: 'official_cogs', idempotencyKey: `deliv:${soId}:cogs` });
  // only when the owner has set a commission for the Official Store on purpose (the default rule is 0%)
  await post(db, [{ account: A.commission, debit: C }, { account: acct.commissionRevenue, credit: C }], { ...base, kind: 'official_commission', idempotencyKey: `deliv:${soId}:commission` });
  const cc = Number(shipment?.courier_cost ?? 0);
  if (collector === 'courier' && cc > 0) await post(db, [{ account: acct.deliveryExpense, debit: cc }, { account: where, credit: cc }], { ...base, kind: 'courier_cost', idempotencyKey: `deliv:${soId}:courier_cost` });
}

export async function payOfficialRefund(db: Db, r: { id: string; amount: number; commission: number; cash: boolean }, base: Omit<PostOpts, 'kind'>) {
  await post(db, [{ account: A.refunds, debit: r.amount }, { account: r.cash ? A.cash : acct.cash, credit: r.amount }], { ...base, kind: 'official_refund', idempotencyKey: `refund:${r.id}:paid` });
  await post(db, [{ account: acct.commissionRevenue, debit: r.commission }, { account: A.commission, credit: r.commission }], { ...base, kind: 'commission_reversal', idempotencyKey: `refund:${r.id}:commission` });
}

// ---------------------------------------------------------------- buying
async function addOnHand(db: Db, variantId: string, qty: number, kind: 'stock_in' | 'adjustment' | 'damage', why: string, refId: string, actorId: string) {
  const [inv] = await db`SELECT on_hand, reserved FROM inventory WHERE variant_id = ${variantId} FOR UPDATE`;
  if (!inv) fail('not_found', 'Product not found');
  await align(db, variantId, inv.on_hand as number);
  if (qty < 0 && (inv.on_hand as number) + qty < (inv.reserved as number)) fail('validation_failed', `${inv.reserved} units are promised to open orders and cannot be taken away`);
  await db`UPDATE inventory SET on_hand = on_hand + ${qty}, damaged = damaged + ${kind === 'damage' ? -qty : 0}, updated_at = now() WHERE variant_id = ${variantId}`;
  await db`INSERT INTO inventory_movements (variant_id, kind, qty_delta, reason, ref_type, ref_id, actor_id)
           VALUES (${variantId}, ${kind}, ${qty}, ${why}, 'official_store', ${refId}, ${actorId})`;
}
/** The same button press twice does nothing the second time. */
async function alreadyDone(db: Db, key: string): Promise<boolean> {
  const [x] = await db`SELECT 1 FROM official_stock_events WHERE request_key = ${key} LIMIT 1`;
  return !!x;
}

export async function receivePurchase(db: Db, poId: string, lines: { itemId: string; qty: number }[], actorId: string, key: string) {
  const [po] = await db`SELECT * FROM purchase_orders WHERE id = ${poId} FOR UPDATE`;
  if (!po) fail('not_found', 'Purchase order not found');
  if (await alreadyDone(db, key)) return { status: po.status as string, repeated: true };
  if (!['ordered', 'partially_received'].includes(po.status as string)) fail('conflict', 'This purchase order is already closed');
  if (new Set(lines.map((l) => l.itemId)).size !== lines.length) fail('validation_failed', 'The same item is written twice');
  let value = 0;
  for (const l of [...lines].sort((a, b) => a.itemId.localeCompare(b.itemId))) {
    const [it] = await db`SELECT * FROM purchase_order_items WHERE id = ${l.itemId} AND po_id = ${poId} FOR UPDATE`;
    if (!it) fail('not_found', 'Item is not on this purchase order');
    const open = (it.qty as number) - (it.received_qty as number);
    if (l.qty > open) fail('validation_failed', `Only ${open} more units of an item are expected on this purchase order`);
    const v = l.qty * Number(it.unit_cost), variant = it.variant_id as string;
    await addOnHand(db, variant, l.qty, 'stock_in', `Purchase ${po.po_number}`, poId, actorId);
    await shelfIn(db, po.warehouse_id as string, variant, l.qty);
    await costIn(db, variant, l.qty, v, Number(it.unit_cost));
    await db`UPDATE purchase_order_items SET received_qty = received_qty + ${l.qty} WHERE id = ${l.itemId}`;
    await db`INSERT INTO official_stock_events (kind, po_id, variant_id, warehouse_id, qty, value, request_key, created_by)
             VALUES ('receipt', ${poId}, ${variant}, ${po.warehouse_id as string}, ${l.qty}, ${v}, ${key}, ${actorId})`;
    value += v;
  }
  await post(db, [{ account: A.inventory, debit: value }, { account: acct.supplierPayable(po.supplier_id as string), credit: value }],
    { kind: 'purchase_receipt', refType: 'purchase_order', refId: poId, memo: po.po_number as string, createdBy: actorId, idempotencyKey: `po:${poId}:receipt:${key}` });
  const [left] = await db`SELECT sum(qty - received_qty)::int AS n FROM purchase_order_items WHERE po_id = ${poId}`;
  const status = (left.n as number) === 0 ? 'received' : 'partially_received';
  await db`UPDATE purchase_orders SET status = ${status}, updated_at = now() WHERE id = ${poId}`;
  return { status, value };
}

/** Goods sent back to the supplier: we owe him less. The bill goes down by the price paid; any difference to the average cost is a small loss or gain. */
export async function returnPurchase(db: Db, poId: string, lines: { itemId: string; qty: number }[], why: string, actorId: string, key: string) {
  const [po] = await db`SELECT * FROM purchase_orders WHERE id = ${poId} FOR UPDATE`;
  if (!po) fail('not_found', 'Purchase order not found');
  if (await alreadyDone(db, key)) return { repeated: true };
  if (new Set(lines.map((l) => l.itemId)).size !== lines.length) fail('validation_failed', 'The same item is written twice');
  let bill = 0, cost = 0;
  for (const l of [...lines].sort((a, b) => a.itemId.localeCompare(b.itemId))) {
    const [it] = await db`SELECT * FROM purchase_order_items WHERE id = ${l.itemId} AND po_id = ${poId} FOR UPDATE`;
    if (!it) fail('not_found', 'Item is not on this purchase order');
    const can = (it.received_qty as number) - (it.returned_qty as number);
    if (l.qty > can) fail('validation_failed', `At most ${can} units of an item can go back`);
    const variant = it.variant_id as string;
    await addOnHand(db, variant, -l.qty, 'adjustment', `Returned to supplier, ${po.po_number}: ${why}`, poId, actorId);
    await shelfOut(db, variant, l.qty, po.warehouse_id as string);
    const c = await costOut(db, variant, l.qty);
    await db`UPDATE purchase_order_items SET returned_qty = returned_qty + ${l.qty} WHERE id = ${l.itemId}`;
    await db`INSERT INTO official_stock_events (kind, po_id, variant_id, warehouse_id, qty, value, reason, request_key, created_by)
             VALUES ('purchase_return', ${poId}, ${variant}, ${po.warehouse_id as string}, ${l.qty}, ${c}, ${why}, ${key}, ${actorId})`;
    bill += l.qty * Number(it.unit_cost); cost += c;
  }
  await post(db, [{ account: acct.supplierPayable(po.supplier_id as string), debit: bill }, { account: A.inventory, credit: cost },
    { account: A.stockLoss, debit: Math.max(0, cost - bill), credit: Math.max(0, bill - cost) }],
    { kind: 'purchase_return', refType: 'purchase_order', refId: poId, memo: why, createdBy: actorId, idempotencyKey: `po:${poId}:return:${key}` });
  return { value: bill };
}

export async function transferStock(db: Db, t: { variantId: string; from: string; to: string; qty: number; why?: string }, actorId: string, key: string) {
  if (await alreadyDone(db, key)) return { repeated: true };
  if (t.from === t.to) fail('validation_failed', 'Choose two different warehouses');
  const [w] = await db`SELECT 1 FROM warehouses WHERE id = ${t.to} AND is_active`;
  if (!w) fail('not_found', 'Warehouse not found');
  await align(db, t.variantId, await onHand(db, t.variantId));
  await shelfOut(db, t.variantId, t.qty, t.from);
  await shelfIn(db, t.to, t.variantId, t.qty);
  await db`INSERT INTO official_stock_events (kind, variant_id, warehouse_id, to_warehouse_id, qty, reason, request_key, created_by)
           VALUES ('transfer', ${t.variantId}, ${t.from}, ${t.to}, ${t.qty}, ${t.why ?? null}, ${key}, ${actorId})`;
  return { ok: true };
}

export async function writeOffStock(db: Db, d: { variantId: string; warehouseId: string; qty: number; why: string }, actorId: string, key: string) {
  if (await alreadyDone(db, key)) return { repeated: true };
  await addOnHand(db, d.variantId, -d.qty, 'damage', d.why, d.variantId, actorId);
  await shelfOut(db, d.variantId, d.qty, d.warehouseId);
  await stockLost(db, d.variantId, d.warehouseId, d.qty, 'damage', d.why, actorId, key);
  return { ok: true };
}

/** Tells the books what the stock on hand really cost (for goods that were there before purchase orders were used). */
export async function setUnitCost(db: Db, variantId: string, unitCost: number, actorId: string) {
  await align(db, variantId, await onHand(db, variantId));
  const c = await lockCost(db, variantId);
  const value = unitCost * c.qty, diff = value - c.value;
  await db`UPDATE variant_costs SET total_value = ${value}, last_unit_cost = ${unitCost}, updated_at = now() WHERE variant_id = ${variantId}`;
  await post(db, diff >= 0 ? [{ account: A.inventory, debit: diff }, { account: A.opening, credit: diff }] : [{ account: A.opening, debit: -diff }, { account: A.inventory, credit: -diff }],
    { kind: 'official_stock_revalued', refType: 'product_variant', refId: variantId, memo: 'Cost of stock on hand set', createdBy: actorId });
  return { before: c.value, after: value };
}

export async function paySupplier(db: Db, supplierId: string, p: { amount: number; method: string; reference?: string }, actorId: string, key: string) {
  const [was] = await db`SELECT id FROM supplier_payments WHERE request_key = ${key}`;
  if (was) return { id: was.id as string, repeated: true };
  const [s] = await db`SELECT id FROM suppliers WHERE id = ${supplierId} FOR UPDATE`;
  if (!s) fail('not_found', 'Supplier not found');
  const owed = await balance(db, acct.supplierPayable(supplierId));
  if (p.amount > owed) fail('validation_failed', `You owe this supplier Rs. ${owed / 100}. A payment cannot be more than that.`);
  const [row] = await db`INSERT INTO supplier_payments (supplier_id, amount, method, reference, request_key, created_by)
    VALUES (${supplierId}, ${p.amount}, ${p.method}, ${p.reference ?? null}, ${key}, ${actorId}) RETURNING id`;
  const txn = await post(db, [{ account: acct.supplierPayable(supplierId), debit: p.amount }, { account: A.cash, credit: p.amount }],
    { kind: 'supplier_payment', refType: 'supplier_payment', refId: row.id as string, memo: p.reference, createdBy: actorId, idempotencyKey: `suppay:${row.id}` });
  await db`UPDATE supplier_payments SET ledger_txn_id = ${txn} WHERE id = ${row.id as string}`;
  return { id: row.id as string, stillOwed: owed - p.amount };
}

/** Profit and loss of the Official Store for a period, straight from its ledger accounts, and what it has and owes today. */
export async function officialProfit(db: Db, from: string, to: string) {
  const rows = await db`SELECT a.code, coalesce(sum(e.credit - e.debit), 0)::bigint AS net FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.txn_id
      JOIN financial_accounts a ON a.id = e.account_id
     WHERE a.code LIKE 'official:%' AND t.posted_at >= ${from}::timestamptz AND t.posted_at < ${to}::timestamptz GROUP BY a.code`;
  const g = (code: string) => Number(rows.find((r) => r.code === code)?.net ?? 0);
  const sales = g(A.sales), delivery = g(A.delivery), discounts = -g(A.discounts), refunds = -g(A.refunds), cogs = -g(A.cogs);
  const stockLoss = -g(A.stockLoss), expenses = -g(A.expenses), commission = -g(A.commission);
  const netSales = sales + delivery - discounts - refunds, gross = netSales - cogs;
  const [owed] = await db`SELECT coalesce(sum(balance), 0)::bigint AS n FROM account_balances WHERE owner_type = 'supplier'`;
  const [unknown] = await db`SELECT count(*)::int AS n FROM variant_costs WHERE qty > 0 AND total_value = 0`;
  return { from, to, sales, delivery, discounts, refunds, netSales, cogs, grossProfit: gross, stockLoss, expenses, commission,
    netProfit: gross - stockLoss - expenses - commission,
    today: { stockValue: await balance(db, A.inventory), cash: await balance(db, A.cash), owedToSuppliers: Number(owed.n) }, itemsWithoutCost: unknown.n as number };
}
