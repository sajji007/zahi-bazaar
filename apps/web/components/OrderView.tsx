'use client';
// One order, the same for signed-in customers and for people tracking with an order number.
import { useState } from 'react';
import { api, mediaUrl, rs } from '@/lib/api';
import { uploadFile } from '@/lib/upload';
import { useI18n } from '@/lib/i18n';
import { isDone, methodText, orderSteps, statusText, statusTone, waLink } from '@/lib/labels';
import { Msg, useAction } from '@/components/ui';
import { Icon } from '@/components/icons';

export type OrderData = { order: { order_number: string; status: string; grand_total: number; payment_method: string; placed_at: string };
  sellerOrders: { id: string; sub_number: string; status: string; delivery_method: string; items_total: number; shipping_charge: number; cod_amount: number;
    store_name: string; store_phone: string | null; pickup_address: string | null; tracking_number: string | null; courier_name: string | null; confirmationCode: string | null }[];
  items: { id: string; seller_order_id: string; title_snapshot: string; qty: number; unit_price: number; line_total: number; reviewed: boolean }[];
  events: { seller_order_id: string; to_status: string; created_at: string; note: string | null }[] };

export function OrderView({ data, reload, own, fresh }: { data: OrderData; reload: () => void; own: boolean; fresh?: boolean }) {
  const ur = useI18n().locale === 'ur';
  const act = useAction();
  const when = (s: string) => new Date(s).toLocaleString(ur ? 'ur-PK' : 'en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return (
    <div className="stack oview">
      {fresh && data.sellerOrders.every((x) => x.status === 'pending') && <div className="alert ok">{ur ? 'آرڈر ہو گیا! دکان جلد قبول کرے گی۔ فون پاس رکھیں۔' : 'Order placed. The shop will accept it soon. Keep your phone with you.'}</div>}
      <div><h1>{ur ? 'آرڈر' : 'Order'} <span dir="ltr">{data.order.order_number}</span></h1>
        <p className="muted">{when(data.order.placed_at)} · {ur ? 'کل' : 'Total'} {rs(data.order.grand_total)}</p></div>
      <Msg error={act.error} ok={act.ok} />
      {data.sellerOrders.map((s) => {
        const st = orderSteps(s.status, s.delivery_method, ur);
        const pickup = s.delivery_method === 'pickup';
        return (
          <section key={s.id} className="card stack">
            <div className="row between"><h2><Icon name="shop" size={19} /> {s.store_name}</h2><span className={`badge ${statusTone(s.status)}`}>{statusText(s.status, ur)}</span></div>
            {st.at >= 0 && <ol className="steps">{st.steps.map((x, i) => <li key={x} className={i < st.at || isDone(s.status) ? 'done' : i === st.at ? 'now' : ''}><i>{i < st.at || isDone(s.status) ? <Icon name="check" size={14} /> : null}</i>{x}</li>)}</ol>}
            {s.confirmationCode && <div className="codebox"><div><b>{pickup ? (ur ? 'پک اپ کوڈ' : 'Pickup code') : (ur ? 'ڈیلیوری کوڈ' : 'Delivery code')}</b>
              <small>{ur ? 'یہ کوڈ صرف سامان ہاتھ میں لینے کے بعد بتائیں۔' : 'Tell this code only when the goods are in your hands.'}</small></div><strong dir="ltr">{s.confirmationCode}</strong></div>}
            <div className="olines">{data.items.filter((i) => i.seller_order_id === s.id).map((i) => <div key={i.id}><span>{i.qty} × {i.title_snapshot}</span><span>{rs(i.line_total)}</span>
              {own && ['delivered', 'completed'].includes(s.status) && (i.reviewed ? <small className="muted">{ur ? 'آپ رائے دے چکے ہیں' : 'You reviewed this'}</small> : <ReviewBox itemId={i.id} title={i.title_snapshot} onDone={reload} ur={ur} />)}</div>)}
              <div className="muted"><span>{methodText(s.delivery_method, ur)}</span><span>{s.shipping_charge ? rs(s.shipping_charge) : (ur ? 'مفت' : 'Free')}</span></div>
              {s.cod_amount > 0 && !isDone(s.status) && <div><b>{ur ? 'نقد دینے ہیں' : 'Cash to pay'}</b><b>{rs(s.cod_amount)}</b></div>}</div>
            {s.tracking_number && <p className="muted">{s.courier_name ?? 'Courier'}: <span dir="ltr">{s.tracking_number}</span></p>}
            {pickup && s.pickup_address && <p className="muted"><Icon name="pin" size={16} /> {s.pickup_address}</p>}
            <div className="row">
              {s.store_phone && <><a className="btn ghost" href={`tel:${s.store_phone}`}><Icon name="phone" size={18} /> {ur ? 'دکان کو کال' : 'Call the shop'}</a>
                <a className="btn ghost" target="_blank" rel="noopener noreferrer" href={waLink(s.store_phone, `Assalam o Alaikum, Zahi Bazaar order ${s.sub_number} ke baare mein baat karni hai.`)}><Icon name="chat" size={18} /> WhatsApp</a></>}
              {own && ['pending', 'confirmed'].includes(s.status) && <button className="btn ghost red" disabled={act.busy} onClick={() => {
                if (confirm(ur ? 'یہ آرڈر منسوخ کریں؟' : 'Cancel this order?')) act.run(() => api(`/orders/sub/${s.id}/cancel`, { method: 'POST', body: {} }), ur ? 'منسوخ ہو گیا' : 'Order cancelled').then(reload);
              }}>{ur ? 'منسوخ کریں' : 'Cancel order'}</button>}
            </div>
            <details><summary className="muted">{ur ? 'پوری تفصیل' : 'History'}</summary>
              <ul className="ohist">{data.events.filter((e) => e.seller_order_id === s.id && e.to_status).map((e, k) => <li key={k}><span>{statusText(e.to_status, ur)}</span><small>{when(e.created_at)}</small></li>)}</ul></details>
          </section>
        );
      })}
    </div>
  );
}

/** Stars, a few words and up to 3 photos, after the order has arrived. */
function ReviewBox({ itemId, title, onDone, ur }: { itemId: string; title: string; onDone: () => void; ur: boolean }) {
  const [open, setOpen] = useState(false);
  const [stars, setStars] = useState(5);
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const act = useAction();
  if (!open) return <button className="btn ghost sm" onClick={() => setOpen(true)}>{ur ? 'رائے دیں' : 'Write a review'}</button>;
  return (
    <div className="card stack rbox">
      <b>{title}</b>
      <div className="row" style={{ gap: 4 }}>{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`${n} stars`} onClick={() => setStars(n)} className={`star${n <= stars ? ' on' : ''}`}>★</button>)}</div>
      <textarea placeholder={ur ? 'کیسا لگا؟' : 'How was it? (optional)'} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="row">{photos.map((k) => <img key={k} src={mediaUrl(k)} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8 }} />)}
        {photos.length < 3 && <label className="btn ghost sm" style={{ margin: 0 }}>{ur ? 'تصویر لگائیں' : 'Add a photo'}<input type="file" accept="image/*" hidden onChange={(e) => {
          const file = e.target.files?.[0]; e.target.value = '';
          if (file) act.run(async () => { const r = await uploadFile(file, 'review'); setPhotos((p) => [...p, r.key]); });
        }} /></label>}</div>
      <div className="row"><button className="btn sm" disabled={act.busy} onClick={() => act.run(() => api('/reviews', { method: 'POST', body: { orderItemId: itemId, productRating: stars,
        body: text.trim() || undefined, imageKeys: photos } })).then((r) => { if (r) onDone(); })}>{ur ? 'رائے بھیجیں' : 'Send review'}</button>
        <button className="btn ghost sm" onClick={() => setOpen(false)}>{ur ? 'بعد میں' : 'Later'}</button></div>
      <Msg error={act.error} />
    </div>
  );
}
