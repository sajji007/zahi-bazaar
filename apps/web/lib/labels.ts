// One wording for order states, delivery methods and times, in both languages.
type L = [en: string, ur: string];
const STATUS: Record<string, L> = {
  pending: ['Waiting for the shop', 'دکان کی منظوری کا انتظار'], confirmed: ['Accepted by the shop', 'دکان نے قبول کر لیا'], preparing: ['Being prepared', 'تیار ہو رہا ہے'],
  ready_for_pickup: ['Ready to collect', 'تیار ہے، لے جائیں'], assigned_for_delivery: ['Given to the rider', 'رائیڈر کو دے دیا'], shipped: ['Sent by courier', 'کوریئر سے روانہ'],
  out_for_delivery: ['On the way', 'راستے میں ہے'], delivered: ['Delivered', 'مل گیا'], completed: ['Completed', 'مکمل'], cancelled: ['Cancelled', 'منسوخ'],
  delivery_failed: ['Could not be delivered', 'ڈیلیور نہیں ہو سکا'], return_requested: ['Return requested', 'واپسی کی درخواست'], returned: ['Returned', 'واپس ہو گیا'],
  refund_pending: ['Refund on its way', 'رقم واپس ہو رہی ہے'], refunded: ['Refunded', 'رقم واپس کر دی'], in_progress: ['In progress', 'جاری ہے'],
  partially_delivered: ['Partly delivered', 'کچھ سامان مل گیا'],
};
const METHOD: Record<string, L> = { seller_delivery: ['Home delivery', 'گھر پر ڈیلیوری'], zahi_rider: ['Home delivery (Zahi rider)', 'گھر پر ڈیلیوری (زاہی رائیڈر)'],
  courier: ['Courier', 'کوریئر'], pickup: ['Collect from the shop', 'دکان سے خود لیں'] };
const one = (t: Record<string, L>, k: string, ur: boolean) => t[k]?.[ur ? 1 : 0] ?? k.replaceAll('_', ' ');
export const statusText = (s: string, ur: boolean) => one(STATUS, s, ur);
export const methodText = (m: string, ur: boolean) => one(METHOD, m, ur);
export const statusTone = (s: string) => ['delivered', 'completed'].includes(s) ? 'green' : ['cancelled', 'delivery_failed', 'returned', 'refunded'].includes(s) ? 'red' : s === 'pending' ? 'orange' : '';
export const isDone = (s: string) => ['delivered', 'completed', 'cancelled', 'returned', 'refunded'].includes(s);

/** Steps shown on the order page and how far the order has come (-1: stopped). */
export function orderSteps(status: string, method: string, ur: boolean): { steps: string[]; at: number } {
  const steps = method === 'pickup'
    ? (ur ? ['آرڈر', 'قبول', 'تیار', 'مل گیا'] : ['Ordered', 'Accepted', 'Ready', 'Collected'])
    : (ur ? ['آرڈر', 'قبول', 'تیاری', 'راستے میں', 'مل گیا'] : ['Ordered', 'Accepted', 'Preparing', 'On the way', 'Delivered']);
  const last = steps.length - 1;
  const at: Record<string, number> = { pending: 0, confirmed: 1, preparing: method === 'pickup' ? 1 : 2, ready_for_pickup: 2, assigned_for_delivery: 2, shipped: 3, out_for_delivery: 3,
    delivered: last, completed: last, return_requested: last };
  return { steps, at: at[status] ?? -1 };
}
export function etaText(o: { etaMinutes?: number; etaDays?: [number, number] }, ur: boolean): string {
  if (o.etaMinutes) {
    const m = o.etaMinutes;
    if (m < 60) return ur ? `تقریباً ${m} منٹ` : `about ${m} min`;
    if (m < 1440) { const h = Math.round(m / 30) / 2; return ur ? `تقریباً ${h} گھنٹے` : `about ${h} hour${h === 1 ? '' : 's'}`; }
    const d = Math.round(m / 1440); return ur ? `تقریباً ${d} دن` : `about ${d} day${d === 1 ? '' : 's'}`;
  }
  return o.etaDays ? (ur ? `${o.etaDays[0]} سے ${o.etaDays[1]} دن` : `${o.etaDays[0]}–${o.etaDays[1]} days`) : '';
}
export const waLink = (phone: string, text: string) => `https://wa.me/${phone.replace(/[^0-9]/g, '').replace(/^0/, '92')}?text=${encodeURIComponent(text)}`;

/** The four groups on the account page and above the list of orders. */
export type OrderGroup = 'wait' | 'way' | 'done' | 'back';
export function orderGroup(o: { status: string; shipment_statuses: string[] | null }): OrderGroup {
  const s = o.shipment_statuses?.length ? o.shipment_statuses : [o.status];
  if (s.some((x) => ['pending', 'pending_confirmation', 'placed'].includes(x))) return 'wait';
  if (s.every((x) => ['cancelled', 'returned'].includes(x))) return 'back';
  if (s.every((x) => ['delivered', 'completed', 'cancelled', 'returned'].includes(x))) return 'done';
  return 'way';
}
