// Grouped menu: daily work first, then money, then settings. `key` links a menu item to a waiting-work count.
type NavItem = { href: string; label: string; icon: string; key?: string };
export const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  { title: 'Roz ka kaam', items: [
    { href: '/admin', label: 'Aaj', icon: '📊' },
    { href: '/admin/orders', label: 'Orders', icon: '🧾', key: 'pending' },
    { href: '/admin/sellers', label: 'Sellers', icon: '🏪', key: 'sellers_waiting' },
    { href: '/admin/products', label: 'Product check', icon: '🏷️', key: 'products_waiting' },
    { href: '/admin/people', label: 'Log aur riders', icon: '🧑' },
  ] },
  { title: 'Paisa', items: [
    { href: '/admin/commission', label: 'Commission & earnings', icon: '💰' },
    { href: '/admin/finance', label: 'Finance', icon: '🏦', key: 'commission_payments_waiting' },
    { href: '/admin/coupons', label: 'Coupons', icon: '🎟️' },
  ] },
  { title: 'Dukaan aur website', items: [
    { href: '/admin/official-store', label: 'Official Store', icon: '⭐' },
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

