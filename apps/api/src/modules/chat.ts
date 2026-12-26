// Chat between a customer and a shop, and the switch for phone notifications.
// A conversation can be read by exactly two sides: its customer, and the people who work in that shop.
import { kindOf } from '../services/notice-kinds';
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppVars, Db, Principal } from '../env';
import { sha256Hex } from '../lib/crypto';
import { AppError, fail } from '../lib/errors';
import { pushHostAllowed } from '../lib/webpush';
import { flagGate, rateLimit } from '../middleware';
import { can, enqueueJob, notify, requireFlag, requireUser, sellerIdsOf, shopPeople } from '../services/core';
import { OFFICIAL_SELLER_ID } from './seller';
import { pushLink, vapidKeys } from '../services/push';
import { body, inTx, param } from './util';

export const chatRoutes = new Hono<{ Variables: AppVars }>();
chatRoutes.use('/chats', flagGate('chat'));
chatRoutes.use('/chats/*', flagGate('chat'));

const shopsOf = (p: Principal) => [...sellerIdsOf(p), ...(can(p, 'official_store.manage') ? [OFFICIAL_SELLER_ID] : [])];
/** The conversation and which side the reader is on. Anyone else gets "not found", never a hint that it exists. */
async function open(db: Db, p: Principal, id: string, lock = false) {
  if (!z.uuid().safeParse(id).success) fail('not_found', 'Conversation not found');
  const [c] = await db`SELECT c.*, s.owner_user_id, st.name AS store_name, st.slug AS store_slug, u.full_name FROM chats c
      JOIN sellers s ON s.id = c.seller_id JOIN stores st ON st.seller_id = s.id JOIN users u ON u.id = c.customer_id WHERE c.id = ${id} ${lock ? db`FOR UPDATE OF c` : db``}`;
  const customer = c?.customer_id === p.userId, shop = !!c && !customer && shopsOf(p).includes(c.seller_id as string);
  if (!customer && !shop) fail('not_found', 'Conversation not found');
  return { c: c!, shop };
}

chatRoutes.get('/chats', async (c) => {
  const p = requireUser(c.get('principal')), seller = c.req.query('sellerId'), db = c.get('db');
  if (seller) {
    if (!shopsOf(p).includes(seller)) fail('forbidden', 'You do not have access to this shop');
    return c.json({ chats: await db`SELECT c.id, u.full_name AS name, c.last_text, c.last_at, c.seller_unread AS unread, (c.blocked OR c.customer_blocked) AS blocked FROM chats c JOIN users u ON u.id = c.customer_id
        WHERE c.seller_id = ${seller} AND c.last_text IS NOT NULL ORDER BY c.last_at DESC LIMIT 100` });
  }
  return c.json({ chats: await db`SELECT c.id, st.name, st.slug, st.logo_key, c.last_text, c.last_at, c.customer_unread AS unread, (c.blocked OR c.customer_blocked) AS blocked FROM chats c JOIN stores st ON st.seller_id = c.seller_id
      WHERE c.customer_id = ${p.userId} AND c.last_text IS NOT NULL ORDER BY c.last_at DESC LIMIT 100` });
});

/** Opens (or finds) the customer's conversation with a shop. */
chatRoutes.post('/chats', rateLimit('chat-open', 30, 3600), async (c) => {
  const p = requireUser(c.get('principal')), b = await body(c, z.object({ storeSlug: z.string().max(120) })), db = c.get('db');
  const [s] = await db`SELECT s.id FROM stores st JOIN sellers s ON s.id = st.seller_id WHERE st.slug = ${b.storeSlug} AND s.status = 'approved'`;
  if (!s) fail('not_found', 'Shop not found');
  if (shopsOf(p).includes(s!.id as string)) fail('conflict', 'This is your own shop');
  const [r] = await db`INSERT INTO chats (seller_id, customer_id) VALUES (${s!.id as string}, ${p.userId}) ON CONFLICT (seller_id, customer_id) DO UPDATE SET seller_id = EXCLUDED.seller_id RETURNING id`;
  return c.json({ id: r.id }, 201);
});

/** Messages of one conversation; ?after=<id> gives only newer ones. Reading them marks this side as read. */
chatRoutes.get('/chats/:id', async (c) => {
  const p = requireUser(c.get('principal')), db = c.get('db'), id = param(c, 'id'), { c: ch, shop } = await open(db, p, id);
  const after = Math.max(0, Number(c.req.query('after') ?? 0) || 0);
  const rows = await db`SELECT * FROM (SELECT m.id, m.from_shop, m.body, m.created_at, pr.slug AS product_slug, pr.title_en, pr.title_ur,
        (SELECT ma.storage_key FROM product_media pm JOIN media_assets ma ON ma.id = pm.media_id WHERE pm.product_id = pr.id ORDER BY pm.sort_order LIMIT 1) AS product_image
      FROM chat_messages m LEFT JOIN products pr ON pr.id = m.product_id AND pr.deleted_at IS NULL WHERE m.chat_id = ${id} AND m.id > ${after} ORDER BY m.id DESC LIMIT 100) x ORDER BY id`;
  if (Number(shop ? ch.seller_unread : ch.customer_unread) > 0) await (shop ? db`UPDATE chats SET seller_unread = 0 WHERE id = ${id}` : db`UPDATE chats SET customer_unread = 0 WHERE id = ${id}`);
  return c.json({ messages: rows, shop, blocked: ch.blocked || ch.customer_blocked, blockedByMe: shop ? ch.blocked : ch.customer_blocked, name: shop ? ch.full_name : ch.store_name, storeSlug: ch.store_slug });
});

chatRoutes.post('/chats/:id', rateLimit('chat', 40, 300), async (c) => {
  const p = requireUser(c.get('principal')), id = param(c, 'id');
  const b = await body(c, z.object({ body: z.string().trim().min(1).max(1000), productSlug: z.string().max(200).optional() }));
  const r = await inTx(c, async (tx) => {
    const { c: ch, shop } = await open(tx, p, id, true);
    if (shop ? ch.blocked : ch.customer_blocked) fail('forbidden', shop ? 'You closed this conversation. Open it again to write.' : 'You blocked this shop. Unblock it to write.');
    if (ch.blocked || ch.customer_blocked) fail('forbidden', shop ? 'The customer has closed this conversation' : 'The shop has closed this conversation');
    const pr = b.productSlug ? (await tx`SELECT id FROM products WHERE slug = ${b.productSlug} AND seller_id = ${ch.seller_id as string} AND deleted_at IS NULL`)[0] : null;
    const [m] = await tx`INSERT INTO chat_messages (chat_id, from_shop, sender_id, body, product_id) VALUES (${id}, ${shop}, ${p.userId}, ${b.body}, ${pr?.id as string ?? null}) RETURNING id, from_shop, body, created_at`;
    const first = Number(shop ? ch.customer_unread : ch.seller_unread) === 0;
    await tx`UPDATE chats SET last_text = ${b.body.slice(0, 120)}, last_at = now(), customer_unread = customer_unread + ${shop ? 1 : 0}, seller_unread = seller_unread + ${shop ? 0 : 1} WHERE id = ${id}`;
    // one notification until the other side has read it, however many messages follow
    if (first) {
      const to = shop ? [ch.customer_id as string] : await shopPeople(tx, ch.seller_id as string);
      for (const u of to) await notify(tx, u, 'chat.message', (shop ? ch.store_name : ch.full_name) as string, b.body.slice(0, 120), { chatId: id, shop: !shop, sellerId: ch.seller_id });
    }
    return m;
  });
  return c.json({ message: r }, 201);
});

/** Each side can stop the conversation with somebody who bothers it, and open it again. Nobody can lift the other side's block. */
chatRoutes.post('/chats/:id/block', async (c) => {
  const p = requireUser(c.get('principal')), id = param(c, 'id'), b = await body(c, z.object({ blocked: z.boolean() }));
  const { shop } = await open(c.get('db'), p, id);
  const [r] = await (shop ? c.get('db')`UPDATE chats SET blocked = ${b.blocked} WHERE id = ${id} RETURNING blocked, customer_blocked`
    : c.get('db')`UPDATE chats SET customer_blocked = ${b.blocked} WHERE id = ${id} RETURNING blocked, customer_blocked`);
  return c.json({ blocked: r.blocked || r.customer_blocked, blockedByMe: b.blocked });
});

// ---------------------------------------------------------------- phone notifications
chatRoutes.get('/push/key', async (c) => c.json({ key: (await vapidKeys(c.get('db'), c.get('env'))).publicKey }));
const b64 = z.string().regex(/^[A-Za-z0-9_-]+$/);
chatRoutes.post('/push/subscribe', rateLimit('push', 20, 3600), async (c) => {
  const p = requireUser(c.get('principal'));
  const b = await body(c, z.object({ endpoint: z.string().max(1000), p256dh: b64.length(87), auth: b64.min(20).max(24) }));
  await requireFlag(c.get('db'), 'push_notifications');
  if (!pushHostAllowed(b.endpoint, c.get('env').APP_ENV === 'test')) fail('validation_failed', 'This browser is not supported for notifications');
  await inTx(c, async (tx) => {
    // a phone belongs to whoever signed in last on it
    await tx`INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (${p.userId}, ${b.endpoint}, ${b.p256dh}, ${b.auth})
        ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, fails = 0`;
    await tx`DELETE FROM push_subscriptions WHERE user_id = ${p.userId} AND id NOT IN (SELECT id FROM push_subscriptions WHERE user_id = ${p.userId} ORDER BY created_at DESC LIMIT 10)`;
  });
  return c.json({ ok: true }, 201);
});
chatRoutes.post('/push/unsubscribe', async (c) => {
  const b = await body(c, z.object({ endpoint: z.string().max(1000) }));   // the address itself is the secret; also used after logging out
  await c.get('db')`DELETE FROM push_subscriptions WHERE endpoint = ${b.endpoint}`;
  return c.json({ ok: true });
});
/** "Try it": a notification to the person's own phones. */
chatRoutes.post('/push/test', rateLimit('push-test', 5, 600), async (c) => {
  const p = requireUser(c.get('principal'));
  const [n] = await c.get('db')`INSERT INTO notifications (user_id, event, title, body, read_at) VALUES (${p.userId}, 'push.test', 'Zahi Bazaar', 'اطلاعات چل رہی ہیں۔ Notifications are working.', now()) RETURNING id`;
  await enqueueJob(c.get('db'), 'notification.deliver', { notificationId: n.id }, `notif:${n.id}`);
  return c.json({ ok: true });
});

// ---- The admin app on the phone: a key of its own, good for the titles of this person's news and nothing else ----
chatRoutes.post('/device-watch', rateLimit('device-watch', 20, 3600), async (c) => {
  const p = requireUser(c.get('principal')), db = c.get('db'), app = z.enum(['admin', 'seller', 'rider']).catch('admin').parse(((await c.req.json().catch(() => ({}))) as { app?: string }).app);
  const key = [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, '0')).join('');
  await db`INSERT INTO device_watch (user_id, key_hash, app) VALUES (${p.userId}, ${await sha256Hex(key)}, ${app})`;
  await db`DELETE FROM device_watch WHERE user_id = ${p.userId} AND id NOT IN (SELECT id FROM device_watch WHERE user_id = ${p.userId} ORDER BY created_at DESC LIMIT 5)`;
  return c.json({ key }, 201);
});
const watchKey = async (c: { req: { header(n: string): string | undefined } }) => sha256Hex((c.req.header('x-watch-key') ?? '').slice(0, 200));
/** What is new since the last time this phone asked. 401 = the key has ended: the app stops asking until somebody logs in again. */
chatRoutes.get('/device-watch/news', async (c) => {
  const db = c.get('db'), h = await watchKey(c);
  const rows = await db`WITH w AS (SELECT dw.id, dw.user_id, dw.seen_until, dw.app, coalesce(np.muted, '{}') AS muted FROM device_watch dw JOIN users u ON u.id = dw.user_id AND u.status = 'active' LEFT JOIN notification_preferences np ON np.user_id = dw.user_id WHERE dw.key_hash = ${h})
      SELECT w.id AS watch, w.app, w.muted, n.id, n.event, n.title, n.body, n.data, n.created_at::text AS at FROM w LEFT JOIN LATERAL
        (SELECT * FROM notifications n WHERE n.user_id = w.user_id AND n.read_at IS NULL AND n.created_at > greatest(w.seen_until, now() - interval '1 day') ORDER BY n.created_at LIMIT 20) n ON true ORDER BY n.created_at`;
  if (!rows.length) throw new AppError('unauthenticated', 'This phone has to log in again');
  const news = rows.filter((r) => r.id);
  if (news.length) await db`UPDATE device_watch SET seen_until = ${news[news.length - 1].at as string}::text::timestamptz WHERE id = ${rows[0].watch as string}`;
  // the shop's app and the rider's app ring for their own work only; what the same person buys for himself stays in the customer app
  const app = `${rows[0].app}:`, muted = rows[0].muted as string[];
  return c.json({ news: news.filter((n) => { const k = kindOf(n.event as string, (n.data ?? {}) as Record<string, unknown>); return k.startsWith(app) && !muted.includes(k); }).map((n) => ({ id: n.id, title: n.title, body: n.body, link: pushLink(n.event as string, (n.data ?? {}) as Record<string, unknown>), order: ['order.new', 'order.reminder', 'staff.orders', 'staff.late_orders', 'delivery.assigned'].includes(n.event as string) })) });
});
chatRoutes.post('/device-watch/stop', async (c) => { await c.get('db')`DELETE FROM device_watch WHERE key_hash = ${await watchKey(c)}`; return c.json({ ok: true }); });
