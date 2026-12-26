'use client';
/** Phones: the owner's five places at the bottom of the screen, like the shop has for customers. */
import Link from '@/components/Link';
import { usePathname, useSearchParams } from 'next/navigation';
import { roomCount, roomsFor, whereAmI, type Can } from '@/lib/admin-nav';
import { Icon } from './icons';

export function AdminBar({ counts, can }: { counts: Record<string, unknown> | null | undefined; can: Can }) {
  const path = usePathname(), tab = useSearchParams().get('tab') ?? '', room = whereAmI(path).room.id, store = path === '/admin/store', rooms = roomsFor(can), market = rooms.find((r) => r.id === 'work'), own = rooms.some((r) => r.id === 'store') && (!can || can.includes('official_store.manage'));
  const items: [string, string, string, boolean, number][] = [
    ...(own ? [['/admin/store?tab=orders', 'box', 'Orders', store && tab === 'orders', Number(counts?.official_new_orders ?? 0)],
    ['/admin/store?tab=products', 'tag', 'Saman', store && tab === 'products', 0],
    ['/admin/store', 'star', 'Dukaan', (store && !['orders', 'products'].includes(tab)) || (!store && room === 'store'), 0]] as [string, string, string, boolean, number][] : []),
    ...(market ? [[market.href, 'shop', 'Bazaar', room === 'work', roomCount(market, counts)] as [string, string, string, boolean, number]] : []),
    ['/admin', !can || can.includes('settings.manage') ? 'gear' : 'home', !can || can.includes('settings.manage') ? 'Settings' : 'Home', room === 'settings', 0],
  ];
  return <nav className="bnav abar" aria-label="Admin menu">{items.map(([h, i, l, a, n]) => <Link key={h} href={h} className={a ? 'on' : ''} aria-current={a ? 'page' : undefined}><span><Icon name={i} />{n > 0 && <b>{n}</b>}</span>{l}</Link>)}</nav>;
}
