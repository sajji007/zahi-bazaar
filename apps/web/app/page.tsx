'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api, getCity, mediaUrl, setCity } from '@/lib/api';
import { pick, useI18n } from '@/lib/i18n';
import { Feed, Grid, useApi, type Card } from '@/components/ui';
import { CatArt } from '@/components/CatArt';
import { Icon } from '@/components/icons';
import { useFlag, useFlags } from '@/lib/flags';
import { recentlyViewed } from '@/lib/recent';

type Home = {
  city: { slug: string; name_en: string; name_ur: string; launch_state: string } | null; comingSoon: boolean;
  sections: { id: string; template: string; titleEn?: string; titleUr?: string; textEn?: string; textUr?: string; source?: string; limit?: number; showOn?: string }[];
  banners: { id: string; image_key: string; link_url: string | null; alt_en: string | null; alt_ur?: string | null }[];
  localStores: { slug: string; name: string; name_ur: string | null; logo_key: string | null; rating_avg: number; is_verified: boolean }[];
  flashEndsAt?: string | null;
  featuredStores?: { slug: string; name: string; name_ur: string | null; logo_key: string | null; city_name: string }[];
  officialStore: { slug: string; name: string; nameUr: string | null; description: string | null; descriptionUr?: string | null; colors: { primary: string; accent: string };
    badge: { visible: boolean; labelEn: string; labelUr: string }; color?: string | null; bannerKey?: string | null; logoKey?: string | null; notice?: string | null; items?: Card[] } | null;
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
              <Icon name="pin" size={26} />
              <b>{ur ? c.name_ur : c.name_en}</b>
              <small>{soon ? t('comingSoon') : (ur ? 'خریداری شروع کریں' : 'Start shopping')}</small>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The block of colour on top of a shop. */
function Band({ color }: { color: string }) { return <span className="band" aria-hidden style={{ background: color }} />; }

type Cat = { id: string; slug: string; name_en: string; name_ur: string | null; parent_id: string | null };
const catName = (c: Cat, ur: boolean) => (ur ? c.name_ur ?? c.name_en : c.name_en);

/** Our own three slides, shown until the owner has added banners (Admin → Banners). Real text, so both languages read it. */
const OWN_SLIDES: { art: 'scooter' | 'tag' | 'shop'; href: string; en: string[]; ur: string[] }[] = [
  { art: 'scooter', href: '/categories', en: ["{c}'s bazaar comes home", 'Clothes, groceries, mobiles: from shops you know', 'Start shopping'], ur: ['{c} کا بازار، گھر بیٹھے', 'کپڑے، کریانہ، موبائل: جانی پہچانی دکانوں سے', 'خریداری شروع کریں'] },
  { art: 'tag', href: '/search?sort=popular', en: ['Pay when it reaches your door', 'See it, take it, then pay in cash', 'See popular items'], ur: ['سامان دروازے پر، پیسے تب ہی', 'دیکھیں، لیں، پھر نقد ادا کریں', 'پسندیدہ چیزیں دیکھیں'] },
  { art: 'shop', href: '/seller', en: ['Your shop, open to the whole city', 'Add your items and take orders on your phone', 'Open your shop'], ur: ['آپ کی دکان، پورے شہر کے سامنے', 'سامان ڈالیں، آرڈر فون پر لیں', 'اپنی دکان کھولیں'] }];
/** The sliding front window: the owner's banners, or our own slides until he has added some. */
function Slides({ banners, cityName, ur }: { banners: Home['banners']; cityName: string; ur: boolean }) {
  const box = useRef<HTMLDivElement>(null), [at, setAt] = useState(0), hold = useRef(false), sell = useFlag('show_sell_link');
  const own = OWN_SLIDES.filter((x) => sell || x.art !== 'shop'), n = banners.length || own.length;
  const to = (i: number) => { const b = box.current, el = b?.children[i] as HTMLElement | undefined; if (b && el) b.scrollTo({ left: el.offsetLeft - b.offsetLeft, behavior: 'smooth' }); };
  useEffect(() => { if (n < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => { if (!hold.current && !document.hidden) setAt((a) => { to((a + 1) % n); return a; }); }, 6500); return () => clearInterval(t); }, [n]);
  return <section className="slides" aria-label={ur ? 'خاص چیزیں' : 'Highlights'} onPointerEnter={() => { hold.current = true; }} onPointerLeave={() => { hold.current = false; }} onFocus={() => { hold.current = true; }} onBlur={() => { hold.current = false; }}>
    <div className="slides-in" ref={box} onScroll={(e) => { const b = e.currentTarget; setAt(Math.min(n - 1, Math.round(Math.abs(b.scrollLeft) / b.clientWidth))); }}>
      {banners.length ? banners.map((b) => { const img = <img src={mediaUrl(b.image_key)} alt={pick(ur ? 'ur' : 'en', b.alt_en, b.alt_ur) || (ur ? 'پیشکش' : 'Offer')} />;   // eslint-disable-line @next/next/no-img-element
        return b.link_url ? <a key={b.id} className="slide" href={b.link_url}>{img}</a> : <div key={b.id} className="slide">{img}</div>; }) : <>
        {own.map((x, k) => { const H = k ? 'h2' : 'h1'; const w = ur ? x.ur : x.en; return <div key={x.art} className={`slide own s-${x.art}`}>
          <div><H>{w[0].replace('{c}', cityName)}</H><p>{w[1]}</p><Link className="btn big" href={x.href}>{w[2]}</Link></div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/art/${x.art}.webp`} alt="" width={256} height={256} loading={k ? 'lazy' : undefined} /></div>; })}</>}
    </div>
    {n > 1 && <div className="dots">{Array.from({ length: n }, (_, i) => <button key={i} type="button" className={i === at ? 'on' : ''} aria-label={`${i + 1} / ${n}`} onClick={() => to(i)} />)}</div>}
  </section>;
}

function Front({ home, cityName, ur }: { home: Home; cityName: string; ur: boolean }) {
  const on = useFlags();
  const quick: [string, string, string, boolean][] = [
    ['/search?sale=1', 'deal', ur ? 'رعایت' : 'Deals', true], ['/store/official', 'star', ur ? 'آفیشل اسٹور' : 'Official Store', !!home.officialStore],
    ['/search?sort=newest', 'new', ur ? 'نیا سامان' : 'New items', true], ['#shops', 'shop', ur ? 'دکانیں' : 'Shops', home.localStores.length > 0],
    ['/track', 'parcel', ur ? 'آرڈر ٹریک' : 'Track order', true], ['/support', 'help', ur ? 'مدد' : 'Help', on('customer_support')]];
  return <div className="frontgrid">
    <div className="frontmain"><Slides banners={home.banners} cityName={cityName} ur={ur} />
      {on('show_shortcuts') && <nav className="quick" aria-label={ur ? 'فوری راستے' : 'Shortcuts'}>{quick.filter((q) => q[3]).map(([h, i, l]) => <Link key={h} href={h}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={`/art/${i}.webp`} alt="" width={46} height={46} />{l}</Link>)}</nav>}</div>
  </div>;
}

function Categories({ ur, cats }: { ur: boolean; cats: Cat[] }) {
  if (!cats.length) return null;
  return (
    <section className="section homecats">
      <div className="shead"><h2>{ur ? 'کیٹیگریز' : 'Categories'}</h2><Link href="/categories">{ur ? 'سب دیکھیں' : 'See all'}</Link></div>
      <div className="bento">{cats.map((c, i) => <Link key={c.id} href={`/search?category=${c.slug}`} className={`k${i % 10}`}>{catName(c, ur)}<CatArt slug={c.slug} size={120} /></Link>)}</div>
    </section>
  );
}

/** Time left, in three small boxes. Gone when the time is up. */
function Countdown({ until, ur }: { until: string; ur: boolean }) {
  const [left, setLeft] = useState(() => Date.parse(until) - Date.now());
  useEffect(() => { const t = setInterval(() => setLeft(Date.parse(until) - Date.now()), 1000); return () => clearInterval(t); }, [until]);
  if (!(left > 0)) return null;
  const s = Math.floor(left / 1000), d = Math.floor(s / 86400), two = (x: number) => String(x).padStart(2, '0');
  return <span className="clock" dir="ltr" role="timer" aria-label={ur ? 'باقی وقت' : 'Time left'}>{d > 0 && <b>{d}{ur ? ' دن' : 'd'}</b>}<b>{two(Math.floor(s / 3600) % 24)}</b>:<b>{two(Math.floor(s / 60) % 60)}</b>:<b>{two(s % 60)}</b></span>;
}

const SHOP_COLORS = ['#2F5BFF', '#FFD12E', '#FF7A1F', '#5B2BD9', '#BDF0D2', '#FFC3DC'];

/** A homepage product row. Hidden when it has nothing to show, so the page never shows empty sections. */
function Showcase({ title, source, limit, onSale, until }: { title: string; source?: string; limit?: number; onSale?: boolean; until?: string | null }) {
  const ur = useI18n().locale === 'ur';
  const mode = source === 'local' ? 'local' : source === 'nationwide' ? 'nationwide' : 'all';
  const sort = source === 'new_arrivals' ? 'newest' : 'popular';
  const { data } = useApi<{ items: Card[] }>(`/search?mode=${mode}&sort=${sort}&limit=${limit ?? 12}${onSale ? '&flash=1' : ''}`);
  if (!data?.items?.length) return null;
  if (onSale) return <section className="section flash"><div className="shead"><h2><Icon name="bolt" /> {title}</h2>{until && <Countdown until={until} ur={ur} />}<Link href="/search?sale=1">{ur ? 'سب دیکھیں' : 'See all'}</Link></div><Grid items={data.items} rail /></section>;
  return <section className="section"><div className="shead"><h2>{title}</h2><Link href={onSale ? '/search?sale=1' : `/search?sort=${sort}`}>{ur ? 'سب دیکھیں' : 'See all'}</Link></div><Grid items={data.items} rail /></section>;
}

export default function HomePage() {
  const { t, locale } = useI18n();
  const [city, set] = useState<string | null>(null);
  const [home, setHome] = useState<Home | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const on = useFlags(), allCats = useApi<{ categories: Cat[] }>('/categories').data?.categories ?? [], cats = allCats.filter((c) => !c.parent_id);
  useEffect(() => { const c = getCity(); set(c); if (c) api<Home>('/home').then(setHome).catch((e: Error) => setErr(e.message)); }, []);
  if (!city) return <CityPicker />;
  if (err) return <div className="alert err">{locale === 'ur' ? 'سرور سے رابطہ نہیں ہو سکا۔ تھوڑی دیر بعد دوبارہ کوشش کریں۔' : 'Could not connect to the server. Please try again in a moment.'} <button className="btn ghost" onClick={() => window.location.reload()}>{locale === 'ur' ? 'دوبارہ کوشش' : 'Try again'}</button></div>;
  if (!home) return <div aria-busy="true" aria-label={t('loading')}><div className="slides ghostcard" /><div className="grid" style={{ marginTop: 20 }}>{[0, 1, 2, 3].map((i) => <div key={i} className="pcard ghostcard" />)}</div></div>;
  const cityName = home.city ? pick(locale, home.city.name_en, home.city.name_ur) : '';
  const ur = locale === 'ur';
  return (
    <div className="homepage">
      {!home.comingSoon && <Front home={home} cityName={cityName} ur={ur} />}
      {on('show_category_menu') && <Categories ur={ur} cats={cats} />}
      {home.comingSoon && (
        <div className="coming section">
          <h1 style={{ marginTop: 0 }}>Zahi Bazaar · {cityName}</h1>
          <p>{locale === 'ur' ? 'آپ کے شہر میں زاہی بازار جلد آ رہا ہے۔ تب تک ملک بھر سے ڈیلیور ہونے والی مصنوعات دیکھیں۔' : 'Zahi Bazaar is coming soon to your city. Meanwhile you can browse products that deliver nationwide.'}</p>
          <Link className="btn" href="/seller">{locale === 'ur' ? 'بطور سیلر رجسٹر ہوں' : 'Register as a seller'}</Link>
        </div>
      )}
      {home.sections.map((s) => {
        const phone = window.innerWidth < 760;
        if ((s.showOn === 'mobile' && !phone) || (s.showOn === 'desktop' && phone)) return null;
        const title = pick(locale, s.titleEn, s.titleUr);
        if (s.template === 'official_store' && home.officialStore) {
          const o = home.officialStore;
          return (
            <section key={s.id} className="section official" style={{ '--own': o.color ?? o.colors.primary } as React.CSSProperties}>
              <Link href={`/store/${o.slug}`} className={`offhead${o.bannerKey ? ' pic' : ''}`}>{o.bannerKey && /* eslint-disable-next-line @next/next/no-img-element */ <img className="offbanner" src={mediaUrl(o.bannerKey)} alt="" loading="lazy" />}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <span className="offlogo"><img src={o.logoKey && !o.logoKey.startsWith('/') ? mediaUrl(o.logoKey) : '/brand/zahi-bazaar-logo-transparent.png'} alt="" width={64} height={64} /></span>
                <span className="offtext"><b>{pick(locale, o.name, o.nameUr)}</b>{o.badge.visible && <i>{pick(locale, o.badge.labelEn, o.badge.labelUr)}</i>}{(o.notice || o.description) && <small dir="auto">{o.notice || pick(locale, o.description ?? '', o.descriptionUr)}</small>}</span>
                <span className="btn">{ur ? 'اسٹور کھولیں' : 'Open store'}</span></Link>
              {(o.items?.length ?? 0) > 0 && <Grid items={o.items!} rail />}
            </section>
          );
        }
        if (s.template === 'local_stores') {
          if (!home.localStores.length) return null;
          return (
            <section key={s.id} id="shops" className="section">
              <div className="shead"><h2>{title || t('localStores')}</h2></div>
              <div className="shops rail2">{home.localStores.map((st, i) => (
                <Link key={st.slug} className="shopcard" href={`/store/${st.slug}`}>
                  <Band color={SHOP_COLORS[i % SHOP_COLORS.length]} />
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
          return <Showcase key={s.id} title={title} source={s.source} limit={s.limit} onSale={s.template === 'flash_sale'} until={home.flashEndsAt} />;
        }
        if (s.template === 'featured_stores' && home.featuredStores?.length) return (
          <section key={s.id} className="section"><div className="shead"><h2>{title}</h2></div><div className="shops rail2">{home.featuredStores.map((st, i) => (
            <Link key={st.slug} className="shopcard" href={`/store/${st.slug}`}><Band color={SHOP_COLORS[i % SHOP_COLORS.length]} /><span className="shoplogo">{st.logo_key
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={mediaUrl(st.logo_key)} alt="" loading="lazy" /> : st.name.slice(0, 1).toUpperCase()}</span><b>{pick(locale, st.name, st.name_ur)}</b><small>{st.city_name}</small></Link>))}</div></section>);
        if (s.template === 'recently_viewed') { const seen = recentlyViewed(); return seen.length ? <section key={s.id} className="section"><div className="shead"><h2>{title}</h2></div><Grid items={seen} rail /></section> : null; }
        if (s.template === 'promo_block' || s.template === 'custom_html_free_text') {
          return <section key={s.id} className="section card"><h2>{title}</h2><p>{pick(locale, s.textEn, s.textUr)}</p></section>;
        }
        return null;
      })}
      {on('show_feed') && <Feed query="mode=all&sort=popular" title={ur ? 'آپ کے لیے' : 'Just for you'} />}
    </div>
  );
}
