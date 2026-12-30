// Customer endpoints: addresses, cart, checkout, orders, returns, reviews, wishlist, support, notifications.
import { KINDS } from '../services/notice-kinds';
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppVars } from '../env';
import { fail } from '../lib/errors';
import { quoteOrPlace } from '../services/checkout';
import { flagEnabled, notifyStaff, requireFlag, requireUser } from '../services/core';
import { normalizePhone } from '../services/auth';
import { deliveryCode, transition, type SubStatus } from '../services/orders';
import { requestReturn } from '../services/finance';
import { getSetting } from '../services/settings';
import { flagGate, rateLimit } from '../middleware';
import { body, codeSecret, inTx, page, param, type C } from './util';

export const customerRoutes = new Hono<{ Variables: AppVars }>();
customerRoutes.use('/reviews', flagGate('product_reviews'));
customerRoutes.use('/reviews/*', flagGate('product_reviews'));
customerRoutes.use('/wishlist', flagGate('wishlist'));
customerRoutes.use('/wishlist/*', flagGate('wishlist'));
customerRoutes.use('/support/*', flagGate('customer_support'));
const method = z.enum(['seller_delivery', 'zahi_rider', 'courier', 'pickup']);

// ---------------------------------------------------------------- addresses
const addressSchema = z.object({
  label: z.enum(['home', 'office', 'other']).default('home'), recipientName: z.string().trim().min(2).max(80),
  phone: z.string().max(20), cityId: z.string().uuid(), areaId: z.string().uuid().nullable().optional(),
  line1: z.string().trim().min(3).max(200), landmark: z.string().max(120).optional(), postalCode: z.string().max(10).optional(),
  latitude: z.number().min(-90).max(90).optional(), longitude: z.number().min(-180).max(180).optional(), isDefault: z.boolean().optional(),
});

customerRoutes.get('/me/addresses', async (c) => {
  const p = requireUser(c.get('principal'));
  return c.json({ addresses: await c.get('db')`SELECT a.*, ci.name_en AS city_name, ar.name_en AS area_name FROM addresses a
      JOIN cities ci ON ci.id = a.city_id LEFT JOIN areas ar ON ar.id = a.area_id WHERE a.user_id = ${p.userId} ORDER BY a.is_default DESC, a.created_at` });
});

customerRoutes.post('/me/addresses', async (c) => {
  const p = requireUser(c.get('principal'));
  const b = await body(c, addressSchema);
  const id = await inTx(c, async (tx) => {
    if (b.areaId) { const [a] = await tx`SELECT 1 FROM areas WHERE id = ${b.areaId} AND city_id = ${b.cityId}`; if (!a) fail('validation_failed', 'Area does not belong to this city'); }
    const max = Number(await getSetting(tx, 'customer.max_addresses', {}, 10));
    const [{ n }] = await tx`SELECT count(*)::int AS n FROM addresses WHERE user_id = ${p.userId}`;
    if (n >= max) fail('validation_failed', `You can save up to ${max} addresses. Delete an old one first.`);
    if (b.isDefault) await tx`UPDATE addresses SET is_default = false WHERE user_id = ${p.userId}`;
    const [r] = await tx`INSERT INTO addresses (user_id, label, recipient_name, phone, city_id, area_id, line1, landmark, postal_code, latitude, longitude, is_default)
      VALUES (${p.userId}, ${b.label}, ${b.recipientName}, ${normalizePhone(b.phone)}, ${b.cityId}, ${b.areaId ?? null}, ${b.line1}, ${b.landmark ?? null},
              ${b.postalCode ?? null}, ${b.latitude ?? null}, ${b.longitude ?? null}, ${b.isDefault ?? false}) RETURNING id`;
    return r.id;
  });
  return c.json({ id }, 201);
});

customerRoutes.put('/me/addresses/:id', async (c) => {
  const p = requireUser(c.get('principal')), id = param(c, 'id'), b = await body(c, addressSchema);
  await requireFlag(c.get('db'), 'address_edit');
  await inTx(c, async (tx) => {
    if (b.areaId) { const [a] = await tx`SELECT 1 FROM areas WHERE id = ${b.areaId} AND city_id = ${b.cityId}`; if (!a) fail('validation_failed', 'Area does not belong to this city'); }
    const [r] = await tx`UPDATE addresses SET label = ${b.label}, recipient_name = ${b.recipientName}, phone = ${normalizePhone(b.phone)}, city_id = ${b.cityId}, area_id = ${b.areaId ?? null}, line1 = ${b.line1},
        landmark = ${b.landmark ?? null}, postal_code = ${b.postalCode ?? null}, latitude = ${b.latitude ?? null}, longitude = ${b.longitude ?? null} WHERE id = ${id} AND user_id = ${p.userId} RETURNING id`;
    if (!r) fail('not_found', 'Address not found');
    if (b.isDefault) await tx`UPDATE addresses SET is_default = (id = ${id}) WHERE user_id = ${p.userId}`;
  });
  return c.json({ ok: true });
});

customerRoutes.delete('/me/addresses/:id', async (c) => {
  const p = requireUser(c.get('principal'));
  await c.get('db')`DELETE FROM addresses WHERE id = ${param(c, 'id')} AND user_id = ${p.userId}`;
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- cart (signed-in; guests keep the cart on the device)
customerRoutes.get('/cart', async (c) => {
  const p = requireUser(c.get('principal'));
  const items = await c.get('db')`
    SELECT ci.variant_id, ci.qty, ci.delivery_method, v.sku, v.options, v.price, v.sale_price, p.title_en, p.title_ur, p.slug,
           st.name AS store_name, s.id AS seller_id, greatest(0, i.on_hand - i.reserved) AS available,
           (p.status = 'published' AND s.status = 'approved' AND v.is_active AND p.category_id NOT IN (SELECT zb_categories_off())) AS purchasable
      FROM carts ca JOIN cart_items ci ON ci.cart_id = ca.id JOIN product_variants v ON v.id = ci.variant_id
      JOIN products p ON p.id = v.product_id JOIN sellers s ON s.id = p.seller_id JOIN stores st ON st.id = p.store_id
      LEFT JOIN inventory i ON i.variant_id = v.id
     WHERE ca.user_id = ${p.userId} ORDER BY st.name, ci.added_at`;
  return c.json({ items });
});

customerRoutes.put('/cart/items', async (c) => {
  const p = requireUser(c.get('principal'));
  const b = await body(c, z.object({ variantId: z.string().uuid(), qty: z.number().int().min(0).max(1000), method: method.optional() }));
  await inTx(c, async (tx) => {
    const [cart] = await tx`INSERT INTO carts (user_id) VALUES (${p.userId}) ON CONFLICT (user_id) DO UPDATE SET updated_at = now() RETURNING id`;
    if (b.qty === 0) { await tx`DELETE FROM cart_items WHERE cart_id = ${cart.id as string} AND variant_id = ${b.variantId}`; return; }
    const [v] = await tx`SELECT 1 FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = ${b.variantId} AND v.is_active AND p.status = 'published'`;
    if (!v) fail('not_found', 'Product is not available');
    await tx`INSERT INTO cart_items (cart_id, variant_id, qty, delivery_method) VALUES (${cart.id as string}, ${b.variantId}, ${b.qty}, ${b.method ?? null})
             ON CONFLICT (cart_id, variant_id) DO UPDATE SET qty = EXCLUDED.qty, delivery_method = coalesce(EXCLUDED.delivery_method, cart_items.delivery_method)`;
  });
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- checkout
const checkoutSchema = z.object({
  idempotencyKey: z.string().min(8).max(100).optional(),
  addressId: z.string().uuid().optional(),
  guest: z.object({ name: z.string().trim().min(2).max(80), phone: z.string().max(20), cityId: z.string().uuid(),
    areaId: z.string().uuid().nullable().optional(), line1: z.string().trim().min(3).max(200), landmark: z.string().max(120).optional() }).optional(),
  items: z.array(z.object({ variantId: z.string().uuid(), qty: z.number().int().min(1).max(1000), method })).min(1).max(50),
  paymentMethod: z.enum(['cod', 'pay_at_pickup', 'bank_transfer']),
  couponCode: z.string().max(40).nullable().optional(), autoCoupon: z.boolean().optional(), useCoins: z.boolean().optional(),
});

customerRoutes.post('/checkout/quote', async (c) => {
  const b = await body(c, checkoutSchema);
  return c.json(await quoteOrPlace(c.get('db'), c.get('principal'), { ...b, idempotencyKey: b.idempotencyKey ?? 'quote' }, false));
});

customerRoutes.post('/checkout/place', rateLimit('checkout', 10, 3600), async (c) => {
  const b = await body(c, checkoutSchema);
  const key = c.req.header('idempotency-key') ?? b.idempotencyKey;
  if (!key || key.length < 8) fail('bad_request', 'An Idempotency-Key is required to place an order');
  const r = await quoteOrPlace(c.get('db'), c.get('principal'), { ...b, idempotencyKey: key! }, true);
  return c.json(r, 201);
});

// ---------------------------------------------------------------- orders
customerRoutes.get('/orders', async (c) => {
  const p = requireUser(c.get('principal'));
  const { limit, offset } = page(c);
  const rows = await c.get('db')`SELECT id, order_number, status, grand_total, payment_method, placed_at,
      (SELECT count(*)::int FROM seller_orders so WHERE so.order_id = o.id) AS shipments,
      (SELECT array_agg(so.status ORDER BY so.sub_number) FROM seller_orders so WHERE so.order_id = o.id) AS shipment_statuses,
      (SELECT string_agg(DISTINCT st.name, ', ') FROM seller_orders so JOIN stores st ON st.id = so.store_id WHERE so.order_id = o.id) AS stores,
      (SELECT array_agg(oi.title_snapshot ORDER BY oi.id) FROM order_items oi JOIN seller_orders so ON so.id = oi.seller_order_id WHERE so.order_id = o.id) AS item_titles,
      (SELECT ma.storage_key FROM order_items oi JOIN seller_orders so ON so.id = oi.seller_order_id
         JOIN product_media pm ON pm.product_id = oi.product_id JOIN media_assets ma ON ma.id = pm.media_id
        WHERE so.order_id = o.id ORDER BY oi.id, pm.sort_order LIMIT 1) AS image_key
      FROM orders o WHERE customer_id = ${p.userId} ORDER BY placed_at DESC LIMIT ${limit} OFFSET ${offset}`;
  return c.json({ orders: rows });
});

/** Everything one order's page needs. Callers must already have checked that the asker owns the order. */
async function orderView(c: C, o: Record<string, unknown>, showCode = true) {
  const db = c.get('db');
  const subs = await db`SELECT so.id, so.sub_number, so.status, (SELECT pay.status FROM payments pay WHERE pay.seller_order_id = so.id ORDER BY pay.created_at DESC LIMIT 1) AS payment_status,
                               (SELECT pay.provider_ref FROM payments pay WHERE pay.seller_order_id = so.id ORDER BY pay.created_at DESC LIMIT 1) AS payment_ref, so.delivery_method, so.items_total, so.shipping_charge, so.seller_discount,
                               so.platform_discount, so.tax_amount, so.cod_amount, st.name AS store_name, st.slug AS store_slug, st.pickup_address, sl.shop_address,
                               sl.contact_phone AS store_phone,
                               sh.tracking_number, cp.name AS courier_name, cp.tracking_url_template
                          FROM seller_orders so JOIN stores st ON st.id = so.store_id JOIN sellers sl ON sl.id = so.seller_id
                          LEFT JOIN shipments sh ON sh.seller_order_id = so.id LEFT JOIN courier_providers cp ON cp.id = sh.courier_provider_id
                         WHERE so.order_id = ${o.id as string} ORDER BY so.sub_number`;
  const items = await db`SELECT oi.id, oi.seller_order_id, oi.title_snapshot, oi.options_snapshot, oi.unit_price, oi.qty, oi.line_total,
                                oi.discount_amount, oi.cancelled_qty, oi.returned_qty, p.slug,
                                p.returnable AND c.returns_allowed AS returnable, c.return_window_days,
                                EXISTS (SELECT 1 FROM reviews r WHERE r.order_item_id = oi.id) AS reviewed
                           FROM order_items oi JOIN products p ON p.id = oi.product_id JOIN categories c ON c.id = p.category_id
                          WHERE oi.seller_order_id IN (SELECT id FROM seller_orders WHERE order_id = ${o.id as string})`;
  const events = await db`SELECT seller_order_id, to_status, event, note, created_at FROM order_events WHERE order_id = ${o.id as string} ORDER BY created_at`;
  const returns = await db`SELECT r.seller_order_id, r.status, r.reason, r.seller_response, r.support_note, r.created_at, rf.amount AS refund_amount, rf.status AS refund_status
                             FROM return_requests r LEFT JOIN refunds rf ON rf.return_id = r.id WHERE r.seller_order_id = ANY(${subs.map((s) => s.id as string)}::uuid[]) ORDER BY r.created_at DESC`;
  // The customer gives this code to the delivery person / at the counter. It is derived, never stored.
  const withCodes = await Promise.all(subs.map(async (s) => ({
    ...s,
    codeAfterLogin: !showCode && !['delivered', 'completed', 'cancelled', 'refunded', 'returned'].includes(s.status as string) && s.delivery_method !== 'courier',
    confirmationCode: !showCode || ['delivered', 'completed', 'cancelled', 'refunded', 'returned'].includes(s.status as string) || s.delivery_method === 'courier'
      ? null : await deliveryCode(codeSecret(c), s.id as string, s.delivery_method === 'pickup' ? 'pickup' : 'delivery'),
  })));
  return { order: o, sellerOrders: withCodes, items, events, returns };
}

customerRoutes.get('/orders/:id', async (c) => {
  const p = requireUser(c.get('principal'));
  const [o] = await c.get('db')`SELECT * FROM orders WHERE id = ${param(c, 'id')} AND customer_id = ${p.userId}`;
  if (!o) fail('not_found', 'Order not found');
  return c.json(await orderView(c, o));
});

/** "Order again": what of this order can still be bought today, at today's price. The cart asks for a fresh quote anyway. */
customerRoutes.get('/orders/:id/again', async (c) => {
  const p = requireUser(c.get('principal')), db = c.get('db'), id = param(c, 'id');
  const [o] = await db`SELECT id FROM orders WHERE id = ${id} AND customer_id = ${p.userId}`;
  if (!o) fail('not_found', 'Order not found');
  const rows = await db`SELECT oi.variant_id, oi.title_snapshot, sum(oi.qty)::int AS qty, min(so.delivery_method) AS method, pr.title_en, pr.title_ur, pr.slug, coalesce(v.sale_price, v.price) AS price,
        v.options, st.name AS store_name, st.slug AS store_slug, greatest(0, coalesce(i.on_hand - i.reserved, 0)) AS available,
        (SELECT m.storage_key FROM product_media pm JOIN media_assets m ON m.id = pm.media_id WHERE pm.product_id = pr.id ORDER BY pm.sort_order LIMIT 1) AS image,
        (pr.status = 'published' AND pr.deleted_at IS NULL AND v.is_active AND st.is_active AND s.status = 'approved' AND pr.category_id NOT IN (SELECT zb_categories_off())) AS on_sale
      FROM order_items oi JOIN seller_orders so ON so.id = oi.seller_order_id JOIN product_variants v ON v.id = oi.variant_id JOIN products pr ON pr.id = oi.product_id
      JOIN sellers s ON s.id = so.seller_id JOIN stores st ON st.id = so.store_id LEFT JOIN inventory i ON i.variant_id = v.id
     WHERE so.order_id = ${id} GROUP BY oi.variant_id, oi.title_snapshot, pr.id, v.id, st.id, s.id, i.on_hand, i.reserved`;
  const ok = rows.filter((r) => r.on_sale && Number(r.available) > 0);
  return c.json({ missing: rows.filter((r) => !ok.includes(r)).map((r) => r.title_snapshot),
    lines: ok.map((r) => ({ variantId: r.variant_id, qty: Math.min(Number(r.qty), Number(r.available), 100), method: r.method, title: r.title_en, titleUr: r.title_ur, slug: r.slug,
      unitPrice: Number(r.price), storeName: r.store_name, storeSlug: r.store_slug, image: r.image, options: r.options })) });
});

/** Order tracking without an account: the order number and the mobile number it was placed with, both together. */
customerRoutes.post('/orders/track', rateLimit('track', 60, 900), async (c) => {
  const b = await body(c, z.object({ orderNumber: z.string().trim().min(5).max(40), phone: z.string().max(20) }));
  const phone = normalizePhone(b.phone);
  const [o] = await c.get('db')`SELECT id, order_number, status, grand_total, items_total, shipping_total, discount_total, payment_method, placed_at,
        guest_contact, address_snapshot, customer_id FROM orders WHERE order_number = ${b.orderNumber.toUpperCase()}`;
  const phones = [(o?.guest_contact as { phone?: string } | null)?.phone, (o?.address_snapshot as { phone?: string } | null)?.phone]
    .filter((x): x is string => !!x).map((x) => { try { return normalizePhone(x); } catch { return ''; } });
  // one answer for "no such order" and "wrong number", so order numbers cannot be tested one by one
  if (!o || !phones.includes(phone)) fail('not_found', 'No order was found with this order number and mobile number');
  const { guest_contact: _g, address_snapshot: _a, customer_id: owner, ...safe } = o;
  // The shop and the rider know this number and this mobile too, so the delivery code of a customer with an account is shown only after his login.
  return c.json(await orderView(c, safe, !owner || owner === c.get('principal')?.userId));
});

customerRoutes.post('/orders/sub/:soId/cancel', async (c) => {
  const p = requireUser(c.get('principal'));
  const soId = param(c, 'soId');
  const b = await body(c, z.object({ reason: z.string().max(300).optional() }));
  return c.json(await inTx(c, async (tx) => {
    const [so] = await tx`SELECT so.status FROM seller_orders so JOIN orders o ON o.id = so.order_id WHERE so.id = ${soId} AND o.customer_id = ${p.userId}`;
    if (!so) fail('not_found', 'Order not found');
    const until = await getSetting<string>(tx, 'marketplace.customer_cancel_until', {}, 'confirmed');
    if (!(until === 'pending' ? ['pending'] : ['pending', 'confirmed']).includes(so.status as string)) fail('invalid_transition', 'This order can no longer be cancelled from the app. Please contact support.');
    return transition(tx, codeSecret(c), soId, p, { to: 'cancelled' as SubStatus, note: b.reason ?? 'Cancelled by customer' });
  }));
});

/** Bank transfer: the customer writes the transaction number of his payment; finance checks it against the bank account. */
customerRoutes.post('/orders/:id/payment-reference', rateLimit('payref', 20, 3600), async (c) => {
  const p = requireUser(c.get('principal')), id = param(c, 'id');
  const b = await body(c, z.object({ reference: z.string().trim().min(4).max(60).regex(/^[A-Za-z0-9 ._/-]+$/, 'Use the letters and numbers shown on the bank receipt') }));
  const rows = await c.get('db')`UPDATE payments pay SET provider_ref = ${b.reference}, updated_at = now() FROM orders o
     WHERE pay.order_id = o.id AND o.id = ${id} AND o.customer_id = ${p.userId} AND pay.method = 'bank_transfer' AND pay.status = 'awaiting_verification' RETURNING pay.id`;
  if (!rows.length) fail('not_found', 'This order has no bank payment waiting');
  return c.json({ ok: true });
});

customerRoutes.post('/orders/sub/:soId/returns', async (c) => {
  const p = requireUser(c.get('principal'));
  const b = await body(c, z.object({
    reason: z.string().min(3).max(200), details: z.string().max(1000).optional(), resolution: z.enum(['refund', 'replacement']).optional(),
    imageKeys: z.array(z.string().max(200)).max(6).optional(), items: z.array(z.object({ orderItemId: z.string().uuid(), qty: z.number().int().min(1) })).min(1),
  }));
  for (const k of b.imageKeys ?? []) if (!k.startsWith(`public/reviews/${p.userId}/`)) fail('validation_failed', 'Please upload the photo again');
  const id = await inTx(c, (tx) => requestReturn(tx, p, param(c, 'soId'), b));
  return c.json({ returnId: id }, 201);
});

// ---------------------------------------------------------------- reviews (verified purchases only)
customerRoutes.post('/reviews', async (c) => {
  const p = requireUser(c.get('principal'));
  const b = await body(c, z.object({ orderItemId: z.string().uuid(), productRating: z.number().int().min(1).max(5),
    sellerRating: z.number().int().min(1).max(5).optional(), deliveryRating: z.number().int().min(1).max(5).optional(),
    body: z.string().max(2000).optional(), imageKeys: z.array(z.string().max(200)).max(5).optional() }));
  for (const k of b.imageKeys ?? []) if (!k.startsWith(`public/reviews/${p.userId}/`)) fail('validation_failed', 'Please upload the review photo again');
  const id = await inTx(c, async (tx) => {
    const [it] = await tx`SELECT oi.product_id, so.seller_id, so.status, so.store_id FROM order_items oi JOIN seller_orders so ON so.id = oi.seller_order_id
                            JOIN orders o ON o.id = so.order_id WHERE oi.id = ${b.orderItemId} AND o.customer_id = ${p.userId}`;
    if (!it) fail('not_found', 'Purchase not found');
    if (await flagEnabled(tx, 'block_own_reviews') && (await tx`SELECT 1 FROM user_roles WHERE user_id = ${p.userId} AND seller_id = ${it.seller_id as string}
        UNION ALL SELECT 1 FROM sellers WHERE id = ${it.seller_id as string} AND owner_user_id = ${p.userId}`).length) fail('forbidden', 'You cannot review your own shop');
    if (b.sellerRating && !(await flagEnabled(tx, 'seller_reviews'))) b.sellerRating = undefined;
    if (!['delivered', 'completed'].includes(it.status as string)) fail('invalid_transition', 'You can review after the order is delivered');
    const [r] = await tx`INSERT INTO reviews (order_item_id, product_id, seller_id, user_id, product_rating, seller_rating, delivery_rating, body, image_keys)
      VALUES (${b.orderItemId}, ${it.product_id as string}, ${it.seller_id as string}, ${p.userId}, ${b.productRating}, ${b.sellerRating ?? null},
              ${b.deliveryRating ?? null}, ${b.body ?? null}, ${b.imageKeys ?? []}::text[]) RETURNING id`;
    await tx`UPDATE products SET rating_count = rating_count + 1,
               rating_avg = round(((rating_avg * rating_count) + ${b.productRating}) / (rating_count + 1), 2) WHERE id = ${it.product_id as string}`;
    if (b.sellerRating) await tx`UPDATE stores SET rating_count = rating_count + 1,
               rating_avg = round(((rating_avg * rating_count) + ${b.sellerRating}) / (rating_count + 1), 2) WHERE id = ${it.store_id as string}`;
    return r.id;
  });
  return c.json({ id }, 201);
});

customerRoutes.post('/reviews/:id/report', async (c) => {
  const p = requireUser(c.get('principal'));
  const b = await body(c, z.object({ reason: z.string().min(3).max(300) }));
  const [r] = await c.get('db')`INSERT INTO review_reports (review_id, reporter_id, reason) SELECT id, ${p.userId}, ${b.reason} FROM reviews WHERE id = ${param(c, 'id')} AND status = 'published'
      ON CONFLICT (review_id, reporter_id) DO NOTHING RETURNING id`;
  if (r) await notifyStaff(c.get('db'), 'alert_reviews', 'products.moderate', 'Aik raaye ki shikayat', b.reason, '/admin/reviews');
  return c.json({ ok: true }, 201);
});

// ---------------------------------------------------------------- wishlist
customerRoutes.get('/wishlist', async (c) => {
  const p = requireUser(c.get('principal'));
  return c.json({ items: await c.get('db')`SELECT p.id, p.slug, p.title_en, p.title_ur, p.status = 'published' AND p.deleted_at IS NULL AS available, st.name AS store_name,
        (SELECT min(zb_unit_price(v.id, v.price, v.sale_price)) FROM product_variants v WHERE v.product_id = p.id AND v.is_active) AS price,
        (SELECT ma.storage_key FROM product_media pm JOIN media_assets ma ON ma.id = pm.media_id WHERE pm.product_id = p.id ORDER BY pm.sort_order LIMIT 1) AS image_key
      FROM wishlists w JOIN products p ON p.id = w.product_id JOIN stores st ON st.id = p.store_id WHERE w.user_id = ${p.userId} ORDER BY w.created_at DESC` });
});
customerRoutes.put('/wishlist/:productId', async (c) => {
  const p = requireUser(c.get('principal'));
  await c.get('db')`INSERT INTO wishlists (user_id, product_id, price_seen) VALUES (${p.userId}, ${param(c, 'productId')}, (SELECT min(zb_unit_price(v.id, v.price, v.sale_price)) FROM product_variants v WHERE v.product_id = ${param(c, 'productId')} AND v.is_active)) ON CONFLICT DO NOTHING`;
  return c.json({ ok: true });
});
customerRoutes.delete('/wishlist/:productId', async (c) => {
  const p = requireUser(c.get('principal'));
  await c.get('db')`DELETE FROM wishlists WHERE user_id = ${p.userId} AND product_id = ${param(c, 'productId')}`;
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- support
customerRoutes.post('/support/tickets', rateLimit('ticket', 10, 3600), async (c) => {
  const p = requireUser(c.get('principal'));
  const b = await body(c, z.object({ category: z.enum(['order', 'seller', 'delivery', 'refund', 'dispute', 'account', 'other']),
    subject: z.string().trim().min(3).max(150), message: z.string().trim().min(3).max(3000), orderId: z.string().uuid().optional() }));
  const r = await inTx(c, async (tx) => {
    let cityId: string | null = null;
    if (b.orderId) {
      const [o] = await tx`SELECT dest_city_id FROM orders WHERE id = ${b.orderId} AND customer_id = ${p.userId}`;
      if (!o) fail('not_found', 'Order not found');
      cityId = o.dest_city_id as string;
    }
    const num = `ZB-T${Date.now().toString(36).toUpperCase()}`;
    const [t] = await tx`INSERT INTO support_tickets (ticket_number, opened_by, category, order_id, city_id, subject, priority)
                         VALUES (${num}, ${p.userId}, ${b.category}, ${b.orderId ?? null}, ${cityId}, ${b.subject}, ${['refund', 'dispute'].includes(b.category) ? 'high' : 'normal'}) RETURNING id, ticket_number`;
    await tx`INSERT INTO ticket_messages (ticket_id, author_id, body) VALUES (${t.id as string}, ${p.userId}, ${b.message})`;
    await notifyStaff(tx, 'alert_support', 'support.handle', 'Madad ki darkhwast', `${b.subject}`, '/admin/support');
    return t;
  });
  return c.json(r, 201);
});

customerRoutes.get('/support/tickets', async (c) => {
  const p = requireUser(c.get('principal'));
  return c.json({ tickets: await c.get('db')`SELECT id, ticket_number, category, subject, status, created_at, updated_at FROM support_tickets
                                              WHERE opened_by = ${p.userId} ORDER BY created_at DESC LIMIT 50` });
});

customerRoutes.get('/support/tickets/:id', async (c) => {
  const p = requireUser(c.get('principal'));
  const db = c.get('db');
  const [t] = await db`SELECT * FROM support_tickets WHERE id = ${param(c, 'id')} AND opened_by = ${p.userId}`;
  if (!t) fail('not_found', 'Ticket not found');
  // internal staff notes are never returned to the customer
  const messages = await db`SELECT id, author_id = ${p.userId} AS mine, body, created_at FROM ticket_messages
                             WHERE ticket_id = ${t.id as string} AND NOT is_internal ORDER BY created_at`;
  return c.json({ ticket: t, messages });
});

customerRoutes.post('/support/tickets/:id/messages', async (c) => {
  const p = requireUser(c.get('principal'));
  const b = await body(c, z.object({ body: z.string().trim().min(1).max(3000) }));
  const db = c.get('db');
  const [t] = await db`SELECT id, status FROM support_tickets WHERE id = ${param(c, 'id')} AND opened_by = ${p.userId}`;
  if (!t) fail('not_found', 'Ticket not found');
  if (t.status === 'closed') fail('conflict', 'This ticket is closed. Please open a new one.');
  await db`INSERT INTO ticket_messages (ticket_id, author_id, body) VALUES (${t.id as string}, ${p.userId}, ${b.body})`;
  await notifyStaff(db, 'alert_support', 'support.handle', 'Shikayat par naya jawab', b.body, '/admin/support');
  await db`UPDATE support_tickets SET status = CASE WHEN status = 'waiting_customer' THEN 'assigned' ELSE status END, updated_at = now() WHERE id = ${t.id as string}`;
  return c.json({ ok: true }, 201);
});

// ---------------------------------------------------------------- notifications + devices
customerRoutes.get('/notifications', async (c) => {
  const p = requireUser(c.get('principal'));
  const { limit, offset } = page(c);
  return c.json({ notifications: await c.get('db')`SELECT id, event, title, body, data, read_at, created_at FROM notifications
      WHERE user_id = ${p.userId} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}` });
});
customerRoutes.get('/notifications/unread', async (c) => {
  const p = requireUser(c.get('principal'));
  const [r] = await c.get('db')`SELECT count(*)::int AS n FROM notifications WHERE user_id = ${p.userId} AND read_at IS NULL`;
  return c.json({ unread: r.n });
});
customerRoutes.post('/notifications/read-all', async (c) => {
  const p = requireUser(c.get('principal'));
  await c.get('db')`UPDATE notifications SET read_at = now() WHERE user_id = ${p.userId} AND read_at IS NULL`;
  return c.json({ ok: true });
});
/** Which kinds of news may ring on this person's phones, app by app. */
customerRoutes.get('/notifications/kinds', async (c) => {
  const p = requireUser(c.get('principal')), app = z.enum(['admin', 'seller', 'rider', 'customer']).catch('customer').parse(c.req.query('app'));
  const [np] = await c.get('db')`SELECT muted FROM notification_preferences WHERE user_id = ${p.userId}`, muted = (np?.muted as string[] | undefined) ?? [];
  return c.json({ app, kinds: KINDS[app].map((k) => ({ key: k, on: !muted.includes(`${app}:${k}`) })) });
});
customerRoutes.put('/notifications/kinds', async (c) => {
  const p = requireUser(c.get('principal')), b = await body(c, z.object({ app: z.enum(['admin', 'seller', 'rider', 'customer']), key: z.string().max(40), on: z.boolean() }));
  if (!KINDS[b.app].includes(b.key)) fail('validation_failed', 'Unknown kind of notification');
  const k = `${b.app}:${b.key}`;
  await c.get('db')`INSERT INTO notification_preferences (user_id, muted) VALUES (${p.userId}, ${b.on ? [] : [k]}::text[])
    ON CONFLICT (user_id) DO UPDATE SET muted = CASE WHEN ${b.on} THEN array_remove(notification_preferences.muted, ${k}) ELSE array_append(array_remove(notification_preferences.muted, ${k}), ${k}) END, updated_at = now()`;
  return c.json({ ok: true });
});
customerRoutes.put('/notifications/preferences', async (c) => {
  const p = requireUser(c.get('principal'));
  const b = await body(c, z.object({ push: z.boolean(), email: z.boolean(), sms: z.boolean(), whatsapp: z.boolean(), marketingConsent: z.boolean() }));
  await c.get('db')`INSERT INTO notification_preferences (user_id, push, email, sms, whatsapp, marketing_consent)
    VALUES (${p.userId}, ${b.push}, ${b.email}, ${b.sms}, ${b.whatsapp}, ${b.marketingConsent})
    ON CONFLICT (user_id) DO UPDATE SET push = EXCLUDED.push, email = EXCLUDED.email, sms = EXCLUDED.sms, whatsapp = EXCLUDED.whatsapp,
      marketing_consent = EXCLUDED.marketing_consent, updated_at = now()`;
  return c.json({ ok: true });
});
customerRoutes.post('/devices', async (c) => {
  const p = requireUser(c.get('principal'));
  const b = await body(c, z.object({ token: z.string().min(10).max(4096), platform: z.enum(['android', 'web', 'ios']) }));
  await c.get('db')`INSERT INTO device_tokens (user_id, token, platform) VALUES (${p.userId}, ${b.token}, ${b.platform})
                    ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id`;
  return c.json({ ok: true });
});
