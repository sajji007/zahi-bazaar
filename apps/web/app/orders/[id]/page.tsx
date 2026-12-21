'use client';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api, mediaUrl, rs } from '@/lib/api';
import { uploadFile } from '@/lib/upload';
import { Msg, useAction, useApi } from '@/components/ui';

type D = { order: { order_number: string; status: string; grand_total: number; payment_method: string };
  sellerOrders: { id: string; sub_number: string; status: string; delivery_method: string; items_total: number; shipping_charge: number; cod_amount: number;
    store_name: string; store_phone: string | null; pickup_address: string | null; tracking_number: string | null; courier_name: string | null; confirmationCode: string | null }[];
  items: { id: string; seller_order_id: string; title_snapshot: string; qty: number; unit_price: number; line_total: number; reviewed: boolean }[];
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
          {data.items.filter((i) => i.seller_order_id === s.id).map((i) => <div key={i.id}>{i.qty} × {i.title_snapshot} — {rs(i.line_total)}
            {['delivered', 'completed'].includes(s.status) && (i.reviewed ? <span className="badge green" style={{ marginInlineStart: 8 }}>Review diya ✓</span>
              : <ReviewBox itemId={i.id} title={i.title_snapshot} onDone={reload} />)}</div>)}
          {s.store_phone && <div className="row" style={{ gap: 8 }}>
            <a className="btn ghost" href={`tel:${s.store_phone}`}>📞 Dukaan ko call</a>
            <a className="btn ghost" target="_blank" rel="noopener noreferrer"
              href={`https://wa.me/${s.store_phone.replace(/[^0-9]/g, '').replace(/^0/, '92')}?text=${encodeURIComponent(`Assalam o Alaikum, Zahi Bazaar order ${s.sub_number} ke baare mein baat karni hai.`)}`}>💬 WhatsApp dukaan</a></div>}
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

/** Stars, a few words and up to 3 photos, after the order has arrived. */
function ReviewBox({ itemId, title, onDone }: { itemId: string; title: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [stars, setStars] = useState(5);
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const act = useAction();
  if (!open) return <button className="btn ghost" style={{ marginInlineStart: 8, padding: '4px 10px' }} onClick={() => setOpen(true)}>⭐ Review dein</button>;
  return (
    <div className="card stack" style={{ marginTop: 8 }}>
      <b>{title}</b>
      <div className="row" style={{ gap: 4 }}>{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`${n} stars`} onClick={() => setStars(n)}
        style={{ fontSize: 28, background: 'none', border: 0, cursor: 'pointer', color: n <= stars ? '#E87918' : '#cbd5e0' }}>★</button>)}</div>
      <textarea placeholder="Kaisa laga? (optional)" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="row">{photos.map((k) => <img key={k} src={mediaUrl(k)} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8 }} />)}
        {photos.length < 3 && <label className="btn ghost" style={{ margin: 0 }}>📷 Photo lagayein<input type="file" accept="image/*" hidden onChange={(e) => {
          const file = e.target.files?.[0]; e.target.value = '';
          if (file) act.run(async () => { const r = await uploadFile(file, 'review'); setPhotos((p) => [...p, r.key]); });
        }} /></label>}</div>
      <div className="row"><button className="btn" disabled={act.busy} onClick={() => act.run(() => api('/reviews', { method: 'POST', body: { orderItemId: itemId, productRating: stars,
        body: text.trim() || undefined, imageKeys: photos } }), 'Shukriya! Review lag gaya').then((r) => { if (r) onDone(); })}>Review bhejein</button>
        <button className="btn ghost" onClick={() => setOpen(false)}>Baad mein</button></div>
      <Msg error={act.error} ok={act.ok} />
    </div>
  );
}
