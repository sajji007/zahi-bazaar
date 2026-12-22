// Official Store business screens: suppliers, warehouses, purchase orders, stock at cost, supplier payments, expenses and profit.
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppVars, Db } from '../env';
import { fail } from '../lib/errors';
import { randomDigits } from '../lib/crypto';
import { audit, can, requirePerm, requireReauth } from '../services/core';
import { acct, balance, post, reverse } from '../services/ledger';
import * as off from '../services/official';
import { body, inTx, paisa, param, patchOf, uuid } from './util';

export const officialRoutes = new Hono<{ Variables: AppVars }>();
const STOCK = 'official_store.stock', MONEY = 'official_store.finance';
const key = z.string().min(8).max(100);
const why = z.string().trim().min(3).max(300);
const units = z.number().int().min(1).max(1_000_000);

async function officialVariant(db: Db, id: string) {
  if (!(await off.isOfficialVariant(db, id))) fail('validation_failed', 'This product does not belong to the Official Store');
}

officialRoutes.get('/overview', async (c) => {
  const p = requirePerm(c.get('principal'), STOCK);
  const db = c.get('db');
  const [warehouses, suppliers, orders, stock] = await Promise.all([
    db`SELECT w.*, coalesce((SELECT sum(qty) FROM warehouse_stock ws WHERE ws.warehouse_id = w.id), 0)::int AS units FROM warehouses w ORDER BY w.is_default DESC, w.is_active DESC, w.name`,
    db`SELECT s.*, coalesce(b.balance, 0)::bigint AS owed FROM suppliers s LEFT JOIN account_balances b ON b.code = 'supplier:' || s.id || ':payable' ORDER BY s.is_active DESC, s.name`,
    db`SELECT po.id, po.po_number, po.status, po.expected_on, po.created_at, s.name AS supplier_name, w.name AS warehouse_name,
          (SELECT sum(qty * unit_cost) FROM purchase_order_items i WHERE i.po_id = po.id)::bigint AS total,
          (SELECT sum(qty) FROM purchase_order_items i WHERE i.po_id = po.id)::int AS units, (SELECT sum(received_qty) FROM purchase_order_items i WHERE i.po_id = po.id)::int AS received
        FROM purchase_orders po JOIN suppliers s ON s.id = po.supplier_id JOIN warehouses w ON w.id = po.warehouse_id ORDER BY po.created_at DESC LIMIT 100`,
    db`SELECT v.id AS variant_id, v.sku, v.options, p.id AS product_id, p.title_en, p.status, coalesce(v.sale_price, v.price) AS price, i.on_hand, i.reserved, i.low_stock_threshold,
          coalesce(vc.total_value, 0)::bigint AS value, CASE WHEN vc.qty > 0 THEN round(vc.total_value::numeric / vc.qty)::bigint END AS unit_cost, vc.last_unit_cost,
          (SELECT json_object_agg(ws.warehouse_id, ws.qty) FROM warehouse_stock ws WHERE ws.variant_id = v.id AND ws.qty > 0) AS by_warehouse
        FROM product_variants v JOIN products p ON p.id = v.product_id JOIN sellers s ON s.id = p.seller_id JOIN inventory i ON i.variant_id = v.id
        LEFT JOIN variant_costs vc ON vc.variant_id = v.id WHERE s.is_platform_owned AND p.deleted_at IS NULL ORDER BY p.title_en, v.sku LIMIT 1000`,
  ]);
  return c.json({ warehouses, suppliers, orders, stock, canSeeMoney: can(p, MONEY) });
});

const supplierBody = z.object({ name: z.string().trim().min(2).max(120), phone: z.string().trim().max(20).nullable().optional(), email: z.string().email().nullable().optional(),
  address: z.string().trim().max(300).nullable().optional(), note: z.string().trim().max(500).nullable().optional() });
officialRoutes.post('/suppliers', async (c) => {
  const p = requirePerm(c.get('principal'), STOCK);
  const b = await body(c, supplierBody);
  return c.json(await inTx(c, async (tx) => {
    const [dup] = await tx`SELECT 1 FROM suppliers WHERE lower(name) = lower(${b.name}) AND is_active`;
    if (dup) fail('conflict', 'A supplier with this name already exists');
    const [r] = await tx`INSERT INTO suppliers (name, phone, email, address, note, created_by)
      VALUES (${b.name}, ${b.phone ?? null}, ${b.email ?? null}, ${b.address ?? null}, ${b.note ?? null}, ${p.userId}) RETURNING *`;
    await audit(tx, p, 'supplier.created', 'supplier', r.id as string, { after: { name: b.name } });
    return r;
  }), 201);
});
officialRoutes.patch('/suppliers/:id', async (c) => {
  const p = requirePerm(c.get('principal'), STOCK);
  const id = param(c, 'id'), b = await body(c, patchOf(supplierBody).extend({ isActive: z.boolean().optional() }));
  return c.json(await inTx(c, async (tx) => {
    const [was] = await tx`SELECT * FROM suppliers WHERE id = ${id} FOR UPDATE`;
    if (!was) fail('not_found', 'Supplier not found');
    if (b.isActive === false) {
      if ((await balance(tx, acct.supplierPayable(id))) !== 0) fail('conflict', 'This supplier still has to be paid. Pay the bill first.');
      const [open] = await tx`SELECT 1 FROM purchase_orders WHERE supplier_id = ${id} AND status IN ('ordered','partially_received') LIMIT 1`;
      if (open) fail('conflict', 'This supplier still has an open purchase order');
    }
    const [r] = await tx`UPDATE suppliers SET name = ${b.name ?? (was.name as string)}, phone = ${b.phone === undefined ? (was.phone as string) : b.phone},
        email = ${b.email === undefined ? (was.email as string) : b.email}, address = ${b.address === undefined ? (was.address as string) : b.address},
        note = ${b.note === undefined ? (was.note as string) : b.note}, is_active = ${b.isActive ?? (was.is_active as boolean)} WHERE id = ${id} RETURNING *`;
    await audit(tx, p, 'supplier.updated', 'supplier', id, { before: { name: was.name, isActive: was.is_active }, after: { name: r.name, isActive: r.is_active } });
    return r;
  }));
});
/** One supplier's account: purchases, returns and payments, newest first. */
officialRoutes.get('/suppliers/:id/statement', async (c) => {
  requirePerm(c.get('principal'), MONEY);
  const id = param(c, 'id'), db = c.get('db');
  return c.json({ owed: await balance(db, acct.supplierPayable(id)), entries: await db`SELECT t.kind, t.memo, t.posted_at, e.debit AS paid_or_returned, e.credit AS bought
      FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.txn_id JOIN financial_accounts a ON a.id = e.account_id
     WHERE a.code = ${acct.supplierPayable(id)} ORDER BY t.posted_at DESC LIMIT 200` });
});
officialRoutes.post('/suppliers/:id/payments', async (c) => {
  const p = requirePerm(c.get('principal'), MONEY); requireReauth(p);
  const id = param(c, 'id');
  const b = await body(c, z.object({ amount: paisa.min(1), method: z.enum(['cash', 'bank_transfer', 'jazzcash', 'easypaisa', 'cheque']), reference: z.string().trim().max(100).optional(), key }));
  return c.json(await inTx(c, async (tx) => {
    const r = await off.paySupplier(tx, id, b, p.userId, b.key);
    if (!('repeated' in r)) await audit(tx, p, 'supplier.paid', 'supplier', id, { after: { amount: b.amount, method: b.method, reference: b.reference } });
    return r;
  }), 201);
});

officialRoutes.post('/warehouses', async (c) => {
  const p = requirePerm(c.get('principal'), STOCK);
  const b = await body(c, z.object({ name: z.string().trim().min(2).max(80), address: z.string().trim().max(300).optional() }));
  return c.json(await inTx(c, async (tx) => {
    const [dup] = await tx`SELECT 1 FROM warehouses WHERE lower(name) = lower(${b.name})`;
    if (dup) fail('conflict', 'A warehouse with this name already exists');
    const [r] = await tx`INSERT INTO warehouses (name, address) VALUES (${b.name}, ${b.address ?? null}) RETURNING *`;
    await audit(tx, p, 'warehouse.created', 'warehouse', r.id as string, { after: r });
    return r;
  }), 201);
});
officialRoutes.patch('/warehouses/:id', async (c) => {
  const p = requirePerm(c.get('principal'), STOCK);
  const id = param(c, 'id'), b = await body(c, z.object({ name: z.string().trim().min(2).max(80).optional(), address: z.string().trim().max(300).optional(),
    isDefault: z.literal(true).optional(), isActive: z.boolean().optional() }));
  return c.json(await inTx(c, async (tx) => {
    const [was] = await tx`SELECT * FROM warehouses WHERE id = ${id} FOR UPDATE`;
    if (!was) fail('not_found', 'Warehouse not found');
    if (b.isActive === false) {
      if (was.is_default) fail('conflict', 'Make another warehouse the main one first');
      const [s] = await tx`SELECT 1 FROM warehouse_stock WHERE warehouse_id = ${id} AND qty > 0 LIMIT 1`;
      if (s) fail('conflict', 'There is still stock in this warehouse. Move it to another one first.');
      const [open] = await tx`SELECT 1 FROM purchase_orders WHERE warehouse_id = ${id} AND status IN ('ordered','partially_received') LIMIT 1`;
      if (open) fail('conflict', 'An open purchase order still goes to this warehouse');
    }
    if (b.isDefault) await tx`UPDATE warehouses SET is_default = false WHERE is_default`;
    const [r] = await tx`UPDATE warehouses SET name = coalesce(${b.name ?? null}, name), address = coalesce(${b.address ?? null}, address),
        is_active = ${b.isDefault ? true : b.isActive ?? (was.is_active as boolean)}, is_default = ${b.isDefault ?? (was.is_default as boolean)} WHERE id = ${id} RETURNING *`;
    await audit(tx, p, 'warehouse.updated', 'warehouse', id, { before: was, after: r });
    return r;
  }));
});

officialRoutes.post('/purchase-orders', async (c) => {
  const p = requirePerm(c.get('principal'), STOCK);
  const b = await body(c, z.object({ supplierId: uuid, warehouseId: uuid, expectedOn: z.string().regex(/^\d{4}-\d\d-\d\d$/).optional(), note: z.string().trim().max(500).optional(),
    items: z.array(z.object({ variantId: uuid, qty: units, unitCost: paisa })).min(1).max(200) }));
  if (new Set(b.items.map((i) => i.variantId)).size !== b.items.length) fail('validation_failed', 'The same product is written twice');
  return c.json(await inTx(c, async (tx) => {
    const [s] = await tx`SELECT 1 FROM suppliers WHERE id = ${b.supplierId} AND is_active`, [w] = await tx`SELECT 1 FROM warehouses WHERE id = ${b.warehouseId} AND is_active`;
    if (!s) fail('validation_failed', 'Choose a supplier');
    if (!w) fail('validation_failed', 'Choose a warehouse');
    const num = `PO-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${randomDigits(5)}`;
    const [po] = await tx`INSERT INTO purchase_orders (po_number, supplier_id, warehouse_id, expected_on, note, created_by)
      VALUES (${num}, ${b.supplierId}, ${b.warehouseId}, ${b.expectedOn ?? null}, ${b.note ?? null}, ${p.userId}) RETURNING id, po_number, status`;
    for (const i of b.items) {
      await officialVariant(tx, i.variantId);
      await tx`INSERT INTO purchase_order_items (po_id, variant_id, qty, unit_cost) VALUES (${po.id as string}, ${i.variantId}, ${i.qty}, ${i.unitCost})`;
    }
    await audit(tx, p, 'purchase_order.created', 'purchase_order', po.id as string, { after: { number: num, items: b.items.length } });
    return po;
  }), 201);
});
officialRoutes.get('/purchase-orders/:id', async (c) => {
  requirePerm(c.get('principal'), STOCK);
  const id = param(c, 'id'), db = c.get('db');
  const [po] = await db`SELECT po.*, s.name AS supplier_name, s.phone AS supplier_phone, w.name AS warehouse_name FROM purchase_orders po JOIN suppliers s ON s.id = po.supplier_id
                          JOIN warehouses w ON w.id = po.warehouse_id WHERE po.id = ${id}`;
  if (!po) fail('not_found', 'Purchase order not found');
  return c.json({ order: po, items: await db`SELECT i.*, v.sku, v.options, p.title_en FROM purchase_order_items i JOIN product_variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id
      WHERE i.po_id = ${id} ORDER BY p.title_en, v.sku` });
});
const lines = z.array(z.object({ itemId: uuid, qty: units })).min(1).max(200);
officialRoutes.post('/purchase-orders/:id/receive', async (c) => {
  const p = requirePerm(c.get('principal'), STOCK);
  const id = param(c, 'id'), b = await body(c, z.object({ items: lines, key }));
  return c.json(await inTx(c, async (tx) => {
    const r = await off.receivePurchase(tx, id, b.items, p.userId, b.key);
    if (!('repeated' in r)) await audit(tx, p, 'purchase_order.received', 'purchase_order', id, { after: { ...r, items: b.items } });
    return r;
  }));
});
officialRoutes.post('/purchase-orders/:id/return', async (c) => {
  const p = requirePerm(c.get('principal'), STOCK);
  const id = param(c, 'id'), b = await body(c, z.object({ items: lines, reason: why, key }));
  return c.json(await inTx(c, async (tx) => {
    const r = await off.returnPurchase(tx, id, b.items, b.reason, p.userId, b.key);
    if (!('repeated' in r)) await audit(tx, p, 'purchase_order.returned', 'purchase_order', id, { after: { ...r, items: b.items }, reason: b.reason });
    return r;
  }));
});
/** Ends an order. Before anything arrived it is cancelled; after a part arrived the rest is no longer expected. */
officialRoutes.post('/purchase-orders/:id/close', async (c) => {
  const p = requirePerm(c.get('principal'), STOCK);
  const id = param(c, 'id'), b = await body(c, z.object({ reason: why }));
  return c.json(await inTx(c, async (tx) => {
    const [po] = await tx`UPDATE purchase_orders SET status = CASE status WHEN 'ordered' THEN 'cancelled' ELSE 'received' END, updated_at = now()
                            WHERE id = ${id} AND status IN ('ordered','partially_received') RETURNING status`;
    if (!po) fail('conflict', 'This purchase order is already closed');
    await audit(tx, p, 'purchase_order.closed', 'purchase_order', id, { after: po, reason: b.reason });
    return po;
  }));
});

officialRoutes.post('/stock/transfer', async (c) => {
  const p = requirePerm(c.get('principal'), STOCK);
  const b = await body(c, z.object({ variantId: uuid, from: uuid, to: uuid, qty: units, reason: z.string().trim().max(300).optional(), key }));
  return c.json(await inTx(c, async (tx) => {
    await officialVariant(tx, b.variantId);
    const r = await off.transferStock(tx, { ...b, why: b.reason }, p.userId, b.key);
    await audit(tx, p, 'official_stock.transferred', 'product_variant', b.variantId, { after: { from: b.from, to: b.to, qty: b.qty } });
    return r;
  }));
});
officialRoutes.post('/stock/damage', async (c) => {
  const p = requirePerm(c.get('principal'), STOCK);
  const b = await body(c, z.object({ variantId: uuid, warehouseId: uuid, qty: units, reason: why, key }));
  return c.json(await inTx(c, async (tx) => {
    await officialVariant(tx, b.variantId);
    const r = await off.writeOffStock(tx, { variantId: b.variantId, warehouseId: b.warehouseId, qty: b.qty, why: b.reason }, p.userId, b.key);
    await audit(tx, p, 'official_stock.written_off', 'product_variant', b.variantId, { after: { warehouseId: b.warehouseId, qty: b.qty }, reason: b.reason });
    return r;
  }));
});
officialRoutes.put('/stock/:variantId/cost', async (c) => {
  const p = requirePerm(c.get('principal'), MONEY); requireReauth(p);
  const id = param(c, 'variantId'), b = await body(c, z.object({ unitCost: paisa }));
  return c.json(await inTx(c, async (tx) => {
    await officialVariant(tx, id);
    const r = await off.setUnitCost(tx, id, b.unitCost, p.userId);
    await audit(tx, p, 'official_stock.cost_set', 'product_variant', id, { before: { value: r.before }, after: { value: r.after, unitCost: b.unitCost } });
    return r;
  }));
});
officialRoutes.get('/stock/:variantId/history', async (c) => {
  requirePerm(c.get('principal'), STOCK);
  return c.json({ events: await c.get('db')`SELECT e.kind, e.qty, e.value, e.reason, e.created_at, w.name AS warehouse, t.name AS to_warehouse, po.po_number, u.full_name AS by_name
      FROM official_stock_events e JOIN warehouses w ON w.id = e.warehouse_id LEFT JOIN warehouses t ON t.id = e.to_warehouse_id LEFT JOIN purchase_orders po ON po.id = e.po_id
      LEFT JOIN users u ON u.id = e.created_by WHERE e.variant_id = ${param(c, 'variantId')} ORDER BY e.created_at DESC LIMIT 100` });
});

officialRoutes.get('/expenses', async (c) => {
  requirePerm(c.get('principal'), MONEY);
  return c.json({ expenses: await c.get('db')`SELECT e.id, e.category, e.amount, e.note, e.created_at, e.reversed_txn_id IS NOT NULL AS reversed, u.full_name AS by_name
      FROM official_expenses e LEFT JOIN users u ON u.id = e.created_by ORDER BY e.created_at DESC LIMIT 200` });
});
officialRoutes.post('/expenses', async (c) => {
  const p = requirePerm(c.get('principal'), MONEY);
  const b = await body(c, z.object({ category: z.enum(['rent', 'salaries', 'packing', 'transport', 'utilities', 'marketing', 'repairs', 'other']), amount: paisa.min(1), note: z.string().trim().max(300).optional(), key }));
  return c.json(await inTx(c, async (tx) => {
    const [was] = await tx`SELECT id FROM official_expenses WHERE request_key = ${b.key}`;
    if (was) return { id: was.id, repeated: true };
    const [e] = await tx`INSERT INTO official_expenses (category, amount, note, request_key, created_by) VALUES (${b.category}, ${b.amount}, ${b.note ?? null}, ${b.key}, ${p.userId}) RETURNING id`;
    const txn = await post(tx, [{ account: acct.official.expenses, debit: b.amount }, { account: acct.official.cash, credit: b.amount }],
      { kind: 'official_expense', refType: 'official_expense', refId: e.id as string, memo: `${b.category}${b.note ? `: ${b.note}` : ''}`, createdBy: p.userId, idempotencyKey: `oexp:${e.id}` });
    await tx`UPDATE official_expenses SET ledger_txn_id = ${txn} WHERE id = ${e.id as string}`;
    await audit(tx, p, 'official_expense.added', 'official_expense', e.id as string, { after: { category: b.category, amount: b.amount } });
    return { id: e.id };
  }), 201);
});
/** A wrong expense is never deleted: an opposite entry takes it out again. */
officialRoutes.post('/expenses/:id/reverse', async (c) => {
  const p = requirePerm(c.get('principal'), MONEY); requireReauth(p);
  const id = param(c, 'id'), b = await body(c, z.object({ reason: why }));
  return c.json(await inTx(c, async (tx) => {
    const [e] = await tx`SELECT * FROM official_expenses WHERE id = ${id} FOR UPDATE`;
    if (!e) fail('not_found', 'Expense not found');
    if (e.reversed_txn_id) fail('conflict', 'This expense was already taken back');
    const txn = await reverse(tx, e.ledger_txn_id as string, b.reason, p.userId, p.userId);
    await tx`UPDATE official_expenses SET reversed_txn_id = ${txn} WHERE id = ${id}`;
    await audit(tx, p, 'official_expense.reversed', 'official_expense', id, { reason: b.reason });
    return { ok: true };
  }));
});

/** ?from=2026-12-01&to=2026-12-31 (Pakistan days, both included). Without dates: this month. */
officialRoutes.get('/profit', async (c) => {
  requirePerm(c.get('principal'), MONEY);
  const day = z.string().regex(/^\d{4}-\d\d-\d\d$/);
  const now = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
  const from = day.safeParse(c.req.query('from')).data ?? `${now.slice(0, 8)}01`, to = day.safeParse(c.req.query('to')).data ?? now;
  if (Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to)) || from > to) fail('validation_failed', 'Choose the first day before the last day');
  const end = new Date(Date.parse(`${to}T00:00:00+05:00`) + 86_400_000).toISOString();
  return c.json({ ...(await off.officialProfit(c.get('db'), `${from}T00:00:00+05:00`, end)), from, to });
});
