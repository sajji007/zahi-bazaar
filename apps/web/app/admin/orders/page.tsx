'use client';
import { useState } from 'react';
import { api, rs } from '@/lib/api';
import { Json, Msg, useAction, useApi } from '@/components/ui';
import { askReason } from '@/components/admin';

type O = { id: string; sub_number: string; status: string; delivery_method: string; items_total: number; cod_amount: number; created_at: string; order_number?: string };
export default function AdminOrders() {
  const [status, setStatus] = useState('');
  const { data, error, reload } = useApi<{ orders: O[] }>(`/admin/orders${status ? `?status=${status}` : ''}`, [status]);
  const [open, setOpen] = useState<string | null>(null);
  const d = useApi<{ order: Record<string, any>; items: unknown[]; events: unknown[]; shipments: { id: string; status: string }[] }>(open ? `/admin/orders/${open}` : null, [open]);
  const [riderId, setRiderId] = useState('');
  const act = useAction();
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Orders</h1>
      <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ maxWidth: 240 }}><option value="">All statuses</option>
        {['pending', 'confirmed', 'preparing', 'assigned_for_delivery', 'out_for_delivery', 'shipped', 'delivered', 'delivery_failed', 'cancelled', 'returned'].map((s) => <option key={s}>{s}</option>)}</select>
      <Msg error={error ?? act.error} ok={act.ok} />
      <table><thead><tr><th>Order</th><th>Method</th><th>Amount</th><th>Status</th><th></th></tr></thead><tbody>
        {data?.orders.map((o) => <tr key={o.id}><td>{o.sub_number}<div className="muted">{new Date(o.created_at).toLocaleString()}</div></td><td>{o.delivery_method}</td><td>{rs(o.items_total)}<div className="muted">COD {rs(o.cod_amount)}</div></td>
          <td><span className="badge">{o.status}</span></td><td><button className="btn ghost" onClick={() => setOpen(o.id)}>Open</button></td></tr>)}
      </tbody></table>
      {open && d.data && <div className="card stack">
        <h3 style={{ margin: 0 }}>{d.data.order.sub_number} · {d.data.order.status}</h3>
        {d.data.order.delivery_method === 'zahi_rider' && d.data.shipments[0] && <div className="row"><input placeholder="Rider ID" value={riderId} onChange={(e) => setRiderId(e.target.value)} style={{ maxWidth: 320 }} />
          <button className="btn secondary" onClick={() => act.run(() => api(`/admin/shipments/${d.data!.shipments[0].id}/assign-rider`, { method: 'POST', body: { riderId } }), 'Rider assigned').then(d.reload)}>Assign rider</button></div>}
        <div className="row"><select id="ov" defaultValue=""><option value="">Admin override status…</option>{['confirmed', 'preparing', 'delivered', 'cancelled', 'delivery_failed', 'returned'].map((s) => <option key={s}>{s}</option>)}</select>
          <button className="btn danger" onClick={() => { const to = (document.getElementById('ov') as HTMLSelectElement).value; if (!to) return; const reason = askReason(`override to ${to}`); if (reason)
            act.run(() => api(`/admin/orders/${open}/override`, { method: 'POST', body: { to, reason } }), 'Overridden (audited)').then(() => { d.reload(); reload(); }); }}>Apply override</button></div>
        <details><summary>Items and timeline</summary><Json v={{ items: d.data.items, events: d.data.events, shipments: d.data.shipments }} /></details>
      </div>}
    </div>
  );
}
