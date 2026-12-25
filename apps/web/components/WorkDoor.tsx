'use client';
// What somebody sees in the shop's or rider's app before logging in, the bar at the bottom, and the small menu page (ring, account, log-out).
import Link from '@/components/Link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, isLoggedIn, setSession } from '@/lib/api';
import { appCode, appName, inApp, leaveApp } from '@/lib/inapp';
import { useSupport } from '@/lib/place';
import { turnOff } from '@/lib/push';
import { Icon } from './icons';
import { RingSettings } from './RingSettings';
import { useApi } from './ui';

const TEXT = {
  seller: { art: 'shop', title: 'Apni dukaan Zahi Bazaar par', next: '/seller', points: [['image', 'Phone se tasveer lein, qeemat likhein, saman live'], ['bell', 'Order aate hi phone bajega'], ['truck', 'Delivery khud karein, cash aap ke haath mein']] },
  rider: { art: 'scooter', title: 'Zahi rider ban kar kamayein', next: '/rider', points: [['bell', 'Naya kaam aate hi phone bajega'], ['pin', 'Dukaan aur gahak ka pata, naqshe ke sath'], ['cash', 'Cash ka poora hisab aap ke samne']] },
} as const;
export function WorkDoor({ kind }: { kind: 'seller' | 'rider' }) {
  const t = TEXT[kind];
  return <div className="door"><div className="card stack">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={`/art/${t.art}.webp`} alt="" width={150} height={150} /><h1>{t.title}</h1>
    <ul>{t.points.map(([i, x]) => <li key={x}><span className="aico"><Icon name={i} /></span>{x}</li>)}</ul>
    <Link className="btn big wide" href={`/login?next=${t.next}`}>Login karein</Link><Link className="btn big ghost wide" href={`/register?next=${t.next}`}>Naya account banayein</Link>
    <p className="muted">Zahi Bazaar par pehle se account hai? Wahi email aur password yahan chalega.</p></div></div>;
}

export function WorkBar({ kind, orders, chats }: { kind: 'seller' | 'rider'; orders?: number | null; chats?: number }) {
  const path = usePathname(), [tab, setTab] = useState('');
  useEffect(() => { const f = () => setTab(new URLSearchParams(location.search).get('tab') ?? ''); f(); const t = setInterval(f, 400); return () => clearInterval(t); }, [path]);
  const items: [string, string, string, boolean, number][] = kind === 'seller'
    ? [['/seller', 'home', 'Home', path === '/seller' && !['orders', 'products', 'chat'].includes(tab), 0], ['/seller?tab=orders', 'box', 'Orders', path === '/seller' && tab === 'orders', orders ?? 0], ['/seller?tab=products', 'tag', 'Saman', path === '/seller' && tab === 'products', 0], ['/seller?tab=chat', 'chat', 'Chat', path === '/seller' && tab === 'chat', chats ?? 0], ['/seller/menu', 'gear', 'Aur', path === '/seller/menu', 0]]
    : [['/rider', 'truck', 'Kaam', path === '/rider', orders ?? 0], ['/rider/menu', 'gear', 'Aur', path === '/rider/menu', 0]];
  return <nav className={`bnav abar workbar n${items.length}`} aria-label="Menu">{items.map(([h, i, l, a, n]) => <Link key={h} href={h} className={a ? 'on' : ''} aria-current={a ? 'page' : undefined}><span><Icon name={i} />{n > 0 && <b>{n}</b>}</span>{l}</Link>)}</nav>;
}

export function WorkMenu({ kind }: { kind: 'seller' | 'rider' }) {
  const router = useRouter(), [ok, setOk] = useState<boolean | null>(null), help = useSupport(); useEffect(() => setOk(isLoggedIn()), []);
  const me = useApi<{ user: { full_name: string; phone: string | null; email: string | null } }>(ok ? '/auth/me' : null, [ok]);
  if (ok === null) return null; if (!ok) return <WorkDoor kind={kind} />;
  const out = async () => { if (!confirm('Logout karein? Is phone par ghanti band ho jayegi.')) return; leaveApp(); await turnOff().catch(() => {}); api('/auth/logout', { method: 'POST' }).catch(() => {}).finally(() => { setSession(null); router.push(`/${kind}`); }); };
  return <div className="stack narrow workpage"><div className="card who"><span className="shoplogo">{(me.data?.user.full_name ?? ' ').slice(0, 1).toUpperCase()}</span><div><h1>{me.data?.user.full_name}</h1><p className="muted">{me.data?.user.phone ?? me.data?.user.email}</p></div></div>
    <h2>Ghanti kis baat par baje</h2><RingSettings app={kind} />
    <div className="card menu">{help && <a className="mrow" href={help} target="_blank" rel="noopener noreferrer"><Icon name="chat" /><span>Zahi Bazaar se madad (WhatsApp)</span></a>}
      <Link className="mrow" href="/forgot"><Icon name="lock" /><span>Password badlein</span></Link>{!inApp() && <Link className="mrow" href="/"><Icon name="cart" /><span>Zahi Bazaar par kharidari</span></Link>}
      <button type="button" className="mrow" onClick={out}><Icon name="out" /><span>Logout</span></button></div><WorkBar kind={kind} /></div>;
}

/** In our own apps: a new version is out. One tap opens the file or the Play page; it installs over the old one. */
export function UpdateNotice() {
  const [to, setTo] = useState<{ url: string; name: string } | null>(null);
  useEffect(() => { const a = appName(); if (!a) return; const ask = () => api<Record<string, { code: number; name: string; url: string }>>('/apps').then((r) => { const v = r[a]; setTo(v && v.code > appCode() ? v : null); }).catch(() => {}); ask(); const t = setInterval(ask, 6 * 3600_000); return () => clearInterval(t); }, []);
  if (!to) return null;
  return <div className="updbar" role="status"><span><b>Nayi update aa gayi ({to.name})</b><small>Purani ke upar lag jayegi, login aur kaam mehfooz rahega.</small></span><a className="btn" href={to.url}>Update karein</a></div>;
}
