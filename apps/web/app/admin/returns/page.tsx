'use client';
import { useState } from 'react';
import { api, mediaUrl, rs } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';
import { askReason, ReauthBox } from '@/components/admin';
import { day, None, Tabs } from '@/components/form';

type R = { id: string; status: string; reason: string; details: string | null; image_keys: string[]; seller_response: string | null; support_note: string | null; created_at: string; sub_number: string; store_name: string; customer: string | null; items: { title: string; qty: number; price: number }[] | null };
type Rf = { id: string; amount: number; method: string; funded_by: string; status: string; created_at: string; sub_number: string; store_name: string; customer: string | null; customer_phone: string | null; late: boolean };
const ST: Record<string, [string, string]> = { requested: ['Dukaan ke jawab ka intezar', 'orange'], support_review: ['Aap ka faisla chahiye', 'red'], received: ['Maal mil gaya', ''], refunded: ['Raqam wapas ki', 'green'], rejected: ['Radd', 'gray'] };
export default function Returns() {
  const [tab, setTab] = useState('returns'); const act = useAction();
  const l = useApi<{ returns: R[]; refunds: Rf[]; targetDays: number }>('/admin/returns-desk'); const d = l.data;
  const [f, setF] = useState<Record<string, { method: string; fundedBy: string; restock: boolean }>>({});
  const of = (id: string) => f[id] ?? { method: 'cash', fundedBy: 'seller', restock: true };
  const open = (r: R) => ['requested', 'support_review'].includes(r.status);
  return <div className="stack"><h1 style={{ margin: 0 }}>Wapsi aur refund</h1><Msg error={l.error ?? act.error} ok={act.ok} />
    <Tabs on={tab} pick={setTab} items={[['returns', 'Wapsi', d?.returns.filter((r) => r.status === 'support_review').length], ['refunds', 'Raqam wapas karni hai', d?.refunds.filter((r) => r.status === 'approved').length]]} />
    {tab === 'returns' && d?.returns.map((r) => <div key={r.id} className="card stack"><div className="row between"><b>{r.sub_number} · {r.store_name}</b><span className={`badge ${ST[r.status]?.[1] ?? 'gray'}`}>{ST[r.status]?.[0] ?? r.status}</span></div>
      <div>{r.items?.map((i) => `${i.title} × ${i.qty}`).join(', ')}</div><div className="muted">{day(r.created_at)} · {r.customer ?? 'Mehmaan'}: {r.reason}{r.details ? `. ${r.details}` : ''}</div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {r.image_keys.length > 0 && <div className="row">{r.image_keys.map((k) => <a key={k} href={mediaUrl(k)} target="_blank" rel="noreferrer"><img src={mediaUrl(k)} alt="Return photo" width={72} height={72} style={{ objectFit: 'cover', borderRadius: 8 }} /></a>)}</div>}
      {r.seller_response && <div className="alert info">Dukaan: {r.seller_response}</div>}{r.support_note && <div className="muted">Faisla: {r.support_note}</div>}
      {open(r) && <div className="row"><select aria-label="Raqam kaise" style={{ width: 190 }} value={of(r.id).method} onChange={(e) => setF({ ...f, [r.id]: { ...of(r.id), method: e.target.value } })}><option value="cash">Dukaan cash degi</option><option value="bank_transfer">Hum bank se denge</option><option value="jazzcash">Hum JazzCash se denge</option><option value="easypaisa">Hum Easypaisa se denge</option></select>
        <select aria-label="Kis ki taraf se" style={{ width: 170 }} value={of(r.id).fundedBy} onChange={(e) => setF({ ...f, [r.id]: { ...of(r.id), fundedBy: e.target.value } })}><option value="seller">Dukaan ke kharche par</option><option value="platform">Zahi Bazaar ke kharche par</option></select>
        <label className="row" style={{ gap: 6, margin: 0, fontWeight: 400 }}><input type="checkbox" checked={of(r.id).restock} onChange={(e) => setF({ ...f, [r.id]: { ...of(r.id), restock: e.target.checked } })} /> Maal theek hai, stock mein daalein</label>
        <button className="btn" disabled={act.busy} onClick={() => act.run(() => api(`/admin/returns/${r.id}/resolve`, { method: 'POST', body: { approve: true, restock: of(r.id).restock, refundMethod: of(r.id).method, fundedBy: of(r.id).fundedBy } }), 'Wapsi manzoor. Ab raqam wapas karni hai.').then((x) => x && l.reload())}>Wapsi manzoor</button>
        <button className="btn ghost red" disabled={act.busy} onClick={() => { const note = askReason('wapsi radd'); if (note) act.run(() => api(`/admin/returns/${r.id}/resolve`, { method: 'POST', body: { approve: false, note } }), 'Radd kar di').then((x) => x && l.reload()); }}>Radd</button></div>}</div>)}
    {tab === 'returns' && d && !d.returns.length && <None>Koi wapsi nahi.</None>}
    {tab === 'refunds' && <><p className="muted">Pehle raqam customer ko dein, phir yahan &quot;De di&quot; dabayein. Hadaf: {d?.targetDays} din.</p>{d?.refunds.map((r) => <div key={r.id} className="card row between"><span><b>{rs(r.amount)}</b> · {r.customer} {r.customer_phone} {r.late && <span className="badge red">der ho gayi</span>}<br /><small className="muted">{r.sub_number} · {r.store_name} · {r.method} · {day(r.created_at)}</small></span>
      {r.status === 'approved' ? <button className="btn" onClick={() => { if (confirm(`${rs(r.amount)} customer ko mil gaye?`)) act.run(() => api(`/admin/refunds/${r.id}/pay`, { method: 'POST' }), 'Refund likh liya').then((x) => x && l.reload()); }}>De di</button> : <span className="badge green">{r.status === 'paid' ? 'De di' : r.status}</span>}</div>)}
      {d && !d.refunds.length && <None>Koi refund nahi.</None>}<ReauthBox /></>}
  </div>;
}
