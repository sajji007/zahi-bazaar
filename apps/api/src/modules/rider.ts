// Zahi rider app (PWA) routes. A rider only ever sees and changes their own active assignments.
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppVars } from '../env';
import { AppError, fail } from '../lib/errors';
import { flagEnabled, notifyStaff, requireFlag, requireUser } from '../services/core';
import { cashLimit } from '../services/riders';
import { getSetting } from '../services/settings';
import { acct, balance } from '../services/ledger';
import { transition, withCodeLimit } from '../services/orders';
import { body, codeSecret, inTx, param, type C } from './util';

export const riderRoutes = new Hono<{ Variables: AppVars }>();

async function currentRider(c: C) {
  const p = requireUser(c.get('principal'));
  if (!p.grants.some((g) => g.role === 'rider')) throw new AppError('forbidden', 'Rider access only');
  const [r] = await c.get('db')`SELECT * FROM riders WHERE user_id = ${p.userId}`;
  if (!r || r.status !== 'active') fail('forbidden', 'Your rider account is not active');
  return { p, r };
}

/** Applying: what this person is now (nothing, waiting, refused, rider), and the towns that can be chosen. */
riderRoutes.get('/apply', async (c) => {
  const p = requireUser(c.get('principal')), db = c.get('db');
  const [r] = await db`SELECT status FROM riders WHERE user_id = ${p.userId}`;
  const [a] = await db`SELECT a.status, a.reason, a.created_at, ci.name_en AS city_name FROM rider_applications a JOIN cities ci ON ci.id = a.city_id WHERE a.user_id = ${p.userId} ORDER BY a.created_at DESC LIMIT 1`;
  return c.json({ rider: r?.status ?? null, application: a ?? null });
});
riderRoutes.post('/apply', async (c) => {
  const p = requireUser(c.get('principal')), db = c.get('db'), mine = `private/riders/${p.userId}/docs/`;
  await requireFlag(db, 'rider_registration');
  const b = await body(c, z.object({ cityId: z.string().uuid(), vehicle: z.enum(['Motorcycle', 'Rickshaw', 'Bicycle', 'Car', 'Walking']), idFront: z.string().max(200), idBack: z.string().max(200), note: z.string().trim().max(300).optional() }));
  if (!b.idFront.startsWith(mine) || !b.idBack.startsWith(mine)) fail('validation_failed', 'Shanakhti card ki dono taraf ki tasveer dalein');
  if (b.idFront === b.idBack) fail('validation_failed', 'Dono jagah ek hi tasveer hai. Ek samne ki aur ek pichli taraf ki dalein.');
  if (p.grants.some((g) => !g.sellerId && !['customer', 'rider'].includes(g.role))) fail('forbidden', 'Admin ya dukaan ka account rider nahi ban sakta');
  return c.json(await inTx(c, async (tx) => {
    const [city] = await tx`SELECT name_en FROM cities WHERE id = ${b.cityId} AND is_visible AND launch_state IN ('soft_launch','active')`;
    if (!city) fail('validation_failed', 'Zahi Bazaar abhi is sheher mein nahi khula');
    const [u] = await tx`SELECT full_name, phone FROM users WHERE id = ${p.userId} FOR UPDATE`;
    if (!u.phone) fail('validation_failed', 'Pehle apne account mein mobile number likhein');
    if ((await tx`SELECT 1 FROM riders WHERE user_id = ${p.userId}`).length) fail('conflict', 'You are already a rider');
    if ((await tx`SELECT 1 FROM rider_applications WHERE user_id = ${p.userId} AND status = 'pending'`).length) fail('conflict', 'Your application is already being checked');
    const [a] = await tx`INSERT INTO rider_applications (user_id, city_id, vehicle, id_front, id_back, note) VALUES (${p.userId}, ${b.cityId}, ${b.vehicle}, ${b.idFront}, ${b.idBack}, ${b.note ?? null}) RETURNING id`;
    await notifyStaff(tx, 'alert_riders', 'riders.manage', 'Rider ki darkhwast', `${u.full_name}, ${city.name_en}`, '/admin/people');
    return { id: a.id, status: 'pending' };
  }), 201);
});

riderRoutes.get('/me', async (c) => {
  const { r } = await currentRider(c);
  const [d] = await c.get('db')`SELECT count(*) FILTER (WHERE status = 'delivered')::int AS done, count(*) FILTER (WHERE status = 'failed')::int AS failed FROM delivery_assignments
      WHERE assignee_user_id = ${r.user_id as string} AND assignee_type = 'rider' AND updated_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Karachi') AT TIME ZONE 'Asia/Karachi'`;
  const [who] = await c.get('db')`SELECT u.full_name, ci.name_en AS city_name FROM users u, cities ci WHERE u.id = ${r.user_id as string} AND ci.id = ${r.city_id as string}`;
  return c.json({ rider: { ...r, ...who }, cashInHand: await balance(c.get('db'), acct.riderCash(r.id as string)), today: d,
    pay: await flagEnabled(c.get('db'), 'rider_pay') ? { owed: await balance(c.get('db'), acct.riderPay(r.id as string)), each: Number(r.pay_per_delivery ?? await getSetting(c.get('db'), 'rider.pay_per_delivery', {}, 0)) } : null,
    cashLimit: await cashLimit(c.get('db'), r) });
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
  const rows = await c.get('db')`SELECT da.id, da.status, da.created_at, sh.id AS shipment_id, sh.cod_amount, so.id AS seller_order_id, so.sub_number, so.order_id,
        so.status AS order_status, st.name AS store_name, st.pickup_address, s.contact_phone AS store_phone, s.latitude AS store_lat, s.longitude AS store_lng,
        (SELECT coalesce(json_agg(json_build_object('title', oi.title_snapshot, 'qty', oi.qty)), '[]') FROM order_items oi WHERE oi.seller_order_id = so.id) AS items, o.address_snapshot AS drop_address
      FROM delivery_assignments da JOIN shipments sh ON sh.id = da.shipment_id JOIN seller_orders so ON so.id = sh.seller_order_id
      JOIN orders o ON o.id = so.order_id JOIN stores st ON st.id = so.store_id JOIN sellers s ON s.id = so.seller_id
     WHERE da.assignee_user_id = ${p.userId} AND da.assignee_type = 'rider' AND da.status IN ('assigned','picked_up','out_for_delivery')
     ORDER BY o.placed_at, o.id, da.created_at`;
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
  const own = await inTx(c, (tx) => ownAssignment(c, tx, id, p.userId));
  return c.json(await withCodeLimit(c.get('db'), own.seller_order_id as string, p.userId, () => inTx(c, async (tx) => {
    const a = await ownAssignment(c, tx, id, p.userId);
    return transition(tx, codeSecret(c), a.seller_order_id as string, p, { to: 'delivered', code: b.code, riderId: r.id as string });
  })));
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
