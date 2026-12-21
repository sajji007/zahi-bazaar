'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { api, isLoggedIn, setSession } from '@/lib/api';

const NAV = [
  ['/admin', 'Dashboard · ڈیش بورڈ'], ['/admin/official-store', 'Official Store'], ['/admin/config', 'Website & branding'],
  ['/admin/settings', 'Settings Center'], ['/admin/features', 'Feature Manager'], ['/admin/cities', 'Cities & areas'],
  ['/admin/sellers', 'Sellers'], ['/admin/products', 'Product review'], ['/admin/orders', 'Orders'], ['/admin/finance', 'Finance'], ['/admin/commission', 'Commission & earnings'],
  ['/admin/roles', 'Roles & permissions'], ['/admin/audit', 'Audit log'], ['/admin/trash', 'Trash'], ['/admin/backups', 'Backups & health'],
];

// Roles that are NOT staff. Every other role (super_admin, admin_staff, finance, city_manager, support_agent, custom staff roles) is staff.
const NON_STAFF = new Set(['customer', 'rider', 'seller_owner', 'seller_manager', 'seller_catalog', 'seller_delivery']);
const ROLE_NAME: Record<string, string> = {
  customer: 'customer', rider: 'rider', seller_owner: 'seller (shop owner)', seller_manager: 'shop manager',
  seller_catalog: 'shop catalog staff', seller_delivery: 'shop delivery staff',
};

type Me = { user: { full_name?: string; phone?: string; email?: string }; roles: { role: string }[]; mfaVerified: boolean; mfaRequired: boolean };
type State = { kind: 'loading' } | { kind: 'out' } | { kind: 'not_staff'; me: Me } | { kind: 'staff'; me: Me };

export default function AdminLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [st, setSt] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    const check = () => {
      if (!isLoggedIn()) { setSt({ kind: 'out' }); return; }
      api<Me>('/auth/me').then((me) => {
        const staff = me.roles.some((r) => !NON_STAFF.has(r.role));
        setSt(staff ? { kind: 'staff', me } : { kind: 'not_staff', me });
      }).catch(() => setSt({ kind: 'out' }));
    };
    check();
    window.addEventListener('zb-auth', check);
    return () => window.removeEventListener('zb-auth', check);
  }, []);

  const switchToAdmin = () => {
    api('/auth/logout', { method: 'POST' }).catch(() => {}).finally(() => { setSession(null); router.push('/login?next=/admin'); });
  };

  if (st.kind === 'loading') return <div className="card">Checking your account…</div>;
  if (st.kind === 'out') return (
    <div className="card stack" style={{ maxWidth: 560 }}>
      <h2>Admin login</h2>
      <p>Staff only. Log in with the Super Admin email and password. Admin roles also need a 6-digit code from an authenticator app (Google Authenticator or Microsoft Authenticator).</p>
      <p><Link className="btn" href="/login?next=/admin">Log in as admin</Link></p>
    </div>
  );
  if (st.kind === 'not_staff') {
    const who = st.me.user.full_name || st.me.user.phone || st.me.user.email || 'this account';
    const roles = st.me.roles.map((r) => ROLE_NAME[r.role] ?? r.role).join(', ') || 'customer';
    return (
      <div className="card stack" style={{ maxWidth: 560 }}>
        <h2>This is not an admin account</h2>
        <p>You are logged in as <b>{who}</b> ({roles}). The admin side opens only for staff accounts such as the Super Admin.</p>
        <p>To open admin, log out of this account and log in with the Super Admin email and password.</p>
        <p><button className="btn" onClick={switchToAdmin}>Log out and log in as admin</button> <Link className="btn secondary" href="/">Back to the shop</Link></p>
      </div>
    );
  }
  return (
    <div className="admin">
      <aside aria-label="Admin navigation">
        <div style={{ fontWeight: 800, padding: '6px 10px', color: 'var(--zb-navy)' }}>ZAHI BAZAAR Admin</div>
        {NAV.map(([href, label]) => <Link key={href} href={href} className={path === href ? 'active' : ''}>{label}</Link>)}
      </aside>
      <section>
        {st.me.mfaRequired && !st.me.mfaVerified && <div className="alert info">Two-step check is not done for this session. <a href="#" onClick={(e) => { e.preventDefault(); switchToAdmin(); }}>Log in again</a> and enter the code from your authenticator app.</div>}
        {children}
      </section>
    </div>
  );
}
