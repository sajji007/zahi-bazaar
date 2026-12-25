'use client';
/** Phones: the owner's five places at the bottom of the screen, like the shop has for customers. */
import Link from '@/components/Link';
import { usePathname, useSearchParams } from 'next/navigation';
import { roomCount, ROOMS, whereAmI } from '@/lib/admin-nav';
import { Icon } from './icons';

export function AdminBar({ counts }: { counts: Record<string, unknown> | null | undefined }) {
  const path = usePathname(), tab = useSearchParams().get('tab') ?? '', room = whereAmI(path).room.id, store = path === '/admin/store', market = ROOMS.find((r) => r.href === '/admin/work');
  const items: [string, string, string, boolean, number][] = [
    ['/admin/store?tab=orders', 'box', 'Orders', store && tab === 'orders', Number(counts?.official_new_orders ?? 0)],
    ['/admin/store?tab=products', 'tag', 'Saman', store && tab === 'products', 0],
    ['/admin/store', 'star', 'Dukaan', (store && !['orders', 'products'].includes(tab)) || (!store && room === 'store'), 0],
    ['/admin/work', 'shop', 'Bazaar', room === 'work', market ? roomCount(market, counts) : 0],
    ['/admin', 'gear', 'Settings', room === 'settings', 0],
  ];
  return <nav className="bnav abar" aria-label="Admin menu">{items.map(([h, i, l, a, n]) => <Link key={h} href={h} className={a ? 'on' : ''} aria-current={a ? 'page' : undefined}><span><Icon name={i} />{n > 0 && <b>{n}</b>}</span>{l}</Link>)}</nav>;
}
