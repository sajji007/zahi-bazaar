'use client';
// Everything that saves a customer money or brings him back: coupons to collect, "any 3" deals, coming sales, a price for many pieces, following a shop.
import Link from '@/components/Link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, getCity, isLoggedIn, mediaUrl, rs } from '@/lib/api';
import { useFlagOn } from '@/lib/flags';
import { pick, useI18n } from '@/lib/i18n';
import { Icon } from './icons';
import { Msg, useAction, useApi, type Card } from './ui';

export type Coupon = { id: string; code: string; kind: 'percentage' | 'fixed' | 'free_delivery'; value_bps: number | null; value_amount: number | null; max_discount: number | null; min_order: number; ends_at: string | null;
  source: string; min_qty: number | null; store_name: string | null; store_slug: string | null; product_title: string | null; product_slug: string | null; collected?: boolean };
export type Deal = { id: string; title: string | null; qty: number; price: number; ends_at: string | null; items: (Card & { image_key: string | null })[] };
export const when = (d: string, ur: boolean) => new Date(d).toLocaleString(ur ? 'ur-PK' : 'en-PK', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const dayOnly = (d: string, ur: boolean) => new Date(d).toLocaleDateString(ur ? 'ur-PK' : 'en-PK', { day: 'numeric', month: 'short' });
type Mine = { following: boolean; coupons: string[]; reminded: boolean; waiting?: string[] };
/** What is this person's own on the page; asked apart because the page itself is the same for everybody. */
export function useMine(q: string | null): Mine | null { const [ok, setOk] = useState(false); useEffect(() => setOk(isLoggedIn()), []); return useApi<Mine>(ok && q ? `/offers/state?${q}` : null).data; }
/** Sends to the login and back when nobody is signed in. */
function useMember() { const router = useRouter(); return (back: string) => { if (isLoggedIn()) return true; router.push(`/login?next=${encodeURIComponent(back)}`); return false; }; }

export const couponValue = (c: Coupon, ur: boolean) => c.kind === 'free_delivery' ? (ur ? 'مفت ڈیلیوری' : 'Free delivery') : c.kind === 'percentage' ? (ur ? `${Number(c.value_bps) / 100}٪ رعایت` : `${Number(c.value_bps) / 100}% off`) : (ur ? `${rs(c.value_amount)} رعایت` : `${rs(c.value_amount)} off`);
export function CouponTicket({ c, back, onDone, use }: { c: Coupon; back?: string; onDone?: () => void; use?: boolean }) {
  const ur = useI18n().locale === 'ur', member = useMember(), act = useAction(), [got, setGot] = useState(!!c.collected);
  useEffect(() => { if (c.collected) setGot(true); }, [c.collected]);
  const terms = [c.store_name ?? (ur ? 'ہر دکان پر' : 'In every shop'), c.min_qty ? (ur ? `${c.min_qty} یا زیادہ: ${c.product_title}` : `${c.min_qty} or more: ${c.product_title}`) : '', Number(c.min_order) ? (ur ? `${rs(c.min_order)} سے اوپر` : `above ${rs(c.min_order)}`) : '',
    c.max_discount ? (ur ? `زیادہ سے زیادہ ${rs(c.max_discount)}` : `at most ${rs(c.max_discount)}`) : '', c.ends_at ? (ur ? `${dayOnly(c.ends_at, ur)} تک` : `until ${dayOnly(c.ends_at, ur)}`) : ''].filter(Boolean).join(' · ');
  const take = () => { if (member(back ?? '/account/offers')) act.run(() => api(`/offers/coupons/${c.id}/collect`, { method: 'POST' })).then((r) => { if (r) { setGot(true); onDone?.(); } }); };
  return <div className="ticket"><span><b>{couponValue(c, ur)}</b><small>{terms}</small>{act.error && <small className="warn">{act.error}</small>}</span>
    {use ? <Link className="btn sm ghost" href={c.product_slug ? `/p/${c.product_slug}` : c.store_slug ? `/store/${c.store_slug}` : '/categories'}>{ur ? 'خریدیں' : 'Shop'}</Link>
      : got ? <span className="gotit"><Icon name="check" size={17} />{ur ? 'مل گیا' : 'Yours'}</span> : <button type="button" className="btn sm" disabled={act.busy} onClick={take}>{ur ? 'لے لیں' : 'Collect'}</button>}</div>;
}
export function CouponRow({ coupons, back, mine }: { coupons?: Coupon[]; back: string; mine?: Mine | null }) {
  const ur = useI18n().locale === 'ur';
  return coupons?.length ? <div className="tickets" role="group" aria-label={ur ? 'کوپن' : 'Coupons'}>{coupons.map((c) => <CouponTicket key={c.id} c={{ ...c, collected: mine?.coupons.includes(c.id) }} back={back} />)}</div> : null;
}

export const dealName = (d: Pick<Deal, 'qty' | 'price' | 'title'>, ur: boolean) => ur ? `کوئی بھی ${d.qty}، صرف ${rs(d.price)}` : `Any ${d.qty} for ${rs(d.price)}`;
/** The items of a deal, side by side. Works by itself in the cart: no code, nothing to press. */
export function DealBox({ d, here }: { d: Deal; here?: string }) {
  const { locale } = useI18n(), ur = locale === 'ur', others = d.items.filter((i) => i.slug !== here);
  return <div className="card dealbox"><b><Icon name="tag" size={19} />{dealName(d, ur)}</b>
    <small>{[d.title, others.length ? (ur ? 'ان میں سے ملا کر لیں، کارٹ میں رعایت خود لگے گی' : 'Mix these, the cart takes the discount off by itself') : (ur ? `${d.qty} لیں، کارٹ میں رعایت خود لگے گی` : `Take ${d.qty}, the cart takes the discount off by itself`), d.ends_at ? (ur ? `${dayOnly(d.ends_at, ur)} تک` : `until ${dayOnly(d.ends_at, ur)}`) : ''].filter(Boolean).join('. ')}</small>
    {others.length > 0 && <div className="dealitems">{others.slice(0, 8).map((i) => <Link key={i.id} href={`/p/${i.slug}`}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={i.image_key ? mediaUrl(i.image_key) : '/brand/zahi-bazaar-logo-transparent.png'} alt="" loading="lazy" /><span>{pick(locale, i.title_en, i.title_ur)}</span><b>{rs(i.price)}</b></Link>)}</div>}</div>;
}

/** Time left, in small boxes. Gone when the time is up. */
export function Countdown({ until, ur, onEnd }: { until: string; ur: boolean; onEnd?: () => void }) {
  const [left, setLeft] = useState(() => Date.parse(until) - Date.now());
  useEffect(() => { const t = setInterval(() => { const l = Date.parse(until) - Date.now(); setLeft(l); if (l <= 0) { clearInterval(t); onEnd?.(); } }, 1000); return () => clearInterval(t); }, [until]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!(left > 0)) return null;
  const s = Math.floor(left / 1000), d = Math.floor(s / 86400), two = (x: number) => String(x).padStart(2, '0');
  return <span className="clock" dir="ltr" role="timer" aria-label={ur ? 'باقی وقت' : 'Time left'}>{d > 0 && <b>{d}{ur ? ' دن' : 'd'}</b>}<b>{two(Math.floor(s / 3600) % 24)}</b>:<b>{two(Math.floor(s / 60) % 60)}</b>:<b>{two(s % 60)}</b></span>;
}
export function RemindButton({ productId, on, back }: { productId: string; on: boolean; back: string }) {
  const ur = useI18n().locale === 'ur', member = useMember(), act = useAction(), [yes, setYes] = useState(on);
  useEffect(() => setYes(on), [on]);
  return <button type="button" className={`btn sm${yes ? ' ghost' : ''}`} aria-pressed={yes} disabled={act.busy} onClick={() => { if (member(back)) act.run(() => api(`/offers/remind/${productId}`, { method: 'PUT', body: { on: !yes } })).then((r) => r && setYes(!yes)); }}>
    <Icon name={yes ? 'check' : 'bell'} size={17} /> {act.error ?? (yes ? (ur ? 'یاد دلائیں گے' : 'We will remind you') : (ur ? 'یاد دلا دیں' : 'Remind me'))}</button>;
}
type Coming = Card & { starts_at: string; coming_price: number; reminded: boolean };
/** Sales that start in the next days, on the home page. Nothing coming, nothing shown. */
export function ComingSales() {
  const { locale } = useI18n(), ur = locale === 'ur', on = useFlagOn('upcoming_sales'), l = useApi<{ items: Coming[] }>(on ? `/offers/coming?city=${encodeURIComponent(getCity() ?? '')}` : null), items = l.data?.items ?? [];
  if (!items.length) return null;
  return <section className="section coming2"><div className="shead"><h2>{ur ? 'آنے والی سیل' : 'Starting soon'}</h2></div><div className="comingrow">{items.map((p) => <div key={p.id} className="card comingcard">
    <Link href={`/p/${p.slug}`}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={p.image_key ? mediaUrl(p.image_key) : '/brand/zahi-bazaar-logo-transparent.png'} alt="" loading="lazy" /><span><b>{pick(locale, p.title_en, p.title_ur)}</b><span><strong>{rs(p.coming_price)}</strong> <s>{rs(p.price)}</s></span></span></Link>
    <div className="row between"><Countdown until={p.starts_at} ur={ur} onEnd={l.reload} /><RemindButton productId={p.id} on={p.reminded} back="/" /></div></div>)}</div></section>;
}

export function FollowButton({ slug, follow, mine }: { slug: string; follow: { followers: number } | null; mine: Mine | null }) {
  const ur = useI18n().locale === 'ur', member = useMember(), act = useAction(), [f, setF] = useState(follow && { ...follow, following: false });
  useEffect(() => { if (mine) setF((x) => x && { ...x, following: mine.following }); }, [mine]);
  if (!f) return null;
  return <span className="followbox"><button type="button" className={`btn sm${f.following ? ' ghost' : ''}`} aria-pressed={f.following} disabled={act.busy}
    onClick={() => { if (member(`/store/${slug}`)) act.run(() => api<{ on: boolean; followers: number }>(`/follows/${slug}`, { method: 'PUT', body: { on: !f.following } })).then((r) => r && setF({ followers: r.followers, following: r.on })); }}>
    <Icon name={f.following ? 'check' : 'heart'} size={17} /> {f.following ? (ur ? 'فالو کر رہے ہیں' : 'Following') : (ur ? 'فالو کریں' : 'Follow')}</button>
    {f.followers > 0 && <small>{f.followers} {ur ? 'فالو کرنے والے' : f.followers === 1 ? 'follower' : 'followers'}</small>}</span>;
}

/** "I need 200 of these": the shop answers with its price. */
export function BulkAsk({ productId, slug }: { productId: string; slug: string }) {
  const ur = useI18n().locale === 'ur', member = useMember(), act = useAction(), on = useFlagOn('bulk_requests'), [open, setOpen] = useState(false), [done, setDone] = useState(false), [f, setF] = useState({ qty: '', needBy: '', note: '' }), n = Number(f.qty);
  if (!on) return null;
  if (done) return <p className="alert ok" role="status">{ur ? 'دکان کو بھیج دیا۔ جواب آتے ہی آپ کو خبر ملے گی۔' : 'Sent to the shop. You will hear as soon as it answers.'} <Link href="/account/requests">{ur ? 'میری درخواستیں' : 'My requests'}</Link></p>;
  if (!open) return <button type="button" className="btn ghost askshop" onClick={() => { if (member(`/p/${slug}`)) setOpen(true); }}><Icon name="box" size={20} /> {ur ? 'زیادہ چاہییں؟ ریٹ پوچھیں' : 'Need many? Ask for a price'}</button>;
  return <form className="card stack" onSubmit={(e) => { e.preventDefault(); act.run(() => api('/bulk-requests', { method: 'POST', body: { productId, qty: n, needBy: f.needBy || undefined, note: f.note.trim() || undefined } })).then((r) => r && setDone(true)); }}>
    <h2>{ur ? 'زیادہ سامان کا ریٹ' : 'A price for many pieces'}</h2>
    <div className="twoin"><label>{ur ? 'کتنے چاہییں' : 'How many'}<input inputMode="numeric" required value={f.qty} placeholder="50" onChange={(e) => setF({ ...f, qty: e.target.value.replace(/\D/g, '').slice(0, 4) })} /></label>
      <label>{ur ? 'کب تک (اگر چاہیں)' : 'By when (optional)'}<input type="date" value={f.needBy} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setF({ ...f, needBy: e.target.value })} /></label></div>
    <label>{ur ? 'دکان کے لیے بات (اگر چاہیں)' : 'Note for the shop (optional)'}<input value={f.note} maxLength={500} placeholder={ur ? 'مثلاً شادی کے لیے' : 'e.g. for a wedding'} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
    <Msg error={act.error} /><div className="row"><button className="btn" disabled={act.busy || n < 2 || n > 1000}>{ur ? 'دکان سے پوچھیں' : 'Ask the shop'}</button><button type="button" className="btn ghost" onClick={() => setOpen(false)}>{ur ? 'رہنے دیں' : 'Cancel'}</button></div></form>;
}

export type About = { warranty: { kind: 'company' | 'shop' | 'none'; months: number | null } | null; pta: 'approved' | 'not_approved' | null; condition: 'new' | 'used' | 'refurbished' | null; brand: { name: string; slug: string } | null; specs: { en: string; ur: string; value: string }[] };
export const monthsText = (m: number, ur: boolean) => m % 12 === 0 ? (ur ? `${m / 12} سال` : `${m / 12} year${m > 12 ? 's' : ''}`) : (ur ? `${m} مہینے` : `${m} months`);
/** The marks right under the title: used, PTA, warranty, money-back. Only those that are true for this item. */
export function Marks({ about, promise, days }: { about?: About; promise?: boolean; days: number }) {
  const ur = useI18n().locale === 'ur', w = about?.warranty, out: [string, string, string][] = [];
  if (about?.condition === 'used') out.push(['back', ur ? 'استعمال شدہ' : 'Used', 'amber']); if (about?.condition === 'refurbished') out.push(['gear', ur ? 'مرمت شدہ' : 'Refurbished', 'amber']);
  if (about?.pta === 'approved') out.push(['check', ur ? 'پی ٹی اے منظور شدہ' : 'PTA approved', 'green']); if (about?.pta === 'not_approved') out.push(['phone', ur ? 'پی ٹی اے منظور نہیں' : 'Not PTA approved', 'amber']);
  if (w && w.kind !== 'none') out.push(['lock', [w.months ? monthsText(w.months, ur) : '', w.kind === 'company' ? (ur ? 'کمپنی کی وارنٹی' : 'company warranty') : (ur ? 'دکان کی وارنٹی' : 'shop warranty')].filter(Boolean).join(' '), 'green']);
  if (w?.kind === 'none') out.push(['lock', ur ? 'وارنٹی نہیں' : 'No warranty', 'plain']);
  if (promise) out.push(['cash', ur ? `غلط یا خراب نکلے تو پیسے واپس (${days} دن)` : `Money back if wrong or broken (${days} days)`, 'green']);
  return out.length ? <ul className="marks">{out.map(([i, t, c]) => <li key={t} className={c}><Icon name={i} size={17} />{t}</li>)}</ul> : null;
}
export function SpecTable({ about }: { about?: About }) {
  const ur = useI18n().locale === 'ur';
  if (!about || (!about.specs.length && !about.brand)) return null;
  return <div className="card"><h2>{ur ? 'تفصیلات' : 'Specifications'}</h2><dl className="specs">{about.brand && <div><dt>{ur ? 'برانڈ' : 'Brand'}</dt><dd><Link href={`/search?brand=${about.brand.slug}`}>{about.brand.name}</Link></dd></div>}
    {about.specs.map((s) => <div key={s.en}><dt>{ur ? s.ur : s.en}</dt><dd dir="auto">{s.value}</dd></div>)}</dl></div>;
}
export function Checked({ on }: { on?: boolean }) { const ur = useI18n().locale === 'ur', flag = useFlagOn('verified_badge'); return on && flag ? <span className="checked"><Icon name="check" size={14} />{ur ? 'اصلی دکان' : 'Checked shop'}</span> : null; }
