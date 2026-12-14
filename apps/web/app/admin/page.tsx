'use client';
import Link from 'next/link';
import { useState } from 'react';
import { rs } from '@/lib/api';
import { Msg, useApi } from '@/components/ui';
import { ReauthBox } from '@/components/admin';

const HREF: Record<string, (id: string) => string> = {
  setting: () => '/admin/settings', feature: () => '/admin/features', seller: () => '/admin/sellers', product: () => '/admin/products',
  order: () => '/admin/orders', page: () => '/admin/config',
};

export default function AdminHome() {
  const dash = useApi<Record<string, any>>('/admin/dashboard');
  const recent = useApi<{ recent: { entity_type: string; entity_id: string; action: string; created_at: string }[] }>('/admin/recent');
  const [q, setQ] = useState('');
  const search = useApi<{ results: { type: string; id: string; title: string; subtitle?: string }[] }>(q.length >= 2 ? `/admin/search?q=${encodeURIComponent(q)}` : null, [q]);
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Dashboard</h1>
      <input placeholder="Search settings, features, sellers, products, orders, pages… (تلاش)" value={q} onChange={(e) => setQ(e.target.value)} />
      {search.data && <div className="card">{search.data.results.length === 0 ? <span className="muted">No results</span> :
        search.data.results.map((r) => <div key={r.type + r.id}><span className="badge gray">{r.type}</span> <Link href={(HREF[r.type] ?? (() => '/admin'))(r.id)}>{r.title}</Link> <span className="muted">{r.subtitle}</span></div>)}</div>}
      <Msg error={dash.error} />
      {dash.data && <div className="kpi">
        {Object.entries(dash.data).filter(([, v]) => typeof v === 'number' || typeof v === 'string').map(([k, v]) => (
          <div className="card" key={k}>{k.replaceAll('_', ' ')}<b>{/total|amount|gmv|sales|commission/i.test(k) ? rs(v as number) : String(v)}</b></div>))}
      </div>}
      <div className="row">
        <Link className="btn secondary" href="/admin/official-store">Edit Official Store</Link>
        <Link className="btn secondary" href="/admin/config/homepage">Edit homepage</Link>
        <Link className="btn secondary" href="/admin/features">Feature Manager</Link>
        <Link className="btn secondary" href="/admin/products">Review products</Link>
        <Link className="btn secondary" href="/admin/sellers">Verify sellers</Link>
      </div>
      <ReauthBox />
      <div className="card"><h3 style={{ marginTop: 0 }}>Recently edited</h3>
        {recent.data?.recent.map((r) => <div key={r.entity_type + r.entity_id} className="muted">{new Date(r.created_at).toLocaleString()} · {r.action} · {r.entity_type}</div>)}</div>
    </div>
  );
}
