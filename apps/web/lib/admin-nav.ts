// The admin side has three rooms. Settings is what opens first; the owner's own shop and the marketplace's daily work are
// separate rooms, so each menu stays short. `key` links an item to a waiting-work count.
export type NavItem = { href: string; label: string; icon: string; key?: string; note?: string };
export type Room = { id: 'settings' | 'store' | 'work'; href: string; label: string; icon: string; note: string; groups: { title: string; items: NavItem[] }[] };
export const ROOMS: Room[] = [
  { id: 'settings', href: '/admin', label: 'Settings', icon: '⚙️', note: 'Website, app aur bazaar ke usool', groups: [
    { title: 'Aam settings', items: [
      { href: '/admin/settings', label: 'Settings Center', icon: '⚙️', note: 'Phone, delivery, order, tax, hadd' },
      { href: '/admin/features', label: 'On/Off switches', icon: '🎛️', note: 'Kaun si cheez chalu, kaun si band' },
      { href: '/admin/cities', label: 'Sheher aur ilaqay', icon: '🏙️', note: 'Naya sheher kholein ya band karein' },
      { href: '/admin/couriers', label: 'Courier aur zones', icon: '🚚', note: 'Courier company, rate, delivery zone' },
    ] },
    { title: 'Website aur app ki shakal', items: [
      { href: '/admin/config', label: 'Website aur branding', icon: '🎨', note: 'Homepage, rang, menu, footer, elaan' },
      { href: '/admin/banners', label: 'Banners', icon: '🖼️', note: 'Homepage ki bari tasveerein' },
      { href: '/admin/categories', label: 'Categories', icon: '🗂️', note: 'Cheezon ki qismein' },
      { href: '/admin/pages', label: 'Apne pages', icon: '📝', note: 'About us jaise pages' },
      { href: '/admin/legal', label: 'Policies', icon: '📄', note: 'Privacy, shartein, wapsi' },
    ] },
    { title: 'Commission aur fees', items: [
      { href: '/admin/commission', label: 'Commission', icon: '💰', note: 'Dukaan, category ya sheher ke hisaab se' },
      { href: '/admin/fees', label: 'Dukaan ki fees', icon: '🧾', note: 'Mahana ya khaas fees' },
      { href: '/admin/coupons', label: 'Coupons', icon: '🎟️', note: 'Discount code' },
    ] },
    { title: 'Hifazat', items: [
      { href: '/admin/roles', label: 'Staff aur ijazatein', icon: '🔐', note: 'Kaun kya kar sakta hai' },
      { href: '/admin/audit', label: 'Audit log', icon: '📜', note: 'Kis ne kya badla' },
      { href: '/admin/trash', label: 'Trash', icon: '🗑️', note: 'Hatai hui cheezein wapas lein' },
      { href: '/admin/backups', label: 'Backup aur sehat', icon: '💾', note: 'Data ki copy, system ka haal' },
    ] },
  ] },
  { id: 'store', href: '/admin/store', label: 'Mera Official Store', icon: '⭐', note: 'Aap ki apni dukaan: products, orders, stock, munafa', groups: [
    { title: 'Meri dukaan', items: [
      { href: '/admin/store', label: 'Products aur orders', icon: '🏪' },
      { href: '/admin/official-store/business', label: 'Stock aur munafa', icon: '📈' },
      { href: '/admin/official-store', label: 'Naam, logo, banner', icon: '🎨' },
    ] },
  ] },
  { id: 'work', href: '/admin/work', label: 'Bazaar ka kaam', icon: '🧾', note: 'Dusri dukaanon ki manzoori, orders, wapsi, paisa', groups: [
    { title: 'Roz ka kaam', items: [
      { href: '/admin/work', label: 'Aaj', icon: '📊' },
      { href: '/admin/orders', label: 'Orders', icon: '🧾', key: 'pending' },
      { href: '/admin/sellers', label: 'Sellers', icon: '🏪', key: 'sellers_waiting' },
      { href: '/admin/products', label: 'Product check', icon: '🏷️', key: 'products_waiting' },
      { href: '/admin/catalogue', label: 'Tamam products', icon: '📦' },
      { href: '/admin/returns', label: 'Wapsi aur refund', icon: '↩️', key: 'returns_open' },
      { href: '/admin/support', label: 'Madad aur shikayat', icon: '💬', key: 'tickets_open' },
      { href: '/admin/people', label: 'Log aur riders', icon: '🧑' },
    ] },
    { title: 'Paisa', items: [
      { href: '/admin/finance', label: 'Finance', icon: '🏦', key: 'commission_payments_waiting' },
      { href: '/admin/reports', label: 'Report', icon: '📊' },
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
