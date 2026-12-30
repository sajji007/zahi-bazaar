'use client';
// One shop, set by the owner: its details, how much commission it may owe, and days without commission.
import { useState } from 'react';
import { api, rs } from '@/lib/api';
import { useSave } from './admin';
import { day, F, toPaisa } from './form';

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000 + 5 * 3600_000).toISOString().slice(0, 10);
export function FreeDays({ id, until, trial = 30, by, onDone }: { id: string; until: string | null; trial?: number; by?: Save; onDone: () => void }) {
  const [d, setD] = useState(inDays(trial || 30)), own = useSave(), save = by ?? own, on = !!until && new Date(until) > new Date();
  const put = (v: string | null, ok: string) => save.run(() => api(`/admin/sellers/${id}/commission-free`, { method: 'PUT', body: { until: v } }), ok, onDone);
  return <div className="row" style={{ alignItems: 'end' }}>{!by && own.dialog}{on && <span className="badge green">{day(until)} tak muft</span>}
    <F label="Is din tak commission muft" w={190}><input type="date" min={inDays(1)} value={d} onChange={(e) => setD(e.target.value)} /></F>
    <button type="button" className="btn secondary sm" disabled={save.busy || !d} onClick={() => put(new Date(`${d}T23:59:59+05:00`).toISOString(), 'Commission muft kar diya. Dukaandar ko khabar chali gayi.')}>{on ? 'Tareekh badlein' : 'Muft karein'}</button>
    {on && <button type="button" className="btn ghost sm red" disabled={save.busy} onClick={() => put(null, 'Muft din khatam. Naye orders par commission lagega.')}>Abhi khatam karein</button>}</div>;
}

type Save = ReturnType<typeof useSave>;
type Props = { s: Record<string, any>; commission: { outstanding: number; creditLimit: number; dueAt: string | null } | null; onDone: () => void };
/** The boxes start again with what was saved; the "saved" message stays, because it lives outside them. */
export function ShopControl(p: Props) {
  const save = useSave();
  return <>{save.dialog}<Boxes key={JSON.stringify([p.s.id, p.s.updated_at, p.s.commission_credit_limit, p.s.commission_due_days])} {...p} save={save} /></>;
}
function Boxes({ s, commission, onDone, save }: Props & { save: Save }) {
  const id = s.id as string;
  const start = { businessName: s.business_name ?? '', storeName: s.store_name ?? '', ownerName: s.owner_name ?? '', contactPhone: s.contact_phone ?? '', shopAddress: s.shop_address ?? '' } as Record<string, string>;
  const [f, setF] = useState(start), [why, setWhy] = useState(''), [t, setT] = useState({ limit: String(Number(s.commission_credit_limit) / 100), days: String(s.commission_due_days) });
  const changed = Object.fromEntries(Object.entries(f).filter(([k, v]) => v.trim() && v.trim() !== start[k]));
  if (s.is_official || s.is_platform_owned) return null;
  const terms = (body: object, ok: string) => save.run(() => api(`/admin/sellers/${id}/commission-terms`, { method: 'PUT', body }), ok, onDone);
  return <>
    <details><summary><b>Dukaan ki maloomat theek karein</b></summary><form className="row" style={{ alignItems: 'end', marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); void save.run(() => api(`/admin/sellers/${id}/details`, { method: 'PATCH', body: { ...changed, reason: why } }), 'Theek kar diya. Dukaandar ko khabar chali gayi.', onDone); }}>
      {([['businessName', 'Karobar ka naam', 220], ['storeName', 'Dukaan ka naam (gahak dekhta hai)', 240], ['ownerName', 'Malik ka naam', 190], ['contactPhone', 'Phone', 160], ['shopAddress', 'Pata', 320]] as const).map(([k, l, w]) => <F key={k} label={l} w={w}><input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></F>)}
      <F label="Wajah (dukaandar parhega)" w={320}><input required minLength={3} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Jaise: phone number badla hai" /></F>
      <button className="btn secondary" disabled={save.busy || !Object.keys(changed).length || why.trim().length < 3}>Save karein</button></form></details>
    {commission && <details><summary><b>Commission ki had aur din</b> <span className="muted">{rs(commission.creditLimit)}, {s.commission_due_days} din</span></summary><div className="stack" style={{ marginTop: 10 }}>
      <p className="muted" style={{ margin: 0 }}>Abhi baqi: {rs(commission.outstanding)}{commission.dueAt && commission.outstanding > 0 ? `, ${day(commission.dueAt)} tak` : ''}. Had ya din guzarne par naye orders ruk jate hain, commission aate hi khud khul jate hain.</p>
      <div className="row" style={{ alignItems: 'end' }}><F label="Itni commission tak udhaar (Rs)" w={210}><input inputMode="decimal" value={t.limit} onChange={(e) => setT({ ...t, limit: e.target.value })} /></F><F label="Kitne din mein de" w={150}><input inputMode="numeric" value={t.days} onChange={(e) => setT({ ...t, days: e.target.value })} /></F>
        <button type="button" className="btn secondary sm" disabled={save.busy || toPaisa(t.limit) === undefined || !(Number(t.days) >= 1)} onClick={() => terms({ creditLimit: toPaisa(t.limit), dueDays: Math.round(Number(t.days)) }, 'Is dukaan ki had lag gayi')}>Save karein</button>
        <button type="button" className="btn ghost sm" disabled={save.busy} onClick={() => terms({ reset: true }, 'Wohi had lag gayi jo nayi dukaan ko milti hai')}>Aam had par wapas</button></div></div></details>}
    {s.status === 'approved' && commission && <details><summary><b>Commission ke muft din</b>{s.commission_free_until && new Date(s.commission_free_until) > new Date() ? <span className="badge green" style={{ marginInlineStart: 8 }}>{day(s.commission_free_until)} tak</span> : null}</summary><div style={{ marginTop: 10 }}><FreeDays id={id} until={s.commission_free_until} by={save} onDone={onDone} /></div></details>}</>;
}
