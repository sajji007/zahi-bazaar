// The admin side has three rooms. Settings is what opens first; the owner's own shop and the marketplace's daily work are
// separate rooms, so each menu stays short. `key` links an item to a waiting-work count.
/** `need`: the page is shown to staff who have at least one of these permissions (the server checks every request itself). */
export type NavItem = { href: string; need: string; label: string; icon: string; key?: string; note?: string };
export type Room = { id: 'settings' | 'store' | 'work'; href: string; label: string; icon: string; note: string; groups: { title: string; items: NavItem[] }[] };
export const ROOMS: Room[] = [
  { id: 'settings', href: '/admin', label: 'Settings', icon: 'gear', note: 'Website, app aur bazaar ke usool', groups: [
    { title: 'Aam settings', items: [
      { href: '/admin/settings', need: 'settings.view', label: 'Aasan settings', icon: 'gear', note: 'WhatsApp, zaban, order, delivery, dukaandar' },
      { href: '/admin/features', need: 'features.manage flags.manage', label: 'On/Off switches', icon: 'switch', note: 'Har module chalu ya band, aur kis baat ki khabar mile' },
      { href: '/admin/cities', need: 'city.manage geo.manage', label: 'Sheher aur ilaqay', icon: 'pin', note: 'Naya sheher kholein ya band karein' },
      { href: '/admin/couriers', need: 'couriers.manage', label: 'Courier aur zones', icon: 'truck', note: 'Courier company, rate, delivery zone' },
    ] },
    { title: 'Website aur app ki shakal', items: [
      { href: '/admin/config', need: 'website.manage branding.manage', label: 'Website aur branding', icon: 'image', note: 'Homepage, rang, menu, footer, elaan' },
      { href: '/admin/banners', need: 'banners.manage', label: 'Banners', icon: 'image', note: 'Homepage ki bari tasveerein' },
      { href: '/admin/categories', need: 'categories.manage', label: 'Categories', icon: 'grid', note: 'Cheezon ki qismein' },
      { href: '/admin/pages', need: 'pages.manage', label: 'Apne pages', icon: 'page', note: 'About us jaise pages' },
      { href: '/admin/legal', need: 'legal.manage', label: 'Policies', icon: 'page', note: 'Privacy, shartein, wapsi' },
    ] },
    { title: 'Commission aur fees', items: [
      { href: '/admin/commission', need: 'commission.manage', label: 'Commission', icon: 'cash', note: 'Dukaan, category ya sheher ke hisaab se' },
      { href: '/admin/fees', need: 'fees.manage', label: 'Dukaan ki fees', icon: 'page', note: 'Mahana ya khaas fees' },
      { href: '/admin/offers', need: 'features.manage', label: 'Offer aur inaam', icon: 'star', note: 'Coins, dost ka inaam, der ka muawza' },
      { href: '/admin/coupons', need: 'coupons.manage', label: 'Coupons', icon: 'tag', note: 'Discount code' },
    ] },
    { title: 'Hifazat', items: [
      { href: '/admin/email', need: 'settings.manage', label: 'Email aur Google', icon: 'chat', note: 'Email kis company se jaye, Google login' },
      { href: '/admin/roles', need: 'staff.manage roles.manage', label: 'Staff aur ijazatein', icon: 'lock', note: 'Kaun kya kar sakta hai' },
      { href: '/admin/audit', need: 'audit.view', label: 'Audit log', icon: 'eye', note: 'Kis ne kya badla' },
      { href: '/admin/trash', need: 'trash.view', label: 'Trash', icon: 'trash', note: 'Hatai hui cheezein wapas lein' },
      { href: '/admin/backups', need: 'backups.view system.health.view', label: 'Backup aur sehat', icon: 'box', note: 'Data ki copy, system ka haal' },
    ] },
  ] },
  { id: 'store', href: '/admin/store', label: 'Mera Official Store', icon: 'star', note: 'Aap ki apni dukaan: products, orders, stock, munafa', groups: [
    { title: 'Meri dukaan', items: [
      { href: '/admin/store', need: 'official_store.manage', label: 'Products aur orders', icon: 'shop' },
      { href: '/admin/official-store/business', need: 'official_store.stock official_store.finance', label: 'Stock aur munafa', icon: 'chart' },
      { href: '/admin/official-store', need: 'official_store.manage', label: 'Naam, logo, banner', icon: 'image' },
    ] },
  ] },
  { id: 'work', href: '/admin/work', label: 'Bazaar ka kaam', icon: 'page', note: 'Dusri dukaanon ki manzoori, orders, wapsi, paisa', groups: [
    { title: 'Roz ka kaam', items: [
      { href: '/admin/work', need: 'orders.view_all reports.view', label: 'Aaj', icon: 'chart' },
      { href: '/admin/orders', need: 'orders.view_all', label: 'Orders', icon: 'page', key: 'pending' },
      { href: '/admin/sellers', need: 'sellers.view', label: 'Sellers', icon: 'shop', key: 'sellers_waiting' },
      { href: '/admin/products', need: 'products.moderate', label: 'Product check', icon: 'tag', key: 'products_waiting' },
      { href: '/admin/catalogue', need: 'products.moderate', label: 'Tamam products', icon: 'box' },
      { href: '/admin/returns', need: 'support.handle', label: 'Wapsi aur refund', icon: 'back', key: 'returns_open' },
      { href: '/admin/support', need: 'support.handle', label: 'Madad aur shikayat', icon: 'chat', key: 'tickets_open' },
      { href: '/admin/reviews', need: 'products.moderate', label: 'Gahakon ki raaye', icon: 'star', key: 'reviews_reported' },
      { href: '/admin/people', need: 'support.handle riders.manage', label: 'Log aur riders', icon: 'user' },
    ] },
    { title: 'Paisa', items: [
      { href: '/admin/finance', need: 'finance.view', label: 'Finance', icon: 'cash', key: 'commission_payments_waiting' },
      { href: '/admin/reports', need: 'reports.view', label: 'Report', icon: 'chart' },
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
export type Can = string[] | null;   // null: not told by the server, show everything
export const allowed = (item: Pick<NavItem, 'need'> | null, can: Can) => !item || !can || item.need.split(' ').some((n) => can.includes(n));
export const roomsFor = (can: Can): Room[] => ROOMS.map((r) => { const groups = r.groups.map((g) => ({ ...g, items: g.items.filter((i) => allowed(i, can)) })).filter((g) => g.items.length); return { ...r, href: r.id === 'settings' ? r.href : groups[0]?.items[0]?.href ?? r.href, groups }; }).filter((r) => r.id === 'settings' || r.groups.length);
