// Multi-seller, multi-city checkout. Everything runs in ONE transaction:
// prices, stock, seller status, delivery coverage and coupons are re-validated server-side
// (client values are never trusted), stock is reserved with row locks, and an idempotency
// key makes a repeated submit return the same order instead of creating a duplicate.
import type { Db, Principal, Sql } from '../env';
import { AppError, fail } from '../lib/errors';
import { allocate, percentOf } from '../lib/money';
import { randomDigits } from '../lib/crypto';
import { allFlags, customerRecord, enqueueJob, notify, notifyStaff, shopPeople } from './core';
import { getSetting } from './settings';
import { isOfficialSeller } from './official';
import { deliveryOptions, setting, type DeliveryMethod, type DeliveryOption } from './shipping';
import { commissionAmount, resolveCommission } from './commission';
import { addEvent } from './orders';
import { normalizePhone } from './auth';
import { openState, type Hours } from './hours';
import { coinBalance, coinRules, couponOffer, dealDiscount, lineNet, moveCoins, myCoupons, runningDeals } from './perks';

export interface CheckoutItem { variantId: string; qty: number; method: DeliveryMethod }
export interface CheckoutInput {
  idempotencyKey: string;
  addressId?: string;
  guest?: { name: string; phone: string; cityId: string; areaId?: string | null; line1: string; landmark?: string };
  items: CheckoutItem[];
  paymentMethod: 'cod' | 'pay_at_pickup' | 'bank_transfer';
  couponCode?: string | null;
  autoCoupon?: boolean;   // no code typed: use the best coupon the customer has collected or was given
  useCoins?: boolean;
}

interface Line {
  variantId: string; productId: string; sellerId: string; storeId: string; categoryId: string; originCityId: string;
  title: string; options: Record<string, unknown>; sku: string; unitPrice: number; qty: number; method: DeliveryMethod;
  option: DeliveryOption;
}

function orderNumber(prefix: string) {
  const d = new Date();
  const ymd = `${d.getUTCFullYear() % 100}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  return `${prefix}${ymd}-${randomDigits(6)}`;
}

/** When the customer was told the order would arrive. */
const promised = (o: DeliveryOption) => o.etaMinutes ? new Date(Date.now() + o.etaMinutes * 60_000) : o.etaDays ? new Date(Date.now() + o.etaDays[1] * 86_400_000) : null;

export async function quoteOrPlace(sql: Sql, actor: Principal | null, inp: CheckoutInput, place: boolean) {
  if (!inp.items.length) fail('validation_failed', 'Cart is empty');
  if (inp.items.length > 50) fail('validation_failed', 'Too many items in one checkout');
  const merged = new Map<string, CheckoutItem>();
  for (const it of inp.items) {
    const k = `${it.variantId}`;
    const prev = merged.get(k);
    if (prev && prev.method !== it.method) fail('validation_failed', 'The same item cannot use two delivery methods');
    merged.set(k, { ...it, qty: (prev?.qty ?? 0) + it.qty });
  }
  const items = [...merged.values()].sort((a, b) => a.variantId.localeCompare(b.variantId));   // lock order = no deadlocks

  const run = async (db: Db) => {
    // ---------------------------------------------------------------- idempotency
    const ownerKey = actor?.userId ?? inp.guest?.phone;
    if (!ownerKey) fail('unauthenticated', 'Please log in to check out');
    if (place) {
      const [ex] = await db`SELECT id, order_number FROM orders WHERE coalesce(customer_id::text, guest_contact->>'phone') = ${ownerKey}
                             AND idempotency_key = ${inp.idempotencyKey}`;
      if (ex) return { duplicate: true, orderId: ex.id as string, orderNumber: ex.order_number as string };
    }

    // ---------------------------------------------------------------- destination
    let dest: { cityId: string; areaId: string | null; snapshot: Record<string, unknown> };
    if (inp.addressId) {
      if (!actor) fail('unauthenticated', 'Please log in');
      const [a] = await db`SELECT * FROM addresses WHERE id = ${inp.addressId} AND user_id = ${actor!.userId}`;
      if (!a) fail('not_found', 'Address not found');
      dest = { cityId: a.city_id as string, areaId: (a.area_id as string) ?? null,
        snapshot: { name: a.recipient_name, phone: a.phone, cityId: a.city_id, areaId: a.area_id, line1: a.line1, landmark: a.landmark, label: a.label } };
    } else if (inp.guest && actor) {
      // a signed-in customer typed a new address at checkout: it is their own delivery address, not a guest order.
      // When the order is placed the address is also saved to their account, so next time they can just pick it.
      const g = { ...inp.guest, phone: normalizePhone(inp.guest.phone) };
      dest = { cityId: g.cityId, areaId: g.areaId ?? null, snapshot: { ...g } };
      if (place) {
        const [same] = await db`SELECT id FROM addresses WHERE user_id = ${actor.userId} AND city_id = ${g.cityId}
                                 AND area_id IS NOT DISTINCT FROM ${g.areaId ?? null} AND lower(line1) = lower(${g.line1})`;
        if (!same) {
          const [{ n }] = await db`SELECT count(*)::int AS n FROM addresses WHERE user_id = ${actor.userId}`;
          if (n < Number(await setting(db, 'customer.max_addresses', 10))) await db`INSERT INTO addresses (user_id, label, recipient_name, phone, city_id, area_id, line1, landmark, is_default)
                   VALUES (${actor.userId}, 'home', ${g.name}, ${g.phone}, ${g.cityId}, ${g.areaId ?? null}, ${g.line1}, ${g.landmark ?? null}, ${n === 0})`;
        }
      }
    } else if (inp.guest) {
      const flags = await allFlags(db, inp.guest.cityId);
      if (!flags.guest_checkout) fail('feature_disabled', 'Guest checkout is not available. Please log in or create an account first.');
      dest = { cityId: inp.guest.cityId, areaId: inp.guest.areaId ?? null, snapshot: { ...inp.guest } };
    } else {
      fail('validation_failed', 'A delivery address is required'); throw 0;
    }
    if (dest.areaId) {
      const [ar] = await db`SELECT 1 FROM areas WHERE id = ${dest.areaId} AND city_id = ${dest.cityId}`;
      if (!ar) fail('validation_failed', 'The selected area does not belong to the selected city');
    }

    // ---------------------------------------------------------------- lines: live price + stock (locked)
    const most = Number(await getSetting(db, 'marketplace.max_items_per_order', {}, 500));
    if (items.reduce((n, it) => n + it.qty, 0) > most) fail('validation_failed', `One order can have at most ${most} pieces`);
    const lines: Line[] = [];
    for (const it of items) {
      if (!Number.isInteger(it.qty) || it.qty < 1 || it.qty > 1000) fail('validation_failed', 'Invalid quantity');
      const [v] = await db`
        SELECT v.id, v.sku, v.options, zb_unit_price(v.id, v.price, v.sale_price) AS unit_price, p.id AS product_id, p.title_en, p.seller_id, p.store_id,
               p.category_id, s.city_id AS origin_city_id, i.on_hand, i.reserved
          FROM product_variants v JOIN products p ON p.id = v.product_id JOIN sellers s ON s.id = p.seller_id
          JOIN inventory i ON i.variant_id = v.id
         WHERE v.id = ${it.variantId} FOR UPDATE OF i`;
      if (!v) fail('not_found', 'A product in your cart is no longer available');
      const available = (v.on_hand as number) - (v.reserved as number);
      if (available < it.qty) throw new AppError('out_of_stock', `Only ${Math.max(0, available)} left of ${v.title_en}`, { variantId: it.variantId, available });
      const [catOff] = await db`SELECT 1 FROM zb_categories_off(${dest.cityId}::uuid) AS x(id) WHERE x.id = ${v.category_id as string}`;
      if (catOff) throw new AppError('not_deliverable', `${v.title_en} is not offered in this city`, { variantId: it.variantId, available: [] });
      const opts = await deliveryOptions(db, it.variantId, { cityId: dest.cityId, areaId: dest.areaId });
      const option = opts.find((o) => o.method === it.method);
      if (!option) throw new AppError('not_deliverable', `${v.title_en} cannot be delivered to this address by the chosen method`,
        { variantId: it.variantId, available: opts.map((o) => o.method) });
      const [origin] = await db`SELECT checkout_enabled, name_en FROM cities WHERE id = ${v.origin_city_id as string}`;
      if (!origin.checkout_enabled) throw new AppError('checkout_disabled', `Checkout is not open yet for sellers in ${origin.name_en}`);
      if (actor && (await db`SELECT 1 FROM seller_blocks WHERE seller_id = ${v.seller_id as string} AND customer_id = ${actor.userId}`)[0])
        throw new AppError('seller_unavailable', 'This shop is not taking orders from this account. Please order from another shop.', { variantId: it.variantId });
      const [shop] = await db`SELECT name, opens_at, closes_at, closed_days, is_closed_now FROM stores WHERE id = ${v.store_id as string}`;
      const os = openState(shop as Hours);
      if (!os.open) throw new AppError('seller_unavailable', `${shop.name} is closed now${os.opensText ? `. It opens ${os.opensText}` : ''}. Please order then, or from another shop.`,
        { variantId: it.variantId, opensText: os.opensText });
      const unit = Number(v.unit_price);
      lines.push({ variantId: it.variantId, productId: v.product_id as string, sellerId: v.seller_id as string, storeId: v.store_id as string,
        categoryId: v.category_id as string, originCityId: v.origin_city_id as string, title: v.title_en as string,
        options: v.options as Record<string, unknown>, sku: v.sku as string, unitPrice: unit, qty: it.qty, method: it.method, option });
    }

    // ---------------------------------------------------------------- payment method rules
    const flags = await allFlags(db, dest.cityId);
    for (const l of lines) {
      if (inp.paymentMethod === 'cod' && (!flags.cod || !l.option.codAllowed)) fail('validation_failed', `Cash on Delivery is not available for ${l.title}`);
      if (inp.paymentMethod === 'pay_at_pickup' && l.method !== 'pickup') fail('validation_failed', 'Pay at pickup is only for store pickup orders');
    }
    if (actor && ['cod', 'pay_at_pickup'].includes(inp.paymentMethod)) {
      const stop = Number(await getSetting(db, 'payment.cod_stop_after_refused', {}, 0));
      if (stop > 0) { const r = await customerRecord(db, actor.userId); if (r.refused >= stop && !r.tookSince) fail('forbidden', 'Cash orders are stopped for this account because earlier parcels were not taken. Please contact support.'); }
    }
    if (inp.paymentMethod === 'bank_transfer' && !flags.bank_transfer) fail('feature_disabled', 'Bank transfer is not available');

    // ---------------------------------------------------------------- group into seller orders (one shipment each)
    const groups = new Map<string, Line[]>();
    for (const l of lines) {
      const k = `${l.sellerId}|${l.method}`;
      groups.set(k, [...(groups.get(k) ?? []), l]);
    }
    const subs = [...groups.values()].map((ls) => {
      const itemsTotal = ls.reduce((a, l) => a + l.unitPrice * l.qty, 0);
      const opt = ls[0].option;
      if (opt.minimumOrder && itemsTotal < opt.minimumOrder)
        fail('validation_failed', `Minimum order for this store is Rs. ${opt.minimumOrder / 100}`);
      const ship = opt.freeAbove != null && itemsTotal >= opt.freeAbove ? 0 : opt.charge;
      return { lines: ls, sellerId: ls[0].sellerId, storeId: ls[0].storeId, originCityId: ls[0].originCityId, method: ls[0].method,
        itemsTotal, shipping: ship, sellerDiscount: 0, platformDiscount: 0, lineSeller: ls.map(() => 0), linePlatform: ls.map(() => 0), coinsUsed: 0 };
    });

    // one rider collects from every shop of this order: the usual fee once, the owner's smaller fee for each further shop
    const byRider = subs.filter((s) => s.method === 'zahi_rider').sort((a, b) => b.shipping - a.shipping);
    if (byRider.length > 1 && flags.one_trip) {
      const extra = await setting<number | null>(db, 'delivery.one_trip_extra_shop', null);
      if (extra !== null) byRider.slice(1).forEach((s) => { s.shipping = Math.min(s.shipping, Number(extra)); });
    }

    // ---------------------------------------------------------------- deals of the shops ("any 3 for Rs. X")
    const deals = await runningDeals(db, [...new Set(subs.map((s) => s.sellerId))]);
    for (const s of subs) {
      s.lineSeller = dealDiscount(s.lines, deals.filter((d) => d.seller_id === s.sellerId));
      s.sellerDiscount = s.lineSeller.reduce((a, b) => a + b, 0);
    }
    const dealTotal = subs.reduce((a, s) => a + s.sellerDiscount, 0);

    // ---------------------------------------------------------------- marketplace limits from the Settings Center
    const basket = subs.reduce((a, s) => a + s.itemsTotal, 0);
    for (const s of subs) {
      const ctx = { cityId: dest.cityId, sellerId: s.sellerId };
      const min = Number(await setting(db, 'marketplace.min_order_value', 0, ctx));
      if (min > 0 && basket < min) fail('validation_failed', `The smallest order is Rs. ${min / 100}. Please add a little more.`);
      if (inp.paymentMethod === 'cod') for (const l of s.lines) {
        const max = await setting<number | null>(db, 'payment.cod_max_order_value', null, { ...ctx, categoryId: l.categoryId });
        if (max !== null && basket > Number(max)) fail('validation_failed', `Cash on Delivery is available up to Rs. ${Number(max) / 100}. Please order less or choose another way to pay.`);
      }
      // free delivery paid by Zahi Bazaar: the shop or rider still gets the delivery money, the customer does not pay it
      const free = await setting<number | null>(db, 'delivery.free_delivery_above', null, ctx);
      if (free !== null && basket >= Number(free)) s.platformDiscount = s.shipping;
    }

    // ---------------------------------------------------------------- coupon
    let coupon: Record<string, unknown> | null = null;
    if (inp.couponCode) {
      if (!flags.coupons) fail('feature_disabled', 'Coupons are not available');
      const [c] = await db`SELECT *, (SELECT b.unit_price FROM bulk_requests b WHERE b.coupon_id = coupons.id) AS bulk_unit FROM coupons WHERE code = ${inp.couponCode} AND is_active AND deleted_at IS NULL
                            AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now()) FOR UPDATE`;
      if (!c || (c.user_id && c.user_id !== actor?.userId)) fail('validation_failed', 'This coupon is not valid');
      if (c.city_id && c.city_id !== dest.cityId) fail('validation_failed', 'This coupon is not valid in your city');
      if (c.usage_limit != null && (c.used_count as number) >= (c.usage_limit as number)) fail('validation_failed', 'This coupon has been fully used');
      if (actor) {
        const [u] = await db`SELECT count(*)::int AS n FROM coupon_redemptions WHERE coupon_id = ${c.id as string} AND user_id = ${actor.userId}`;
        if (u.n >= (c.per_user_limit as number)) fail('validation_failed', 'You have already used this coupon');
        if (c.is_welcome) {
          const [prev] = await db`SELECT count(*)::int AS n FROM orders WHERE customer_id = ${actor.userId} AND status <> 'cancelled'`;
          if (prev.n > 0) fail('validation_failed', 'Welcome coupons are for the first order only');
        }
      } else fail('unauthenticated', 'Please log in to use a coupon');
      const o = couponOffer(c, subs);
      if ('why' in o) fail('validation_failed', o.why);
      coupon = { ...c, ...(o as { discount: number; bases: number[][] }) };
    } else if (inp.autoCoupon && actor && flags.coupons) {
      for (const c of await myCoupons(db, actor.userId, dest.cityId, place)) {
        const o = couponOffer(c, subs);
        if (!('why' in o) && o.discount > Number(coupon?.discount ?? 0)) coupon = { ...c, ...o };
      }
    }
    if (coupon) {
      const bySeller = coupon.funded_by === 'seller', bases = coupon.bases as number[][];
      if (coupon.kind === 'free_delivery') subs.forEach((s, i) => { if (!bases[i].some((x) => x > 0)) return; const d = Math.max(0, s.shipping - s.platformDiscount); if (bySeller) s.sellerDiscount += d; else s.platformDiscount += d; });
      else {
        const flat = allocate(coupon.discount as number, bases.flat());
        let k = 0;
        for (const s of subs) for (let i = 0; i < s.lines.length; i++) { const d = flat[k++]; if (bySeller) { s.lineSeller[i] += d; s.sellerDiscount += d; } else { s.linePlatform[i] += d; s.platformDiscount += d; } }
      }
    }

    // ---------------------------------------------------------------- coins (the owner pays for them)
    const rules = actor ? await coinRules(db) : null;
    let coins: { balance: number; usable: number; value: number; used: number } | null = null;
    if (rules && actor) {
      if (place && inp.useCoins) await db`SELECT 1 FROM users WHERE id = ${actor.userId} FOR UPDATE`;   // two orders at once cannot spend the same coins
      const balance = Math.max(0, await coinBalance(db, actor.userId)), nets = subs.map((s) => lineNet(s).reduce((a, b) => a + b, 0)), net = nets.reduce((a, b) => a + b, 0);
      const usable = Math.min(balance, Math.floor(percentOf(net, rules.most) / rules.value));
      coins = { balance, usable, value: usable * rules.value, used: inp.useCoins ? usable : 0 };
      if (coins.used > 0) {
        const per = allocate(coins.used, nets);
        subs.forEach((s, i) => {
          s.coinsUsed = per[i];
          const part = allocate(Math.min(per[i] * rules.value, nets[i]), lineNet(s));
          part.forEach((d, k) => { s.linePlatform[k] += d; s.platformDiscount += d; });
        });
      }
    }

    // ---------------------------------------------------------------- commission, tax, COD
    const taxBps = Number(await setting(db, 'tax_bps', 0, { cityId: dest.cityId }));
    // "prices already include tax": nothing is added on top; the customer only sees how much of the price is tax
    const taxIncluded = Boolean(await setting(db, 'tax.prices_include_tax', true));
    for (const s of subs) {
      let commissionTotal = 0;
      const lineComm: { ruleId: string | null; type: string; bps: number; amount: number }[] = [];
      for (let i = 0; i < s.lines.length; i++) {
        const l = s.lines[i];
        const rule = await resolveCommission(db, { sellerId: l.sellerId, categoryId: l.categoryId, cityId: l.originCityId });
        // seller-funded discounts reduce the commissionable value; platform-funded ones do not
        const sellerShare = s.lineSeller[i];
        // delivery fee counts only when the shop itself delivers (and earns it) and the rule says so
        const shipShare = rule.includeShipping && s.method === 'seller_delivery' ? allocate(s.shipping, s.lines.map((x) => x.unitPrice * x.qty))[i] : 0;
        const amount = commissionAmount(rule, l.unitPrice * l.qty - sellerShare, l.qty, shipShare);
        commissionTotal += amount;
        lineComm.push({ ruleId: rule.ruleId, type: rule.calcType, bps: rule.rateBps, amount });
      }
      Object.assign(s, { commissionTotal, lineComm, tax: taxIncluded ? 0 : percentOf(s.itemsTotal, taxBps) });
    }
    const itemsTotal = subs.reduce((a, s) => a + s.itemsTotal, 0);
    const shippingTotal = subs.reduce((a, s) => a + s.shipping, 0);
    const discountTotal = subs.reduce((a, s) => a + s.sellerDiscount + s.platformDiscount, 0);
    const taxTotal = subs.reduce((a, s) => a + (s as unknown as { tax: number }).tax, 0);
    const grandTotal = itemsTotal + shippingTotal + taxTotal - discountTotal;

    const quote = {
      destination: dest.snapshot, paymentMethod: inp.paymentMethod,
      shipments: subs.map((s) => ({
        sellerId: s.sellerId, method: s.method, itemsTotal: s.itemsTotal, shipping: s.shipping,
        discount: s.sellerDiscount + s.platformDiscount, payable: s.itemsTotal + s.shipping + (s as unknown as { tax: number }).tax - s.sellerDiscount - s.platformDiscount,
        eta: s.lines[0].option.etaMinutes ? { minutes: s.lines[0].option.etaMinutes } : { days: s.lines[0].option.etaDays },
        items: s.lines.map((l) => ({ variantId: l.variantId, title: l.title, qty: l.qty, unitPrice: l.unitPrice })),
      })),
      itemsTotal, shippingTotal, discountTotal, taxTotal, grandTotal,
      includedTax: taxIncluded && taxBps > 0 ? Math.round((itemsTotal * taxBps) / (10_000 + taxBps)) : 0, couponApplied: coupon ? coupon.code : null,
      couponDiscount: Number(coupon?.discount ?? 0), couponAuto: !!coupon && !inp.couponCode, dealDiscount: dealTotal, coins, oneTrip: byRider.length > 1 && !!flags.one_trip,
    };
    if (!place) return { quote };

    // ---------------------------------------------------------------- write order
    const spent = subs.reduce((a, s) => a + s.coinsUsed, 0);
    const reserveMinutes = Number(await setting(db, 'reservation_minutes', 2880, { cityId: dest.cityId }));
    const [order] = await db`INSERT INTO orders (order_number, customer_id, guest_contact, idempotency_key, address_snapshot, dest_city_id,
        dest_area_id, payment_method, items_total, shipping_total, discount_total, tax_total, grand_total, coupon_code)
      VALUES (${orderNumber('ZB')}, ${actor?.userId ?? null}, ${actor ? null : db.json({ name: inp.guest!.name, phone: inp.guest!.phone } as never)},
              ${inp.idempotencyKey}, ${db.json(dest.snapshot as never)}, ${dest.cityId}, ${dest.areaId}, ${inp.paymentMethod},
              ${itemsTotal}, ${shippingTotal}, ${discountTotal}, ${taxTotal}, ${grandTotal}, ${(coupon?.code as string) ?? null})
      RETURNING id, order_number`;
    let n = 0;
    for (const s of subs) {
      n++;
      const tax = (s as unknown as { tax: number }).tax;
      const payable = s.itemsTotal + s.shipping + tax - s.sellerDiscount - s.platformDiscount;
      const prepaid = inp.paymentMethod === 'bank_transfer';
      const collector = prepaid ? 'platform' : s.method === 'zahi_rider' ? 'rider' : s.method === 'courier' ? 'courier' : 'seller';
      const lc = (s as unknown as { lineComm: { ruleId: string | null; type: string; bps: number; amount: number }[] }).lineComm;
      const [so] = await db`INSERT INTO seller_orders (order_id, sub_number, seller_id, store_id, origin_city_id, delivery_method,
          items_total, shipping_charge, seller_discount, platform_discount, commission_total, cod_amount, cod_collector, tax_amount, coins_used, promised_at)
        VALUES (${order.id as string}, ${`${order.order_number}-${n}`}, ${s.sellerId}, ${s.storeId}, ${s.originCityId}, ${s.method},
                ${s.itemsTotal}, ${s.shipping}, ${s.sellerDiscount}, ${s.platformDiscount},
                ${(s as unknown as { commissionTotal: number }).commissionTotal}, ${prepaid ? 0 : payable}, ${collector}, ${tax}, ${s.coinsUsed}, ${promised(s.lines[0].option)})
        RETURNING id`;
      for (let i = 0; i < s.lines.length; i++) {
        const l = s.lines[i];
        const [oi] = await db`INSERT INTO order_items (seller_order_id, product_id, variant_id, title_snapshot, options_snapshot, sku_snapshot,
            unit_price, qty, line_total, discount_amount, seller_discount, commission_rule_id, commission_type, commission_rate_bps, commission_amount)
          VALUES (${so.id as string}, ${l.productId}, ${l.variantId}, ${l.title}, ${db.json(l.options as never)}, ${l.sku},
                  ${l.unitPrice}, ${l.qty}, ${l.unitPrice * l.qty}, ${s.lineSeller[i] + s.linePlatform[i]}, ${s.lineSeller[i]}, ${lc[i].ruleId}, ${lc[i].type}, ${lc[i].bps}, ${lc[i].amount})
          RETURNING id`;
        await db`UPDATE inventory SET reserved = reserved + ${l.qty}, updated_at = now() WHERE variant_id = ${l.variantId}`;
        await db`INSERT INTO inventory_reservations (variant_id, order_item_id, qty, expires_at)
                 VALUES (${l.variantId}, ${oi.id as string}, ${l.qty}, now() + make_interval(mins => ${reserveMinutes}))`;
        await db`INSERT INTO inventory_movements (variant_id, kind, qty_delta, reason, ref_type, ref_id, actor_id)
                 VALUES (${l.variantId}, 'reserve', ${l.qty}, 'checkout', 'order_item', ${oi.id as string}, ${actor?.userId ?? null})`;
      }
      await db`INSERT INTO shipments (seller_order_id, method, cod_amount, courier_provider_id, courier_cost, weight_grams)
               VALUES (${so.id as string}, ${s.method}, ${prepaid ? 0 : payable}, ${s.lines[0].option.courierProviderId ?? null},
                       ${s.lines[0].option.courierCost ?? 0}, NULL)`;
      await db`INSERT INTO payments (order_id, seller_order_id, method, amount, status)
               VALUES (${order.id as string}, ${so.id as string}, ${inp.paymentMethod}, ${payable}, ${prepaid ? 'awaiting_verification' : 'pending'})`;
      await addEvent(db, order.id as string, so.id as string, null, 'pending', 'order_placed', actor);
      for (const u of await shopPeople(db, s.sellerId)) await notify(db, u, 'order.new', 'New order', `New order ${order.order_number}-${n}`, { sellerOrderId: so.id, sellerId: s.sellerId });
      // an order of the Official Store already reached the same people one line above
      if (!(await isOfficialSeller(db, s.sellerId))) await notifyStaff(db, 'alert_orders', 'orders.view_all', 'Naya order', `${order.order_number}-${n}: Rs. ${(s.itemsTotal / 100).toLocaleString('en')}`, '/admin/orders');
    }
    if (spent && actor) await moveCoins(db, actor.userId, -spent, 'spent', order.id as string);
    if (coupon) {
      await db`INSERT INTO coupon_redemptions (coupon_id, user_id, order_id, amount) VALUES (${coupon.id as string}, ${actor!.userId}, ${order.id as string}, ${coupon.discount as number})`;
      await db`UPDATE coupons SET used_count = used_count + 1 WHERE id = ${coupon.id as string}`;
    }
    if (actor) {
      await db`DELETE FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE user_id = ${actor.userId})
                AND variant_id = ANY(${lines.map((l) => l.variantId)}::uuid[])`;
      await notify(db, actor.userId, 'order.placed', 'Order placed', `Your order ${order.order_number} was placed`, { orderId: order.id });
    }
    await enqueueJob(db, 'fraud.check_order', { orderId: order.id }, `fraud:${order.id}`);
    return { duplicate: false, orderId: order.id as string, orderNumber: order.order_number as string, quote };
  };

  if (!place) return run(sql);
  try {
    return await sql.begin((tx) => run(tx as unknown as Db));
  } catch (e) {
    // two identical submits racing: the unique index rejects the second; return the first order
    if ((e as { code?: string }).code === '23505' && String((e as Error).message).includes('orders_idem')) {
      const ownerKey = actor?.userId ?? inp.guest?.phone;
      const [ex] = await sql`SELECT id, order_number FROM orders WHERE coalesce(customer_id::text, guest_contact->>'phone') = ${ownerKey!}
                              AND idempotency_key = ${inp.idempotencyKey}`;
      if (ex) return { duplicate: true, orderId: ex.id as string, orderNumber: ex.order_number as string };
    }
    throw e;
  }
}
