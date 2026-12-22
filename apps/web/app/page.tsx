'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, getCity, mediaUrl, setCity } from '@/lib/api';
import { pick, useI18n } from '@/lib/i18n';
import { Grid, useApi, type Card } from '@/components/ui';
import { CAT_ICON } from '@/components/Shell';
import { Icon } from '@/components/icons';
import { useFlags } from '@/lib/flags';
import { recentlyViewed } from '@/lib/recent';

type Home = {
  city: { slug: string; name_en: string; name_ur: string; launch_state: string } | null; comingSoon: boolean;
  sections: { id: string; template: string; titleEn?: string; titleUr?: string; textEn?: string; textUr?: string; source?: string; limit?: number; showOn?: string }[];
  banners: { id: string; image_key: string; link_url: string | null; alt_en: string | null; alt_ur?: string | null }[];
  localStores: { slug: string; name: string; name_ur: string | null; logo_key: string | null; rating_avg: number; is_verified: boolean }[];
  featuredStores?: { slug: string; name: string; name_ur: string | null; logo_key: string | null; city_name: string }[];
  officialStore: { slug: string; name: string; nameUr: string | null; description: string | null; descriptionUr?: string | null; colors: { primary: string; accent: string };
    badge: { visible: boolean; labelEn: string; labelUr: string } } | null;
};

function CityPicker() {
  const { t, locale } = useI18n();
  const ur = locale === 'ur';
  const { data } = useApi<{ cities: { id: string; slug: string; name_en: string; name_ur: string; launch_state: string; latitude: number | string | null; longitude: number | string | null }[] }>('/cities');
  const [msg, setMsg] = useState<string | null>(null);
  // the phone's position is used once, here in the browser, to find the nearest town; it is not sent anywhere
  const nearest = () => navigator.geolocation?.getCurrentPosition(({ coords }) => {
    const far = (c: { latitude: number | string | null; longitude: number | string | null }) => Math.hypot(Number(c.latitude) - coords.latitude, (Number(c.longitude) - coords.longitude) * Math.cos(coords.latitude * Math.PI / 180)) * 111;
    const best = (data?.cities ?? []).filter((c) => c.latitude != null).sort((a, b) => far(a) - far(b))[0];
    if (best && far(best) < 40) { setCity(best.slug, best.id); window.location.reload(); } else setMsg(ur ? 'آپ کے قریب ابھی کوئی شہر شامل نہیں۔ نیچے سے چنیں۔' : 'No town near you has joined yet. Please choose one below.');
  }, () => setMsg(ur ? 'لوکیشن نہیں ملی۔ شہر نیچے سے چنیں۔' : 'Your location was not available. Please choose your town below.'), { timeout: 10_000 });
  return (
    <div className="welcome">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/zahi-bazaar-logo-256.png" alt="Zahi Bazaar" width={96} height={96} />
      <h1>{ur ? 'زاہی بازار میں خوش آمدید' : 'Welcome to Zahi Bazaar'}</h1>
      <p className="muted">{ur ? 'اپنا شہر چنیں تاکہ ہم آپ کو قریبی دکانیں اور ڈیلیوری دکھا سکیں۔' : 'Choose your city to see nearby shops and delivery options.'}</p>
      <button type="button" className="btn ghost" onClick={nearest}><Icon name="pin" size={18} /> {ur ? 'میری لوکیشن سے ڈھونڈیں' : 'Find my town'}</button>
      {msg && <p className="muted" role="status">{msg}</p>}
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

/** The bazaar awning: striped cloth with a scalloped edge, the sign of this shop front. */
function Awning({ colors }: { colors?: [string, string] }) {
  return <span className="awning" aria-hidden style={colors ? { ['--a1' as string]: colors[0], ['--a2' as string]: colors[1] } : undefined} />;
}

function Hero({ cityName, ur }: { cityName: string; ur: boolean }) {
  return (
    <section className="front">
      <Awning />
      <div className="front-in">
        <div>
          <h1>{ur ? `${cityName} کا بازار، آپ کے گھر تک` : `${cityName}'s bazaar, at your door`}</h1>
          <p>{ur ? 'اپنے شہر کی دکانوں سے منگوائیں۔ سامان دیکھ کر پیسے دیں۔' : 'Order from the shops you know. Pay when it reaches you.'}</p>
          <div className="row">
            <Link className="btn big" href="/categories">{ur ? 'خریداری شروع کریں' : 'Start shopping'}</Link>
            <Link className="front-sell" href="/seller">{ur ? 'اپنی دکان کھولیں' : 'Open your shop'}</Link>
          </div>
        </div>
        <ul className="front-facts">
          <li><Icon name="cash" /><span>{ur ? 'کیش آن ڈیلیوری' : 'Cash on delivery'}</span></li>
          <li><Icon name="lock" /><span>{ur ? 'سامان صرف آپ کے کوڈ پر' : 'Handed over only with your code'}</span></li>
          <li><Icon name="shop" /><span>{ur ? 'آپ کے شہر کی دکانیں' : 'Shops from your own city'}</span></li>
        </ul>
      </div>
    </section>
  );
}

function Categories({ ur }: { ur: boolean }) {
  const { data } = useApi<{ categories: { id: string; slug: string; name_en: string; name_ur: string | null; parent_id: string | null }[] }>('/categories');
  const top = (data?.categories ?? []).filter((c) => !c.parent_id);
  if (!top.length) return null;
  return (
    <section className="section">
      <div className="shead"><h2>{ur ? 'کیٹیگریز' : 'Categories'}</h2><Link href="/categories">{ur ? 'سب دیکھیں' : 'See all'}</Link></div>
      <div className="tiles-cat rail2">
        {top.map((c, i) => (
          <Link key={c.id} href={`/search?category=${c.slug}`} className={`tcat t${i % 6}`}>
            <span aria-hidden>{CAT_ICON[c.slug] ?? '🏷️'}</span>{ur ? c.name_ur ?? c.name_en : c.name_en}
          </Link>
        ))}
      </div>
    </section>
  );
}

const SHOP_COLORS: [string, string][] = [['#E87918', '#FCE7D2'], ['#1649A5', '#DCE8FB'], ['#12734F', '#DDF0E6'], ['#A8325E', '#F8E0E6']];

/** A homepage product row. Hidden when it has nothing to show, so the page never shows empty sections. */
function Showcase({ title, source, limit, onSale }: { title: string; source?: string; limit?: number; onSale?: boolean }) {
  const ur = useI18n().locale === 'ur';
  const mode = source === 'local' ? 'local' : source === 'nationwide' ? 'nationwide' : 'all';
  const sort = source === 'new_arrivals' ? 'newest' : 'popular';
  const { data } = useApi<{ items: Card[] }>(`/search?mode=${mode}&sort=${sort}&limit=${limit ?? 12}${onSale ? '&flash=1' : ''}`);
  if (!data?.items?.length) return null;
  return <section className="section"><div className="shead"><h2>{title}</h2><Link href={onSale ? '/search?sale=1' : `/search?sort=${sort}`}>{ur ? 'سب دیکھیں' : 'See all'}</Link></div><Grid items={data.items} rail /></section>;
}

export default function HomePage() {
  const { t, locale } = useI18n();
  const [city, set] = useState<string | null>(null);
  const [home, setHome] = useState<Home | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const on = useFlags();
  useEffect(() => { const c = getCity(); set(c); if (c) api<Home>('/home').then(setHome).catch((e: Error) => setErr(e.message)); }, []);
  if (!city) return <CityPicker />;
  if (err) return <div className="alert err">{locale === 'ur' ? 'سرور سے رابطہ نہیں ہو سکا۔ تھوڑی دیر بعد دوبارہ کوشش کریں۔' : 'Could not connect to the server. Please try again in a moment.'} <button className="btn ghost" onClick={() => window.location.reload()}>{locale === 'ur' ? 'دوبارہ کوشش' : 'Try again'}</button></div>;
  if (!home) return <p className="muted">{t('loading')}</p>;
  const cityName = home.city ? pick(locale, home.city.name_en, home.city.name_ur) : '';
  const ur = locale === 'ur';
  return (
    <div>
      {!home.comingSoon && <Hero cityName={cityName} ur={ur} />}
      {on('show_category_menu') && <Categories ur={ur} />}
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
              <img src={mediaUrl(b.image_key)} alt={pick(locale, b.alt_en, b.alt_ur) || 'Offer'} style={{ borderRadius: 12 }} />
            </a>
          ))}
        </div>
      )}
      {home.sections.map((s) => {
        const phone = window.innerWidth < 760;
        if ((s.showOn === 'mobile' && !phone) || (s.showOn === 'desktop' && phone)) return null;
        const title = pick(locale, s.titleEn, s.titleUr);
        if (s.template === 'official_store' && home.officialStore) {
          const o = home.officialStore;
          return (
            <Link key={s.id} href={`/store/${o.slug}`} className="section officialbar" style={{ borderInlineStartColor: o.colors.primary }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/zahi-bazaar-logo-transparent.png" alt="" width={44} height={44} />
              <span><b>{pick(locale, o.name, o.nameUr)}</b> {o.badge.visible && <span className="badge orange">{pick(locale, o.badge.labelEn, o.badge.labelUr)}</span>}
                {o.description && <small>{pick(locale, o.description, o.descriptionUr)}</small>}</span>
              <Icon name="right" />
            </Link>
          );
        }
        if (s.template === 'local_stores') {
          if (!home.localStores.length) return null;
          return (
            <section key={s.id} className="section">
              <div className="shead"><h2>{title || t('localStores')}</h2></div>
              <div className="shops rail2">{home.localStores.map((st, i) => (
                <Link key={st.slug} className="shopcard" href={`/store/${st.slug}`}>
                  <Awning colors={SHOP_COLORS[i % SHOP_COLORS.length]} />
                  <span className="shoplogo">{st.logo_key
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={mediaUrl(st.logo_key)} alt="" loading="lazy" /> : st.name.replace(/^Demo\s+/i, '').slice(0, 1).toUpperCase()}</span>
                  <b>{pick(locale, st.name, st.name_ur)}</b>
                  <small>{st.is_verified ? (ur ? 'تصدیق شدہ دکان' : 'Verified shop') : (ur ? 'مقامی دکان' : 'Local shop')}{Number(st.rating_avg) > 0 ? ` · ★ ${Number(st.rating_avg).toFixed(1)}` : ''}</small>
                </Link>))}</div>
            </section>
          );
        }
        if (s.template === 'product_showcase' || s.template === 'flash_sale' || s.template === 'free_delivery') {
          return <Showcase key={s.id} title={title} source={s.source} limit={s.limit} onSale={s.template === 'flash_sale'} />;
        }
        if (s.template === 'featured_stores' && home.featuredStores?.length) return (
          <section key={s.id} className="section"><div className="shead"><h2>{title}</h2></div><div className="shops rail2">{home.featuredStores.map((st, i) => (
            <Link key={st.slug} className="shopcard" href={`/store/${st.slug}`}><Awning colors={SHOP_COLORS[i % SHOP_COLORS.length]} /><span className="shoplogo">{st.logo_key
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={mediaUrl(st.logo_key)} alt="" loading="lazy" /> : st.name.slice(0, 1).toUpperCase()}</span><b>{pick(locale, st.name, st.name_ur)}</b><small>{st.city_name}</small></Link>))}</div></section>);
        if (s.template === 'recently_viewed') { const seen = recentlyViewed(); return seen.length ? <section key={s.id} className="section"><div className="shead"><h2>{title}</h2></div><Grid items={seen} rail /></section> : null; }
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
