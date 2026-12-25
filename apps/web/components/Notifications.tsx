'use client';
import Link from '@/components/Link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { every } from '@/lib/tick';

type N = { id: string; event: string; title: string; body: string; data: Record<string, string>; read_at: string | null; created_at: string };

/** Bell with the number of unread messages (new orders, order updates, shop approval). Checks while the page is in front. */
export function NotificationBell() {
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<N[] | null>(null);
  useEffect(() => {
    const check = () => api<{ unread: number }>('/notifications/unread').then((r) => setUnread(r.unread)).catch(() => {});
    check();
    return every(check, 90_000);
  }, []);
  const toggle = () => {
    if (open) { setOpen(false); return; }
    setOpen(true);
    api<{ notifications: N[] }>('/notifications?limit=10').then((r) => {
      setItems(r.notifications);
      if (r.notifications.some((n) => !n.read_at)) api('/notifications/read-all', { method: 'POST' }).then(() => setUnread(0)).catch(() => {});
    }).catch(() => setItems([]));
  };
  const mine = (n: N) => n.data?.sellerId === 'a0000000-0000-4000-8000-000000000001' ? '/admin/store' : '/seller';   // the Official Store is run from the admin side
  const href = (n: N) => n.event.startsWith('staff.') ? n.data?.link : n.event.startsWith('offer.') ? n.data?.page ?? '/account/offers' : n.event === 'order.bulk' ? `${mine(n)}?tab=offers` : n.event === 'chat.message' ? (n.data?.shop ? `${mine(n)}?tab=chat&chat=${n.data.chatId}` : `/chat?id=${n.data.chatId}`) : n.data?.orderId ? `/orders/${n.data.orderId}` : n.data?.sellerOrderId && n.event === 'order.new' ? `${mine(n)}?tab=orders` : n.data?.sellerId ? mine(n) : n.data?.sellerOrderId ? '/orders' : null;
  return (
    <span style={{ position: 'relative' }}>
      <a href="#" aria-label={`Notifications${unread ? `, ${unread} new` : ''}`} onClick={(e) => { e.preventDefault(); toggle(); }} className="zh-bell">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 10a6 6 0 0 1 12 0c0 5 2 6 2 6.500H4C4 16 6 15 6 10M10 20h4" /></svg>{unread > 0 && <b>{unread}</b>}</a>
      {open && <div className="card zh-notes">
        <div className="row between"><b>Notifications</b><button type="button" className="btn ghost sm" onClick={() => setOpen(false)}>Close</button></div>
        {!items && <p className="muted">Loading…</p>}
        {items && !items.length && <p className="muted">Nothing yet.</p>}
        {items?.map((n) => { const h = href(n); const inner = <><b style={{ display: 'block' }}>{n.title}</b><span>{n.body}</span>
          <div className="muted" style={{ fontSize: 12 }}>{new Date(n.created_at).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</div></>;
          return <div key={n.id} style={{ padding: '8px 0', borderTop: '1px solid var(--zb-border)', fontWeight: n.read_at ? 400 : 600 }}>
            {h ? <Link href={h} onClick={() => setOpen(false)} style={{ color: 'inherit' }}>{inner}</Link> : inner}</div>; })}
      </div>}
    </span>
  );
}
