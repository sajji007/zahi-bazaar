// Database-backed job runner. Runs from the Worker cron trigger (or `node` in development).
// Jobs are claimed with SKIP LOCKED, retried with backoff and marked dead after max_attempts.
import type { Env, Sql, Db } from '../env';
import { deliverPush } from './push';
import { AppError } from '../lib/errors';
import { notify } from './core';
import { applyCommissionLimit, createSettlement } from './finance';
import { transition } from './orders';
import { getSetting } from './settings';

type Handler = (db: Db, payload: Record<string, unknown>) => Promise<void>;

const handlers: Record<string, Handler> = {
  // Fraud signals only create review flags. Nothing is blocked automatically.
  'fraud.check_order': async (db, p) => {
    const [o] = await db`SELECT id, customer_id, guest_contact, payment_method FROM orders WHERE id = ${p.orderId as string}`;
    if (!o?.customer_id) return;
    const maxPerHour = await getSetting<number>(db, 'max_orders_per_hour_per_user', {}, 5);
    const [h] = await db`SELECT count(*)::int AS n FROM orders WHERE customer_id = ${o.customer_id as string} AND created_at > now() - interval '1 hour'`;
    if ((h.n as number) > maxPerHour)
      await db`INSERT INTO fraud_flags (rule, subject_type, subject_id, severity, detail)
               VALUES ('order_velocity', 'user', ${o.customer_id as string}, 'medium', ${db.json({ ordersLastHour: h.n, orderId: o.id } as never)})`;
    if (o.payment_method === 'cod') {
      const maxFailed = await getSetting<number>(db, 'max_failed_cod_before_flag', {}, 3);
      const [f] = await db`SELECT count(*)::int AS n FROM seller_orders so JOIN orders o2 ON o2.id = so.order_id
                            WHERE o2.customer_id = ${o.customer_id as string} AND o2.payment_method = 'cod' AND so.status IN ('delivery_failed','returned')`;
      if ((f.n as number) >= maxFailed)
        await db`INSERT INTO fraud_flags (rule, subject_type, subject_id, severity, detail)
                 VALUES ('repeated_failed_cod', 'user', ${o.customer_id as string}, 'high', ${db.json({ failedCod: f.n, orderId: o.id } as never)})`;
    }
  },
};

/** `only` limits the run to one kind: after a request, just its own notifications go out, the rest waits for the timer. */
export async function runJobs(sql: Sql, limit = 20, env?: Env, only?: string): Promise<{ done: number; failed: number }> {
  let done = 0; let failed = 0;
  const kinds = only ? [only] : [...Object.keys(handlers), 'notification.deliver'];
  const claimed = await sql`UPDATE jobs SET status = 'running', locked_at = now(), attempts = attempts + 1
     WHERE id IN (SELECT id FROM jobs WHERE status = 'queued' AND run_after <= now() AND kind = ANY(${kinds})
                  ORDER BY run_after LIMIT ${limit} FOR UPDATE SKIP LOCKED)
     RETURNING id, kind, payload, attempts, max_attempts`;
  for (const j of claimed) {
    try {
      if (j.kind === 'notification.deliver') { if (env) await deliverPush(sql, env, (j.payload as { notificationId: string }).notificationId); }
      else await sql.begin((tx) => handlers[j.kind as string](tx as unknown as Db, j.payload as Record<string, unknown>));
      await sql`UPDATE jobs SET status = 'done', finished_at = now(), last_error = NULL WHERE id = ${j.id as number}`;
      done++;
    } catch (e) {
      failed++;
      const dead = (j.attempts as number) >= (j.max_attempts as number);
      await sql`UPDATE jobs SET status = ${dead ? 'dead' : 'queued'}, last_error = ${String((e as Error).message).slice(0, 500)},
                run_after = now() + (${2 ** (j.attempts as number)} * interval '30 seconds') WHERE id = ${j.id as number}`;
    }
  }
  return { done, failed };
}

/** Periodic housekeeping (every few minutes). Each part stands alone: one failing part never stops the others. */
export async function housekeeping(sql: Sql, slowParts = true) {
  const out: Record<string, number> = {};
  const part = async (name: string, fn: () => Promise<number>) => {
    try { out[name] = await fn(); } catch (e) { out[name] = -1; console.error(JSON.stringify({ level: 'error', job: name, message: String((e as Error).message).slice(0, 300) })); }
  };
  // running jobs stuck after a crashed isolate go back to the queue
  await part('requeued', async () => (await sql`UPDATE jobs SET status = 'queued', locked_at = NULL WHERE status = 'running' AND locked_at < now() - interval '10 minutes' RETURNING id`).length);
  await part('ordersExpired', () => expireWaitingOrders(sql));
  await part('pickupsExpired', () => expirePickups(sql));
  await part('scheduled', () => runProductSchedule(sql));
  await part('lowStock', () => lowStockAlerts(sql));
  if (!slowParts) return out;      // the parts below look at every shop; once an hour is enough
  await part('commissionLimit', () => commissionLimits(sql));
  await part('settlements', () => prepareSettlements(sql));
  await part('cleaned', () => cleanUp(sql));
  return out;
}

/** An order nobody confirmed in time (Settings Center: reservation_minutes) is cancelled and its stock is free again. */
async function expireWaitingOrders(sql: Sql): Promise<number> {
  const rows = await sql`SELECT DISTINCT oi.seller_order_id AS id FROM inventory_reservations r JOIN order_items oi ON oi.id = r.order_item_id
      JOIN seller_orders so ON so.id = oi.seller_order_id
     WHERE r.status = 'active' AND r.expires_at < now() AND so.status = 'pending'
       AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.seller_order_id = so.id AND (p.status = 'paid' OR p.proof_key IS NOT NULL)) LIMIT 20`;
  for (const r of rows) await sql.begin((tx) => transition(tx as unknown as Db, '', r.id as string, null, { to: 'cancelled', note: 'The shop did not confirm in time' }));
  return rows.length;
}

/** A pickup order that was never collected (pickup_expiry_hours). Only orders placed after this rule came into force. */
async function expirePickups(sql: Sql): Promise<number> {
  const rows = await sql`SELECT so.id, so.seller_id, so.origin_city_id, so.status_changed_at FROM seller_orders so
     WHERE so.status = 'ready_for_pickup' AND so.status_changed_at < now() - interval '6 hours'
       AND so.created_at > (SELECT applied_at FROM zb_schema_migrations WHERE version LIKE '0013%' LIMIT 1) LIMIT 50`;
  let n = 0;
  for (const r of rows) {
    const hours = Number(await getSetting(sql as unknown as Db, 'pickup_expiry_hours', { cityId: r.origin_city_id as string, sellerId: r.seller_id as string }, 72));
    if (Date.now() - new Date(r.status_changed_at as string).getTime() < hours * 3600_000) continue;
    await sql.begin((tx) => transition(tx as unknown as Db, '', r.id as string, null, { to: 'cancelled', note: `Not collected within ${hours} hours` }));
    n++;
  }
  return n;
}

async function runProductSchedule(sql: Sql): Promise<number> {
  const on = await sql`UPDATE products SET status = 'published', publish_at = NULL, updated_at = now()
     WHERE status = 'archived' AND published_at IS NOT NULL AND deleted_at IS NULL AND publish_at <= now() RETURNING id`;
  const off = await sql`UPDATE products SET status = 'archived', unpublish_at = NULL, updated_at = now()
     WHERE status = 'published' AND deleted_at IS NULL AND unpublish_at <= now() RETURNING id`;
  return on.length + off.length;
}

/** One message when stock falls to the alert level; the next one only after it has been refilled and falls again. */
async function lowStockAlerts(sql: Sql): Promise<number> {
  await sql`UPDATE inventory SET low_stock_notified_at = NULL WHERE low_stock_notified_at IS NOT NULL AND on_hand - reserved > low_stock_threshold`;
  const rows = await sql`SELECT i.variant_id, i.on_hand - i.reserved AS left_now, p.title_en, p.id AS product_id, p.seller_id, s.owner_user_id
      FROM inventory i JOIN product_variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id JOIN sellers s ON s.id = p.seller_id
     WHERE i.low_stock_notified_at IS NULL AND i.on_hand - i.reserved <= i.low_stock_threshold AND p.status = 'published' AND p.deleted_at IS NULL
       AND v.is_active AND s.status = 'approved' LIMIT 50`;
  for (const r of rows) await sql.begin(async (tx) => {
    await tx`UPDATE inventory SET low_stock_notified_at = now() WHERE variant_id = ${r.variant_id as string}`;
    await notify(tx as unknown as Db, r.owner_user_id as string, 'stock.low', (r.left_now as number) > 0 ? 'Stock is running low' : 'Out of stock',
      `${r.title_en}: ${Math.max(0, r.left_now as number)} left`, { productId: r.product_id, sellerId: r.seller_id });
  });
  return rows.length;
}

async function commissionLimits(sql: Sql): Promise<number> {
  const rows = await sql`SELECT DISTINCT s.id FROM sellers s JOIN financial_accounts a ON a.owner_id = s.id AND a.code LIKE 'seller:%:commission_receivable'
                          WHERE s.status = 'approved' AND NOT s.is_platform_owned`;
  let n = 0;
  for (const r of rows) if (await sql.begin((tx) => applyCommissionLimit(tx as unknown as Db, r.id as string))) n++;
  return n;
}

/** Prepares payouts as often as seller.settlement_frequency says. Only a draft: a person still checks and pays it. */
async function prepareSettlements(sql: Sql): Promise<number> {
  const rows = await sql`SELECT s.id, s.city_id, (SELECT max(created_at) FROM settlements x WHERE x.seller_id = s.id) AS last_at FROM sellers s
     WHERE s.status = 'approved' AND NOT s.is_platform_owned
       AND EXISTS (SELECT 1 FROM financial_accounts a JOIN account_balances b ON b.code = a.code WHERE a.owner_id = s.id AND a.code LIKE 'seller:%:payable' AND b.balance > 0)
       AND NOT EXISTS (SELECT 1 FROM settlements x WHERE x.seller_id = s.id AND x.status IN ('draft','approved')) LIMIT 100`;
  let n = 0;
  for (const r of rows) {
    const every = await getSetting<string>(sql as unknown as Db, 'seller.settlement_frequency', { sellerId: r.id as string, cityId: r.city_id as string }, 'weekly');
    if (every === 'manual') continue;
    if (r.last_at && Date.now() - new Date(r.last_at as string).getTime() < (every === 'daily' ? 1 : 7) * 86_400_000) continue;
    try { await sql.begin((tx) => createSettlement(tx as unknown as Db, null, r.id as string, every as 'daily' | 'weekly')); n++; }
    catch (e) { if (!(e instanceof AppError)) throw e; /* below the minimum payout: waits for the next round */ }
  }
  return n;
}

/** Temporary records that nobody needs any more. Orders, money, audit and history are never touched. */
async function cleanUp(sql: Sql): Promise<number> {
  const a = await sql`DELETE FROM rate_limits WHERE reset_at < now() RETURNING key`;
  const b = await sql`DELETE FROM jobs WHERE status = 'done' AND finished_at < now() - interval '30 days' RETURNING id`;
  const d = await sql`DELETE FROM sessions WHERE expires_at < now() - interval '30 days' RETURNING id`;
  return a.length + b.length + d.length;
}
