// The admin side has three rooms. Settings is what opens first; the owner's own shop and the marketplace's daily work are
// separate rooms, so each menu stays short. `key` links an item to a waiting-work count.
export type NavItem = { href: string; label: string; icon: string; key?: string; note?: string };
export type Room = { id: 'settings' | 'store' | 'work'; href: string; label: string; icon: string; note: string; groups: { title: string; items: NavItem[] }[] };
export const ROOMS: Room[] = [
  { id: 'settings', href: '/admin', label: 'Settings', icon: 'gear', note: 'Website, app aur bazaar ke usool', groups: [
    { title: 'Aam settings', items: [
      { href: '/admin/settings', label: 'Aasan settings', icon: 'gear', note: 'WhatsApp, zaban, order, delivery, dukaandar' },
      { href: '/admin/features', label: 'On/Off switches', icon: 'switch', note: 'Har module chalu ya band, aur kis baat ki khabar mile' },
      { href: '/admin/cities', label: 'Sheher aur ilaqay', icon: 'pin', note: 'Naya sheher kholein ya band karein' },
      { href: '/admin/couriers', label: 'Courier aur zones', icon: 'truck', note: 'Courier company, rate, delivery zone' },
    ] },
    { title: 'Website aur app ki shakal', items: [
      { href: '/admin/config', label: 'Website aur branding', icon: 'image', note: 'Homepage, rang, menu, footer, elaan' },
      { href: '/admin/banners', label: 'Banners', icon: 'image', note: 'Homepage ki bari tasveerein' },
      { href: '/admin/categories', label: 'Categories', icon: 'grid', note: 'Cheezon ki qismein' },
      { href: '/admin/pages', label: 'Apne pages', icon: 'page', note: 'About us jaise pages' },
      { href: '/admin/legal', label: 'Policies', icon: 'page', note: 'Privacy, shartein, wapsi' },
    ] },
    { title: 'Commission aur fees', items: [
      { href: '/admin/commission', label: 'Commission', icon: 'cash', note: 'Dukaan, category ya sheher ke hisaab se' },
      { href: '/admin/fees', label: 'Dukaan ki fees', icon: 'page', note: 'Mahana ya khaas fees' },
      { href: '/admin/offers', label: 'Offer aur inaam', icon: 'star', note: 'Coins, dost ka inaam, der ka muawza' },
      { href: '/admin/coupons', label: 'Coupons', icon: 'tag', note: 'Discount code' },
    ] },
    { title: 'Hifazat', items: [
      { href: '/admin/roles', label: 'Staff aur ijazatein', icon: 'lock', note: 'Kaun kya kar sakta hai' },
      { href: '/admin/audit', label: 'Audit log', icon: 'eye', note: 'Kis ne kya badla' },
      { href: '/admin/trash', label: 'Trash', icon: 'trash', note: 'Hatai hui cheezein wapas lein' },
      { href: '/admin/backups', label: 'Backup aur sehat', icon: 'box', note: 'Data ki copy, system ka haal' },
    ] },
  ] },
  { id: 'store', href: '/admin/store', label: 'Mera Official Store', icon: 'star', note: 'Aap ki apni dukaan: products, orders, stock, munafa', groups: [
    { title: 'Meri dukaan', items: [
      { href: '/admin/store', label: 'Products aur orders', icon: 'shop' },
      { href: '/admin/official-store/business', label: 'Stock aur munafa', icon: 'chart' },
      { href: '/admin/official-store', label: 'Naam, logo, banner', icon: 'image' },
    ] },
  ] },
  { id: 'work', href: '/admin/work', label: 'Bazaar ka kaam', icon: 'page', note: 'Dusri dukaanon ki manzoori, orders, wapsi, paisa', groups: [
    { title: 'Roz ka kaam', items: [
      { href: '/admin/work', label: 'Aaj', icon: 'chart' },
      { href: '/admin/orders', label: 'Orders', icon: 'page', key: 'pending' },
      { href: '/admin/sellers', label: 'Sellers', icon: 'shop', key: 'sellers_waiting' },
      { href: '/admin/products', label: 'Product check', icon: 'tag', key: 'products_waiting' },
      { href: '/admin/catalogue', label: 'Tamam products', icon: 'box' },
      { href: '/admin/returns', label: 'Wapsi aur refund', icon: 'back', key: 'returns_open' },
      { href: '/admin/support', label: 'Madad aur shikayat', icon: 'chat', key: 'tickets_open' },
      { href: '/admin/people', label: 'Log aur riders', icon: 'user' },
    ] },
    { title: 'Paisa', items: [
      { href: '/admin/finance', label: 'Finance', icon: 'cash', key: 'commission_payments_waiting' },
      { href: '/admin/reports', label: 'Report', icon: 'chart' },
    ] },
  ] },
];
/** The longest matching address wins, so /admin/official-store/business does not also light up /admin/official-store. */
export function whereAmI(path: string): { room: Room; item: NavItem | null } {
  let best: { room: Room; item: NavItem } | null = null;
  for (const room of ROOMS) for (const g of room.groups) for (const item of g.items)
    if ((path === item.href || path.startsWith(`${item.href}/`)) && (!best || item.href.length > best.item.href.length)) best = { room, item };
  return best ?? { room: ROOMS[0], item: null };
}
export const roomCount = (room: Room, counts: Record<string, unknown> | null | undefined) =>
  room.groups.flatMap((g) => g.items).reduce((n, i) => n + (i.key ? Number(counts?.[i.key] ?? 0) : 0), 0);
