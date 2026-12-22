'use client';
import { useState } from 'react';
import { F, toPaisa } from '@/components/form';
import { api, rs } from '@/lib/api';
import { Json, Msg, useAction, useApi } from '@/components/ui';
import { askReason } from '@/components/admin';
import { methodText, statusText, statusTone } from '@/lib/labels';

type O = { id: string; sub_number: string; status: string; delivery_method: string; items_total: number; cod_amount: number; created_at: string; order_number?: string };
export default function AdminOrders() {
  const [status, setStatus] = useState('');
  const { data, error, reload } = useApi<{ orders: O[] }>(`/admin/orders${status ? `?status=${status}` : ''}`, [status]);
  const [open, setOpen] = useState<string | null>(null);
  const d = useApi<{ order: Record<string, any>; items: unknown[]; events: unknown[]; shipments: { id: string; status: string }[] }>(open ? `/admin/orders/${open}` : null, [open]);
  const [riderId, setRiderId] = useState('');
  const riders = useApi<{ riders: { id: string; full_name: string; status: string; is_available: boolean; city_id: string; active_deliveries: number }[] }>('/admin/riders');
  const act = useAction();
  const couriers = useApi<{ providers: { id: string; name: string; is_active: boolean }[] }>(d.data?.order.delivery_method === 'courier' ? '/admin/couriers' : null, [open]);
  const [bk, setBk] = useState({ providerId: '', tracking: '', cost: '' });
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Orders</h1>
      <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ maxWidth: 240 }}><option value="">All statuses</option>
        {['pending', 'confirmed', 'preparing', 'assigned_for_delivery', 'out_for_delivery', 'shipped', 'delivered', 'delivery_failed', 'cancelled', 'returned'].map((s) => <option key={s} value={s}>{statusText(s, false)}</option>)}</select>
      <Msg error={error ?? act.error} ok={act.ok} />
      <table><thead><tr><th>Order</th><th>Method</th><th>Amount</th><th>Status</th><th></th></tr></thead><tbody>
        {data?.orders.map((o) => <tr key={o.id}><td>{o.sub_number}<div className="muted">{new Date(o.created_at).toLocaleString()}</div></td><td>{methodText(o.delivery_method, false)}</td><td>{rs(o.items_total)}<div className="muted">COD {rs(o.cod_amount)}</div></td>
          <td><span className={`badge ${statusTone(o.status)}`}>{statusText(o.status, false)}</span></td><td><button className="btn ghost" onClick={() => setOpen(o.id)}>Open</button></td></tr>)}
      </tbody></table>
      {open && d.data && <div className="card stack">
        <h3 style={{ margin: 0 }}>{d.data.order.sub_number} · {statusText(d.data.order.status, false)}</h3>
        {d.data.order.address_snapshot && <p style={{ margin: 0 }}>{[d.data.order.address_snapshot.recipientName ?? d.data.order.address_snapshot.name, d.data.order.address_snapshot.phone, d.data.order.address_snapshot.line1, d.data.order.address_snapshot.landmark].filter(Boolean).join(' · ')}</p>}
        {d.data.order.delivery_method === 'zahi_rider' && d.data.shipments[0] && <div className="row"><select aria-label="Rider" value={riderId} onChange={(e) => setRiderId(e.target.value)} style={{ maxWidth: 320 }}><option value="">Rider chunein…</option>{riders.data?.riders.filter((r) => r.status === 'active' && r.city_id === d.data!.order.origin_city_id).map((r) => <option key={r.id} value={r.id}>{r.full_name}{r.is_available ? '' : ' (off duty)'} · {r.active_deliveries} deliveries</option>)}</select>
          <button className="btn secondary" disabled={!riderId} onClick={() => act.run(() => api(`/admin/shipments/${d.data!.shipments[0].id}/assign-rider`, { method: 'POST', body: { riderId } }), 'Rider assigned').then(d.reload)}>Assign rider</button></div>}
        {d.data.order.delivery_method === 'courier' && d.data.shipments[0] && d.data.order.status === 'preparing' && <div className="row" style={{ alignItems: 'end' }}><F label="Courier"><select value={bk.providerId} onChange={(e) => setBk({ ...bk, providerId: e.target.value })}><option value="">Chunein…</option>{couriers.data?.providers.filter((c) => c.is_active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></F>
          <F label="Tracking number"><input value={bk.tracking} onChange={(e) => setBk({ ...bk, tracking: e.target.value })} /></F><F label="Kharcha Rs" w={110}><input inputMode="decimal" value={bk.cost} onChange={(e) => setBk({ ...bk, cost: e.target.value })} /></F>
          <button className="btn secondary" disabled={!bk.providerId || bk.tracking.trim().length < 3 || act.busy} onClick={() => act.run(() => api(`/admin/shipments/${d.data!.shipments[0].id}/courier-booking`, { method: 'POST', body: { providerId: bk.providerId, bookingRef: bk.tracking, trackingNumber: bk.tracking, courierCost: toPaisa(bk.cost) } }), 'Courier ko de diya').then(() => { d.reload(); reload(); })}>Courier ko de diya</button></div>}
        <div className="row"><select id="ov" defaultValue=""><option value="">Admin override status…</option>{['confirmed', 'preparing', 'delivered', 'cancelled', 'delivery_failed', 'returned'].map((s) => <option key={s}>{s}</option>)}</select>
          <button className="btn danger" onClick={() => { const to = (document.getElementById('ov') as HTMLSelectElement).value; if (!to) return; const reason = askReason(`override to ${to}`); if (reason)
            act.run(() => api(`/admin/orders/${open}/override`, { method: 'POST', body: { to, reason } }), 'Overridden (audited)').then(() => { d.reload(); reload(); }); }}>Apply override</button></div>
        <details><summary>Items and timeline</summary><Json v={{ items: d.data.items, events: d.data.events, shipments: d.data.shipments }} /></details>
      </div>}
    </div>
  );
}
