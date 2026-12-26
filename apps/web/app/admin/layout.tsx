'use client';
import Link from '@/components/Link';
import { usePathname, useRouter } from 'next/navigation';
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, isLoggedIn, setSession } from '@/lib/api';
import { useApi } from '@/components/ui';
import { Icon } from '@/components/icons';
import { leaveApp } from '@/lib/inapp';
import { AdminBar } from '@/components/AdminBar';
import { allowed, roomCount, roomsFor, whereAmI, type Can } from '@/lib/admin-nav';
import { CanCtx } from '@/lib/staff';

// Roles that are NOT staff. Every other role (super_admin, admin_staff, finance, city_manager, support_agent, custom staff roles) is staff.
const NON_STAFF = new Set(['customer', 'rider', 'seller_owner', 'seller_manager', 'seller_catalog', 'seller_delivery']);
const ROLE_NAME: Record<string, string> = {
  customer: 'customer', rider: 'rider', seller_owner: 'seller (shop owner)', seller_manager: 'shop manager',
  seller_catalog: 'shop catalog staff', seller_delivery: 'shop delivery staff',
};

type Me = { user: { full_name?: string; phone?: string; email?: string }; roles: { role: string }[]; mfaVerified: boolean; mfaRequired: boolean; can?: string[] };
type State = { kind: 'loading' } | { kind: 'out' } | { kind: 'wait' } | { kind: 'not_staff'; me: Me } | { kind: 'staff'; me: Me };

export default function AdminLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [st, setSt] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    let again: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      if (!isLoggedIn()) { setSt({ kind: 'out' }); return; }
      setSt((s) => (s.kind === 'out' ? { kind: 'loading' } : s));   // just logged in: the next page must not see the old "out" and send the person back to the login
      api<Me>('/auth/me').then((me) => {
        const staff = me.roles.some((r) => !NON_STAFF.has(r.role));
        setSt(staff ? { kind: 'staff', me } : { kind: 'not_staff', me });
      }).catch(() => { if (!isLoggedIn()) { setSt({ kind: 'out' }); return; }
        // no internet or a busy server is not a log-out: keep the login and ask again by itself
        setSt((s) => (s.kind === 'staff' ? s : { kind: 'wait' })); clearTimeout(again); again = setTimeout(check, 4000); });
    };
    check();
    window.addEventListener('zb-auth', check);
    return () => { clearTimeout(again); window.removeEventListener('zb-auth', check); };
  }, []);

  const switchToAdmin = () => {
    leaveApp();
    api('/auth/logout', { method: 'POST' }).catch(() => {}).finally(() => { setSession(null); router.push('/admin/login'); });
  };

  const door = path === '/admin/login' || path === '/admin/setup';
  useEffect(() => { if (st.kind === 'out' && !door) router.replace(`/admin/login?next=${encodeURIComponent(path)}`); }, [st.kind, door, path, router]);
  if (door) return <>{children}</>;
  if (st.kind === 'wait') return <div className="card stack"><h2>Internet nahi mil raha</h2><p>Aap ka login mehfooz hai. Internet aate hi yeh page khud khul jayega.</p></div>;
  if (st.kind === 'loading' || st.kind === 'out') return <div className="card">Checking your account…</div>;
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
  return <AdminShell can={st.me.can ?? null} path={path} mfaWarn={st.me.mfaRequired && !st.me.mfaVerified} onRelogin={switchToAdmin}>{children}</AdminShell>;
}

function AdminShell({ can, path, mfaWarn, onRelogin, children }: { can: Can; path: string; mfaWarn: boolean; onRelogin: () => void; children: ReactNode }) {
  const counts = useApi<Record<string, number>>('/admin/dashboard', [path]);
  const rooms = roomsFor(can), here = whereAmI(path), item = here.item, room = rooms.find((r) => r.id === here.room.id) ?? { ...here.room, groups: [] }, ok = allowed(item, can);
  // on a phone a table row becomes a card; each value then needs its column's name beside it
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const name = () => box.current?.querySelectorAll('table').forEach((t) => { const h = [...t.querySelectorAll('thead th')].map((x) => x.textContent ?? ''); if (h.length) t.querySelectorAll('tbody > tr').forEach((r) => [...(r as HTMLTableRowElement).cells].forEach((c, i) => { const l = c.colSpan > 1 ? '' : h[i] ?? ''; if (c.dataset.label !== l) c.dataset.label = l; })); });
    name(); const o = new MutationObserver(name); if (box.current) o.observe(box.current, { childList: true, subtree: true }); return () => o.disconnect();
  }, []);
  return (
    <div className="admin3">
      <nav className="rooms" aria-label="Admin rooms">{rooms.map((r) => { const n = roomCount(r, counts.data); return (
        <Link key={r.id} href={r.href} className={r.id === room.id ? 'on' : ''} aria-current={r.id === room.id ? 'true' : undefined}><span className="aico"><Icon name={r.icon} /></span><span>{r.label}</span>{n > 0 && <b className="acount">{n}</b>}</Link>); })}
        <button type="button" onClick={onRelogin}>Logout</button></nav>
      <div className="admin2">
        <aside aria-label={room.label}>
          {room.id === 'settings' && <Link href="/admin" className={path === '/admin' ? 'on' : ''}><span className="aico"><Icon name="home" size={20} /></span><span className="alabel">Tamam settings</span></Link>}
          {room.groups.map((g) => <div key={g.title}><div className="agroup">{g.title}</div>
            {g.items.map((i) => { const n = i.key ? Number(counts.data?.[i.key] ?? 0) : 0; return (
              <Link key={i.href} href={i.href} className={item?.href === i.href ? 'on' : ''}><span className="aico"><Icon name={i.icon} size={20} /></span><span className="alabel">{i.label}</span>{n > 0 && <span className="acount">{n}</span>}</Link>); })}</div>)}
        </aside>
        <section ref={box}>
          {room.id === 'settings' ? path !== '/admin' && <Link href="/admin" className="amobile">← Tamam settings</Link>
            : <div className="chips scroll roomchips">{room.groups.flatMap((g) => g.items).map((i) => { const n = i.key ? Number(counts.data?.[i.key] ?? 0) : 0; return <Link key={i.href} href={i.href} className={`chip${item?.href === i.href ? ' on' : ''}`}>{i.label}{n > 0 ? ` (${n})` : ''}</Link>; })}</div>}
          {mfaWarn && <div className="alert info">Two-step check is not done for this session. <a href="#" onClick={(e) => { e.preventDefault(); onRelogin(); }}>Log in again</a> and enter the code from your authenticator app.</div>}
          {ok ? <CanCtx.Provider value={can}>{children}</CanCtx.Provider> : <div className="card stack"><h2>Yeh safha aap ke liye nahi</h2><p>Aap ke kaam mein is ki ijazat shamil nahi. Zaroorat ho to malik se kahein.</p><p><Link className="btn" href="/admin">Wapas</Link></p></div>}
          {path === '/admin' && <Link className="btn ghost outbtn" href="/admin/ghanti"><Icon name="bell" size={19} /> Meri ghanti: On / Off</Link>}
          {path === '/admin' && <button type="button" className="btn ghost outbtn" onClick={onRelogin}>Logout</button>}
        </section>
      </div>
      <Suspense><AdminBar counts={counts.data} can={can} /></Suspense>
    </div>
  );
}
