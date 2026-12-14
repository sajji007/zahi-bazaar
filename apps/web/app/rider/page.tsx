'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, isLoggedIn, rs } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';

type A = { id: string; status: string; cod_amount: number; sub_number: string; order_status: string; store_name: string; pickup_address: string | null;
  drop_address: { recipientName?: string; phone?: string; line1?: string; landmark?: string; areaName?: string } };

// Rider app (installable PWA via the site manifest). Live GPS tracking is not part of this version.
export default function Rider() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  useEffect(() => setAuthed(isLoggedIn()), []);
  const me = useApi<{ rider: { is_available: boolean; full_name?: string }; cashInHand: number }>(authed ? '/rider/me' : null, [authed]);
  const list = useApi<{ assignments: A[] }>(authed ? '/rider/assignments' : null, [authed]);
  const act = useAction();
  const refresh = () => { me.reload(); list.reload(); };
  if (authed === false) return <div className="card">Riders: please <Link href="/login?next=/rider">log in</Link>.</div>;
  if (me.error) return <Msg error={me.error} />;
  if (!me.data) return null;
  return (
    <div className="stack" style={{ maxWidth: 560, margin: '0 auto' }}>
      <div className="card row between">
        <div><b>Cash in hand</b><div className="price" style={{ fontSize: 22 }}>{rs(me.data.cashInHand)}</div><div className="muted">Hand it over to Zahi Bazaar finance daily.</div></div>
        <button className={me.data.rider.is_available ? 'btn' : 'btn ghost'} onClick={() => act.run(() => api('/rider/availability', { method: 'POST', body: { available: !me.data!.rider.is_available } })).then(refresh)}>
          {me.data.rider.is_available ? 'Available' : 'Off duty'}</button>
      </div>
      <Msg error={act.error} ok={act.ok} />
      {list.data?.assignments.length === 0 && <p className="muted">No deliveries assigned right now.</p>}
      {list.data?.assignments.map((a) => (
        <div key={a.id} className="card stack">
          <div className="row between"><b>{a.sub_number}</b><span className="badge">{a.status.replaceAll('_', ' ')}</span></div>
          <div><b>Pick up:</b> {a.store_name}, {a.pickup_address}</div>
          <div><b>Deliver to:</b> {a.drop_address.recipientName} · <a href={`tel:${a.drop_address.phone}`}>{a.drop_address.phone}</a><br />{a.drop_address.line1} {a.drop_address.landmark} {a.drop_address.areaName}</div>
          <div><b>Collect cash:</b> <span className="price">{rs(a.cod_amount)}</span></div>
          <div className="row">
            {a.status === 'assigned' && <button className="btn secondary" onClick={() => act.run(() => api(`/rider/assignments/${a.id}/picked-up`, { method: 'POST' }), 'Picked up').then(refresh)}>Picked up</button>}
            {a.status !== 'assigned' && <button className="btn" onClick={() => { const code = prompt('Customer confirmation code'); if (code) act.run(() => api(`/rider/assignments/${a.id}/delivered`, { method: 'POST', body: { code } }), 'Delivered ✓').then(refresh); }}>Delivered</button>}
            {a.status !== 'assigned' && <select defaultValue="" onChange={(e) => { const reason = e.target.value; e.target.value = ''; if (reason && confirm('Mark delivery as failed?')) act.run(() => api(`/rider/assignments/${a.id}/failed`, { method: 'POST', body: { reason } }), 'Marked failed').then(refresh); }} style={{ maxWidth: 220 }}>
              <option value="">Could not deliver…</option>{['customer_unreachable', 'customer_refused', 'wrong_address', 'customer_not_home', 'damaged', 'other'].map((r) => <option key={r} value={r}>{r.replaceAll('_', ' ')}</option>)}</select>}
          </div>
        </div>
      ))}
    </div>
  );
}
