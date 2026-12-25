'use client';
import Link from '@/components/Link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, isLoggedIn, mediaUrl, rs } from '@/lib/api';
import { pick, useI18n } from '@/lib/i18n';
import { Empty, Msg, useAction, useApi } from '@/components/ui';

type R = { id: string; qty: number; status: string; unit_price: number | null; usual_price: number; seller_note: string | null; note: string | null; title_en: string; title_ur: string | null; slug: string; image_key: string | null; store_name: string; created_at: string; price_until: string | null };
const ST: Record<string, [string, string, string]> = { open: ['Waiting for the shop', 'دکان کے جواب کا انتظار', 'gray'], quoted: ['The shop has answered', 'دکان نے ریٹ دے دیا', 'orange'], accepted: ['Agreed', 'طے ہو گیا', 'green'], declined: ['The shop cannot give a price', 'دکان ریٹ نہیں دے سکی', 'red'], closed: ['Closed', 'بند', 'gray'] };
export default function Requests() {
  const { locale, t } = useI18n(), ur = locale === 'ur', router = useRouter(), act = useAction(), [authed, setAuthed] = useState<boolean | null>(null); useEffect(() => setAuthed(isLoggedIn()), []);
  const l = useApi<{ requests: R[] }>(authed ? '/bulk-requests' : null, [authed]);
  if (authed === false) return <Empty text={ur ? 'لاگ ان کریں۔' : 'Please log in.'} href="/login?next=/account/requests" action={t('login')} />;
  const go = (r: R, what: string) => act.run(() => api(`/bulk-requests/${r.id}/${what}`, { method: 'POST' })).then((x) => { if (x && what === 'accept') router.push(`/p/${r.slug}?qty=${r.qty}`); else l.reload(); });
  return <div className="stack narrow"><h1>{ur ? 'زیادہ سامان کے ریٹ' : 'Prices for many pieces'}</h1><Msg error={l.error ?? act.error} />
    {l.data?.requests.map((r) => { const [en, u, c] = ST[r.status] ?? ST.closed; return <div key={r.id} className="card stack"><div className="ocard plain">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={r.image_key ? mediaUrl(r.image_key) : '/brand/zahi-bazaar-logo-transparent.png'} alt="" />
      <span className="cinfo"><Link href={`/p/${r.slug}`}><b>{pick(locale, r.title_en, r.title_ur)}</b></Link><small>{r.store_name} · {r.qty} {ur ? 'عدد' : 'pieces'}</small><span className={`badge ${c}`}>{ur ? u : en}</span></span></div>
      {r.unit_price != null && <p>{ur ? 'ایک کی قیمت' : 'Each'} <b>{rs(r.unit_price)}</b> <s className="muted">{rs(r.usual_price)}</s><br />{r.qty} {ur ? 'کے' : 'pieces'}: <b>{rs(r.unit_price * r.qty)}</b></p>}{r.seller_note && <p className="muted" dir="auto">{r.seller_note}</p>}
      {r.status === 'quoted' && <div className="row"><button className="btn" disabled={act.busy} onClick={() => go(r, 'accept')}>{ur ? 'منظور، آرڈر کریں' : 'Accept and order'}</button><button className="btn ghost" disabled={act.busy} onClick={() => go(r, 'decline')}>{ur ? 'نہیں چاہیے' : 'No thanks'}</button></div>}
      {r.status === 'open' && <div><button className="btn ghost sm" disabled={act.busy} onClick={() => go(r, 'decline')}>{ur ? 'درخواست ختم کریں' : 'Cancel request'}</button></div>}
      {r.status === 'accepted' && r.price_until && new Date(r.price_until) > new Date() && <div className="row between"><small className="muted">{ur ? 'یہ ریٹ' : 'This price until'} {new Date(r.price_until).toLocaleDateString(ur ? 'ur-PK' : 'en-PK')}{ur ? ' تک' : ''}</small><Link className="btn sm" href={`/p/${r.slug}?qty=${r.qty}`}>{ur ? 'آرڈر کریں' : 'Order'}</Link></div>}</div>; })}
    {l.data && !l.data.requests.length && <Empty text={ur ? 'ابھی کوئی درخواست نہیں۔ کسی چیز کے صفحے پر ”ریٹ پوچھیں“ دبائیں۔' : 'Nothing here yet. Press “Ask for a price” on an item.'} href="/categories" action={ur ? 'چیزیں دیکھیں' : 'Browse items'} />}</div>;
}
