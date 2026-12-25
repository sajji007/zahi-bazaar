'use client';
// The shop's orders as cards: what to pack, who it is for, how that customer took earlier parcels, and the next step.
import { useEffect, useState } from 'react';
import { api, mediaUrl, rs } from '@/lib/api';
import { useFlagOn } from '@/lib/flags';
import { printPage } from '@/lib/print';
import { Icon } from './icons';
import { Msg, useAction, useApi } from './ui';

type Item = { title: string; options: Record<string, string> | null; qty: number; unit: number; total: number; image: string | null };
type Order = { id: string; sub_number: string; order_number: string; status: string; delivery_method: string; items_total: number; cod_amount: number; customer_name: string; customer_phone: string | null;
  address_line: string | null; landmark: string | null; area_name: string | null; staff_id: string | null; created_at: string; items: Item[] | null; took: number; refused: number; blocked: boolean };
const WAY: Record<string, string> = { seller_delivery: 'Dukaan pohanchayegi', zahi_rider: 'Zahi rider', courier: 'Courier', pickup: 'Gahak khud uthayega' };
const DONE = ['delivered', 'completed', 'cancelled', 'returned', 'refunded'];
const WHY: [string, string][] = [['customer_refused', 'Gahak ne lene se inkaar kiya'], ['customer_unreachable', 'Phone nahi uthaya'], ['customer_not_home', 'Ghar par nahi tha'], ['wrong_address', 'Pata ghalat tha'], ['other', 'Koi aur wajah']];
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const opts = (i: Item) => Object.values(i.options ?? {}).filter(Boolean).join(', ');

export function SellerOrders({ sellerId, shopName, next, label, action }: { sellerId: string; shopName: string; next: Record<string, string[]>; label: Record<string, string>; action: Record<string, string> }) {
  const list = useApi<{ orders: Order[] }>(`/seller/${sellerId}/orders`), team = useApi<{ staff: { user_id: string; role_code: string; full_name: string }[] }>(`/seller/${sellerId}/staff`);
  const drivers = [...new Map((team.data?.staff ?? []).filter((x) => x.role_code !== 'seller_catalog').map((x) => [x.user_id, x])).values()];
  const act = useAction(), [view, setView] = useState<'open' | 'done'>('open'), [why, setWhy] = useState<string | null>(null), canBlock = useFlagOn('customer_block');
  useEffect(() => { const t = setInterval(list.reload, 30000); return () => clearInterval(t); }, [list.reload]);
  const send = (id: string, body: object) => act.run(() => api(`/seller/${sellerId}/orders/${id}/status`, { method: 'POST', body }), 'Ho gaya').then(() => { setWhy(null); list.reload(); });
  const move = (id: string, to: string) => {
    if (to === 'delivery_failed') { setWhy(id); return; }
    if (to === 'delivered') { const code = prompt('Gahak se 4 hindson wala delivery code poochein aur yahan likhein'); if (code) send(id, { to, code }); return; }
    if (to === 'cancelled') { const note = prompt('Wajah (gahak ko nazar aayegi)'); if (note) send(id, { to, note }); return; }
    send(id, { to });
  };
  const block = (o: Order) => { if (!o.blocked && !confirm(`${o.customer_name} ab aap ki dukaan se order nahi kar sakega. Yeh order chalta rahega. Rok dein?`)) return;
    act.run(() => api(`/seller/${sellerId}/orders/${o.id}/block`, { method: 'POST', body: { blocked: !o.blocked } }), o.blocked ? 'Dobara order kar sakta hai' : 'Rok diya gaya').then(list.reload); };
  const wa = (o: Order) => `https://wa.me/${o.customer_phone!.replace(/\D/g, '').replace(/^0/, '92')}?text=${encodeURIComponent(`Assalam o Alaikum ${o.customer_name}, aap ka Zahi Bazaar order ${o.sub_number}: ${label[o.status] ?? o.status}.`)}`;
  const slip = (o: Order) => printPage(`<h1>${esc(shopName)}</h1><p>${esc(o.sub_number)}<br>${esc(new Date(o.created_at).toLocaleString('en-PK'))}</p><hr><table>${(o.items ?? []).map((i) => `<tr><td><b>${i.qty} x</b></td><td>${esc(i.title)}${opts(i) ? `<br><small>${esc(opts(i))}</small>` : ''}</td><td>${esc(rs(i.total))}</td></tr>`).join('')}</table><hr><h2>Lene hain: ${esc(rs(o.cod_amount))}</h2><p><b>${esc(o.customer_name)}</b><br>${esc(o.customer_phone)}<br>${esc([o.address_line, o.area_name, o.landmark].filter(Boolean).join(', '))}</p><hr><p class="c">Shukriya! Zahi Bazaar</p>`,
    '@page{size:80mm auto;margin:3mm}body{width:72mm;margin:0 auto;font:12px "Anek Latin","Zahi Nastaliq",Arial,sans-serif;color:#000}h1{font-size:18px;margin:0;text-align:center}h2{font-size:17px;margin:6px 0}p{margin:5px 0;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse}td{vertical-align:top;padding:3px 2px}td:last-child{text-align:right;white-space:nowrap}hr{border:0;border-top:1px dashed #000}.c{text-align:center}');
  const all = list.data?.orders ?? [], open = all.filter((o) => !DONE.includes(o.status)), rows = view === 'open' ? open : all.filter((o) => DONE.includes(o.status));
  return (
    <div className="stack"><Msg error={act.error ?? list.error} ok={act.ok} />
      <div className="seg" role="group" aria-label="Kaun se orders">{([['open', `Chal rahe ${open.length}`], ['done', `Mukammal ${all.length - open.length}`]] as const).map(([k, l]) => <button key={k} type="button" className={view === k ? 'on' : ''} aria-pressed={view === k} onClick={() => setView(k)}>{l}</button>)}</div>
      {list.data && !rows.length && <p className="muted">{view === 'open' ? 'Abhi koi order nahi. Naya order khud yahan aa jayega.' : 'Abhi koi order mukammal nahi hua.'}</p>}
      {rows.map((o) => { const n = (o.items ?? []).reduce((a, i) => a + i.qty, 0), steps = (next[o.status] ?? []).filter((x) => (o.delivery_method === 'courier' || x !== 'shipped') && (o.delivery_method !== 'pickup' || !['assigned_for_delivery', 'out_for_delivery'].includes(x)));
        return <article key={o.id} className={`card sord${o.status === 'pending' ? ' new' : ''}`}>
          <header className="row between"><div><b>{o.sub_number}</b><small>{new Date(o.created_at).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}, {WAY[o.delivery_method] ?? o.delivery_method}</small></div><span className={`badge ${o.status === 'pending' ? 'orange' : o.status === 'delivered' || o.status === 'completed' ? 'green' : o.status === 'cancelled' || o.status === 'delivery_failed' ? 'red' : ''}`}>{label[o.status] ?? o.status}</span></header>
          <ul className="packlist" aria-label={`${n} adad`}>{(o.items ?? []).map((i, k) => <li key={k}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={mediaUrl(i.image)} alt="" width={52} height={52} /><b>{i.qty} ×</b><span>{i.title}{opts(i) && <small>{opts(i)}</small>}</span><span>{rs(i.total)}</span></li>)}</ul>
          <div className="row between total"><span>{n} adad, saman {rs(o.items_total)}</span><b>Gahak se lene hain {rs(o.cod_amount)}</b></div>
          <div className="row between who2"><div><b>{o.customer_name}</b><small>{[o.address_line, o.area_name, o.landmark].filter(Boolean).join(', ')}</small>
              <small className={o.refused > 0 ? 'warn' : ''}>{o.took + o.refused === 0 ? 'Is gahak ka pehla order' : `Pehle ${o.took} parcel liye${o.refused ? `, ${o.refused} nahi liye` : ''}`}{o.blocked ? '. Aap ne roka hua hai' : ''}</small></div>
            <div className="row">{o.customer_phone && <><a className="btn ghost sm" href={`tel:${o.customer_phone}`}><Icon name="phone" size={17} /> Call</a><a className="btn ghost sm" href={wa(o)} target="_blank" rel="noopener noreferrer"><Icon name="chat" size={17} /> WhatsApp</a></>}
              <button type="button" className="btn ghost sm" onClick={() => slip(o)}><Icon name="print" size={17} /> Parchi</button>{(canBlock || o.blocked) && <button type="button" className="btn ghost sm" disabled={act.busy} onClick={() => block(o)}>{o.blocked ? 'Dobara ijazat' : 'Gahak ko rokein'}</button>}</div></div>
          {drivers.length > 1 && o.delivery_method === 'seller_delivery' && ['confirmed', 'preparing', 'assigned_for_delivery'].includes(o.status) && <select aria-label="Kaun le kar jaye" disabled={act.busy} value={o.staff_id ?? ''} onChange={(e) => act.run(() => api(`/seller/${sellerId}/orders/${o.id}/assign`, { method: 'POST', body: { staffUserId: e.target.value } }), 'Ho gaya').then(list.reload)}><option value="" disabled>Kaun le kar jaye?</option>{drivers.map((x) => <option key={x.user_id} value={x.user_id}>{x.full_name}</option>)}</select>}
          {why === o.id ? <div className="stack"><b>Kyun nahi pohancha?</b><div className="row">{WHY.map(([k, l]) => <button key={k} type="button" className="btn ghost sm" disabled={act.busy} onClick={() => send(o.id, { to: 'delivery_failed', failedReason: k, note: l })}>{l}</button>)}</div></div>
            : steps.length > 0 && <div className="row steps2">{steps.map((x) => <button key={x} type="button" className={`btn${['cancelled', 'delivery_failed', 'returned'].includes(x) ? ' ghost' : ''}`} disabled={act.busy} onClick={() => move(o.id, x)}>{action[x] ?? x}</button>)}</div>}
        </article>; })}
    </div>
  );
}
