'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { isLoggedIn } from '@/lib/api';

const NAV = [
  ['/admin', 'Dashboard · ڈیش بورڈ'], ['/admin/official-store', 'Official Store'], ['/admin/config', 'Website & branding'],
  ['/admin/settings', 'Settings Center'], ['/admin/features', 'Feature Manager'], ['/admin/cities', 'Cities & areas'],
  ['/admin/sellers', 'Sellers'], ['/admin/products', 'Product review'], ['/admin/orders', 'Orders'], ['/admin/finance', 'Finance'],
  ['/admin/roles', 'Roles & permissions'], ['/admin/audit', 'Audit log'], ['/admin/trash', 'Trash'], ['/admin/backups', 'Backups & health'],
];

export default function AdminLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [authed, setAuthed] = useState<boolean | null>(null);
  useEffect(() => setAuthed(isLoggedIn()), []);
  if (authed === false) return <div className="card">Staff only. Please <Link href="/login?next=/admin">log in</Link>. Admin roles need two-step verification.</div>;
  return (
    <div className="admin">
      <aside aria-label="Admin navigation">
        <div style={{ fontWeight: 800, padding: '6px 10px', color: 'var(--zb-navy)' }}>ZAHI BAZAAR Admin</div>
        {NAV.map(([href, label]) => <Link key={href} href={href} className={path === href ? 'active' : ''}>{label}</Link>)}
      </aside>
      <section>{children}</section>
    </div>
  );
}
