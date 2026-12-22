'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';
import { ReauthBox } from '@/components/admin';
import { waLink } from '@/lib/labels';

type Person = { id: string; full_name: string; phone: string | null; email: string | null; status: string; created_at: string; orders: number; roles: string[] };
type Req = { id: string; full_name: string; phone: string | null; email: string | null; created_at: string; has_shop: boolean; open_orders: number };
type Rider = { id: string; full_name: string; phone: string; status: string; is_available: boolean; vehicle: string | null; city_name: string; active_deliveries: number };
export default function People() {
  const [q, setQ] = useState('');
  const [who, setWho] = useState<Person | null>(null);
  const [code, setCode] = useState<{ code: string; sendTo: string } | null>(null);
  const find = useAction(), reset = useAction(), del = useAction(), rid = useAction();
  const reqs = useApi<{ requests: Req[] }>('/admin/people/deletion-requests');
  const riders = useApi<{ riders: Rider[] }>('/admin/riders');
  const cities = useApi<{ cities: { id: string; name_en: string }[] }>('/cities');
  const [r, setR] = useState({ phone: '', cityId: '', vehicle: '' });
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Log aur riders</h1>
      <ReauthBox />
      <div className="card stack">
        <h2>Password bhool gaya?</h2>
        <p className="muted">Number likh kar account dhoondein, code banayein, aur code sirf usi number par bhejein jis par account hai.</p>
        <form className="row" onSubmit={(e) => { e.preventDefault(); setCode(null); setWho(null); find.run(async () => setWho((await api<{ person: Person }>(`/admin/people/find?q=${encodeURIComponent(q)}`)).person)); }}>
          <input style={{ maxWidth: 260 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="03XX XXXXXXX" aria-label="Mobile number or email" /><button className="btn secondary" disabled={find.busy}>Dhoondein</button></form>
        <Msg error={find.error} />
        {who && <div className="row between"><span><b>{who.full_name}</b> · {who.phone ?? who.email} · {who.orders} orders · {who.status}<br /><small className="muted">{who.roles.join(', ')}</small></span>
          <button className="btn" disabled={reset.busy} onClick={() => reset.run(async () => setCode(await api(`/admin/people/${who.id}/reset-code`, { method: 'POST' })))}>Code banayein</button></div>}
        <Msg error={reset.error} />
        {code && who && <div className="codebox"><div><b>Code (24 ghante)</b><small>Yeh dobara nazar nahi aayega.</small></div><strong>{code.code}</strong>
          {who.phone && <a className="btn" target="_blank" rel="noopener noreferrer" href={waLink(who.phone, `Zahi Bazaar: aap ka password code ${code.code} hai. ${location.origin}/forgot par naya password lagayein. Yeh code kisi ko na batayein.`)}>WhatsApp par bhejein</a>}</div>}
      </div>
      <div className="card stack">
        <h2>Riders</h2>
        <p className="muted">Rider pehle aam account banaye, phir us ka number yahan likhein. Rider apna kaam /rider par dekhta hai. Rider delivery sheher mein Cities &amp; areas se on hoti hai.</p>
        <form className="row" onSubmit={(e) => { e.preventDefault(); rid.run(() => api('/admin/riders', { method: 'POST', body: { phone: r.phone, cityId: r.cityId, vehicle: r.vehicle || undefined } }), 'Rider shamil ho gaya').then((x) => { if (x) { setR({ ...r, phone: '', vehicle: '' }); riders.reload(); } }); }}>
          <input style={{ maxWidth: 190 }} placeholder="03XX XXXXXXX" aria-label="Rider mobile number" value={r.phone} onChange={(e) => setR({ ...r, phone: e.target.value })} required />
          <select style={{ maxWidth: 200 }} aria-label="City" value={r.cityId} onChange={(e) => setR({ ...r, cityId: e.target.value })} required><option value="">Sheher…</option>{cities.data?.cities.map((c) => <option key={c.id} value={c.id}>{c.name_en}</option>)}</select>
          <input style={{ maxWidth: 170 }} placeholder="Motorcycle" aria-label="Vehicle" value={r.vehicle} onChange={(e) => setR({ ...r, vehicle: e.target.value })} /><button className="btn secondary" disabled={rid.busy}>Rider shamil karein</button></form>
        <Msg error={rid.error ?? riders.error} ok={rid.ok} />
        {riders.data?.riders.map((x) => <div key={x.id} className="row between addr"><span><b>{x.full_name}</b><small>{x.phone} · {x.city_name} · {x.vehicle ?? '—'} · {x.is_available ? 'Available' : 'Off duty'} · {x.active_deliveries} deliveries</small></span>
          <button className={`btn ghost sm${x.status === 'active' ? ' red' : ''}`} onClick={() => rid.run(() => api(`/admin/riders/${x.id}`, { method: 'PATCH', body: { status: x.status === 'active' ? 'suspended' : 'active' } })).then(riders.reload)}>{x.status === 'active' ? 'Rokein' : 'Bahaal karein'}</button></div>)}
        {riders.data && !riders.data.riders.length && <p className="muted">Abhi koi rider nahi.</p>}
      </div>
      <div className="card stack">
        <h2>Account khatam karne ki darkhwastein</h2>
        <Msg error={reqs.error ?? del.error} ok={del.ok} />
        {reqs.data?.requests.map((x) => <div key={x.id} className="row between addr"><span><b>{x.full_name}</b><small>{x.phone ?? x.email} · {new Date(x.created_at).toLocaleDateString('en-PK')}{x.has_shop ? ' · dukaan ka malik' : ''}{x.open_orders ? ` · ${x.open_orders} khule orders` : ''}</small></span>
          <button className="btn danger sm" disabled={del.busy || x.has_shop || x.open_orders > 0} onClick={() => { if (confirm(`${x.full_name} ki zaati maloomat hamesha ke liye mita dein? Yeh wapas nahi ho sakta.`)) del.run(() => api(`/admin/people/deletion-requests/${x.id}/complete`, { method: 'POST' }), 'Mita di gayi').then(reqs.reload); }}>Mita dein</button></div>)}
        {reqs.data && !reqs.data.requests.length && <p className="muted">Koi darkhwast nahi.</p>}
      </div>
    </div>
  );
}
