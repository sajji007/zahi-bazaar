'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, getCity, mediaUrl, setCity } from '@/lib/api';
import { pick, useI18n } from '@/lib/i18n';
import { Grid, useApi, type Card } from '@/components/ui';

type Home = {
  city: { slug: string; name_en: string; name_ur: string; launch_state: string } | null; comingSoon: boolean;
  sections: { id: string; template: string; titleEn?: string; titleUr?: string; textEn?: string; textUr?: string; source?: string; limit?: number }[];
  banners: { id: string; image_key: string; link_url: string | null; alt_en: string | null }[];
  localStores: { slug: string; name: string; is_verified: boolean }[];
  officialStore: { slug: string; name: string; nameUr: string | null; description: string | null; colors: { primary: string; accent: string };
    badge: { visible: boolean; labelEn: string; labelUr: string } } | null;
};

function CityPicker() {
  const { t, locale } = useI18n();
  const { data } = useApi<{ cities: { id: string; slug: string; name_en: string; name_ur: string; launch_state: string }[] }>('/cities');
  return (
    <div className="card stack">
      <h1 style={{ margin: 0 }}>{t('chooseCity')}</h1>
      <div className="row">
        {data?.cities.map((c) => (
          <button key={c.id} className={c.launch_state === 'coming_soon' ? 'btn ghost' : 'btn secondary'}
            onClick={() => { setCity(c.slug, c.id); window.location.reload(); }}>
            {locale === 'ur' ? c.name_ur : c.name_en}{c.launch_state === 'coming_soon' ? ` · ${t('comingSoon')}` : ''}
          </button>
        ))}
      </div>
    </div>
  );
}

function Showcase({ source, limit }: { source?: string; limit?: number }) {
  const mode = source === 'local' ? 'local' : source === 'nationwide' ? 'nationwide' : 'all';
  const sort = source === 'new_arrivals' ? 'newest' : 'popular';
  const { data } = useApi<{ items: Card[] }>(`/search?mode=${mode}&sort=${sort}&limit=${limit ?? 12}`);
  return <Grid items={data?.items ?? []} />;
}

export default function HomePage() {
  const { t, locale } = useI18n();
  const [city, set] = useState<string | null>(null);
  const [home, setHome] = useState<Home | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { const c = getCity(); set(c); if (c) api<Home>('/home').then(setHome).catch((e: Error) => setErr(e.message)); }, []);
  if (!city) return <CityPicker />;
  if (err) return <div className="alert err">{err}</div>;
  if (!home) return <p className="muted">{t('loading')}</p>;
  const cityName = home.city ? pick(locale, home.city.name_en, home.city.name_ur) : '';
  return (
    <div>
      {home.comingSoon && (
        <div className="coming section">
          <h1 style={{ marginTop: 0 }}>Zahi Bazaar · {cityName}</h1>
          <p>{locale === 'ur' ? 'آپ کے شہر میں زاہی بازار جلد آ رہا ہے۔ تب تک ملک بھر سے ڈیلیور ہونے والی مصنوعات دیکھیں۔' : 'Zahi Bazaar is coming soon to your city. Meanwhile you can browse products that deliver nationwide.'}</p>
          <Link className="btn" href="/seller">{locale === 'ur' ? 'بطور سیلر رجسٹر ہوں' : 'Register as a seller'}</Link>
        </div>
      )}
      {home.banners.length > 0 && (
        <div className="row section" style={{ overflowX: 'auto', flexWrap: 'nowrap' }}>
          {home.banners.map((b) => (
            <a key={b.id} href={b.link_url ?? '#'} style={{ minWidth: 300 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mediaUrl(b.image_key)} alt={b.alt_en ?? 'Offer'} style={{ borderRadius: 12 }} />
            </a>
          ))}
        </div>
      )}
      {home.sections.map((s) => {
        const title = pick(locale, s.titleEn, s.titleUr);
        if (s.template === 'official_store' && home.officialStore) {
          const o = home.officialStore;
          return (
            <section key={s.id} className="section card" style={{ borderTop: `4px solid ${o.colors.primary}` }}>
              <div className="row between">
                <h2>{pick(locale, o.name, o.nameUr)} {o.badge.visible && <span className="badge orange">{pick(locale, o.badge.labelEn, o.badge.labelUr)}</span>}</h2>
                <Link href={`/store/${o.slug}`}>{locale === 'ur' ? 'اسٹور دیکھیں' : 'Visit store'} →</Link>
              </div>
              {o.description && <p className="muted">{o.description}</p>}
            </section>
          );
        }
        if (s.template === 'local_stores') {
          if (!home.localStores.length) return null;
          return (
            <section key={s.id} className="section">
              <h2>{title || t('localStores')}</h2>
              <div className="row">{home.localStores.map((st) => <Link key={st.slug} className="card" href={`/store/${st.slug}`}>{st.name} {st.is_verified && <span className="badge green">✓</span>}</Link>)}</div>
            </section>
          );
        }
        if (s.template === 'product_showcase' || s.template === 'flash_sale' || s.template === 'free_delivery') {
          return <section key={s.id} className="section"><h2>{title}</h2><Showcase source={s.source} limit={s.limit} /></section>;
        }
        if (s.template === 'promo_block' || s.template === 'custom_html_free_text') {
          return <section key={s.id} className="section card"><h2>{title}</h2><p>{pick(locale, s.textEn, s.textUr)}</p></section>;
        }
        return null;
      })}
      {!home.sections.some((s) => s.template === 'product_showcase') && (
        <section className="section"><h2>{locale === 'ur' ? 'مقبول مصنوعات' : 'Popular products'}</h2><Showcase /></section>
      )}
    </div>
  );
}
