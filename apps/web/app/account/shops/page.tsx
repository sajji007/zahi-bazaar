'use client';
import Link from '@/components/Link';
import { useEffect, useState } from 'react';
import { api, isLoggedIn, mediaUrl } from '@/lib/api';
import { pick, useI18n } from '@/lib/i18n';
import { Empty, Msg, useApi } from '@/components/ui';
import { Checked } from '@/components/Offers';
type S = { slug: string; name: string; name_ur: string | null; logo_key: string | null; is_verified: boolean; items: number };
export default function MyShops() {
  const { locale, t } = useI18n(), ur = locale === 'ur', [authed, setAuthed] = useState<boolean | null>(null); useEffect(() => setAuthed(isLoggedIn()), []);
  const l = useApi<{ stores: S[] }>(authed ? '/follows' : null, [authed]);
  if (authed === false) return <Empty icon="shop" text={ur ? 'اپنی دکانیں دیکھنے کے لیے لاگ ان کریں۔' : 'Log in to see the shops you follow.'} href="/login?next=/account/shops" action={t('login')} />;
  return <div className="stack narrow"><h1>{ur ? 'جن دکانوں کو فالو کرتے ہیں' : 'Shops you follow'}</h1><Msg error={l.error} />
    {l.data?.stores.map((s) => <div key={s.slug} className="card shopline"><span className="shoplogo">{s.logo_key && !s.logo_key.startsWith('/') ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={mediaUrl(s.logo_key)} alt="" /> : s.name.slice(0, 1).toUpperCase()}</span>
      <span><Link href={`/store/${s.slug}`}><b>{pick(locale, s.name, s.name_ur)}</b></Link> <Checked on={s.is_verified} /><small>{s.items} {ur ? 'چیزیں' : 'items'}</small></span><button className="btn ghost sm" onClick={() => api(`/follows/${s.slug}`, { method: 'PUT', body: { on: false } }).then(l.reload)}>{ur ? 'چھوڑ دیں' : 'Unfollow'}</button></div>)}
    {l.data && !l.data.stores.length && <Empty icon="shop" text={ur ? 'کسی دکان کو فالو کریں، نیا سامان آتے ہی خبر ملے گی۔' : 'Follow a shop and hear when it has something new.'} href="/" action={ur ? 'دکانیں دیکھیں' : 'See shops'} />}</div>;
}
