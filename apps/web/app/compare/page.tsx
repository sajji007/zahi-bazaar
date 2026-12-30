'use client';
import Link from '@/components/Link';
import { api, mediaUrl, rs } from '@/lib/api';
import { setCompare } from '@/lib/compare';
import { pick, useI18n } from '@/lib/i18n';
import { useFlagOn } from '@/lib/flags';
import { useCompare } from '@/components/Care';
import { monthsText, type About } from '@/components/Offers';
import { Empty } from '@/components/ui';
import { useEffect, useState } from 'react';

type D = { product: { slug: string; title_en: string; title_ur: string | null; store_name: string; rating_avg: number | string; rating_count: number }; variants: { price: number; sale_price: number | null; available: number }[]; media: { storage_key: string }[]; about?: About; returnPolicy: { returnable: boolean; windowDays: number } };
/** Up to three items next to each other: price, stock, warranty, return and every written detail. */
export default function Compare() {
  const { locale } = useI18n(), ur = locale === 'ur', on = useFlagOn('compare_items'), l = useCompare(), [d, setD] = useState<Record<string, D | null>>({});
  useEffect(() => { for (const s of l) if (!(s in d)) api<D>(`/products/${encodeURIComponent(s)}`).then((r) => setD((x) => ({ ...x, [s]: r }))).catch(() => setD((x) => ({ ...x, [s]: null }))); }, [l]);   // eslint-disable-line react-hooks/exhaustive-deps
  const items = l.map((s) => ({ s, x: d[s] })).filter((i): i is { s: string; x: D } => !!i.x);
  if (!on || !l.length) return <Empty text={ur ? 'موازنے کے لیے ابھی کوئی چیز نہیں۔ کسی چیز کے صفحے پر "موازنہ کریں" دبائیں۔' : 'Nothing to compare yet. Press "Compare" on the page of an item.'} href="/categories" action={ur ? 'خریداری شروع کریں' : 'Start shopping'} />;
  const best = (x: D) => [...x.variants].sort((a, b) => Number(a.sale_price ?? a.price) - Number(b.sale_price ?? b.price))[0], no = '—';
  const specs = new Map<string, string>(); for (const { x } of items) for (const s of x.about?.specs ?? []) specs.set(s.en, ur ? s.ur : s.en);
  const rows: [string, (x: D) => string][] = [
    [ur ? 'قیمت' : 'Price', (x) => { const v = best(x); return v ? rs(v.sale_price ?? v.price) : no; }], [ur ? 'دکان' : 'Shop', (x) => x.product.store_name],
    [ur ? 'دستیاب' : 'In stock', (x) => (x.variants.some((v) => v.available > 0) ? (ur ? 'ہاں' : 'Yes') : (ur ? 'ابھی نہیں' : 'Not now'))],
    [ur ? 'رائے' : 'Reviews', (x) => (Number(x.product.rating_count) ? `★ ${Number(x.product.rating_avg).toFixed(1)} (${x.product.rating_count})` : no)],
    [ur ? 'برانڈ' : 'Brand', (x) => x.about?.brand?.name ?? no],
    [ur ? 'حالت' : 'Condition', (x) => (x.about?.condition === 'used' ? (ur ? 'استعمال شدہ' : 'Used') : x.about?.condition === 'refurbished' ? (ur ? 'مرمت شدہ' : 'Refurbished') : x.about?.condition === 'new' ? (ur ? 'نیا' : 'New') : no)],
    [ur ? 'وارنٹی' : 'Warranty', (x) => { const w = x.about?.warranty; return !w ? no : w.kind === 'none' ? (ur ? 'نہیں' : 'No') : [w.months ? monthsText(w.months, ur) : '', w.kind === 'company' ? (ur ? 'کمپنی' : 'company') : (ur ? 'دکان' : 'shop')].filter(Boolean).join(' '); }],
    [ur ? 'واپسی' : 'Return', (x) => (x.returnPolicy.returnable ? (ur ? `${x.returnPolicy.windowDays} دن` : `${x.returnPolicy.windowDays} days`) : (ur ? 'نہیں' : 'No'))],
    ...[...specs].map(([en, name]): [string, (x: D) => string] => [name, (x) => x.about?.specs.find((s) => s.en === en)?.value ?? no])];
  return <div className="stack"><h1>{ur ? 'موازنہ' : 'Compare'}</h1><div className="card cmp"><table><thead><tr><th aria-label={ur ? 'تفصیل' : 'Detail'} />{items.map(({ s, x }) => <th key={s} scope="col"><Link href={`/p/${s}`}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={x.media[0] ? mediaUrl(x.media[0].storage_key) : '/brand/zahi-bazaar-logo-transparent.png'} alt="" /><span>{pick(locale, x.product.title_en, x.product.title_ur)}</span></Link>
      <button type="button" className="linkbtn red" onClick={() => setCompare(l.filter((k) => k !== s))}><small><u>{ur ? 'ہٹائیں' : 'Remove'}</u></small></button></th>)}</tr></thead>
    <tbody>{rows.filter(([, f]) => items.some(({ x }) => f(x) !== no)).map(([n, f]) => <tr key={n}><th scope="row">{n}</th>{items.map(({ s, x }) => <td key={s} dir="auto">{f(x)}</td>)}</tr>)}</tbody></table></div></div>;
}
