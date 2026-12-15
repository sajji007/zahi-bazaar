'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, getCity, mediaUrl, setCity } from '@/lib/api';
import { pick, useI18n } from '@/lib/i18n';
import { Grid, useApi, type Card } from '@/components/ui';
import { CAT_ICON } from '@/components/Shell';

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
  const ur = locale === 'ur';
  const { data } = useApi<{ cities: { id: string; slug: string; name_en: string; name_ur: string; launch_state: string }[] }>('/cities');
  return (
    <div className="welcome">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/zahi-bazaar-logo-256.png" alt="Zahi Bazaar" width={96} height={96} />
      <h1>{ur ? 'زاہی بازار میں خوش آمدید' : 'Welcome to Zahi Bazaar'}</h1>
      <p className="muted">{ur ? 'اپنا شہر چنیں تاکہ ہم آپ کو قریبی دکانیں اور ڈیلیوری دکھا سکیں۔' : 'Choose your city to see nearby shops and delivery options.'}</p>
      <div className="citygrid">
        {data?.cities.map((c) => {
          const soon = c.launch_state === 'coming_soon';
          return (
            <button key={c.id} className={`citycard${soon ? ' soon' : ''}`} onClick={() => { setCity(c.slug, c.id); window.location.reload(); }}>
              <span className="pin">📍</span>
              <b>{ur ? c.name_ur : c.name_en}</b>
              <small>{soon ? t('comingSoon') : (ur ? 'خریداری شروع کریں' : 'Start shopping')}</small>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Hero({ cityName, ur }: { cityName: string; ur: boolean }) {
  return (
    <section className="hero">
      <div>
        <span className="pill">📍 {cityName}</span>
        <h1>{ur ? `${cityName} کی دکانیں، اب آپ کے فون پر` : `The shops of ${cityName}, now on your phone`}</h1>
        <p>{ur ? 'قریبی دکانوں سے آرڈر کریں، گھر پر ڈیلیوری لیں اور پیسے سامان ملنے پر دیں۔' : 'Order from nearby shops, get it delivered to your door and pay when it arrives.'}</p>
        <div className="row">
          <Link className="btn big" href="/search">{ur ? 'خریداری شروع کریں' : 'Start shopping'}</Link>
          <Link className="btn big light" href="/seller">{ur ? 'اپنی دکان لگائیں' : 'Open your shop'}</Link>
        </div>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="heroart" src="/brand/zahi-bazaar-logo-transparent.png" alt="" />
    </section>
  );
}

function Categories({ ur }: { ur: boolean }) {
  const { data } = useApi<{ categories: { id: string; slug: string; name_en: string; name_ur: string | null; parent_id: string | null }[] }>('/categories');
  const top = (data?.categories ?? []).filter((c) => !c.parent_id);
  if (!top.length) return null;
  return (
    <section className="section">
      <h2>{ur ? 'کیٹیگریز' : 'Shop by category'}</h2>
      <div className="cats rail">
        {top.map((c) => (
          <Link key={c.id} href={`/search?category=${c.slug}`} className="cat">
            <span className="ico">{CAT_ICON[c.slug] ?? '🏷️'}</span>
            <span>{ur ? c.name_ur ?? c.name_en : c.name_en}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function Trust({ ur }: { ur: boolean }) {
  const items = ur
    ? [['💵', 'کیش آن ڈیلیوری', 'سامان ملنے پر ادائیگی'], ['🏪', 'مقامی دکانیں', 'آپ کے شہر کے تصدیق شدہ دکاندار'], ['🔐', 'ڈیلیوری کوڈ', 'صرف صحیح شخص کو سامان'], ['↩️', 'آسان واپسی', 'پالیسی کے مطابق']]
    : [['💵', 'Cash on Delivery', 'Pay when your order arrives'], ['🏪', 'Local shops', 'Verified sellers in your city'], ['🔐', 'Delivery code', 'Handed over to the right person'], ['↩️', 'Easy returns', 'As per the shop policy']];
  return <section className="trust">{items.map(([i, h, d]) => <div key={h}><span>{i}</span><b>{h}</b><small>{d}</small></div>)}</section>;
}

/** A homepage product row. Hidden when it has nothing to show, so the page never shows empty sections. */
function Showcase({ title, source, limit, onSale }: { title: string; source?: string; limit?: number; onSale?: boolean }) {
  const mode = source === 'local' ? 'local' : source === 'nationwide' ? 'nationwide' : 'all';
  const sort = source === 'new_arrivals' ? 'newest' : 'popular';
  const { data } = useApi<{ items: Card[] }>(`/search?mode=${mode}&sort=${sort}&limit=${limit ?? 12}${onSale ? '&onSale=1' : ''}`);
  if (!data?.items?.length) return null;
  return <section className="section"><h2>{title}</h2><Grid items={data.items} rail /></section>;
}

export default function HomePage() {
  const { t, locale } = useI18n();
  const [city, set] = useState<string | null>(null);
  const [home, setHome] = useState<Home | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { const c = getCity(); set(c); if (c) api<Home>('/home').then(setHome).catch((e: Error) => setErr(e.message)); }, []);
  if (!city) return <CityPicker />;
  if (err) return <div className="alert err">{locale === 'ur' ? 'سرور سے رابطہ نہیں ہو سکا۔ تھوڑی دیر بعد دوبارہ کوشش کریں۔' : 'Could not connect to the server. Please try again in a moment.'} <button className="btn ghost" onClick={() => window.location.reload()}>{locale === 'ur' ? 'دوبارہ کوشش' : 'Try again'}</button></div>;
  if (!home) return <p className="muted">{t('loading')}</p>;
  const cityName = home.city ? pick(locale, home.city.name_en, home.city.name_ur) : '';
  const ur = locale === 'ur';
  return (
    <div>
      {!home.comingSoon && <Hero cityName={cityName} ur={ur} />}
      {!home.comingSoon && <Trust ur={ur} />}
      <Categories ur={ur} />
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
            <section key={s.id} className="section card official" style={{ borderInlineStart: `6px solid ${o.colors.primary}` }}>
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
              <div className="stores">{home.localStores.map((st) => (
                <Link key={st.slug} className="storecard" href={`/store/${st.slug}`}>
                  <span className="avatar">{st.name.replace(/^Demo\s+/i, '').slice(0, 1).toUpperCase()}</span>
                  <span><b>{st.name}</b><small>{st.is_verified ? (ur ? '✓ تصدیق شدہ' : '✓ Verified shop') : (ur ? 'مقامی دکان' : 'Local shop')}</small></span>
                </Link>))}</div>
            </section>
          );
        }
        if (s.template === 'product_showcase' || s.template === 'flash_sale' || s.template === 'free_delivery') {
          return <Showcase key={s.id} title={title} source={s.source} limit={s.limit} onSale={s.template === 'flash_sale'} />;
        }
        if (s.template === 'promo_block' || s.template === 'custom_html_free_text') {
          return <section key={s.id} className="section card"><h2>{title}</h2><p>{pick(locale, s.textEn, s.textUr)}</p></section>;
        }
        return null;
      })}
      {!home.sections.some((s) => s.template === 'product_showcase') && (
        <Showcase title={locale === 'ur' ? 'مقبول مصنوعات' : 'Popular products'} />
      )}
    </div>
  );
}
