'use client';
// Where the Android apps can be had: /get?app=seller shows that one first.
import Link from '@/components/Link';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useI18n } from '@/lib/i18n';
import { Msg, useApi } from '@/components/ui';

type V = { code: number; name: string; url: string };
const APPS = [['customer', 'Zahi Bazaar', 'bell', 'Shopping', 'خریداری', '/'], ['seller', 'Zahi Bazaar Seller', 'shop', 'For shop owners: items, orders, chat', 'دکان داروں کے لیے: سامان، آرڈر، چیٹ', '/seller'], ['rider', 'Zahi Rider', 'scooter', 'For delivery riders', 'رائیڈرز کے لیے', '/rider']] as const;
function Get() {
  const ur = useI18n().locale === 'ur', first = useSearchParams().get('app'), q = useApi<Record<string, V>>('/apps'), list = [...APPS].sort((a, b) => Number(b[0] === first) - Number(a[0] === first));
  return <div className="stack narrow"><h1>{ur ? 'زاہی بازار کی ایپس' : 'Zahi Bazaar apps'}</h1><Msg error={q.error} />
    {list.map(([k, n, art, en, urdu, web]) => <div key={k} className="card getapp">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={`/art/${art}.webp`} alt="" width={72} height={72} /><div><h2>{n}</h2><p className="muted">{ur ? urdu : en}{q.data ? `. ${q.data[k].name}` : ''}</p>
      <div className="row">{q.data && <a className="btn" href={q.data[k].url}>{ur ? 'ایپ لگائیں' : 'Get the app'}</a>}<Link className="btn ghost" href={web}>{ur ? 'براؤزر میں کھولیں' : 'Open in the browser'}</Link></div></div></div>)}
    <p>{ur ? 'فائل کھولنے پر فون پوچھے تو "اس جگہ سے اجازت دیں" آن کریں۔ نئی ایپ پرانی کے اوپر لگ جاتی ہے۔' : 'If the phone asks, allow installing from this source. A new version goes over the old one.'}</p></div>;
}
export default function Page() { return <Suspense><Get /></Suspense>; }
