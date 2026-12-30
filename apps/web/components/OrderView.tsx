'use client';
// One order, the same for signed-in customers and for people tracking with an order number.
import { useState } from 'react';
import { api, mediaUrl, rs } from '@/lib/api';
import { uploadFile } from '@/lib/upload';
import { useI18n } from '@/lib/i18n';
import { isDone, methodText, orderSteps, statusText, statusTone, waLink } from '@/lib/labels';
import { Msg, useAction } from '@/components/ui';
import { Icon } from '@/components/icons';
import { ReturnBox, returnText, type ReturnInfo } from '@/components/ReturnBox';
import { useFlagOn, useSetting } from '@/lib/flags';
import Link from '@/components/Link';
import { useRouter } from 'next/navigation';
import { PushCard } from '@/components/PushCard';
import { addToCart, type CartLine } from '@/lib/cart';
import { printPage } from '@/lib/print';

export type OrderData = { returns?: ReturnInfo[]; order: { id: string; order_number: string; status: string; grand_total: number; payment_method: string; placed_at: string };
  sellerOrders: { id: string; sub_number: string; status: string; delivery_method: string; items_total: number; shipping_charge: number; cod_amount: number;
    store_name: string; store_slug?: string; store_phone: string | null; pickup_address: string | null; shop_address?: string | null; tracking_number: string | null; courier_name: string | null; confirmationCode: string | null; codeAfterLogin?: boolean; payment_status?: string | null; payment_ref?: string | null }[];
  items: { id: string; seller_order_id: string; title_snapshot: string; qty: number; unit_price: number; line_total: number; reviewed: boolean; cancelled_qty?: number; returned_qty?: number; returnable?: boolean }[];
  events: { seller_order_id: string; to_status: string; created_at: string; note: string | null }[] };

export function OrderView({ data, reload, own, fresh }: { data: OrderData; reload: () => void; own: boolean; fresh?: boolean }) {
  const ur = useI18n().locale === 'ur';
  const act = useAction(), chat = useFlagOn('chat');
  const bank = useSetting<string>('payment.bank_transfer_instructions_en');
  const [ref, setRef] = useState(''), router = useRouter();
  const again = () => act.run(() => api<{ lines: CartLine[]; missing: string[] }>(`/orders/${data.order.id}/again`)).then((r) => { if (!r) return;
    if (!r.lines.length) { alert(ur ? 'اس آرڈر کی کوئی چیز ابھی دستیاب نہیں۔' : 'Nothing from this order is available right now.'); return; }
    r.lines.forEach(addToCart); if (r.missing.length) alert(`${ur ? 'یہ ابھی دستیاب نہیں' : 'Not available right now'}: ${r.missing.join(', ')}`); router.push('/cart'); });
  // the receipt: the same figures as on this page, as text for WhatsApp or as a small page for the printer
  const live = data.sellerOrders.filter((s) => s.status !== 'cancelled'), linesOf = (id: string) => data.items.filter((i) => i.seller_order_id === id && i.qty > (i.cancelled_qty ?? 0));
  const day = new Date(data.order.placed_at).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' }), paid = (s: string) => ['delivered', 'completed'].includes(s);
  const shareText = [`*Zahi Bazaar*`, `Order ${data.order.order_number}, ${day}`, ...live.flatMap((s) => ['', `*${s.store_name}*`, ...(s.shop_address ? [s.shop_address] : []), ...linesOf(s.id).map((i) => `${i.qty} x ${i.title_snapshot} = ${rs(i.line_total)}`), `Delivery: ${s.shipping_charge ? rs(s.shipping_charge) : 'Free'}`]), '', `*Total: ${rs(data.order.grand_total)}*`].join('\n');
  const esc = (x: string) => x.replace(/[&<>"]/g, (k) => `&#${k.charCodeAt(0)};`);
  const receipt = () => printPage(`<div class="r"><h1>Zahi Bazaar</h1><p>Order ${esc(data.order.order_number)}<br>${day}</p>${live.map((s) => `<h2>${esc(s.store_name)}</h2>${s.shop_address ? `<p>${esc(s.shop_address)}</p>` : ''}<table>${linesOf(s.id).map((i) => `<tr><td>${i.qty} × ${esc(i.title_snapshot)}</td><td>${rs(i.line_total)}</td></tr>`).join('')}<tr><td>Delivery</td><td>${s.shipping_charge ? rs(s.shipping_charge) : 'Free'}</td></tr></table><p>${paid(s.status) ? 'Delivered' : s.cod_amount > 0 ? `Cash to pay: ${rs(s.cod_amount)}` : ''}</p>`).join('')}<h3>Total ${rs(data.order.grand_total)}</h3><p>zahi.pk<br>Shop Local. Shop Pakistan.</p></div>`,
    'body{margin:0;font-family:"Anek Latin","Zahi Nastaliq",sans-serif;color:#000}.r{max-width:340px;margin:0 auto;padding:12px}h1{font-size:24px;margin:0}h2{font-size:16px;margin:14px 0 4px;border-top:1px solid #000;padding-top:8px}h3{font-size:20px;border-top:2px solid #000;padding-top:8px}table{width:100%;border-collapse:collapse}td{padding:3px 0;vertical-align:top}td+td{text-align:right;white-space:nowrap}p{margin:4px 0}');
  const unpaid = data.order.payment_method === 'bank_transfer' && data.sellerOrders.some((s) => s.payment_status === 'awaiting_verification' && s.status !== 'cancelled');
  const when = (s: string) => new Date(s).toLocaleString(ur ? 'ur-PK' : 'en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return (
    <div className="stack oview">
      {fresh && data.sellerOrders.every((x) => x.status === 'pending') && <div className="alert ok">{ur ? 'آرڈر ہو گیا! دکان جلد قبول کرے گی۔ فون پاس رکھیں۔' : 'Order placed. The shop will accept it soon. Keep your phone with you.'}</div>}
      <div><h1>{ur ? 'آرڈر' : 'Order'} <span dir="ltr">{data.order.order_number}</span></h1>
        <p className="muted">{when(data.order.placed_at)} · {ur ? 'کل' : 'Total'} {rs(data.order.grand_total)}</p></div>
      <Msg error={act.error} ok={act.ok} />
      {own && data.sellerOrders.some((x) => !isDone(x.status)) && <PushCard ur={ur} quiet />}
      <div className="row">{own && <button type="button" className="btn" disabled={act.busy} onClick={again}>{ur ? 'دوبارہ منگوائیں' : 'Order again'}</button>}
        {live.length > 0 && <><a className="btn ghost" target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}>{ur ? 'رسید واٹس ایپ پر' : 'Receipt on WhatsApp'}</a>
          <button type="button" className="btn ghost" onClick={receipt}>{ur ? 'رسید پرنٹ' : 'Print receipt'}</button></>}</div>
      {unpaid && <div className="card stack"><b>{ur ? 'بینک سے رقم بھیجیں' : 'Send the money by bank transfer'}</b>{bank && <p style={{ whiteSpace: 'pre-line', margin: 0 }} dir="auto">{bank}</p>}
        {data.sellerOrders[0].payment_ref ? <p className="muted">{ur ? `ہم رسید نمبر ${data.sellerOrders[0].payment_ref} دیکھ رہے ہیں۔` : `We are checking receipt number ${data.sellerOrders[0].payment_ref}.`}</p> : own && <div className="row"><input style={{ maxWidth: 260 }} aria-label={ur ? 'رسید نمبر' : 'Receipt number'} placeholder={ur ? 'بینک کی رسید کا نمبر' : 'Number on the bank receipt'} value={ref} onChange={(e) => setRef(e.target.value)} />
          <button className="btn" disabled={ref.trim().length < 4 || act.busy} onClick={() => act.run(() => api(`/orders/${data.order.id}/payment-reference`, { method: 'POST', body: { reference: ref } }), ur ? 'شکریہ۔ ہم رقم دیکھ کر بتائیں گے۔' : 'Thank you. We will check the payment and tell you.').then((r) => { if (r) reload(); })}>{ur ? 'رقم بھیج دی' : 'I have paid'}</button></div>}</div>}
      {data.sellerOrders.map((s) => {
        const st = orderSteps(s.status, s.delivery_method, ur);
        const pickup = s.delivery_method === 'pickup';
        return (
          <section key={s.id} className="card stack">
            <div className="row between"><h2><Icon name="shop" size={19} /> {s.store_name}</h2><span className={`badge ${statusTone(s.status)}`}>{statusText(s.status, ur)}</span></div>
            {st.at >= 0 && <div className="road" style={{ ['--go' as string]: isDone(s.status) ? 1 : st.at / (st.steps.length - 1) }} aria-hidden><span className="cartick"><Icon name={isDone(s.status) ? 'check' : pickup ? 'shop' : 'truck'} size={20} /></span></div>}
            {st.at >= 0 && <ol className="steps">{st.steps.map((x, i) => <li key={x} className={i < st.at || isDone(s.status) ? 'done' : i === st.at ? 'now' : ''}><i>{i < st.at || isDone(s.status) ? <Icon name="check" size={14} /> : null}</i>{x}</li>)}</ol>}
            {s.codeAfterLogin && <p className="alert info">{ur ? 'ڈیلیوری کوڈ صرف آپ کے اکاؤنٹ میں نظر آتا ہے۔' : 'The delivery code is shown only in your own account.'} <Link href="/login?next=/orders">{ur ? 'لاگ اِن کریں' : 'Log in'}</Link></p>}
            {s.confirmationCode && <div className="codebox"><div><b>{pickup ? (ur ? 'پک اپ کوڈ' : 'Pickup code') : (ur ? 'ڈیلیوری کوڈ' : 'Delivery code')}</b>
              <small>{ur ? 'یہ کوڈ صرف سامان ہاتھ میں لینے کے بعد بتائیں۔' : 'Tell this code only when the goods are in your hands.'}</small></div><strong dir="ltr">{s.confirmationCode}</strong></div>}
            <div className="olines">{data.items.filter((i) => i.seller_order_id === s.id).map((i) => <div key={i.id}><span>{i.qty} × {i.title_snapshot}</span><span>{rs(i.line_total)}</span>
              {own && ['delivered', 'completed'].includes(s.status) && (i.reviewed ? <small className="muted">{ur ? 'آپ رائے دے چکے ہیں' : 'You reviewed this'}</small> : <ReviewBox itemId={i.id} title={i.title_snapshot} onDone={reload} ur={ur} />)}</div>)}
              <div className="muted"><span>{methodText(s.delivery_method, ur)}</span><span>{s.shipping_charge ? rs(s.shipping_charge) : (ur ? 'مفت' : 'Free')}</span></div>
              {s.cod_amount > 0 && !isDone(s.status) && <div><b>{ur ? 'نقد دینے ہیں' : 'Cash to pay'}</b><b>{rs(s.cod_amount)}</b></div>}</div>
            {s.tracking_number && <p className="muted">{s.courier_name ?? 'Courier'}: <span dir="ltr">{s.tracking_number}</span></p>}
            {pickup && s.pickup_address && <p className="muted"><Icon name="pin" size={16} /> {s.pickup_address}</p>}
            {data.returns?.filter((r) => r.seller_order_id === s.id).slice(0, 1).map((r) => <div key={r.reason} className="alert info">{returnText(r, ur)}{r.refund_amount ? ` (${rs(r.refund_amount)})` : ''}{r.support_note ? `. ${r.support_note}` : ''}</div>)}
            <div className="row">
              {own && ['delivered', 'completed'].includes(s.status) && <ReturnBox soId={s.id} items={data.items.filter((i) => i.seller_order_id === s.id)} ur={ur} onDone={reload} />}
              {chat && own && s.store_slug && <Link className="btn ghost" href={`/chat?shop=${encodeURIComponent(s.store_slug)}`}><Icon name="chat" size={18} /> {ur ? 'دکان سے پوچھیں' : 'Ask the shop'}</Link>}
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
