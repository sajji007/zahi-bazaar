'use client';
// Coupons paid by Zahi Bazaar: the owner makes a code (e.g. KPT10, 10% off the first order) and can switch it off.
import { useState } from 'react';
import { api, rs } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';

type Coupon = { id: string; code: string; funded_by: string; kind: string; value_bps: number | null; value_amount: number | null; max_discount: number | null;
  min_order: number; usage_limit: number | null; per_user_limit: number; used_count: number; is_welcome: boolean; ends_at: string | null; is_active: boolean;
  city_name: string | null; business_name: string | null };

const what = (c: Coupon) => c.kind === 'percentage' ? `${(c.value_bps ?? 0) / 100}% kam${c.max_discount ? ` (zyada se zyada ${rs(c.max_discount)})` : ''}`
  : c.kind === 'fixed' ? `${rs(c.value_amount ?? 0)} kam` : 'Delivery free';

export default function Coupons() {
  const list = useApi<{ coupons: Coupon[] }>('/admin/coupons');
  const cities = useApi<{ cities: { id: string; name_en: string }[] }>('/cities');
  const act = useAction();
  const empty = { code: '', kind: 'percentage', value: '10', maxOff: '', minOrder: '', limit: '', firstOrder: false, open: true, cityId: '', endsAt: '' };
  const [f, setF] = useState(empty);
  const rupees = (v: string) => (v.trim() ? Math.round(Number(v) * 100) : undefined);
  const create = () => act.run(() => api('/admin/coupons', { method: 'POST', body: {
    code: f.code.trim(), kind: f.kind,
    valueBps: f.kind === 'percentage' ? Math.round(Number(f.value) * 100) : undefined,
    valueAmount: f.kind === 'fixed' ? rupees(f.value) : undefined,
    maxDiscount: rupees(f.maxOff), minOrder: rupees(f.minOrder) ?? 0, usageLimit: f.limit ? Number(f.limit) : undefined,
    firstOrderOnly: f.firstOrder, isPublic: f.open && !f.firstOrder, cityId: f.cityId || undefined, endsAt: f.endsAt ? new Date(`${f.endsAt}T23:59:00+05:00`).toISOString() : undefined,
  } }), `Coupon ${f.code.toUpperCase()} ban gaya`).then((r) => { if (r) { setF(empty); list.reload(); } });
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Coupons · کوپن</h1>
      <p className="muted" style={{ margin: 0 }}>Yeh coupon Zahi Bazaar ki taraf se hain: discount aap dete hain, dukaan ko poori qeemat milti hai. Customer cart mein "Coupon hai?" par code likhta hai.</p>
      <Msg error={act.error ?? list.error} ok={act.ok} />
      <div className="card stack">
        <b>Naya coupon</b>
        <div className="row">
          <label style={{ margin: 0 }}>Code<input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} placeholder="KPT10" style={{ width: 140 }} /></label>
          <label style={{ margin: 0 }}>Kis tarah<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} style={{ width: 170 }}>
            <option value="percentage">% kam</option><option value="fixed">Rupay kam</option><option value="free_delivery">Delivery free</option></select></label>
          {f.kind !== 'free_delivery' && <label style={{ margin: 0 }}>{f.kind === 'percentage' ? '% kitna' : 'Rs kitne'}<input value={f.value} inputMode="decimal" onChange={(e) => setF({ ...f, value: e.target.value })} style={{ width: 100 }} /></label>}
          {f.kind === 'percentage' && <label style={{ margin: 0 }}>Zyada se zyada Rs<input value={f.maxOff} inputMode="decimal" placeholder="—" onChange={(e) => setF({ ...f, maxOff: e.target.value })} style={{ width: 120 }} /></label>}
          <label style={{ margin: 0 }}>Kam se kam order Rs<input value={f.minOrder} inputMode="decimal" placeholder="0" onChange={(e) => setF({ ...f, minOrder: e.target.value })} style={{ width: 130 }} /></label>
        </div>
        <div className="row">
          <label style={{ margin: 0 }}>Kitni dafa (sab mila kar)<input value={f.limit} inputMode="numeric" placeholder="beghair hadd" onChange={(e) => setF({ ...f, limit: e.target.value })} style={{ width: 140 }} /></label>
          <label style={{ margin: 0 }}>Shehar<select value={f.cityId} onChange={(e) => setF({ ...f, cityId: e.target.value })} style={{ width: 180 }}>
            <option value="">Sab shehar</option>{cities.data?.cities.map((c) => <option key={c.id} value={c.id}>{c.name_en}</option>)}</select></label>
          <label style={{ margin: 0 }}>Aakhri din<input type="date" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} style={{ width: 160 }} /></label>
          <label className="row" style={{ gap: 6, margin: 0, fontWeight: 400 }}><input type="checkbox" checked={f.firstOrder} onChange={(e) => setF({ ...f, firstOrder: e.target.checked })} /> Sirf pehle order par</label>
          {!f.firstOrder && <label className="row" style={{ gap: 6, margin: 0, fontWeight: 400 }}><input type="checkbox" checked={f.open} onChange={(e) => setF({ ...f, open: e.target.checked })} /> Sab ko dikhayein, gahak tap kar ke le le</label>}
        </div>
        <div><button className="btn" disabled={act.busy || f.code.trim().length < 3} onClick={create}>Coupon banayein</button></div>
      </div>
      <table><thead><tr><th>Code</th><th>Kya milta hai</th><th>Shart</th><th>Istemal</th><th></th></tr></thead><tbody>
        {list.data?.coupons.map((c) => <tr key={c.id} style={c.is_active ? undefined : { opacity: .55 }}>
          <td><b>{c.code}</b>{c.funded_by === 'seller' && <div className="muted">{c.business_name} ka</div>}</td>
          <td>{what(c)}</td>
          <td className="muted">{[c.is_welcome && 'pehla order', c.min_order > 0 && `kam se kam ${rs(c.min_order)}`, c.city_name, c.ends_at && `${new Date(c.ends_at).toLocaleDateString('en-PK')} tak`].filter(Boolean).join(' · ') || '—'}</td>
          <td>{c.used_count}{c.usage_limit ? ` / ${c.usage_limit}` : ''}</td>
          <td>{c.funded_by === 'platform' && <button className={c.is_active ? 'btn ghost' : 'btn'} disabled={act.busy}
            onClick={() => act.run(() => api(`/admin/coupons/${c.id}`, { method: 'PATCH', body: { isActive: !c.is_active } }), c.is_active ? 'Band ho gaya' : 'Chal gaya').then(list.reload)}>{c.is_active ? 'Band karein' : 'Chalayein'}</button>}</td></tr>)}
        {list.data && list.data.coupons.length === 0 && <tr><td colSpan={5} className="muted">Abhi koi coupon nahi.</td></tr>}
      </tbody></table>
    </div>
  );
}
