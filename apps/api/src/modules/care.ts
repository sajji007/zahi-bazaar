// Looking after the marketplace: reviews that were reported, urgency of help requests, and the books as a balance sheet and cash flow.
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppVars, Db } from '../env';
import { fail } from '../lib/errors';
import { audit, notify, requireFlag, requirePerm } from '../services/core';
import { body, inTx, page, param } from './util';

export const careRoutes = new Hono<{ Variables: AppVars }>();

// ---------------------------------------------------------------- reviews
careRoutes.get('/reviews', async (c) => {
  requirePerm(c.get('principal'), 'products.moderate');
  const db = c.get('db'), show = z.enum(['reported', 'published', 'hidden']).catch('reported').parse(c.req.query('show')), q = (c.req.query('q') ?? '').trim().slice(0, 60), { limit, offset } = page(c);
  const rows = await db`SELECT r.id, r.product_rating, r.seller_rating, r.body, r.image_keys, r.status, r.seller_response, r.hidden_reason, r.created_at, p.title_en, p.slug, s.business_name, u.full_name AS customer,
        (SELECT json_agg(json_build_object('reason', x.reason, 'by', ru.full_name, 'at', x.created_at) ORDER BY x.created_at) FROM review_reports x JOIN users ru ON ru.id = x.reporter_id WHERE x.review_id = r.id AND x.status = 'open') AS reports
      FROM reviews r JOIN products p ON p.id = r.product_id JOIN sellers s ON s.id = r.seller_id JOIN users u ON u.id = r.user_id
     WHERE CASE ${show}::text WHEN 'reported' THEN EXISTS (SELECT 1 FROM review_reports x WHERE x.review_id = r.id AND x.status = 'open') ELSE r.status = ${show} END
       AND (${q} = '' OR strpos(lower(concat_ws(' ', p.title_en, s.business_name, u.full_name, r.body)), lower(${q})) > 0) ORDER BY r.created_at DESC LIMIT ${limit} OFFSET ${offset}`;
  const [n] = await db`SELECT count(DISTINCT review_id)::int AS open FROM review_reports WHERE status = 'open'`;
  return c.json({ reviews: rows, open: n.open });
});
/** The stars of an item and its shop, counted again from the reviews that are shown. */
async function recount(db: Db, reviewId: string) {
  await db`UPDATE products p SET rating_count = x.n, rating_avg = x.a FROM (SELECT count(r.id)::int AS n, coalesce(round(avg(r.product_rating), 2), 0) AS a FROM reviews o LEFT JOIN reviews r ON r.product_id = o.product_id AND r.status = 'published' WHERE o.id = ${reviewId}) x
            WHERE p.id = (SELECT product_id FROM reviews WHERE id = ${reviewId})`;
  await db`UPDATE stores t SET rating_count = x.n, rating_avg = x.a FROM (SELECT count(r.id)::int AS n, coalesce(round(avg(r.seller_rating), 2), 0) AS a FROM reviews o LEFT JOIN order_items oi ON oi.product_id IN (SELECT id FROM products WHERE store_id = (SELECT store_id FROM products WHERE id = o.product_id))
              LEFT JOIN reviews r ON r.order_item_id = oi.id AND r.status = 'published' AND r.seller_rating IS NOT NULL WHERE o.id = ${reviewId}) x
            WHERE t.id = (SELECT p.store_id FROM reviews o JOIN products p ON p.id = o.product_id WHERE o.id = ${reviewId})`;
}
/** hide: customers no longer see it. show: it is back. keep: the report is answered, the review stays. Nothing is deleted. */
careRoutes.post('/reviews/:id', async (c) => {
  const p = requirePerm(c.get('principal'), 'products.moderate'), id = param(c, 'id');
  const b = await body(c, z.object({ action: z.enum(['hide', 'show', 'keep']), reason: z.string().trim().max(300).optional() }));
  if (b.action === 'hide' && (b.reason?.length ?? 0) < 3) fail('validation_failed', 'Wajah likhein');
  return c.json(await inTx(c, async (tx) => {
    const [r] = await tx`SELECT r.*, pr.title_en FROM reviews r JOIN products pr ON pr.id = r.product_id WHERE r.id = ${id} FOR UPDATE OF r`;
    if (!r) fail('not_found', 'Review not found');
    if (b.action !== 'keep') {
      await tx`UPDATE reviews SET status = ${b.action === 'hide' ? 'hidden' : 'published'}, hidden_reason = ${b.action === 'hide' ? b.reason! : null} WHERE id = ${id}`;
      await recount(tx, id);
    }
    await tx`UPDATE review_reports SET status = ${b.action === 'hide' ? 'upheld' : 'dismissed'}, resolved_by = ${p.userId}, resolved_at = now() WHERE review_id = ${id} AND status = 'open'`;
    if (b.action === 'hide' && r.status === 'published') await notify(tx, r.user_id as string, 'order.review_hidden', 'Your review is not shown', `${r.title_en}: ${b.reason}`, {});
    await audit(tx, p, `review.${b.action}`, 'review', id, { before: { status: r.status }, reason: b.reason, sellerId: r.seller_id as string });
    return { ok: true };
  }));
});

// ---------------------------------------------------------------- urgency and owner of a help request
careRoutes.put('/support/tickets/:id', async (c) => {
  const id = param(c, 'id');
  const b = await body(c, z.object({ priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(), status: z.enum(['open', 'assigned', 'waiting_customer', 'resolved', 'closed']).optional(), mine: z.boolean().optional() }));
  return c.json(await inTx(c, async (tx) => {
    const [t] = await tx`SELECT * FROM support_tickets WHERE id = ${id} FOR UPDATE`;
    if (!t) { requirePerm(c.get('principal'), 'support.handle'); fail('not_found', 'Ticket not found'); }
    const p = requirePerm(c.get('principal'), 'support.handle', t.city_id as string);
    if (b.priority) await requireFlag(tx, 'ticket_priority');
    const after = { priority: b.priority ?? t.priority, status: b.status ?? (b.mine && t.status === 'open' ? 'assigned' : t.status), assigned_to: b.mine === undefined ? t.assigned_to : b.mine ? p.userId : null };
    await tx`UPDATE support_tickets SET priority = ${after.priority as string}, status = ${after.status as string}, assigned_to = ${after.assigned_to as string | null}, updated_at = now() WHERE id = ${id}`;
    await audit(tx, p, 'support.changed', 'support_ticket', id, { before: { priority: t.priority, status: t.status, assigned_to: t.assigned_to }, after, cityId: t.city_id as string });
    return { ok: true };
  }));
});

// ---------------------------------------------------------------- the books: what we own and owe on a day, and the cash of a month
const NAME: Record<string, string> = { 'seller:*:payable': 'Dukaanon ko dena', 'seller:*:commission_receivable': 'Dukaanon se lena (commission, fees)', 'rider:*:pay_payable': 'Riders ki ujrat deni', 'rider:*:cash_held': 'Riders ke paas cash',
  'courier:*:cod_receivable': 'Courier se cash lena', 'supplier:*:payable': 'Supplier ko dena' };
careRoutes.get('/finance/statement', async (c) => {
  requirePerm(c.get('principal'), 'finance.view');
  const db = c.get('db'); await requireFlag(db, 'balance_sheet');
  const today = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10), month = c.req.query('month') ?? today.slice(0, 7);
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) fail('validation_failed', 'Mahina ghalat hai');
  const first = `${month}-01`;
  const [acc, cash, [open]] = await Promise.all([
    db`SELECT regexp_replace(a.code, ':[0-9a-f-]{36}:', ':*:') AS code, min(a.name) AS name, a.type, sum(e.debit - e.credit)::bigint AS net FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.txn_id JOIN financial_accounts a ON a.id = e.account_id
        WHERE t.posted_at < (${first}::date + interval '1 month') AT TIME ZONE 'Asia/Karachi' GROUP BY 1, a.type HAVING sum(e.debit - e.credit) <> 0 ORDER BY 1`,
    db`SELECT t.kind, sum(e.debit)::bigint AS came, sum(e.credit)::bigint AS went FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.txn_id JOIN financial_accounts a ON a.id = e.account_id
        WHERE a.code IN ('platform:cash', 'official:cash') AND t.posted_at >= ${first}::date::timestamp AT TIME ZONE 'Asia/Karachi' AND t.posted_at < (${first}::date + interval '1 month') AT TIME ZONE 'Asia/Karachi' GROUP BY t.kind ORDER BY t.kind`,
    db`SELECT coalesce(sum(e.debit - e.credit), 0)::bigint AS cash FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.txn_id JOIN financial_accounts a ON a.id = e.account_id
        WHERE a.code IN ('platform:cash', 'official:cash') AND t.posted_at < ${first}::date::timestamp AT TIME ZONE 'Asia/Karachi'`]);
  const of = (type: string, sign: number) => acc.filter((a) => a.type === type).map((a) => ({ code: a.code as string, name: NAME[a.code as string] ?? (a.name as string), amount: sign * Number(a.net) }));
  const sum = (l: { amount: number }[]) => l.reduce((n, x) => n + x.amount, 0);
  const assets = of('asset', 1), liabilities = of('liability', -1), equity = of('equity', -1), profit = sum(of('revenue', -1)) - sum(of('expense', 1));
  const flow = cash.map((x) => ({ kind: x.kind as string, in: Number(x.came), out: Number(x.went) })), opening = Number(open.cash);
  return c.json({ month, assets, liabilities, equity, profit, totals: { assets: sum(assets), liabilities: sum(liabilities), equity: sum(equity) + profit },
    balanced: sum(assets) === sum(liabilities) + sum(equity) + profit, cash: { opening, closing: opening + flow.reduce((n, x) => n + x.in - x.out, 0), flow } });
});
