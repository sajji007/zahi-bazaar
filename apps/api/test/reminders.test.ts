// An order nobody accepts: the shop rings again after its category's time, then the owner hears of it. And the numbers of the day.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { customerWithAddress, openCity, sellerWithProduct, setup, type Harness, type TestUser } from './helpers';
import { housekeeping, lateOrders, runJobs } from '../src/services/jobs';

let h: Harness, admin: TestUser;
beforeAll(async () => { h = await setup('reminders'); admin = await h.user({ roles: [{ role: 'super_admin' }] }); await openCity(h); });
afterAll(async () => { await h.close(); });
async function order() {
  const shop = await sellerWithProduct(h, admin, {}), { cust, addressId } = await customerWithAddress(h);
  const r = await h.call('POST', '/v1/checkout/place', { token: cust.token, headers: { 'idempotency-key': `k-${Math.random()}-long` }, body: { addressId, paymentMethod: 'cod', items: [{ variantId: shop.variantId, qty: 1, method: 'seller_delivery' }] } });
  expect(r.status, r.text).toBe(201);
  const [so] = await h.sql`SELECT so.id, so.seller_id, p.category_id FROM seller_orders so JOIN order_items oi ON oi.seller_order_id = so.id JOIN product_variants v ON v.id = oi.variant_id JOIN products p ON p.id = v.product_id WHERE so.order_id = ${r.json.orderId}`;
  return { so };
}
const count = async (event: string) => Number((await h.sql`SELECT count(*)::int AS n FROM notifications WHERE event = ${event}`)[0].n);
/** The timer comes every five minutes; this lets `minutes` pass. */
async function pass(minutes: number) { for (let m = 0; m < minutes; m += 5) { await h.sql`UPDATE order_waits SET checked_at = checked_at - interval '5 minutes'`; await lateOrders(h.sql as never); } }

it('rings once after the time of the category, tells the owner after twice that time, and stops', async () => {
  const { so } = await order();
  await h.sql`UPDATE categories SET accept_minutes = 15 WHERE id = ${so.category_id}`;
  await lateOrders(h.sql as never); await pass(10); expect(await count('order.reminder')).toBe(0);
  await pass(10); expect(await count('order.reminder')).toBe(1); expect(await count('staff.late_orders')).toBe(0);
  await pass(15); expect(await count('order.reminder')).toBe(1); expect(await count('staff.late_orders')).toBe(1);
  await pass(60); expect(await count('staff.late_orders')).toBe(1);
  await h.sql`DELETE FROM notifications`;
});
it('a closed shop, a category switched off and an accepted order are left alone', async () => {
  const a = await order(); await h.sql`UPDATE stores SET is_closed_now = true WHERE seller_id = ${a.so.seller_id}`;
  await h.sql`UPDATE categories SET accept_minutes = 15 WHERE id = ${a.so.category_id}`;
  await lateOrders(h.sql as never); await pass(120); expect(await count('order.reminder')).toBe(0);
  await h.sql`UPDATE stores SET is_closed_now = false WHERE seller_id = ${a.so.seller_id}`; await h.sql`UPDATE categories SET accept_minutes = 0 WHERE id = ${a.so.category_id}`;
  await pass(120); expect(await count('order.reminder')).toBe(0);
  await h.sql`UPDATE categories SET accept_minutes = 15 WHERE id = ${a.so.category_id}`; await h.sql`UPDATE seller_orders SET status = 'confirmed' WHERE id = ${a.so.id}`;
  await pass(60); expect(await count('order.reminder')).toBe(0);
});
it('the owner sets the time of a category; a wrong time is refused', async () => {
  const made = await h.call('POST', '/v1/admin/categories', { token: admin.token, body: { slug: 'test-cat', nameEn: 'Test cat', acceptMinutes: 30 } });
  expect(made.status, made.text).toBe(201); expect(made.json.accept_minutes).toBe(30);
  const p = (acceptMinutes: number | null) => h.call('PATCH', `/v1/admin/categories/${made.json.id}`, { token: admin.token, body: { acceptMinutes } });
  expect((await p(null)).json.accept_minutes).toBe(null); expect((await p(5000)).status).toBe(422);
});
it('the numbers of the day come once, to the owner and to a shop with orders', async () => {
  await order();
  await h.sql`UPDATE setting_definitions SET default_value = '0' WHERE key = 'marketplace.summary_hour'`;
  await housekeeping(h.sql as never, false); await housekeeping(h.sql as never, false); await runJobs(h.sql as never, 50); await housekeeping(h.sql as never, false); await runJobs(h.sql as never, 50);
  const own = await h.sql`SELECT title, body FROM notifications WHERE event = 'staff.summary'`; expect(own.length).toBe(1); expect(own[0].title).toMatch(/naye order/);
  expect(await count('seller.summary')).toBeGreaterThan(0);
  const [dup] = await h.sql`SELECT max(n)::int AS m FROM (SELECT count(*) AS n FROM notifications WHERE event = 'seller.summary' GROUP BY user_id) x`; expect(dup.m).toBe(1);
});
