// Every notification belongs to one app and one kind. The kind is what a person can switch off for himself.
export const OFFICIAL = 'a0000000-0000-4000-8000-000000000001';
export type NoticeApp = 'admin' | 'seller' | 'rider' | 'customer';
export const KINDS: Record<NoticeApp, readonly string[]> = {
  admin: ['shop_orders', 'shop_chat', 'shop_stock', 'orders', 'late_orders', 'summary', 'new_sellers', 'riders', 'products', 'returns', 'support', 'money', 'customers', 'seller_changes', 'deletes', 'backup', 'reviews', 'system', 'other'],
  seller: ['orders', 'chat', 'stock', 'products', 'money', 'summary', 'other'],
  rider: ['work', 'other'],
  customer: ['orders', 'chat', 'offers', 'other'],
};
/** "seller:orders", "admin:support", "customer:chat" ... */
export function kindOf(event: string, data: Record<string, unknown> = {}): string {
  const pick = (app: NoticeApp, k: string) => `${app}:${KINDS[app].includes(k) ? k : 'other'}`;
  if (event.startsWith('staff.')) return pick('admin', event.slice(6));
  if (event === 'delivery.assigned') return 'rider:work';
  if (event.startsWith('rider.')) return 'rider:other';
  if (event.startsWith('offer.')) return 'customer:offers';
  const shop = event === 'chat.message' ? !!data.shop : ['order.new', 'order.reminder', 'order.cancel_shop', 'order.bulk'].includes(event) || /^(seller|product|stock|settlement|fee|commission)\./.test(event) || (!!data.sellerId && !data.orderId && !event.startsWith('order.'));
  const k = event === 'seller.summary' ? 'summary' : event === 'chat.message' ? 'chat' : /^(order|payment|return|refund)\./.test(event) ? 'orders' : event.startsWith('stock.') ? 'stock' : event.startsWith('product.') ? 'products' : /^(settlement|fee|commission)\./.test(event) ? 'money' : 'other';
  if (!shop) return pick('customer', k);
  return data.sellerId === OFFICIAL ? pick('admin', `shop_${k}`) : pick('seller', k);
}
