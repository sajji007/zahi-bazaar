// Grouped menu: daily work first, then money, then settings. `key` links a menu item to a waiting-work count.
type NavItem = { href: string; label: string; icon: string; key?: string };
export const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  { title: 'Roz ka kaam', items: [
    { href: '/admin', label: 'Aaj', icon: '📊' },
    { href: '/admin/orders', label: 'Orders', icon: '🧾', key: 'pending' },
    { href: '/admin/sellers', label: 'Sellers', icon: '🏪', key: 'sellers_waiting' },
    { href: '/admin/products', label: 'Product check', icon: '🏷️', key: 'products_waiting' },
    { href: '/admin/catalogue', label: 'Tamam products', icon: '📦' },
    { href: '/admin/returns', label: 'Wapsi & refund', icon: '↩️', key: 'returns_open' },
    { href: '/admin/support', label: 'Madad & shikayat', icon: '💬', key: 'tickets_open' },
    { href: '/admin/people', label: 'Log aur riders', icon: '🧑' },
  ] },
  { title: 'Paisa', items: [
    { href: '/admin/commission', label: 'Commission & earnings', icon: '💰' },
    { href: '/admin/finance', label: 'Finance', icon: '🏦', key: 'commission_payments_waiting' },
    { href: '/admin/coupons', label: 'Coupons', icon: '🎟️' },
    { href: '/admin/fees', label: 'Dukaan ki fees', icon: '🧾' },
    { href: '/admin/reports', label: 'Report', icon: '📊' },
  ] },
  { title: 'Dukaan aur website', items: [
    { href: '/admin/official-store', label: 'Official Store', icon: '⭐' },
    { href: '/admin/official-store/business', label: 'Store: stock & munafa', icon: '📈' },
    { href: '/admin/categories', label: 'Categories', icon: '🗂️' },
    { href: '/admin/banners', label: 'Banners', icon: '🖼️' },
    { href: '/admin/pages', label: 'Apne pages', icon: '📝' },
    { href: '/admin/couriers', label: 'Courier & zones', icon: '🚚' },
    { href: '/admin/config', label: 'Website & branding', icon: '🎨' },
    { href: '/admin/legal', label: 'Policies', icon: '📄' },
    { href: '/admin/cities', label: 'Cities & areas', icon: '🏙️' },
  ] },
  { title: 'Settings', items: [
    { href: '/admin/settings', label: 'Settings Center', icon: '⚙️' },
    { href: '/admin/features', label: 'On/Off switches', icon: '🎛️' },
    { href: '/admin/roles', label: 'Roles & permissions', icon: '🔐' },
    { href: '/admin/audit', label: 'Audit log', icon: '📜' },
    { href: '/admin/trash', label: 'Trash', icon: '🗑️' },
    { href: '/admin/backups', label: 'Backups & health', icon: '💾' },
  ] },
];

