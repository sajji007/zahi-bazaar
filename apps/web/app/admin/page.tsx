'use client';
// "Aaj" (today): what waits for the owner, in big boxes, then today's latest orders. On a phone the menu also shows
// here as boxes with the number of jobs waiting, instead of a long list.
import Link from 'next/link';
import { useState } from 'react';
import { rs } from '@/lib/api';
import { Msg, useApi } from '@/components/ui';
import { ReauthBox } from '@/components/admin';
import { NAV_GROUPS } from '@/lib/admin-nav';

const HREF: Record<string, (id: string) => string> = {
  setting: () => '/admin/settings', feature: () => '/admin/features', seller: () => '/admin/sellers', product: () => '/admin/products',
  order: () => '/admin/orders', page: () => '/admin/config',
};
const STATUS: Record<string, [string, string]> = {
  pending: ['Naya', 'red'], accepted: ['Qabool', 'orange'], packed: ['Packing', 'orange'], ready_for_pickup: ['Tayyar', 'orange'],
  out_for_delivery: ['Raste mein', ''], shipped: ['Raste mein', ''], delivered: ['Pohanch gaya', 'green'], completed: ['Mukammal', 'green'],
  cancelled: ['Cancel', 'gray'], returned: ['Wapas', 'gray'],
};
type Dash = { orders_today: number; gmv_today: number; commission_today: number; pending: number; sellers_waiting: number; products_waiting: number;
  returns_open: number; tickets_open: number; commission_payments_waiting: number;
  latest: { id: string; order_id: string; sub_number: string; status: string; total: number; created_at: string; store_name: string; customer: string | null }[] };

export default function AdminHome() {
  const dash = useApi<Dash>('/admin/dashboard');
  const [q, setQ] = useState('');
  const search = useApi<{ results: { type: string; id: string; title: string; subtitle?: string }[] }>(q.length >= 2 ? `/admin/search?q=${encodeURIComponent(q)}` : null, [q]);
  const d = dash.data;
  const today = new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'long' });
  const count = (k?: string) => (k && d ? Number((d as unknown as Record<string, number>)[k] ?? 0) : 0);
  return (
    <div className="stack">
      <div className="row between"><h1 style={{ margin: 0 }}>Aaj · {today}</h1>
        <button className="btn ghost" onClick={dash.reload}>⟳ Refresh</button></div>
      <input className="bigsearch" placeholder="🔍 Order no., phone, dukaan, product ya setting talash karein…" value={q} onChange={(e) => setQ(e.target.value)} />
      {search.data && <div className="card">{search.data.results.length === 0 ? <span className="muted">Kuch nahi mila</span> :
        search.data.results.map((r) => <div key={r.type + r.id}><span className="badge gray">{r.type}</span> <Link href={(HREF[r.type] ?? (() => '/admin'))(r.id)}>{r.title}</Link> <span className="muted">{r.subtitle}</span></div>)}</div>}
      <Msg error={dash.error} />
      <div className="tiles">
        <Link href="/admin/sellers" className="tile2 orange"><b>{d?.sellers_waiting ?? '–'}</b>Naye seller</Link>
        <Link href="/admin/products" className="tile2 blue"><b>{d?.products_waiting ?? '–'}</b>Products check</Link>
        <Link href="/admin/orders" className="tile2 green"><b>{d?.orders_today ?? '–'}</b>Aaj ke orders</Link>
        <Link href="/admin/commission" className="tile2 navy"><b>{d ? rs(d.commission_today) : '–'}</b>Aaj ki kamai</Link>
      </div>
      {d && (d.returns_open > 0 || d.tickets_open > 0 || d.commission_payments_waiting > 0) && (
        <div className="row">
          {d.commission_payments_waiting > 0 && <Link className="btn secondary" href="/admin/finance">💰 {d.commission_payments_waiting} commission payment verify karein</Link>}
          {d.tickets_open > 0 && <span className="badge red">{d.tickets_open} shikayat</span>}
          {d.returns_open > 0 && <span className="badge orange">{d.returns_open} wapsi</span>}
        </div>
      )}

      <div className="menutiles">
        {NAV_GROUPS.flatMap((g) => g.items).filter((i) => i.href !== '/admin').map((i) => (
          <Link key={i.href} href={i.href} className="mtile"><span className="aico">{i.icon}</span>{i.label}
            {count(i.key) > 0 && <span className="acount">{count(i.key)}</span>}</Link>
        ))}
      </div>

      <WeekReport />

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="row between" style={{ padding: '12px 16px' }}><b>Aakhri orders</b><Link href="/admin/orders">Sab orders →</Link></div>
        <div style={{ overflowX: 'auto' }}>
          <table><thead><tr><th>Order</th><th>Customer</th><th>Dukaan</th><th>Rakam</th><th>Haal</th></tr></thead><tbody>
            {d?.latest.map((o) => { const [label, tone] = STATUS[o.status] ?? [o.status, 'gray']; return (
              <tr key={o.id}><td><b>{o.sub_number}</b><div className="muted">{new Date(o.created_at).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</div></td>
                <td>{o.customer ?? '—'}</td><td>{o.store_name}</td><td>{rs(o.total)}</td><td><span className={`badge ${tone}`}>{label}</span></td></tr>); })}
            {d && d.latest.length === 0 && <tr><td colSpan={5} className="muted">Abhi koi order nahi.</td></tr>}
          </tbody></table>
        </div>
      </div>
      <ReauthBox />
    </div>
  );
}

/** Is hafte ki report: sales and commission day by day, the best-selling products and shops. */
function WeekReport() {
  const r = useApi<{ totals: { orders: number; sales: number; commission: number }; perDay: { day: string; sales: number; commission: number }[];
    topProducts: { title: string; qty: number }[]; topShops: { name: string; sales: number; commission: number }[] }>('/admin/report?days=7');
  if (!r.data) return <Msg error={r.error} />;
  const max = Math.max(1, ...r.data.perDay.map((d) => Number(d.sales)));
  return (
    <div className="two">
      <div className="card"><div className="row between"><b>Is hafte</b><span className="muted">{r.data.totals.orders} orders · sale {rs(r.data.totals.sales)}</span></div>
        <div style={{ fontSize: 22, fontWeight: 800, color: '#1E9E5A' }}>Kamai {rs(r.data.totals.commission)}</div>
        <div className="bars">{r.data.perDay.map((d) => <div key={d.day} title={`${d.day}: ${rs(d.sales)}`}><i style={{ height: `${Math.max(4, Math.round(Number(d.sales) / max * 100))}%` }} /><span>{d.day.slice(8)}</span></div>)}
          {r.data.perDay.length === 0 && <span className="muted">Is hafte abhi koi sale nahi.</span>}</div></div>
      <div className="card"><b>Sab se zyada</b>
        {r.data.topShops.map((s) => <div key={s.name} className="row between" style={{ padding: '5px 0' }}><span>🏪 {s.name}</span><span>{rs(s.sales)}</span></div>)}
        {r.data.topProducts.map((p) => <div key={p.title} className="row between" style={{ padding: '5px 0' }}><span>🏷️ {p.title}</span><b>{p.qty}</b></div>)}
        {r.data.topShops.length === 0 && <p className="muted">Abhi kuch nahi.</p>}</div>
    </div>
  );
}
