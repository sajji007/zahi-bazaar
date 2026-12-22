'use client';
// Admin opens here: settings only, each with one line that says what it is for. The owner's own shop and the marketplace's
// daily work are the other two rooms.
import Link from 'next/link';
import { useState } from 'react';
import { ReauthBox } from '@/components/admin';
import { useApi } from '@/components/ui';
import { ROOMS, roomCount } from '@/lib/admin-nav';

export default function SettingsHome() {
  const [q, setQ] = useState(''), [set, ...rooms] = ROOMS, dash = useApi<Record<string, unknown>>('/admin/dashboard');
  const found = useApi<{ results: { type: string; id: string; title: string; subtitle?: string }[] }>(q.trim().length >= 2 ? `/admin/search?q=${encodeURIComponent(q.trim())}` : null, [q]);
  const has = (t: string) => t.toLowerCase().includes(q.trim().toLowerCase()), hits = (found.data?.results ?? []).filter((r) => r.type === 'setting' || r.type === 'feature');
  return (
    <div className="stack">
      <h1>Settings</h1>
      <input className="bigsearch" type="search" aria-label="Setting talash karein" placeholder="Setting talash karein, jaise delivery ya commission" value={q} onChange={(e) => setQ(e.target.value)} />
      {q.trim().length >= 2 && hits.length > 0 && <div className="card menu">{hits.slice(0, 8).map((r) => <Link key={r.type + r.id} className="mrow" href={r.type === 'feature' ? '/admin/features' : '/admin/settings'}><span><b>{r.title}</b>{r.subtitle && <small>{r.subtitle}</small>}</span></Link>)}</div>}
      {!q && <div className="roomcards">{rooms.map((r) => { const n = roomCount(r, dash.data); return (
        <Link key={r.id} href={r.href} className={`roomcard ${r.id}`}><span aria-hidden>{r.icon}</span><div><b>{r.label}</b><small>{r.note}</small></div>{n > 0 && <span className="acount">{n}</span>}</Link>); })}</div>}
      {set.groups.map((g) => { const items = g.items.filter((i) => has(`${i.label} ${i.note}`)); return items.length > 0 && <section key={g.title}><h2>{g.title}</h2>
        <div className="setgrid">{items.map((i) => <Link key={i.href} href={i.href} className="setcard"><span aria-hidden>{i.icon}</span><div><b>{i.label}</b><small>{i.note}</small></div></Link>)}</div></section>; })}
      <ReauthBox />
    </div>
  );
}
