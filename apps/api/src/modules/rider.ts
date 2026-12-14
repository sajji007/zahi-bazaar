// Zahi rider app (PWA) routes. A rider only ever sees and changes their own active assignments.
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppVars } from '../env';
import { AppError, fail } from '../lib/errors';
import { requireUser } from '../services/core';
import { transition } from '../services/orders';
import { body, codeSecret, inTx, param, type C } from './util';

export const riderRoutes = new Hono<{ Variables: AppVars }>();

async function currentRider(c: C) {
  const p = requireUser(c.get('principal'));
  if (!p.grants.some((g) => g.role === 'rider')) throw new AppError('forbidden', 'Rider access only');
  const [r] = await c.get('db')`SELECT * FROM riders WHERE user_id = ${p.userId}`;
  if (!r || r.status !== 'active') fail('forbidden', 'Your rider account is not active');
  return { p, r };
}

riderRoutes.get('/me', async (c) => {
  const { r } = await currentRider(c);
  const [cash] = await c.get('db')`SELECT coalesce(sum(e.debit) - sum(e.credit), 0)::bigint AS cash_in_hand
      FROM financial_accounts a JOIN ledger_entries e ON e.account_id = a.id WHERE a.code = ${`rider:${r.id}:cash`}`;
  return c.json({ rider: r, cashInHand: cash?.cash_in_hand ?? 0 });
});

riderRoutes.post('/availability', async (c) => {
  const { r } = await currentRider(c);
  const b = await body(c, z.object({ available: z.boolean() }));
  await c.get('db')`UPDATE riders SET is_available = ${b.available} WHERE id = ${r.id as string}`;
  return c.json({ available: b.available });
});

riderRoutes.get('/assignments', async (c) => {
  const { p } = await currentRider(c);
  // Customer phone and address are shown only while the delivery is active.
  const rows = await c.get('db')`SELECT da.id, da.status, da.created_at, sh.id AS shipment_id, sh.cod_amount, so.id AS seller_order_id, so.sub_number,
        so.status AS order_status, st.name AS store_name, st.pickup_address, o.address_snapshot AS drop_address
      FROM delivery_assignments da JOIN shipments sh ON sh.id = da.shipment_id JOIN seller_orders so ON so.id = sh.seller_order_id
      JOIN orders o ON o.id = so.order_id JOIN stores st ON st.id = so.store_id
     WHERE da.assignee_user_id = ${p.userId} AND da.assignee_type = 'rider' AND da.status IN ('assigned','picked_up','out_for_delivery')
     ORDER BY da.created_at`;
  return c.json({ assignments: rows });
});

async function ownAssignment(c: C, tx: Parameters<Parameters<typeof inTx>[1]>[0], id: string, userId: string) {
  const [a] = await tx`SELECT da.*, sh.seller_order_id FROM delivery_assignments da JOIN shipments sh ON sh.id = da.shipment_id
                        WHERE da.id = ${id} AND da.assignee_user_id = ${userId} AND da.assignee_type = 'rider' FOR UPDATE OF da`;
  if (!a) fail('not_found', 'Delivery not found');
  if (!['assigned', 'picked_up', 'out_for_delivery'].includes(a.status as string)) fail('invalid_transition', 'This delivery is no longer active');
  return a;
}

riderRoutes.post('/assignments/:id/picked-up', async (c) => {
  const { p } = await currentRider(c);
  const id = param(c, 'id');
  return c.json(await inTx(c, async (tx) => {
    const a = await ownAssignment(c, tx, id, p.userId);
    await tx`UPDATE delivery_assignments SET status = 'out_for_delivery', updated_at = now() WHERE id = ${id}`;
    return transition(tx, codeSecret(c), a.seller_order_id as string, p, { to: 'out_for_delivery', note: 'Rider picked up the parcel' });
  }));
});

riderRoutes.post('/assignments/:id/delivered', async (c) => {
  const { p, r } = await currentRider(c);
  const id = param(c, 'id');
  const b = await body(c, z.object({ code: z.string().regex(/^\d{4,8}$/) }));
  return c.json(await inTx(c, async (tx) => {
    const a = await ownAssignment(c, tx, id, p.userId);
    return transition(tx, codeSecret(c), a.seller_order_id as string, p, { to: 'delivered', code: b.code, riderId: r.id as string });
  }));
});

riderRoutes.post('/assignments/:id/failed', async (c) => {
  const { p } = await currentRider(c);
  const id = param(c, 'id');
  const b = await body(c, z.object({ reason: z.enum(['customer_unreachable', 'customer_refused', 'wrong_address', 'customer_not_home', 'damaged', 'other']),
    note: z.string().max(300).optional() }));
  return c.json(await inTx(c, async (tx) => {
    const a = await ownAssignment(c, tx, id, p.userId);
    return transition(tx, codeSecret(c), a.seller_order_id as string, p, { to: 'delivery_failed', failedReason: b.reason, note: b.note });
  }));
});

// Live GPS tracking (flag live_gps_tracking, off by default) is not implemented yet; see KNOWN_LIMITATIONS.md.
