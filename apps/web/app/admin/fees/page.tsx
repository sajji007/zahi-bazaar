'use client';
import { useState } from 'react';
import { api, newIdempotencyKey, rs } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';
import { ReauthBox } from '@/components/admin';
import { F, None, toPaisa } from '@/components/form';

type Fee = { id: string; fee_type: string; scope: string; amount: number; period: string; note: string | null; is_active: boolean };
const TYPE: Record<string, string> = { seller_subscription: 'Dukaan ki mahana fees', seller_registration: 'Dukaan khulne ki fees', featured_product: 'Product aage dikhana', featured_store: 'Dukaan aage dikhana', advertising: 'Ishtihar', sponsored_click: 'Click ke paise' };
const PER: Record<string, string> = { one_time: 'ek dafa', daily: 'rozana', weekly: 'har hafta', monthly: 'har maheena', yearly: 'har saal', per_unit: 'fi adad' };
export default function Fees() {
  const l = useApi<{ rules: Fee[] }>('/admin/fees'), sellers = useApi<{ sellers: { id: string; business_name: string; is_official: boolean }[] }>('/admin/sellers?status=approved&limit=100'); const act = useAction();
  const [f, setF] = useState({ feeType: 'featured_product', amount: '', period: 'one_time', note: '' }), [who, setWho] = useState<Record<string, string>>({});
  return <div className="stack"><h1 style={{ margin: 0 }}>Dukaandaron ki fees</h1><p className="muted" style={{ margin: 0 }}>Koi fees khud nahi lagti. Pehle fees likhein, phir jis dukaan par lagani ho us ka naam chun kar button dabayein. Raqam us dukaan ke commission hisab mein jama hoti hai.</p><Msg error={l.error ?? act.error} ok={act.ok} />
    <form className="card row" style={{ alignItems: 'end' }} onSubmit={(e) => { e.preventDefault(); act.run(() => api('/admin/fees', { method: 'POST', body: { feeType: f.feeType, amount: toPaisa(f.amount), period: f.period, note: f.note || undefined } }), 'Fees likh li').then((r) => { if (r) { setF({ ...f, amount: '', note: '' }); l.reload(); } }); }}>
      <F label="Kis cheez ki"><select value={f.feeType} onChange={(e) => setF({ ...f, feeType: e.target.value })}>{Object.entries(TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></F><F label="Rs" w={110}><input required inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></F>
      <F label="Kab" w={130}><select value={f.period} onChange={(e) => setF({ ...f, period: e.target.value })}>{Object.entries(PER).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></F><F label="Note"><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></F><button className="btn" disabled={!toPaisa(f.amount)}>Fees likhein</button></form>
    {l.data?.rules.filter((r) => r.is_active).map((r) => <div key={r.id} className="card row between"><span><b>{TYPE[r.fee_type]}</b> · {rs(r.amount)} {PER[r.period]}<br /><small className="muted">{r.note}</small></span><span className="row"><select aria-label="Dukaan" style={{ width: 200 }} value={who[r.id] ?? ''} onChange={(e) => setWho({ ...who, [r.id]: e.target.value })}><option value="">Dukaan…</option>{sellers.data?.sellers.filter((s) => !s.is_official).map((s) => <option key={s.id} value={s.id}>{s.business_name}</option>)}</select>
      <button className="btn sm" disabled={!who[r.id] || act.busy} onClick={() => { const s = sellers.data!.sellers.find((x) => x.id === who[r.id])!; if (confirm(`${s.business_name} par ${rs(r.amount)} lagayein?`)) act.run(() => api(`/admin/fees/${r.id}/charge`, { method: 'POST', body: { sellerId: s.id, key: newIdempotencyKey() } }), 'Fees lag gayi').then(() => setWho({ ...who, [r.id]: '' })); }}>Is dukaan par lagayein</button>
      <button className="btn ghost sm red" onClick={() => act.run(() => api(`/admin/fees/${r.id}/end`, { method: 'POST' }), 'Fees band').then(l.reload)}>Band</button></span></div>)}
    {l.data && !l.data.rules.some((r) => r.is_active) && <None>Abhi koi fees nahi. Rate aap tay karein.</None>}<ReauthBox /></div>;
}
