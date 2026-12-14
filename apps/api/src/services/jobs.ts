// Database-backed job runner. Runs from the Worker cron trigger (or `node` in development).
// Jobs are claimed with SKIP LOCKED, retried with backoff and marked dead after max_attempts.
import type { Sql, Db } from '../env';
import { getSetting } from './settings';

type Handler = (db: Db, payload: Record<string, unknown>) => Promise<void>;

const handlers: Record<string, Handler> = {
  // Push delivery needs FCM credentials (not configured yet). The notification is already stored and
  // shown in the in-app notification list, so the job is completed without pretending a push was sent.
  'notification.deliver': async () => {},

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

export async function runJobs(sql: Sql, limit = 20): Promise<{ done: number; failed: number }> {
  let done = 0; let failed = 0;
  const kinds = Object.keys(handlers);
  const claimed = await sql`UPDATE jobs SET status = 'running', locked_at = now(), attempts = attempts + 1
     WHERE id IN (SELECT id FROM jobs WHERE status = 'queued' AND run_after <= now() AND kind = ANY(${kinds})
                  ORDER BY run_after LIMIT ${limit} FOR UPDATE SKIP LOCKED)
     RETURNING id, kind, payload, attempts, max_attempts`;
  for (const j of claimed) {
    try {
      await sql.begin((tx) => handlers[j.kind as string](tx as unknown as Db, j.payload as Record<string, unknown>));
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

/** Periodic housekeeping (every few minutes). */
export async function housekeeping(sql: Sql) {
  // running jobs stuck after a crashed isolate go back to the queue
  await sql`UPDATE jobs SET status = 'queued', locked_at = NULL WHERE status = 'running' AND locked_at < now() - interval '10 minutes'`;
  return { ok: true };
}
