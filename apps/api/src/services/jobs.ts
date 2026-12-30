// Database-backed job runner. Runs from the Worker cron trigger (or `node` in development).
// Jobs are claimed with SKIP LOCKED, retried with backoff and marked dead after max_attempts.
import type { Env, Sql, Db } from '../env';
import { deliverPush } from './push';
import { AppError } from '../lib/errors';
import { enqueueJob, notify, notifyStaff, shopPeople } from './core';
import { openState, type Hours } from './hours';
import { OFFICIAL } from './notice-kinds';
import { applyCommissionLimit, createSettlement } from './finance';
import { transition } from './orders';
import { getSetting } from './settings';
import { followNews, priceDrops, priceProtection, saleReminders, stockAlerts } from './perks';
import { purgeClosedShops } from './papers';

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
  'follow.news': async (db) => { await followNews(db); },
  // The numbers of the last 24 hours: one message to the owner, one to every shop that had an order.
  'summary.daily': async (db) => {
    const rs = (n: unknown) => `Rs. ${Math.round(Number(n) / 100).toLocaleString('en')}`;
    const rows = await db`SELECT so.seller_id, count(*) FILTER (WHERE so.created_at > now() - interval '1 day')::int AS fresh,
          count(*) FILTER (WHERE d.at IS NOT NULL)::int AS done, coalesce(sum(so.items_total - so.seller_discount) FILTER (WHERE d.at IS NOT NULL), 0) AS sale,
          coalesce(sum(so.commission_total) FILTER (WHERE d.at IS NOT NULL), 0) AS commission,
          count(*) FILTER (WHERE so.status = 'pending')::int AS waiting
        FROM seller_orders so LEFT JOIN LATERAL (SELECT e.created_at AS at FROM order_events e WHERE e.order_id = so.order_id AND e.seller_order_id = so.id AND e.to_status = 'delivered' AND e.created_at > now() - interval '1 day' LIMIT 1) d ON true
       WHERE so.created_at > now() - interval '60 days' GROUP BY so.seller_id`;
    const sum = (k: string) => rows.reduce((a, r) => a + Number(r[k]), 0);
    const own = rows.find((r) => r.seller_id === OFFICIAL);
    await notifyStaff(db, 'alert_summary', 'finance.view', `Aaj: ${sum('fresh')} naye order`, `${sum('done')} pohanche, sale ${rs(sum('sale'))}, commission ${rs(sum('commission'))}${sum('waiting') ? `, ${sum('waiting')} jawab ke intezar mein` : ''}${own && (own.fresh || own.done) ? `. Aap ka Official Store: ${own.fresh} naye, ${rs(own.sale)}` : ''}`, '/admin');
    if ((await db`SELECT 1 FROM feature_flags WHERE key = 'shop_summary' AND NOT enabled`).length) return;
    for (const r of rows) if (r.seller_id !== OFFICIAL && (r.fresh || r.done))
      for (const u of await shopPeople(db, r.seller_id as string)) await notify(db, u, 'seller.summary', `Aaj aap ki dukaan: ${r.fresh} naye order`, `${r.done} pohanche, sale ${rs(r.sale)}${r.waiting ? `, ${r.waiting} jawab ke intezar mein` : ''}`, { sellerId: r.seller_id });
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
export async function housekeeping(sql: Sql, slowParts = true, env?: Env) {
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
  await part('lateOrders', () => lateOrders(sql));
  await part('summary', () => planSummary(sql));
  await part('saleReminders', () => sql.begin((tx) => saleReminders(tx as unknown as Db)));
  await part('stockAlerts', () => sql.begin((tx) => stockAlerts(tx as unknown as Db)));
  await part('followNews', () => planFollowNews(sql));
  if (!slowParts) return out;      // the parts below look at every shop; once an hour is enough
  await part('commissionLimit', () => commissionLimits(sql));
  await part('settlements', () => prepareSettlements(sql));
  await part('priceDrops', () => sql.begin((tx) => priceDrops(tx as unknown as Db)));
  await part('priceProtection', () => sql.begin((tx) => priceProtection(tx as unknown as Db)));
  await part('papers', () => purgeClosedShops(sql, env));
  await part('backupAge', () => backupAge(sql));
  await part('deadJobs', () => deadJobs(sql));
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

/** An order the shop has not accepted: the shop's phone rings again after the time of its category, the owner is told after twice that time.
 *  Only minutes while the shop is open count. The order with things from several categories follows the shortest time. */
export async function lateOrders(sql: Sql): Promise<number> {
  if ((await sql`SELECT 1 FROM feature_flags WHERE key = 'order_reminder' AND NOT enabled`).length) return 0;
  const general = Number(await getSetting(sql as unknown as Db, 'seller.accept_minutes', {}, 1440));
  const rows = await sql`SELECT so.id, so.sub_number, so.seller_id, st.name AS shop, st.opens_at, st.closes_at, st.closed_days, st.is_closed_now,
        coalesce(w.waited_seconds, 0) AS waited, coalesce(w.step, 0) AS step, extract(epoch FROM now() - coalesce(w.checked_at, so.created_at))::int AS since,
        (SELECT min(t.m) FROM (SELECT coalesce(ca.accept_minutes, up.accept_minutes, ${general}::int) AS m FROM order_items oi JOIN product_variants v ON v.id = oi.variant_id JOIN products p ON p.id = v.product_id
            JOIN categories ca ON ca.id = p.category_id LEFT JOIN categories up ON up.id = ca.parent_id WHERE oi.seller_order_id = so.id) t WHERE t.m > 0) AS allowed
      FROM seller_orders so JOIN stores st ON st.id = so.store_id LEFT JOIN order_waits w ON w.seller_order_id = so.id
     WHERE so.status = 'pending' AND coalesce(w.step, 0) < 2 AND so.created_at > now() - interval '7 days' ORDER BY so.created_at LIMIT 200`;
  let n = 0;
  for (const r of rows) {
    if (!r.allowed) continue;
    // the timer comes every five minutes; after a gap no more than ten count, so a closed night is never added at once
    const waited = Number(r.waited) + (openState(r as Hours).open ? Math.min(Math.max(0, Number(r.since)), 600) : 0), late = waited / 60 / Number(r.allowed);
    const step = Number(r.step) === 0 && late >= 1 ? 1 : Number(r.step) === 1 && late >= 2 ? 2 : Number(r.step);
    await sql.begin(async (t) => {
      const tx = t as unknown as Db;
      const [w] = await tx`INSERT INTO order_waits (seller_order_id, waited_seconds, step) VALUES (${r.id as string}, ${waited}, ${step})
          ON CONFLICT (seller_order_id) DO UPDATE SET waited_seconds = excluded.waited_seconds, step = excluded.step, checked_at = now() WHERE order_waits.step = ${Number(r.step)} RETURNING step`;
      if (!w || step === Number(r.step)) return;
      n++;
      if (step === 1) for (const u of await shopPeople(tx, r.seller_id as string)) await notify(tx, u, 'order.reminder', 'Order jawab ke intezar mein hai', `Order ${r.sub_number} abhi tak qabool nahi hua. Gahak intezar kar raha hai.`, { sellerOrderId: r.id, sellerId: r.seller_id });
      else await notifyStaff(tx, 'alert_late_orders', 'orders.view_all', 'Dukaan ne order ka jawab nahi diya', `${r.shop}: order ${r.sub_number}. Dukaandar ko call karein.`, r.seller_id === OFFICIAL ? '/admin/store?tab=orders' : '/admin/orders');
    });
  }
  return n;
}

/** Once a day, from the hour in the settings (Pakistan time). */
async function planSummary(sql: Sql): Promise<number> {
  const pk = new Date(Date.now() + 5 * 3600_000);
  if (pk.getUTCHours() < Number(await getSetting(sql as unknown as Db, 'marketplace.summary_hour', {}, 22))) return 0;
  await enqueueJob(sql as unknown as Db, 'summary.daily', {}, `summary:${pk.toISOString().slice(0, 10)}`);
  return 1;
}

/** News of followed shops: once a day, at five in the afternoon. */
async function planFollowNews(sql: Sql): Promise<number> {
  const pk = new Date(Date.now() + 5 * 3600_000);
  if (pk.getUTCHours() < 17) return 0;
  await enqueueJob(sql as unknown as Db, 'follow.news', {}, `follow:${pk.toISOString().slice(0, 10)}`);
  return 1;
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

/** Work that failed every time it was tried: the owner hears of it at most once a day. */
async function deadJobs(sql: Sql): Promise<number> {
  const [d] = await sql`SELECT count(*)::int AS n, min(kind) AS kind FROM jobs WHERE status = 'dead' AND locked_at > now() - interval '24 hours'`;
  if (!d.n || (await sql`SELECT 1 FROM notifications WHERE event = 'staff.system' AND created_at > now() - interval '24 hours' LIMIT 1`).length) return 0;
  await notifyStaff(sql, 'alert_system', 'system.health.view', 'System ka aik kaam nahi hua', `${d.n} kaam baar baar koshish ke baad bhi nakaam (${d.kind}). Claude ko batayein.`, '/admin/backups');
  return d.n as number;
}

/** Temporary records that nobody needs any more. Orders, money, audit and history are never touched. */
async function cleanUp(sql: Sql): Promise<number> {
  const a = await sql`DELETE FROM rate_limits WHERE reset_at < now() RETURNING key`;
  const b = await sql`DELETE FROM jobs WHERE status = 'done' AND finished_at < now() - interval '30 days' RETURNING id`;
  const d = await sql`DELETE FROM sessions WHERE expires_at < now() - interval '30 days' RETURNING id`;
  return a.length + b.length + d.length;
}

/** Once a day: tells the owner when the last good backup is too old (a computer that stays off cannot say it itself). */
async function backupAge(sql: Sql): Promise<number> {
  const days = Number(await getSetting(sql, 'backup.alert_days', {}, 3));
  const [b] = await sql`SELECT max(finished_at) AS last FROM backup_records WHERE kind = 'offline_export' AND status = 'succeeded'`;
  if (!days || !b.last || Date.now() - new Date(b.last as string).getTime() < days * 86_400_000) return 0;
  if ((await sql`SELECT 1 FROM notifications WHERE event = 'staff.backup' AND created_at > now() - interval '24 hours' LIMIT 1`).length) return 0;
  const old = Math.floor((Date.now() - new Date(b.last as string).getTime()) / 86_400_000);
  await notifyStaff(sql, 'alert_backup', 'backups.view', `${old} din se backup nahi hua`, 'Computer par Zahi Bazaar app kholein, log in karein aur "Backup now" dabayein.', '/admin/backups');
  return 1;
}
