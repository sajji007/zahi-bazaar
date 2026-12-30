// What the owner controls himself: accounts for commission, pay and limits of riders, corrections of shops and their items, running costs and the profit of a month.
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppVars, Db, Principal } from '../env';
import { fail } from '../lib/errors';
import { audit, flagEnabled, notify, requireFlag, requirePerm, requireReauth, requireUser } from '../services/core';
import { applyCommissionLimit, commissionStatus } from '../services/finance';
import { acct, balance, post, reverse } from '../services/ledger';
import { normalizePhone } from '../services/auth';
import { getSetting } from '../services/settings';
import { checkCategory } from './seller';
import { body, inTx, paisa, param, uuid } from './util';

export const ownerRoutes = new Hono<{ Variables: AppVars }>();
const why = z.string().trim().min(3).max(300), key = z.string().min(8).max(100);

// ---------------------------------------------------------------- where shops send their commission
const accountSchema = z.object({ kind: z.enum(['jazzcash', 'easypaisa', 'bank_transfer']), holderName: z.string().trim().min(2).max(80),
  accountNo: z.string().trim().regex(/^[A-Za-z0-9 -]{5,40}$/, 'Account number mein sirf number aur huroof likhein'), bankName: z.string().trim().max(80).optional(), note: z.string().trim().max(200).optional(), isActive: z.boolean() });
const bankNamed = (b: z.infer<typeof accountSchema>) => { if (b.kind === 'bank_transfer' && !b.bankName) fail('validation_failed', 'Bank ka naam likhein'); };
ownerRoutes.get('/payment-accounts', async (c) => {
  requirePerm(c.get('principal'), 'finance.view');
  return c.json({ accounts: await c.get('db')`SELECT id, kind, holder_name, account_no, bank_name, note, is_active, updated_at FROM payment_accounts WHERE deleted_at IS NULL ORDER BY kind, created_at` });
});
ownerRoutes.post('/payment-accounts', async (c) => {
  const p = requirePerm(c.get('principal'), 'settlements.manage'); requireReauth(p);
  const b = await body(c, accountSchema); bankNamed(b);
  return c.json(await inTx(c, async (tx) => {
    const [r] = await tx`INSERT INTO payment_accounts (kind, holder_name, account_no, bank_name, note, is_active, created_by)
      VALUES (${b.kind}, ${b.holderName}, ${b.accountNo}, ${b.bankName || null}, ${b.note || null}, ${b.isActive}, ${p.userId}) RETURNING id`;
    await audit(tx, p, 'payment_account.added', 'payment_account', r.id as string, { after: b });
    return { id: r.id };
  }), 201);
});
ownerRoutes.put('/payment-accounts/:id', async (c) => {
  const p = requirePerm(c.get('principal'), 'settlements.manage'); requireReauth(p);
  const id = param(c, 'id'), b = await body(c, accountSchema); bankNamed(b);
  return c.json(await inTx(c, async (tx) => {
    const [old] = await tx`SELECT * FROM payment_accounts WHERE id = ${id} AND deleted_at IS NULL FOR UPDATE`;
    if (!old) fail('not_found', 'Account not found');
    await tx`UPDATE payment_accounts SET kind = ${b.kind}, holder_name = ${b.holderName}, account_no = ${b.accountNo}, bank_name = ${b.bankName || null}, note = ${b.note || null}, is_active = ${b.isActive}, updated_at = now() WHERE id = ${id}`;
    await audit(tx, p, 'payment_account.changed', 'payment_account', id, { before: old, after: b });
    return { ok: true };
  }));
});
ownerRoutes.delete('/payment-accounts/:id', async (c) => {
  const p = requirePerm(c.get('principal'), 'settlements.manage'); requireReauth(p);
  const id = param(c, 'id');
  return c.json(await inTx(c, async (tx) => {
    const [r] = await tx`UPDATE payment_accounts SET deleted_at = now(), is_active = false WHERE id = ${id} AND deleted_at IS NULL RETURNING id`;
    if (!r) fail('not_found', 'Account not found');
    await audit(tx, p, 'payment_account.removed', 'payment_account', id, {});
    return { ok: true };
  }));
});

// ---------------------------------------------------------------- commission: earlier rates, free days, and the limit of one shop
ownerRoutes.get('/commission/history', async (c) => {
  requirePerm(c.get('principal'), 'commission.manage');
  const db = c.get('db'); await requireFlag(db, 'commission_history');
  return c.json({ rules: await db`SELECT r.id, r.scope, r.city_id, r.category_id, r.seller_id, r.calc_type, r.rate_bps, r.fixed_amount, r.starts_at, r.ends_at, r.is_active, r.created_at, u.full_name AS by_name,
        coalesce(ca.name_en, s.business_name, ci.name_en) AS target, r.is_active AND r.starts_at <= now() AND (r.ends_at IS NULL OR r.ends_at > now()) AS in_force, r.is_active AND r.starts_at > now() AS waiting
      FROM commission_rules r LEFT JOIN users u ON u.id = r.created_by LEFT JOIN categories ca ON ca.id = r.category_id LEFT JOIN sellers s ON s.id = r.seller_id LEFT JOIN cities ci ON ci.id = r.city_id
     ORDER BY r.created_at DESC LIMIT 200` });
});
const shopRow = async (tx: Db, id: string) => {
  const [s] = await tx`SELECT s.*, st.name AS store_name FROM sellers s JOIN stores st ON st.seller_id = s.id WHERE s.id = ${id} FOR UPDATE OF s`;
  if (!s) fail('not_found', 'Seller not found');
  if (s.is_platform_owned) fail('forbidden', 'The official store is managed from Official Store settings');
  return s;
};
const dayText = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Karachi' });
/** Days without commission for one shop: a last day, or null to end them now. Orders already placed do not change. */
ownerRoutes.put('/sellers/:id/commission-free', async (c) => {
  const id = param(c, 'id'), b = await body(c, z.object({ until: z.string().datetime().nullable() }));
  return c.json(await inTx(c, async (tx) => {
    const s = await shopRow(tx, id), p = requirePerm(c.get('principal'), 'commission.manage', s.city_id as string); requireReauth(p);
    if (b.until && new Date(b.until) <= new Date()) fail('validation_failed', 'Aane wali tareekh chunein');
    await tx`UPDATE sellers SET commission_free_until = ${b.until}, updated_at = now() WHERE id = ${id}`;
    await audit(tx, p, 'seller.commission_free', 'seller', id, { sellerId: id, cityId: s.city_id as string, before: { until: s.commission_free_until }, after: b });
    if (await flagEnabled(tx, 'commission_notice')) await notify(tx, s.owner_user_id as string, 'commission.free', b.until ? 'Aap ka commission muft hai' : 'Commission ke muft din khatam', b.until ? `${dayText(new Date(b.until))} tak naye orders par commission nahi lagega.` : 'Ab naye orders par aam commission lagega.', { sellerId: id });
    return { ok: true };
  }));
});
/** How much commission this shop may owe and for how many days. `reset` gives it the amounts of a new shop. */
ownerRoutes.put('/sellers/:id/commission-terms', async (c) => {
  const id = param(c, 'id'), b = await body(c, z.object({ creditLimit: paisa.optional(), dueDays: z.number().int().min(1).max(90).optional(), reset: z.boolean().default(false) }));
  return c.json(await inTx(c, async (tx) => {
    const s = await shopRow(tx, id), p = requirePerm(c.get('principal'), 'commission.manage', s.city_id as string); requireReauth(p);
    const ctx = { cityId: s.city_id as string };
    const limit = b.reset ? Number(await getSetting(tx, 'seller.default_credit_limit', ctx, 2000000)) : b.creditLimit ?? Number(s.commission_credit_limit);
    const days = b.reset ? Number(await getSetting(tx, 'seller.default_commission_due_days', ctx, 7)) : b.dueDays ?? Number(s.commission_due_days);
    await tx`UPDATE sellers SET commission_credit_limit = ${limit}, commission_due_days = ${days}, updated_at = now() WHERE id = ${id}`;
    await audit(tx, p, 'seller.commission_terms', 'seller', id, { sellerId: id, cityId: s.city_id as string, before: { limit: s.commission_credit_limit, days: s.commission_due_days }, after: { limit, days } });
    const effect = await applyCommissionLimit(tx, id);
    return { creditLimit: limit, dueDays: days, effect, status: await commissionStatus(tx, id) };
  }));
});

// ---------------------------------------------------------------- correcting a shop and its items
ownerRoutes.patch('/sellers/:id/details', async (c) => {
  const id = param(c, 'id'), b = await body(c, z.object({ businessName: z.string().trim().min(2).max(120).optional(), storeName: z.string().trim().min(2).max(80).optional(), ownerName: z.string().trim().min(2).max(80).optional(),
    contactPhone: z.string().max(20).optional(), shopAddress: z.string().trim().min(5).max(300).optional(), reason: why }));
  return c.json(await inTx(c, async (tx) => {
    const s = await shopRow(tx, id), p = requirePerm(c.get('principal'), 'sellers.verify', s.city_id as string);
    await requireFlag(tx, 'admin_edit_shops');
    const phone = b.contactPhone ? normalizePhone(b.contactPhone) : null;
    await tx`UPDATE sellers SET business_name = coalesce(${b.businessName ?? null}, business_name), owner_name = coalesce(${b.ownerName ?? null}, owner_name), contact_phone = coalesce(${phone}, contact_phone),
        shop_address = coalesce(${b.shopAddress ?? null}, shop_address), updated_at = now() WHERE id = ${id}`;
    if (b.storeName) await tx`UPDATE stores SET name = ${b.storeName} WHERE seller_id = ${id}`;
    await audit(tx, p, 'seller.details_by_staff', 'seller', id, { sellerId: id, cityId: s.city_id as string, reason: b.reason, after: b,
      before: { businessName: s.business_name, storeName: s.store_name, ownerName: s.owner_name, contactPhone: s.contact_phone, shopAddress: s.shop_address } });
    await notify(tx, s.owner_user_id as string, 'seller.details', 'Zahi Bazaar ne aap ki dukaan ki maloomat theek ki', b.reason, { sellerId: id });
    return { ok: true };
  }));
});

const FIELDS = { titleEn: 'title_en', titleUr: 'title_ur', categoryId: 'category_id', descriptionEn: 'description_en', descriptionUr: 'description_ur' } as const;
const itemRow = async (tx: Db, principal: Principal | null, id: string) => {
  const [r] = await tx`SELECT p.*, s.city_id, s.owner_user_id, s.is_platform_owned FROM products p JOIN sellers s ON s.id = p.seller_id WHERE p.id = ${id} AND p.deleted_at IS NULL FOR UPDATE OF p`;
  if (!r) fail('not_found', 'Product not found');
  return { r, p: requirePerm(principal, 'products.moderate', r.city_id as string) };
};
ownerRoutes.get('/products/:id/edit', async (c) => {
  const id = param(c, 'id'), db = c.get('db');
  const [r] = await db`SELECT p.id, p.title_en, p.title_ur, p.category_id, p.description_en, p.description_ur, p.status, s.business_name, s.city_id FROM products p JOIN sellers s ON s.id = p.seller_id WHERE p.id = ${id} AND p.deleted_at IS NULL`;
  if (!r) fail('not_found', 'Product not found');
  requirePerm(c.get('principal'), 'products.moderate', r.city_id as string);
  return c.json({ on: await flagEnabled(db, 'admin_edit_products'), product: r, categories: await db`SELECT id, name_en FROM categories WHERE is_active AND NOT is_prohibited AND deleted_at IS NULL ORDER BY sort_order, name_en`,
    edits: await db`SELECT e.id, e.before, e.after, e.reason, e.created_at, e.restored_at, u.full_name AS by_name FROM product_edits e LEFT JOIN users u ON u.id = e.edited_by WHERE e.product_id = ${id} ORDER BY e.created_at DESC LIMIT 20` });
});
ownerRoutes.patch('/products/:id', async (c) => {
  const id = param(c, 'id'), b = await body(c, z.object({ titleEn: z.string().trim().min(3).max(150).optional(), titleUr: z.string().trim().max(150).optional(), categoryId: uuid.optional(),
    descriptionEn: z.string().trim().max(10000).optional(), descriptionUr: z.string().trim().max(10000).optional(), reason: why }));
  return c.json(await inTx(c, async (tx) => {
    const { r, p } = await itemRow(tx, c.get('principal'), id);
    await requireFlag(tx, 'admin_edit_products');
    const before: Record<string, unknown> = {}, after: Record<string, unknown> = {};
    for (const [k, col] of Object.entries(FIELDS)) { const v = b[k as keyof typeof FIELDS]; if (v !== undefined && (v || null) !== (r[col] ?? null)) { before[col] = r[col] ?? null; after[col] = v || null; } }
    if (!Object.keys(after).length) fail('validation_failed', 'Kuch badla nahi');
    if (after.category_id) await checkCategory(tx, after.category_id as string, r.seller_id as string);
    await tx`UPDATE products SET ${tx(after)}, updated_at = now() WHERE id = ${id}`;
    await tx`INSERT INTO product_edits (product_id, before, after, reason, edited_by) VALUES (${id}, ${tx.json(before as never)}, ${tx.json(after as never)}, ${b.reason}, ${p.userId})`;
    await audit(tx, p, 'product.corrected', 'product', id, { sellerId: r.seller_id as string, cityId: r.city_id as string, before, after, reason: b.reason });
    if (r.owner_user_id) await notify(tx, r.owner_user_id as string, 'product.corrected', 'Zahi Bazaar ne aap ka saman theek kiya', `${r.title_en}: ${b.reason}`, { productId: id });
    return { ok: true };
  }));
});
/** The newest correction is taken back: the item reads as it did before. */
ownerRoutes.post('/products/:id/restore', async (c) => {
  const id = param(c, 'id');
  return c.json(await inTx(c, async (tx) => {
    const { r, p } = await itemRow(tx, c.get('principal'), id);
    await requireFlag(tx, 'admin_edit_products');
    const [e] = await tx`SELECT * FROM product_edits WHERE product_id = ${id} AND restored_at IS NULL ORDER BY created_at DESC LIMIT 1 FOR UPDATE`;
    if (!e) fail('conflict', 'Wapas karne ko kuch nahi');
    const back = Object.fromEntries(Object.entries(e.before as Record<string, unknown>).filter(([k]) => (Object.values(FIELDS) as string[]).includes(k)));
    if (back.category_id) await checkCategory(tx, back.category_id as string, r.seller_id as string);
    await tx`UPDATE products SET ${tx(back)}, updated_at = now() WHERE id = ${id}`;
    await tx`UPDATE product_edits SET restored_at = now() WHERE id = ${e.id as string}`;
    await audit(tx, p, 'product.correction_undone', 'product', id, { sellerId: r.seller_id as string, cityId: r.city_id as string, after: back });
    if (r.owner_user_id) await notify(tx, r.owner_user_id as string, 'product.corrected', 'Aap ka saman pehle jaisa kar diya', String(back.title_en ?? r.title_en), { productId: id });
    return { ok: true };
  }));
});

// ---------------------------------------------------------------- pay and limits of riders
ownerRoutes.get('/riders/pay', async (c) => {
  requirePerm(c.get('principal'), 'finance.view');
  const db = c.get('db');
  const [riders, payouts, on, each, limitOn, limit] = await Promise.all([
    db`SELECT r.id, u.full_name, u.phone, r.status, r.pay_per_delivery, r.cash_limit, coalesce(b.balance, 0)::bigint AS owed,
          (SELECT count(*)::int FROM delivery_assignments a WHERE a.assignee_user_id = r.user_id AND a.assignee_type = 'rider' AND a.status = 'delivered' AND a.updated_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Karachi') AT TIME ZONE 'Asia/Karachi') AS month_deliveries
         FROM riders r JOIN users u ON u.id = r.user_id LEFT JOIN account_balances b ON b.code = 'rider:' || r.id || ':pay_payable' ORDER BY coalesce(b.balance, 0) DESC, u.full_name LIMIT 200`,
    db`SELECT x.id, x.amount, x.reference, x.created_at, x.reversed_txn_id IS NOT NULL AS cancelled, u.full_name FROM rider_payouts x JOIN riders r ON r.id = x.rider_id JOIN users u ON u.id = r.user_id ORDER BY x.created_at DESC LIMIT 50`,
    flagEnabled(db, 'rider_pay'), getSetting<number>(db, 'rider.pay_per_delivery', {}, 0), flagEnabled(db, 'rider_cash_limit'), getSetting<number>(db, 'rider.cash_limit', {}, 0),
  ]);
  return c.json({ riders, payouts, on, each: Number(each), limitOn, limit: Number(limit) });
});
/** Own pay or own limit of one rider; null = the common amount from Settings. */
ownerRoutes.put('/riders/:id/terms', async (c) => {
  const p = requirePerm(c.get('principal'), 'settlements.manage'); requireReauth(p);
  const id = param(c, 'id'), b = await body(c, z.object({ payPerDelivery: paisa.max(100_000).nullable(), cashLimit: paisa.nullable() }));
  return c.json(await inTx(c, async (tx) => {
    const [r] = await tx`SELECT * FROM riders WHERE id = ${id} FOR UPDATE`;
    if (!r) fail('not_found', 'Rider not found');
    await tx`UPDATE riders SET pay_per_delivery = ${b.payPerDelivery}, cash_limit = ${b.cashLimit} WHERE id = ${id}`;
    await audit(tx, p, 'rider.terms', 'rider', id, { cityId: r.city_id as string, before: { pay: r.pay_per_delivery, limit: r.cash_limit }, after: b });
    return { ok: true };
  }));
});
ownerRoutes.post('/riders/:id/pay', async (c) => {
  const p = requirePerm(c.get('principal'), 'settlements.manage'); requireReauth(p);
  const id = param(c, 'id'), b = await body(c, z.object({ amount: paisa.min(1), reference: z.string().trim().max(100).optional(), key }));
  return c.json(await inTx(c, async (tx) => {
    const [r] = await tx`SELECT * FROM riders WHERE id = ${id} FOR UPDATE`;
    if (!r) fail('not_found', 'Rider not found');
    const [was] = await tx`SELECT id FROM rider_payouts WHERE request_key = ${b.key}`;
    if (was) return { id: was.id, repeated: true };
    const owed = await balance(tx, acct.riderPay(id));
    if (b.amount > owed) fail('validation_failed', `Is rider ke sirf Rs. ${owed / 100} baqi hain`);
    const [x] = await tx`INSERT INTO rider_payouts (rider_id, amount, reference, request_key, paid_by) VALUES (${id}, ${b.amount}, ${b.reference || null}, ${b.key}, ${p.userId}) RETURNING id`;
    const txn = await post(tx, [{ account: acct.riderPay(id), debit: b.amount }, { account: acct.cash, credit: b.amount }],
      { kind: 'rider_payout', refType: 'rider_payout', refId: x.id as string, memo: b.reference, cityId: r.city_id as string, createdBy: p.userId, authorizedBy: p.userId, idempotencyKey: `rpay:${x.id}` });
    await tx`UPDATE rider_payouts SET ledger_txn_id = ${txn} WHERE id = ${x.id as string}`;
    await audit(tx, p, 'rider.paid', 'rider', id, { cityId: r.city_id as string, after: { amount: b.amount, reference: b.reference } });
    await notify(tx, r.user_id as string, 'rider.paid', 'Aap ki ujrat', `Rs. ${b.amount / 100} aap ko diye gaye.`, {});
    return { id: x.id, left: owed - b.amount };
  }), 201);
});
ownerRoutes.post('/rider-payouts/:id/cancel', async (c) => {
  const p = requirePerm(c.get('principal'), 'settlements.manage'); requireReauth(p);
  const id = param(c, 'id'), b = await body(c, z.object({ reason: why }));
  return c.json(await inTx(c, async (tx) => {
    const [x] = await tx`SELECT * FROM rider_payouts WHERE id = ${id} FOR UPDATE`;
    if (!x) fail('not_found', 'Payment not found');
    if (x.reversed_txn_id) fail('conflict', 'Yeh pehle hi mansookh hai');
    const txn = await reverse(tx, x.ledger_txn_id as string, b.reason, p.userId, p.userId);
    await tx`UPDATE rider_payouts SET reversed_txn_id = ${txn} WHERE id = ${id}`;
    await audit(tx, p, 'rider.payment_cancelled', 'rider_payout', id, { reason: b.reason });
    return { ok: true };
  }));
});

// ---------------------------------------------------------------- running costs and the profit of a month
const costSchema = z.object({ category: z.string().trim().min(2).max(60), amount: paisa.min(1), spentOn: z.string().date(), note: z.string().trim().max(300).optional() });
const notLater = (d: string) => { if (new Date(`${d}T00:00:00+05:00`) > new Date()) fail('validation_failed', 'Aane wali tareekh nahi chal sakti'); };
const bookCost = (tx: Db, id: string, b: z.infer<typeof costSchema>, userId: string, n: number) => post(tx, [{ account: acct.runningCosts, debit: b.amount }, { account: acct.cash, credit: b.amount }],
  { kind: 'platform_expense', refType: 'platform_expense', refId: id, memo: `${b.category}${b.note ? `: ${b.note}` : ''}`.slice(0, 300), createdBy: userId, idempotencyKey: `pexp:${id}:${n}` });
ownerRoutes.get('/money/month', async (c) => {
  requirePerm(c.get('principal'), 'finance.view');
  const db = c.get('db'); requireUser(c.get('principal'));
  const now = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 7), m = c.req.query('month') ?? now;
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(m)) fail('validation_failed', 'Mahina theek nahi');
  if (!(await flagEnabled(db, 'platform_costs'))) return c.json({ on: false });
  const first = `${m}-01`;
  const [books, costs, cats] = await Promise.all([
    db`SELECT a.code, sum(e.credit - e.debit)::bigint AS net FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.txn_id JOIN financial_accounts a ON a.id = e.account_id
        WHERE a.code IN ('platform:commission_revenue','platform:delivery_revenue','platform:fee_revenue','platform:delivery_expense','platform:discount_expense','platform:refund_expense')
          AND t.posted_at >= ${first}::date::timestamp AT TIME ZONE 'Asia/Karachi' AND t.posted_at < (${first}::date + interval '1 month') AT TIME ZONE 'Asia/Karachi' GROUP BY a.code`,
    db`SELECT x.id, x.category, x.amount, to_char(x.spent_on, 'YYYY-MM-DD') AS spent_on, x.note, x.reversed_txn_id IS NOT NULL AS cancelled, u.full_name AS by_name FROM platform_expenses x LEFT JOIN users u ON u.id = x.created_by
        WHERE x.spent_on >= ${first}::date AND x.spent_on < ${first}::date + interval '1 month' ORDER BY x.spent_on DESC, x.created_at DESC LIMIT 500`,
    getSetting<string>(db, 'financial.expense_categories', {}, ''),
  ]);
  const of = (k: string) => Number(books.find((x) => x.code === `platform:${k}`)?.net ?? 0);
  const income = { commission: of('commission_revenue'), delivery: of('delivery_revenue'), fees: of('fee_revenue') };
  const spent = { delivery: -of('delivery_expense'), discounts: -of('discount_expense'), refunds: -of('refund_expense'), running: costs.filter((x) => !x.cancelled).reduce((a, x) => a + Number(x.amount), 0) };
  const sum = (o: Record<string, number>) => Object.values(o).reduce((a, x) => a + x, 0);
  return c.json({ on: true, month: m, income, spent, profit: sum(income) - sum(spent), costs, categories: String(cats).split(',').map((x) => x.trim()).filter(Boolean) });
});
ownerRoutes.post('/money/costs', async (c) => {
  const p = requirePerm(c.get('principal'), 'settlements.manage');
  const b = await body(c, costSchema.extend({ key })); notLater(b.spentOn);
  return c.json(await inTx(c, async (tx) => {
    await requireFlag(tx, 'platform_costs');
    const [was] = await tx`SELECT id FROM platform_expenses WHERE request_key = ${b.key}`;
    if (was) return { id: was.id, repeated: true };
    const [x] = await tx`INSERT INTO platform_expenses (category, amount, spent_on, note, request_key, created_by) VALUES (${b.category}, ${b.amount}, ${b.spentOn}, ${b.note || null}, ${b.key}, ${p.userId}) RETURNING id`;
    await tx`UPDATE platform_expenses SET ledger_txn_id = ${await bookCost(tx, x.id as string, b, p.userId, Date.now())} WHERE id = ${x.id as string}`;
    await audit(tx, p, 'platform_expense.added', 'platform_expense', x.id as string, { after: b });
    return { id: x.id };
  }), 201);
});
const openCost = async (tx: Db, id: string) => {
  const [x] = await tx`SELECT * FROM platform_expenses WHERE id = ${id} FOR UPDATE`;
  if (!x) fail('not_found', 'Kharcha nahi mila');
  if (x.reversed_txn_id) fail('conflict', 'Yeh kharcha mansookh hai');
  return x;
};
/** A changed cost: the old entry is taken out by an opposite one and the right one is written. */
ownerRoutes.put('/money/costs/:id', async (c) => {
  const p = requirePerm(c.get('principal'), 'settlements.manage'); requireReauth(p);
  const id = param(c, 'id'), b = await body(c, costSchema); notLater(b.spentOn);
  return c.json(await inTx(c, async (tx) => {
    const x = await openCost(tx, id);
    let txn = x.ledger_txn_id as string | null;
    if (Number(x.amount) !== b.amount || x.category !== b.category) { await reverse(tx, txn!, 'Kharcha theek kiya', p.userId, p.userId); txn = await bookCost(tx, id, b, p.userId, Date.now()); }
    await tx`UPDATE platform_expenses SET category = ${b.category}, amount = ${b.amount}, spent_on = ${b.spentOn}, note = ${b.note || null}, ledger_txn_id = ${txn}, updated_at = now() WHERE id = ${id}`;
    await audit(tx, p, 'platform_expense.changed', 'platform_expense', id, { before: x, after: b });
    return { ok: true };
  }));
});
ownerRoutes.post('/money/costs/:id/cancel', async (c) => {
  const p = requirePerm(c.get('principal'), 'settlements.manage'); requireReauth(p);
  const id = param(c, 'id'), b = await body(c, z.object({ reason: why }));
  return c.json(await inTx(c, async (tx) => {
    const x = await openCost(tx, id);
    await tx`UPDATE platform_expenses SET reversed_txn_id = ${await reverse(tx, x.ledger_txn_id as string, b.reason, p.userId, p.userId)} WHERE id = ${id}`;
    await audit(tx, p, 'platform_expense.cancelled', 'platform_expense', id, { reason: b.reason });
    return { ok: true };
  }));
});
