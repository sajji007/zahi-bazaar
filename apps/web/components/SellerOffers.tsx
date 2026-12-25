'use client';
// The shop's own offers: "any 3 for Rs. X", and customers who ask for a price for many pieces.
import { useState } from 'react';
import { api, mediaUrl, rs } from '@/lib/api';
import { day, None, toPaisa } from './form';
import { Msg, useAction, useApi } from './ui';

type Deal = { id: string; title: string | null; qty: number; price: number; ends_at: string | null; is_active: boolean; running: boolean; items: string[] | null };
type Ask = { id: string; qty: number; need_by: string | null; note: string | null; status: string; unit_price: number | null; title_en: string; image_key: string | null; usual_price: number; stock: number; customer: string; created_at: string };
type P = { id: string; title_en: string; status: string; image_key: string | null; variants: { price: number; salePrice: number | null }[] | null };
export function SellerDeals({ sellerId }: { sellerId: string }) {
  const l = useApi<{ on: boolean; deals: Deal[] }>(`/seller/${sellerId}/deals`), ps = useApi<{ products: P[] }>(`/seller/${sellerId}/products?limit=100&status=published`), act = useAction(), [open, setOpen] = useState(false), [f, setF] = useState({ qty: '3', price: '', ends: '', ids: [] as string[] });
  if (l.data && !l.data.on) return null;
  const items = ps.data?.products ?? [], of = (p: P) => Number(p.variants?.[0]?.salePrice ?? p.variants?.[0]?.price ?? 0), chosen = items.filter((p) => f.ids.includes(p.id)), n = Number(f.qty), full = chosen.length ? Math.min(...chosen.map(of)) * n : 0, top = chosen.length ? Math.max(...chosen.map(of)) * n : 0, price = toPaisa(f.price) ?? 0;
  const save = () => act.run(() => api(`/seller/${sellerId}/deals`, { method: 'POST', body: { qty: n, price, productIds: f.ids, endsAt: f.ends ? new Date(`${f.ends}T23:59:00+05:00`).toISOString() : null } }), 'Deal chal gayi').then((r) => { if (r) { setOpen(false); setF({ qty: '3', price: '', ends: '', ids: [] }); l.reload(); } });
  return <section className="stack"><div className="row between"><h2>Koi bhi {'3'} lein</h2>{!open && <button type="button" className="btn" onClick={() => setOpen(true)}>+ Nayi deal</button>}</div><p className="muted">Gahak in mein se mila kar le to aik hi qeemat. Riayat aap ki dukaan deti hai, commission kam ki hui qeemat par lagta hai.</p><Msg error={l.error ?? act.error} ok={act.ok} />
    {open && <form className="card stack" onSubmit={(e) => { e.preventDefault(); save(); }}><div className="twoin"><label>Kitne adad<input inputMode="numeric" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value.replace(/\D/g, '').slice(0, 2) })} /></label><label>Sab ki qeemat (Rs)<input inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></label></div>
      <label>Aakhri din (khali = jab tak aap band na karein)<input type="date" value={f.ends} onChange={(e) => setF({ ...f, ends: e.target.value })} /></label><b>Kaun si cheezein</b>
      <div className="picklist">{items.map((p) => <label key={p.id} className={f.ids.includes(p.id) ? 'on' : ''}><input type="checkbox" checked={f.ids.includes(p.id)} onChange={(e) => setF({ ...f, ids: e.target.checked ? [...f.ids, p.id] : f.ids.filter((x) => x !== p.id) })} />{/* eslint-disable-next-line @next/next/no-img-element */}<img src={mediaUrl(p.image_key)} alt="" /><span>{p.title_en}<small>{rs(of(p))}</small></span></label>)}{ps.data && !items.length && <None>Pehle koi saman live karein.</None>}</div>
      {full > 0 && price > 0 && <p className={price < top ? 'muted' : 'alert err'}>{price < full ? `Gahak ko kam se kam ${rs(full - price)} ki bachat.` : price < top ? `Riayat sirf tab lagegi jab chuni hui ${n} cheezein mil kar ${rs(price)} se mehngi hon. Zyada se zyada bachat ${rs(top - price)}.` : `Yeh sasta nahi: ${n} adad waise hi ${rs(top)} tak ke hain.`}</p>}
      <div className="row"><button className="btn" disabled={act.busy || !(n >= 2 && n <= 20) || !price || !f.ids.length || price >= top}>Deal chalayein</button><button type="button" className="btn ghost" onClick={() => setOpen(false)}>Rehne dein</button></div></form>}
    {l.data?.deals.map((d) => <div key={d.id} className="card row between" style={d.running ? undefined : { opacity: .6 }}><span><b>Koi bhi {d.qty}, {rs(d.price)}</b><br /><small className="muted">{(d.items ?? []).slice(0, 4).join(', ')}{(d.items?.length ?? 0) > 4 ? ` aur ${d.items!.length - 4}` : ''}{d.ends_at ? ` · ${day(d.ends_at)} tak` : ''}</small></span><button type="button" className="btn ghost sm" disabled={act.busy} onClick={() => act.run(() => api(`/seller/${sellerId}/deals/${d.id}`, { method: 'PATCH', body: { isActive: !d.is_active } })).then(l.reload)}>{d.is_active ? 'Band karein' : 'Chalayein'}</button></div>)}
    {l.data && !l.data.deals.length && !open && <None>Abhi koi deal nahi.</None>}</section>;
}
const ST: Record<string, [string, string]> = { open: ['Aap ka jawab chahiye', 'orange'], quoted: ['Rate bhej diya', 'gray'], accepted: ['Gahak ne maan liya', 'green'], declined: ['Aap ne mana kiya', 'gray'], closed: ['Gahak ne nahi liya', 'gray'] };
export function SellerBulk({ sellerId }: { sellerId: string }) {
  const l = useApi<{ on: boolean; requests: Ask[] }>(`/seller/${sellerId}/bulk-requests`), act = useAction(), [v, setV] = useState<Record<string, { price: string; note: string }>>({}), of = (id: string) => v[id] ?? { price: '', note: '' };
  if (l.data && !l.data.on && !l.data.requests.length) return null;
  const send = (r: Ask, unitPrice: number | null) => act.run(() => api(`/seller/${sellerId}/bulk-requests/${r.id}/answer`, { method: 'POST', body: { unitPrice, note: of(r.id).note.trim() || undefined } }), unitPrice == null ? 'Gahak ko bata diya' : 'Rate gahak ko bhej diya').then(l.reload);
  return <section className="stack"><h2>Zyada saman ka rate</h2><Msg error={l.error ?? act.error} ok={act.ok} />
    {l.data?.requests.map((r) => { const p = toPaisa(of(r.id).price); return <div key={r.id} className="card stack"><div className="row between"><b>{r.qty} x {r.title_en}</b><span className={`badge ${ST[r.status][1]}`}>{ST[r.status][0]}</span></div>
      <p className="muted">{r.customer}, {day(r.created_at)}{r.need_by ? `. ${day(r.need_by)} tak chahiye` : ''}. Aam qeemat {rs(r.usual_price)}, aap ke paas {r.stock} hain.</p>{r.note && <p dir="auto">&quot;{r.note}&quot;</p>}
      {r.unit_price != null && <p>Aap ka rate: <b>{rs(r.unit_price)}</b> fi adad, kul {rs(r.unit_price * r.qty)}</p>}
      {r.status === 'open' && <><div className="twoin"><label>Aik adad ka rate (Rs)<input inputMode="decimal" value={of(r.id).price} onChange={(e) => setV({ ...v, [r.id]: { ...of(r.id), price: e.target.value } })} /></label><label>Baat (zaroori nahi)<input maxLength={300} value={of(r.id).note} onChange={(e) => setV({ ...v, [r.id]: { ...of(r.id), note: e.target.value } })} /></label></div>{p ? <small className="muted">Kul {rs(p * r.qty)}</small> : null}
        <div className="row"><button type="button" className="btn" disabled={act.busy || !p} onClick={() => send(r, p!)}>Rate bhejein</button><button type="button" className="btn ghost" disabled={act.busy} onClick={() => send(r, null)}>Nahi de sakta</button></div></>}</div>; })}
    {l.data && !l.data.requests.length && <None>Abhi kisi gahak ne rate nahi poocha.</None>}</section>;
}
