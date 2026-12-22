'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { isLoggedIn, mediaUrl, rs } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { guestOrders, type GuestOrder } from '@/lib/place';
import { statusText, statusTone } from '@/lib/labels';
import { Empty, Msg, useApi } from '@/components/ui';
import { Icon } from '@/components/icons';

type O = { id: string; order_number: string; status: string; grand_total: number; placed_at: string; shipments: number; shipment_statuses: string[] | null; stores: string | null; item_titles: string[] | null; image_key: string | null };
export default function Orders() {
  const { t, locale } = useI18n();
  const ur = locale === 'ur';
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [guest, setGuest] = useState<GuestOrder[]>([]);
  useEffect(() => { setAuthed(isLoggedIn()); setGuest(guestOrders()); }, []);
  const { data, error } = useApi<{ orders: O[] }>(authed ? '/orders?limit=50' : null, [authed]);
  const day = (s: string) => new Date(s).toLocaleDateString(ur ? 'ur-PK' : 'en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
  if (authed === null) return null;
  return (
    <div className="stack">
      <div className="shead"><h1>{t('orders')}</h1><Link href="/track">{ur ? 'نمبر سے تلاش کریں' : 'Track by number'}</Link></div>
      <Msg error={error} />
      {data?.orders.map((o) => {
        const s = o.shipment_statuses?.length === 1 ? o.shipment_statuses[0] : o.status; // one shop: show its exact step
        const names = o.item_titles ?? [];
        return <Link key={o.id} href={`/orders/${o.id}`} className="card ocard">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={o.image_key ? mediaUrl(o.image_key) : '/brand/zahi-bazaar-logo-transparent.png'} alt="" className={o.image_key ? '' : 'noimg'} />
          <span className="cinfo"><b>{names[0] ?? o.order_number}{names.length > 1 ? (ur ? ` اور ${names.length - 1} مزید` : ` and ${names.length - 1} more`) : ''}</b>
            <small>{o.stores} · {day(o.placed_at)}</small><span className={`badge ${statusTone(s)}`}>{statusText(s, ur)}</span></span>
          <span className="oend"><b>{rs(o.grand_total)}</b><Icon name="right" size={18} /></span></Link>;
      })}
      {guest.map((g) => <Link key={g.n} href={`/track?n=${encodeURIComponent(g.n)}`} className="card ocard"><span className="cinfo"><b dir="ltr">{g.n}</b><small>{day(g.at)}</small></span><Icon name="right" size={18} /></Link>)}
      {!guest.length && (authed ? data && !data.orders.length : true) && <Empty text={authed ? (ur ? 'ابھی کوئی آرڈر نہیں۔' : 'You have no orders yet.') : (ur ? 'اپنے آرڈر دیکھنے کے لیے لاگ ان کریں۔' : 'Log in to see your orders.')}
        href={authed ? '/categories' : '/login?next=/orders'} action={authed ? (ur ? 'خریداری شروع کریں' : 'Start shopping') : t('login')} />}
    </div>
  );
}
