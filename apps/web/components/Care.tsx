'use client';
// Small helps for the customer: news when an item is back, items side by side, reporting a review, correcting a saved address.
import Link from '@/components/Link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, isLoggedIn } from '@/lib/api';
import { COMPARE_MAX, compareList, setCompare } from '@/lib/compare';
import { useFlagOn } from '@/lib/flags';
import { pick, useI18n } from '@/lib/i18n';
import type { Area } from '@/lib/place';
import { Icon } from './icons';
import { Msg, useAction, useApi } from './ui';

export function StockAlert({ variantId, waiting, back }: { variantId: string; waiting: boolean; back: string }) {
  const ur = useI18n().locale === 'ur', on = useFlagOn('stock_alerts'), act = useAction(), router = useRouter(), [yes, setYes] = useState(waiting);
  useEffect(() => setYes(waiting), [waiting, variantId]);
  if (!on) return null;
  return <button type="button" className={`btn big${yes ? ' ghost' : ''}`} aria-pressed={yes} disabled={act.busy} onClick={() => { if (!isLoggedIn()) { router.push(`/login?next=${encodeURIComponent(back)}`); return; }
    act.run(() => api(`/offers/stock-alert/${variantId}`, { method: 'PUT', body: { on: !yes } })).then((r) => r && setYes(!yes)); }}>
    <Icon name={yes ? 'check' : 'bell'} size={19} /> {act.error ?? (yes ? (ur ? 'آتے ہی بتائیں گے' : 'We will tell you') : (ur ? 'واپس آئے تو بتائیں' : 'Tell me when it is back'))}</button>;
}

export function useCompare() { const [l, set] = useState<string[]>([]); useEffect(() => { const f = () => set(compareList()); f(); window.addEventListener('zb-compare', f); return () => window.removeEventListener('zb-compare', f); }, []); return l; }
export function CompareButton({ slug }: { slug: string }) {
  const ur = useI18n().locale === 'ur', on = useFlagOn('compare_items'), l = useCompare(), has = l.includes(slug);
  if (!on) return null;
  return <div className="row cmpask"><button type="button" className="btn ghost sm" aria-pressed={has} disabled={!has && l.length >= COMPARE_MAX} onClick={() => setCompare(has ? l.filter((x) => x !== slug) : [...l, slug])}>
    <Icon name={has ? 'check' : 'chart'} size={18} /> {has ? (ur ? 'موازنے میں ہے' : 'In your comparison') : (ur ? 'موازنہ کریں' : 'Compare')}</button>
    {l.length > 0 && <Link href="/compare">{ur ? `موازنہ دیکھیں (${l.length})` : `See comparison (${l.length})`}</Link>}</div>;
}

export function ReviewReport({ id, back }: { id: string; back: string }) {
  const ur = useI18n().locale === 'ur', act = useAction(), router = useRouter(), [open, setOpen] = useState(false), [why, setWhy] = useState(''), [done, setDone] = useState(false);
  if (done) return <small className="muted" role="status">{ur ? 'شکریہ۔ ہم دیکھیں گے۔' : 'Thank you. We will look at it.'}</small>;
  if (!open) return <button type="button" className="linkbtn muted" onClick={() => { if (isLoggedIn()) setOpen(true); else router.push(`/login?next=${encodeURIComponent(back)}`); }}><small><u>{ur ? 'غلط رائے کی اطلاع دیں' : 'Report this review'}</u></small></button>;
  return <form className="row" onSubmit={(e) => { e.preventDefault(); act.run(() => api(`/reviews/${id}/report`, { method: 'POST', body: { reason: why.trim() } })).then((r) => r && setDone(true)); }}>
    <input required minLength={3} maxLength={300} style={{ flex: 1 }} aria-label={ur ? 'کیا غلط ہے؟' : 'What is wrong?'} placeholder={ur ? 'کیا غلط ہے؟' : 'What is wrong?'} value={why} onChange={(e) => setWhy(e.target.value)} /><button className="btn sm" disabled={act.busy}>{ur ? 'بھیجیں' : 'Send'}</button><Msg error={act.error} /></form>;
}

export type FullAddress = { id: string; label: string; recipient_name: string; phone: string; line1: string; landmark: string | null; city_id: string; area_id: string | null; area_name: string | null; city_name: string; postal_code: string | null; latitude: number | string | null; longitude: number | string | null };
export function AddressEdit({ a, onDone }: { a: FullAddress; onDone: (saved: boolean) => void }) {
  const { locale } = useI18n(), ur = locale === 'ur', act = useAction(), cities = useApi<{ cities: { id: string; slug: string }[] }>('/cities').data?.cities, city = cities?.find((c) => c.id === a.city_id);
  const areas = useApi<{ areas: Area[] }>(city ? `/cities/${city.slug}/areas` : null, [city?.slug]).data?.areas ?? [];
  const [f, setF] = useState({ recipientName: a.recipient_name, phone: a.phone, line1: a.line1, landmark: a.landmark ?? '', areaId: a.area_id ?? '' });
  return <form className="stack addredit" onSubmit={(e) => { e.preventDefault(); act.run(() => api(`/me/addresses/${a.id}`, { method: 'PUT', body: { label: a.label, cityId: a.city_id, recipientName: f.recipientName, phone: f.phone, line1: f.line1, landmark: f.landmark || undefined, areaId: f.areaId || null, postalCode: a.postal_code ?? undefined,
      ...(f.areaId === (a.area_id ?? '') && a.latitude != null && a.longitude != null ? { latitude: Number(a.latitude), longitude: Number(a.longitude) } : {}) } })).then((r) => r && onDone(true)); }}>
    <div className="twoin"><label>{ur ? 'نام' : 'Name'}<input required minLength={2} value={f.recipientName} autoComplete="name" onChange={(e) => setF({ ...f, recipientName: e.target.value })} /></label>
      <label>{ur ? 'موبائل نمبر' : 'Mobile number'}<input required inputMode="tel" dir="ltr" value={f.phone} autoComplete="tel" onChange={(e) => setF({ ...f, phone: e.target.value })} /></label></div>
    {areas.length > 0 && <label>{ur ? 'علاقہ' : 'Area'} ({a.city_name})<select value={f.areaId} onChange={(e) => setF({ ...f, areaId: e.target.value })}><option value="">{ur ? 'علاقہ چنیں' : 'Choose your area'}</option>{areas.map((x) => <option key={x.id} value={x.id}>{pick(locale, x.name_en, x.name_ur)}</option>)}</select></label>}
    <label>{ur ? 'گھر، گلی' : 'House and street'}<input required minLength={3} value={f.line1} autoComplete="street-address" onChange={(e) => setF({ ...f, line1: e.target.value })} /></label>
    <label>{ur ? 'قریب کی نشانی' : 'Landmark'}<input value={f.landmark} maxLength={120} onChange={(e) => setF({ ...f, landmark: e.target.value })} /></label>
    <Msg error={act.error} /><div className="row"><button className="btn" disabled={act.busy}>{ur ? 'محفوظ کریں' : 'Save'}</button><button type="button" className="btn ghost" onClick={() => onDone(false)}>{ur ? 'رہنے دیں' : 'Cancel'}</button></div></form>;
}
