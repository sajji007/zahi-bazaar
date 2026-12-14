'use client';
import { useParams } from 'next/navigation';
import { api, rs } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';

type D = { order: { order_number: string; status: string; grand_total: number; payment_method: string };
  sellerOrders: { id: string; sub_number: string; status: string; delivery_method: string; items_total: number; shipping_charge: number; cod_amount: number;
    store_name: string; pickup_address: string | null; tracking_number: string | null; courier_name: string | null; confirmationCode: string | null }[];
  items: { id: string; seller_order_id: string; title_snapshot: string; qty: number; unit_price: number; line_total: number }[];
  events: { seller_order_id: string; to_status: string; created_at: string; note: string | null }[] };

export default function OrderDetail() {
  const { id } = useParams<{ id: string }>();
  const { data, error, reload } = useApi<D>(`/orders/${id}`);
  const act = useAction();
  if (error) return <Msg error={error} />;
  if (!data) return null;
  return (
    <div className="stack">
      <h1>Order {data.order.order_number}</h1>
      <div className="muted">Total {rs(data.order.grand_total)} · {data.order.payment_method.toUpperCase()}</div>
      <Msg error={act.error} ok={act.ok} />
      {data.sellerOrders.map((s) => (
        <div key={s.id} className="card stack">
          <div className="row between"><b>{s.store_name} · {s.sub_number}</b><span className="badge">{s.status.replaceAll('_', ' ')}</span></div>
          {data.items.filter((i) => i.seller_order_id === s.id).map((i) => <div key={i.id}>{i.qty} × {i.title_snapshot} — {rs(i.line_total)}</div>)}
          <div className="muted">Delivery: {s.delivery_method.replace('_', ' ')} · {rs(s.shipping_charge)}{s.tracking_number ? ` · ${s.courier_name ?? 'Courier'} tracking ${s.tracking_number}` : ''}</div>
          {s.delivery_method === 'pickup' && s.pickup_address && <div className="muted">Pickup at: {s.pickup_address}</div>}
          {s.confirmationCode && <div className="alert info">Your {s.delivery_method === 'pickup' ? 'pickup' : 'delivery'} confirmation code: <b style={{ fontSize: 20, letterSpacing: 3 }}>{s.confirmationCode}</b><br />Share it only when you receive your parcel.</div>}
          <ol className="muted">{data.events.filter((e) => e.seller_order_id === s.id).map((e, k) => <li key={k}>{new Date(e.created_at).toLocaleString()} — {e.to_status?.replaceAll('_', ' ')}{e.note ? ` (${e.note})` : ''}</li>)}</ol>
          {['pending', 'confirmed'].includes(s.status) && <button className="btn ghost" disabled={act.busy} onClick={() => {
            if (confirm('Cancel this part of the order?')) act.run(() => api(`/orders/sub/${s.id}/cancel`, { method: 'POST', body: {} }), 'Cancelled').then(reload);
          }}>Cancel</button>}
        </div>
      ))}
    </div>
  );
}
