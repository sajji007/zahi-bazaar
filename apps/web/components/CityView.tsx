'use client';
import Link from '@/components/Link';
import { useParams, useRouter } from 'next/navigation';
import { mediaUrl, setCity } from '@/lib/api';
import { pick, useI18n } from '@/lib/i18n';
import { Empty, Grid, useApi, type Card } from '@/components/ui';

type City = { id: string; slug: string; name_en: string; name_ur: string | null; launch_state: string };
type Shop = { slug: string; name: string; name_ur: string | null; logo_key: string | null };
export default function CityView({ first }: { first: City | null }) {
  const { slug } = useParams<{ slug: string }>(); const router = useRouter(); const { locale, t } = useI18n(); const ur = locale === 'ur';
  const cities = useApi<{ cities: City[] }>('/cities'); const city = cities.data ? cities.data.cities.find((c) => c.slug === slug) : first;
  const home = useApi<{ localStores: Shop[] }>(city ? `/home?city=${slug}` : null), items = useApi<{ items: Card[] }>(city && city.launch_state !== 'coming_soon' ? `/search?city=${slug}&limit=12` : null);
  if (cities.data && !city) return <Empty text={ur ? 'یہ شہر ابھی زاہی بازار پر نہیں۔' : 'This city is not on Zahi Bazaar yet.'} href="/" action={ur ? 'شہر چنیں' : 'Choose a city'} />;
  if (!city) return <p className="muted">{t('loading')}</p>;
  const name = pick(locale, city.name_en, city.name_ur);
  return <div className="stack"><div className="card stack"><h1 style={{ margin: 0 }}>{ur ? `${name} میں آن لائن خریداری` : `Online shopping in ${name}`}</h1>
    <p>{city.launch_state === 'coming_soon' ? (ur ? 'یہاں ابھی دکانیں تیار ہو رہی ہیں۔' : 'Shops here are getting ready.') : (ur ? 'اپنے شہر کی دکانوں سے آرڈر کریں، گھر پر پائیں اور پیسے ملنے پر دیں۔' : 'Order from shops in your city, get it at home and pay when it arrives.')}</p>
    <div className="row"><button className="btn big" onClick={() => { setCity(city.slug, city.id); router.push('/'); }}>{ur ? `${name} میں خریداری شروع کریں` : `Start shopping in ${name}`}</button><Link className="btn ghost big" href="/seller">{ur ? 'یہاں اپنی دکان کھولیں' : 'Open your shop here'}</Link></div></div>
    {!!home.data?.localStores.length && <section><h2>{ur ? 'دکانیں' : 'Shops'}</h2><div className="cats">{home.data.localStores.map((s) => <Link key={s.slug} className="cat" href={`/store/${s.slug}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={mediaUrl(s.logo_key)} alt="" width={56} height={56} style={{ objectFit: 'cover', borderRadius: 12 }} />{pick(locale, s.name, s.name_ur)}</Link>)}</div></section>}
    {!!items.data?.items.length && <section><h2>{ur ? 'سامان' : 'Products'}</h2><Grid items={items.data.items} /></section>}</div>;
}
