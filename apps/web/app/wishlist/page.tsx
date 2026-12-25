'use client';
import Link from '@/components/Link';
import { useEffect, useState } from 'react';
import { api, isLoggedIn, mediaUrl, rs } from '@/lib/api';
import { pick, useI18n } from '@/lib/i18n';
import { Empty, Msg, useApi } from '@/components/ui';
type I = { id: string; slug: string; title_en: string; title_ur: string | null; available: boolean; store_name: string; price: number | null; image_key: string | null };
export default function Wishlist() {
  const { locale, t } = useI18n(), ur = locale === 'ur'; const [authed, setAuthed] = useState<boolean | null>(null); useEffect(() => setAuthed(isLoggedIn()), []);
  const l = useApi<{ items: I[] }>(authed ? '/wishlist' : null, [authed]);
  if (authed === false) return <Empty text={ur ? 'اپنی محفوظ چیزیں دیکھنے کے لیے لاگ ان کریں۔' : 'Log in to see the items you saved.'} href="/login?next=/wishlist" action={t('login')} />;
  return <div className="stack"><h1>{ur ? 'محفوظ چیزیں' : 'Saved items'}</h1><Msg error={l.error} />
    {l.data?.items.map((i) => <div key={i.id} className="card ocard">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={i.image_key ? mediaUrl(i.image_key) : '/brand/zahi-bazaar-logo-transparent.png'} alt="" className={i.image_key ? '' : 'noimg'} />
      <span className="cinfo">{i.available ? <Link href={`/p/${i.slug}`}><b>{pick(locale, i.title_en, i.title_ur)}</b></Link> : <b>{pick(locale, i.title_en, i.title_ur)}</b>}<small>{i.store_name}{i.available ? '' : ur ? ' · ابھی دستیاب نہیں' : ' · not available now'}</small></span>
      <span className="oend">{i.price != null && <b>{rs(i.price)}</b>}<button className="btn ghost sm red" onClick={() => api(`/wishlist/${i.id}`, { method: 'DELETE' }).then(l.reload).catch(() => {})}>{ur ? 'ہٹائیں' : 'Remove'}</button></span></div>)}
    {l.data && !l.data.items.length && <Empty text={ur ? 'ابھی کوئی چیز محفوظ نہیں۔' : 'You have not saved anything yet.'} href="/categories" action={ur ? 'خریداری شروع کریں' : 'Start shopping'} />}</div>;
}
