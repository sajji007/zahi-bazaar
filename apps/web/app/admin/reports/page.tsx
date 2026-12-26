'use client';
// Sales by city and by way of delivery, for any number of days. A city manager sees the own city only.
import { useState } from 'react';
import { rs } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';
import { F, None, Scroll } from '@/components/form';
import { download } from '@/lib/download';
import { useFlagOn } from '@/lib/flags';

type Row = { city_id: string; city: string; delivery_method: string; orders: number; sales: number; shipping: number; commission: number; delivered: number; cancelled: number; returned: number };
type R = { totals: { orders: number; sales: number; commission: number; delivered: number; cancelled: number }; byCity: Row[]; topProducts: { title: string; qty: number; amount: number }[]; topShops: { name: string; orders: number; sales: number; commission: number }[] };
const HOW: Record<string, string> = { seller_delivery: 'Dukaan khud', zahi_rider: 'Zahi rider', courier: 'Courier', pickup: 'Dukaan se uthana' };

export default function Reports() {
  const tax = useFlagOn('require_ntn'), [days, setDays] = useState('30'), [city, setCity] = useState('');
  const all = useApi<R>(`/admin/report?days=${days}`, [days]), one = useApi<R>(city ? `/admin/report?days=${days}&cityId=${city}` : null, [days, city]);
  const d = city ? one.data : all.data, cities = [...new Map((all.data?.byCity ?? []).map((r) => [r.city_id, r.city])).entries()];
  const last = new Date(Date.now() + 5 * 3600_000); last.setUTCDate(0);
  const [month, setMonth] = useState(last.toISOString().slice(0, 7)), act = useAction();
  const save = () => {
    const rows = [['city', 'delivery', 'orders', 'delivered', 'cancelled', 'returned', 'sales_rs', 'delivery_rs', 'commission_rs'],
      ...(d?.byCity ?? []).map((r) => [r.city, r.delivery_method, r.orders, r.delivered, r.cancelled, r.returned, r.sales / 100, r.shipping / 100, r.commission / 100])];
    const a = document.createElement('a'); a.href = `data:text/csv;charset=utf-8,${encodeURIComponent('\ufeff' + rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n'))}`;
    a.download = `zahi-bazaar-report-${days}-days.csv`; a.click();
  };
  return <div className="stack"><h1>Report</h1><Msg error={all.error ?? one.error} />
    <div className="row" style={{ alignItems: 'end' }}><F label="Kitne din" w={150}><select value={days} onChange={(e) => setDays(e.target.value)}><option value="1">Aaj</option><option value="7">7 din</option><option value="30">30 din</option><option value="90">90 din</option></select></F>
      <F label="Sheher" w={220}><select value={city} onChange={(e) => setCity(e.target.value)}><option value="">Tamam sheher</option>{cities.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></F>
      <button className="btn ghost" disabled={!d?.byCity.length} onClick={save}>File (Excel mein khulti hai)</button></div>
    {d && <><div className="kpi"><div className="card">Orders<b>{d.totals.orders}</b></div><div className="card">Sale<b>{rs(d.totals.sales)}</b></div><div className="card">Commission<b>{rs(d.totals.commission)}</b></div>
      <div className="card">Pohanche<b>{d.totals.delivered}</b></div><div className="card">Cancel<b>{d.totals.cancelled}</b></div></div>
      {d.byCity.length ? <div className="card"><Scroll><table><thead><tr><th>Sheher</th><th>Delivery</th><th>Orders</th><th>Pohanche</th><th>Cancel</th><th>Wapas</th><th>Sale</th><th>Delivery ki raqam</th><th>Commission</th></tr></thead><tbody>
        {d.byCity.map((r) => <tr key={r.city_id + r.delivery_method}><td>{r.city}</td><td>{HOW[r.delivery_method] ?? r.delivery_method}</td><td>{r.orders}</td><td>{r.delivered}</td><td>{r.cancelled}</td><td>{r.returned}</td><td>{rs(r.sales)}</td><td>{rs(r.shipping)}</td><td>{rs(r.commission)}</td></tr>)}</tbody></table></Scroll></div> : <None>In dinon mein koi order nahi.</None>}
      <div className="two"><div className="card"><b>Dukaanein</b>{d.topShops.map((s) => <div key={s.name} className="row between addr"><span>{s.name}</span><span>{rs(s.sales)}</span></div>)}</div>
        <div className="card"><b>Products</b>{d.topProducts.map((x) => <div key={x.title} className="row between addr"><span>{x.title}</span><b>{x.qty}</b></div>)}</div></div></>}
    {tax && <div className="card stack"><h2>Mahana tax list</h2><p className="muted">Aik mahine ki har dukaan ki aik line: naam, pata, NTN, STRN, pohanche hue orders, sale, commission, cash kis ne liya, wapsi. Yeh apne tax wakeel ko dein. System khud tax jama nahi karata.</p>
      <div className="row" style={{ alignItems: 'end' }}><F label="Mahina" w={180}><input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></F><button type="button" className="btn" disabled={!month || act.busy} onClick={() => act.run(async () => { await download(`/admin/export/tax?month=${month}`, `zahi-bazaar-tax-${month}.csv`); return true; }, 'File utar gayi')}>File utarein</button></div><Msg error={act.error} ok={act.ok} /></div>}
  </div>;
}
