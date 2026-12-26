'use client';
// Admin opens here: the few places the owner uses every day as big blocks, everything else under "Baqi settings".
import Link from '@/components/Link';
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { PushCard } from '@/components/PushCard';
import { useApi } from '@/components/ui';
import { allowed, roomCount, roomsFor, ROOMS } from '@/lib/admin-nav';
import { useCan } from '@/lib/staff';

const BLOCKS: [href: string, label: string, note: string, icon: string, color: string][] = [
  ['/admin/settings', 'Aasan settings', 'WhatsApp, zaban, order ki had, delivery', 'gear', '#FF7A1F'],
  ['/admin/features', 'On/Off switches', 'Har module chalu ya band', 'switch', '#FFD12E'],
  ['/admin/store', 'Mera Official Store', 'Apna saman, orders, chat', 'star', '#D9CCFF'],
  ['/admin/work', 'Bazaar ka kaam', 'Dukaanein, orders, wapsi, paisa', 'shop', '#2F5BFF'],
  ['/admin/commission', 'Commission', 'Kis dukaan se kitna', 'cash', '#BDF0D2'],
  ['/admin/banners', 'Banner', 'Pehle page ki bari tasveerein', 'image', '#FFC3DC'],
  ['/admin/config', 'Shakal aur naam', 'Pehla page, menu, naam', 'page', '#C6E6FF'],
  ['/admin/audit', 'Kis ne kya badla', 'Har tabdeeli ka record', 'eye', '#FFB78A'],
];
export default function SettingsHome() {
  const can = useCan(), [q, setQ] = useState(''), [set, ...rooms] = roomsFor(can), dash = useApi<Record<string, unknown>>('/admin/dashboard'), t = q.trim();
  const found = useApi<{ results: { type: string; id: string; title: string; subtitle?: string }[] }>(t.length >= 2 ? `/admin/search?q=${encodeURIComponent(t)}` : null, [q]);
  const has = (x: string) => x.toLowerCase().includes(t.toLowerCase()), hits = (found.data?.results ?? []).filter((r) => r.type === 'setting' || r.type === 'feature'), all = ROOMS.flatMap((r) => r.groups.flatMap((g) => g.items));
  // staff who do not run the settings get their daily pages as the big blocks
  const COLORS = ['#FF7A1F', '#FFD12E', '#D9CCFF', '#BDF0D2', '#FFC3DC', '#C6E6FF', '#FFB78A'], owner = !can || can.includes('settings.manage');
  const blocks: typeof BLOCKS = owner ? BLOCKS.filter(([h]) => allowed(all.find((i) => i.href === h) ?? null, can)) : rooms.flatMap((r) => r.groups.flatMap((g) => g.items)).map((i, k) => [i.href, i.label, i.note ?? '', i.icon, COLORS[k % COLORS.length]!]), shown = new Set(blocks.map((b) => b[0]));
  const n = (href: string) => { if (!owner) { const i = all.find((x) => x.href === href); return i?.key ? Number(dash.data?.[i.key] ?? 0) : 0; } const r = rooms.find((x) => x.href === href); return r ? roomCount(r, dash.data) : 0; };
  const groups = set.groups.map((g) => ({ ...g, items: g.items.filter((i) => t ? has(`${i.label} ${i.note}`) : !shown.has(i.href)) })).filter((g) => g.items.length > 0);
  const rest = groups.map((g) => <section key={g.title}><h2>{g.title}</h2><div className="setgrid">{g.items.map((i) => <Link key={i.href} href={i.href} className="setcard"><Icon name={i.icon} size={26} /><div><b>{i.label}</b><small>{i.note}</small></div></Link>)}</div></section>);
  return (
    <div className="stack adhome">
      <h1>{owner ? 'Settings' : 'Aap ka kaam'}</h1>
      {owner && <input className="bigsearch" type="search" aria-label="Setting talash karein" placeholder="Talash karein, jaise delivery ya commission" value={q} onChange={(e) => setQ(e.target.value)} />}
      {hits.length > 0 && t.length >= 2 && <div className="card menu">{hits.slice(0, 8).map((r) => <Link key={r.type + r.id} className="mrow" href={`${r.type === 'feature' ? '/admin/features' : '/admin/settings'}?q=${encodeURIComponent(r.title)}`}><span><b>{r.title}</b>{r.subtitle && <small>{r.subtitle}</small>}</span></Link>)}</div>}
      {!t && <><PushCard ur={false} shop />
        <nav className="blocks" aria-label="Zyada istemal hone wale">{blocks.map(([h, l, note, i, c]) => <Link key={h} href={h} style={{ background: c, color: c === '#2F5BFF' ? '#fff' : '#14121F' }}><Icon name={i} size={30} />{n(h) > 0 && <b className="acount">{n(h)}</b>}<span><b>{l}</b><small>{note}</small></span></Link>)}</nav></>}
      {t ? rest : rest.length > 0 && <details className="later"><summary>Baqi settings (Advanced)</summary>{rest}</details>}
    </div>
  );
}
