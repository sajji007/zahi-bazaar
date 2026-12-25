// Phone notifications: who wants them, what they say, and sending them.
import { kindOf } from './notice-kinds';
import type { Db, Env, Sql } from '../env';
import { decryptField, encryptField } from '../lib/crypto';
import { makeVapidKeys, sendPush, type VapidKeys } from '../lib/webpush';

/** The server's own key pair. Made once, on first use, and kept encrypted; every phone's permission is tied to it. */
export async function vapidKeys(db: Db, env: Env): Promise<VapidKeys> {
  const read = async () => (await db`SELECT value_enc FROM app_keys WHERE name = 'vapid'`)[0]?.value_enc as string | undefined;
  let v = await read();
  if (!v) {
    const made = await encryptField(JSON.stringify(await makeVapidKeys()), env.DATA_ENCRYPTION_KEY);
    await db`INSERT INTO app_keys (name, value_enc) VALUES ('vapid', ${made}) ON CONFLICT (name) DO NOTHING`;
    v = await read();   // two first requests at once: both use the pair that was stored
  }
  return JSON.parse(await decryptField(v!, env.DATA_ENCRYPTION_KEY)) as VapidKeys;
}

/** Urdu words for the phone; the stored notification stays as it was written. {n} is the order number. */
const URDU: Record<string, [string, string]> = {
  'order.new': ['نیا آرڈر آیا ہے', 'آرڈر {n} قبول کریں'], 'order.placed': ['آرڈر ہو گیا', 'آرڈر {n} دکان کو بھیج دیا گیا'],
  'order.reminder': ['آرڈر جواب کے انتظار میں ہے', 'آرڈر {n} قبول کریں، گاہک انتظار کر رہا ہے'],
  'order.confirmed': ['دکان نے آرڈر قبول کر لیا', 'آرڈر {n}'], 'order.preparing': ['آپ کا سامان تیار ہو رہا ہے', 'آرڈر {n}'],
  'order.out_for_delivery': ['سامان راستے میں ہے', 'آرڈر {n}۔ ڈیلیوری کوڈ پاس رکھیں'], 'order.shipped': ['سامان روانہ ہو گیا', 'آرڈر {n}'],
  'order.ready_for_pickup': ['سامان تیار ہے', 'آرڈر {n} دکان سے لے لیں'], 'order.delivered': ['سامان پہنچ گیا', 'آرڈر {n}۔ اپنی رائے ضرور دیں'],
  'order.cancelled': ['آرڈر منسوخ ہو گیا', 'آرڈر {n}'], 'order.returned': ['آرڈر واپس ہو گیا', 'آرڈر {n}'], 'order.delivery_failed': ['ڈیلیوری نہیں ہو سکی', 'آرڈر {n}'],
  'order.bulk': ['زیادہ سامان کا ریٹ', '{b}'], 'offer.coins': ['آپ کو کوائن ملے', 'اگلے آرڈر پر استعمال کریں'], 'offer.coupon': ['آپ کو کوپن ملا', 'اگلے آرڈر پر خود لگ جائے گا'],
  'offer.price': ['قیمت کم ہو گئی', '{b}'], 'offer.sale': ['سیل شروع ہو گئی', '{b}'], 'offer.shop': ['آپ کی دکان سے نئی خبر', '{b}'], 'offer.bulk': ['دکان کا جواب آ گیا', '{b}'],
  'stock.low': ['اسٹاک کم ہے', '{b}'], 'settlement.paid': ['آپ کو رقم بھیج دی گئی', '{b}'], 'delivery.assigned': ['نئی ڈیلیوری', 'آپ کو ایک ڈیلیوری ملی ہے'],
};
export function pushText(n: { event: string; title: string; body: string }, ur: boolean): { title: string; body: string } {
  if (n.event === 'chat.message') return { title: n.title, body: n.body };   // the person's own words
  const u = ur ? URDU[n.event] : undefined;
  if (!u) return { title: n.title, body: n.body };
  const no = /[A-Z]{2,4}\d{6}-[\w-]+/.exec(`${n.title} ${n.body}`)?.[0] ?? '';
  return { title: u[0], body: u[1].replace('{n}', no).replace('{b}', n.body) };
}
export function pushLink(event: string, data: Record<string, unknown>): string {
  if (event.startsWith('staff.')) return String(data.link ?? '/admin');
  const desk = data.sellerId === 'a0000000-0000-4000-8000-000000000001' ? '/admin/store' : '/seller';   // the Official Store is run from the admin side
  if (event === 'chat.message') return data.shop ? `${desk}?tab=chat&chat=${data.chatId}` : `/chat?id=${data.chatId}`;
  if (event === 'order.bulk') return `${desk}?tab=offers`;
  if (event.startsWith('offer.')) return /^\/[a-z]/.test(String(data.page ?? '')) ? String(data.page) : '/account/offers';
  if (['order.new', 'order.reminder', 'order.cancel_shop'].includes(event)) return `${desk}?tab=orders`;
  if (event === 'delivery.assigned' || event.startsWith('rider.')) return '/rider';
  if (data.orderId) return `/orders/${data.orderId}`;
  if (event.startsWith('order.') || event.startsWith('payment.')) return '/orders';
  return data.sellerId || /^(seller|product|stock|settlement|fee)\./.test(event) ? '/seller' : '/account';
}

/** Sends one stored notification to every phone of that person. Never inside a transaction: the network can be slow. */
export async function deliverPush(sql: Sql, env: Env, notificationId: string): Promise<number> {
  if ((await sql`SELECT 1 FROM feature_flags WHERE key = 'push_notifications' AND NOT enabled`).length) return 0;
  const subs = await sql`SELECT s.id, s.endpoint, s.p256dh, s.auth, n.event, n.title, n.body, n.data, u.preferred_locale, np.muted
      FROM notifications n JOIN users u ON u.id = n.user_id JOIN push_subscriptions s ON s.user_id = n.user_id
      LEFT JOIN notification_preferences np ON np.user_id = n.user_id
     WHERE n.id = ${notificationId} AND coalesce(np.push, true) AND n.created_at > now() - interval '1 day' LIMIT 10`;
  if (!subs.length || ((subs[0].muted as string[] | null) ?? []).includes(kindOf(subs[0].event as string, subs[0].data as Record<string, unknown>))) return 0;
  const keys = await vapidKeys(sql, env), contact = (env.CORS_ORIGINS ?? '').split(',').find((x) => x.startsWith('https://'))?.trim() ?? 'https://zahi.pk';
  let sent = 0;
  await Promise.all(subs.map(async (s) => {
    const t = pushText(s as never, s.preferred_locale === 'ur'), data = s.data as Record<string, unknown>;
    const r = await sendPush(keys, s as never, { ...t, url: pushLink(s.event as string, data), tag: String(data.chatId ?? data.sellerOrderId ?? data.orderId ?? s.event), urgent: ['order.new', 'order.reminder'].includes(s.event as string) }, contact);
    if (r === 'ok') { sent++; if (s.fails) await sql`UPDATE push_subscriptions SET fails = 0 WHERE id = ${s.id as string}`; }
    else if (r === 'gone') await sql`DELETE FROM push_subscriptions WHERE id = ${s.id as string}`;
    else await sql`WITH f AS (UPDATE push_subscriptions SET fails = fails + 1 WHERE id = ${s.id as string} RETURNING id, fails) DELETE FROM push_subscriptions WHERE id IN (SELECT id FROM f WHERE fails >= 20)`;
  }));
  return sent;
}
