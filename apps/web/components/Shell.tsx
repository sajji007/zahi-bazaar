'use client';
import Link from '@/components/Link';
import { NotificationBell } from './Notifications';
import { BusyBar } from './Busy';
import { UpdateNotice } from './WorkDoor';
import { usePathname, useRouter } from 'next/navigation';
import { Icon } from './icons';
import { useArea, findMe } from '@/lib/place';
import { useEffect, useState, type ReactNode } from 'react';
import { LocaleProvider, useI18n } from '@/lib/i18n';
import { api, getCity, isLoggedIn, rs, setCity } from '@/lib/api';
import { applyTheme, isWork } from '@/lib/theme';
import { keepPush, worker } from '@/lib/push';
import { DEMO_PASSWORD, useLocalMode } from '@/lib/demo';
import { FlagsProvider, useConfig, useFlags, useSetting } from '@/lib/flags';

type City = { id: string; slug: string; name_en: string; name_ur: string; launch_state: string };

const pastSearches = (): string[] => { try { return (JSON.parse(localStorage.getItem('zb_searches') ?? '[]') as string[]).slice(0, 6); } catch { return []; } };
const rememberSearch = (q: string) => { const w = q.trim(); if (w) try { localStorage.setItem('zb_searches', JSON.stringify([w, ...pastSearches().filter((x) => x.toLowerCase() !== w.toLowerCase())].slice(0, 6))); } catch { /* private window */ } };

/** While typing: matching items. Before typing: what was searched on this phone last. */
function Suggest({ q, ur, onPick }: { q: string; ur: boolean; onPick: (to: string) => void }) {
  const [items, setItems] = useState<{ slug: string; title_en: string; title_ur: string | null; price: number }[]>([]), w = q.trim();
  useEffect(() => { if (w.length < 2) { setItems([]); return; } let on = true;
    const t = setTimeout(() => { api<{ items: typeof items }>(`/search?q=${encodeURIComponent(w)}&limit=6`).then((r) => { if (on) setItems(r.items); }).catch(() => {}); }, 250); return () => { on = false; clearTimeout(t); }; }, [w]);
  const past = w.length < 2 ? pastSearches() : [];
  if (!items.length && !past.length) return null;
  return <div className="suggest">{past.length > 0 && <small>{ur ? 'پچھلی تلاش' : 'Searched before'}</small>}
    {past.map((x) => <button key={x} type="button" onClick={() => onPick(`/search?q=${encodeURIComponent(x)}`)}><Icon name="search" size={17} />{x}</button>)}
    {items.map((x) => <button key={x.slug} type="button" onClick={() => onPick(`/p/${x.slug}`)}><Icon name="search" size={17} /><span>{ur ? x.title_ur ?? x.title_en : x.title_en}</span><b>{rs(x.price)}</b></button>)}</div>;
}

function Header() {
  const { t, locale, setLocale } = useI18n();
  const on = useFlags();
  const router = useRouter();
  const [q, setQ] = useState(''), [open, setOpen] = useState(false);
  const [cities, setCities] = useState<City[]>([]);
  const [city, setCityState] = useState<string | null>(null);
  const [authed, setAuthed] = useState(false);
  const [cartCount, setCartCount] = useState(0);
  useEffect(() => {
    setCityState(getCity()); setAuthed(isLoggedIn());
    const readCart = () => { try { setCartCount((JSON.parse(localStorage.getItem('zb_cart') ?? '[]') as { qty: number }[]).reduce((n, i) => n + (i.qty || 0), 0)); } catch { setCartCount(0); } };
    readCart();
    const on = () => setAuthed(isLoggedIn());
    window.addEventListener('zb-auth', on); window.addEventListener('zb-cart', readCart); window.addEventListener('storage', readCart);
    api<{ cities: City[] }>('/cities').then((r) => setCities(r.cities)).catch(() => {});
    return () => { window.removeEventListener('zb-auth', on); window.removeEventListener('zb-cart', readCart); window.removeEventListener('storage', readCart); };
  }, []);
  const path = usePathname();
  const { area, areas, choose } = useArea();
  const ur = locale === 'ur';
  const work = isWork(path);
  const cfg = useConfig(), menu = cfg?.edited.includes('website.menus') ? ((cfg.docs['website.menus']?.main ?? []) as DocLink[]).filter((l) => l.visible !== false).slice(0, 6) : [];
  const [finding, setFinding] = useState(false), [locMsg, setLocMsg] = useState('');
  const locate = async () => {
    setFinding(true); setLocMsg('');
    const r = await findMe().catch(() => null); setFinding(false);
    if (r?.ok) { sessionStorage.setItem('zb_found', r.area ? '1' : '0'); window.location.reload(); return; }
    setLocMsg(r?.why === 'far' ? (ur ? 'زاہی بازار ابھی آپ کے شہر میں نہیں کھلا۔ آپ فہرست سے کوئی شہر چن سکتے ہیں۔' : 'Zahi Bazaar is not open in your town yet. You can choose a city from the list.')
      : (ur ? 'لوکیشن نہیں ملی۔ فون کی لوکیشن آن کریں یا شہر فہرست سے چنیں۔' : 'Your location was not available. Turn on location, or choose your city from the list.'));
  };
  const cityNow = cities.find((c) => c.slug === city);
  return (
    <><header className={`zh${work ? ' zh-work' : ''}`}>
      <div className="container zh-top">
        <Link href="/" className="zh-brand" aria-label="Zahi Bazaar home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-header.png" alt="" width={40} height={40} />
          <span><b>Zahi Bazaar</b><small lang="ur">زاہی بازار</small></span>
        </Link>
        {!work && on('show_search') && <form className="zh-search" role="search" onSubmit={(e) => { e.preventDefault(); setOpen(false); rememberSearch(q); (document.activeElement as HTMLElement | null)?.blur(); router.push(`/search?q=${encodeURIComponent(q.trim())}`); }}>
          <Icon name="search" size={19} />
          <input value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 180)} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }} autoComplete="off" placeholder={ur ? 'چیز یا دکان تلاش کریں' : 'Search items or shops'} aria-label={t('search')} type="search" enterKeyHint="search" />
          <button type="submit">{ur ? 'تلاش' : 'Search'}</button>
          {open && city && <Suggest q={q} ur={ur} onPick={(to) => { setOpen(false); router.push(to); }} />}
        </form>}
        <nav className="zh-nav" aria-label="Main">
          {on('show_language_switch') && (
            <span className="langpill" role="group" aria-label="Language">
              <button type="button" className={ur ? '' : 'on'} onClick={() => setLocale('en')} aria-pressed={!ur}>EN</button>
              <button type="button" className={ur ? 'on' : ''} onClick={() => setLocale('ur')} aria-pressed={ur} lang="ur">اردو</button>
            </span>
          )}
          {authed && <NotificationBell />}
          {!work && menu.map((l) => <Link key={l.href} href={l.href} className="zh-link wide">{ur ? l.labelUr ?? l.labelEn : l.labelEn}</Link>)}
          <Link href="/orders" className="zh-link wide">{ur ? 'آرڈر' : 'Orders'}</Link>
          {(authed || on('show_login_button')) && <Link href={authed ? '/account' : '/login'} className="zh-link wide">{authed ? (ur ? 'اکاؤنٹ' : 'Account') : t('login')}</Link>}
          {!work && on('show_cart_button') && <Link href="/cart" className="zh-cart wide"><Icon name="cart" /> {t('cart')}{cartCount > 0 && <b>{cartCount}</b>}</Link>}
        </nav>
      </div>
    </header>
      {!work && on('show_city_picker') && (
        <div className="zh-place">
          <div className="container">
            <button type="button" className="locbtn" aria-label={ur ? 'میری لوکیشن' : 'My location'} disabled={finding} onClick={locate}><Icon name="pin" size={17} /> <span>{finding ? '…' : ur ? 'میری لوکیشن' : 'My location'}</span></button>
            <select aria-label={t('chooseCity')} value={city ?? ''} onChange={(e) => { const c = cities.find((x) => x.slug === e.target.value); setCity(e.target.value, c?.id); window.location.reload(); }}>
              {!city && <option value="">{t('chooseCity')}</option>}
              {cities.map((c) => <option key={c.id} value={c.slug}>{ur ? c.name_ur : c.name_en}{c.launch_state === 'coming_soon' ? ` · ${t('comingSoon')}` : ''}</option>)}
            </select>
            {cityNow && areas.length > 0 && <><span aria-hidden>/</span>
              <select aria-label={ur ? 'اپنا علاقہ' : 'Your area'} value={area?.id ?? ''} onChange={(e) => choose(e.target.value)}>
                <option value="">{ur ? 'اپنا علاقہ چنیں' : 'Choose your area'}</option>
                {areas.map((a) => <option key={a.id} value={a.id}>{ur ? a.name_ur ?? a.name_en : a.name_en}</option>)}
              </select></>}
            {locMsg && <span className="locmsg" role="alert">{locMsg}</span>}
            {on('show_topbar_message') && <span className="zh-msg">{ur ? 'سامان ملنے پر ادائیگی' : 'Pay when your order arrives'}</span>}
          </div>
        </div>
      )}
    </>
  );
}


/** Phones: five places, always one tap away. Hidden where another button owns the bottom of the screen (cart, product). */
function BottomNav() {
  const { t, locale } = useI18n();
  const on = useFlags();
  const path = usePathname();
  const [count, setCount] = useState(0);
  useEffect(() => {
    const read = () => { try { setCount((JSON.parse(localStorage.getItem('zb_cart') ?? '[]') as { qty: number }[]).reduce((n, i) => n + (i.qty || 0), 0)); } catch { setCount(0); } };
    read(); window.addEventListener('zb-cart', read); window.addEventListener('storage', read);
    return () => { window.removeEventListener('zb-cart', read); window.removeEventListener('storage', read); };
  }, []);
  if (isWork(path) || path === '/cart' || path === '/chat' || path.startsWith('/p/')) return null;
  const ur = locale === 'ur';
  const items: [string, string, string, boolean][] = [
    ['/', 'home', ur ? 'ہوم' : 'Home', path === '/'],
    ['/categories', 'grid', ur ? 'کیٹیگریز' : 'Categories', path.startsWith('/categories') || path.startsWith('/search')],
    ...(on('show_cart_button') ? [['/cart', 'cart', t('cart'), false] as [string, string, string, boolean]] : []),
    ['/orders', 'box', ur ? 'آرڈر' : 'Orders', path.startsWith('/orders') || path === '/track'],
    ['/account', 'user', ur ? 'اکاؤنٹ' : 'Account', ['/account', '/login', '/register', '/forgot'].includes(path)],
  ];
  return <nav className="bnav shopnav" aria-label={ur ? 'مینو' : 'Menu'}>{items.map(([h, i, l, a]) => (
    <Link key={h} href={h} className={a ? 'on' : ''} aria-current={a ? 'page' : undefined}><span><Icon name={i} />{i === 'cart' && count > 0 && <b>{count}</b>}</span>{l}</Link>))}</nav>;
}

function Footer() {
  const { t, locale } = useI18n();
  const on = useFlags();
  const path = usePathname();
  const ur = locale === 'ur';
  const cfg = useConfig(), phone = useSetting<string>('general.support_phone'), email = useSetting<string>('general.support_email');
  const own = cfg?.edited.includes('website.footer') ? cfg.docs['website.footer'] as { columns: { titleEn: string; titleUr?: string; links: DocLink[] }[]; showSocial: boolean; copyrightEn: string } : null;
  const social = cfg?.edited.includes('branding') && own?.showSocial !== false ? Object.entries((cfg.docs.branding?.social ?? {}) as Record<string, string | null>).filter(([, v]) => v && v.startsWith('https://')) : [];
  if (!on('show_footer') || isWork(path) || path === '/cart') return null;
  return (
    <footer className="footer">
      <div className="container fgrid">
        <div>
          <div className="brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo-header.png" alt="" />
            <span>ZAHI BAZAAR<small>زاہی بازار</small></span>
          </div>
          <p>{ur ? 'اپنے شہر کی دکانوں سے خریدیں، کیش آن ڈیلیوری کے ساتھ۔' : 'Shop from the shops of your own city, with cash on delivery.'}</p>
          <p><b>Shop Local. Shop Pakistan.</b></p>
          {(phone || email) && <p>{phone && <a href={`tel:${phone.replace(/\s/g, '')}`} dir="ltr">{phone}</a>}{phone && email && ' · '}{email && <a href={`mailto:${email}`}>{email}</a>}</p>}
          {social.length > 0 && <p>{social.map(([k, v]) => <a key={k} href={v!} target="_blank" rel="noopener noreferrer" style={{ marginInlineEnd: 12, textTransform: 'capitalize' }}>{k}</a>)}</p>}
        </div>
        {own ? own.columns.map((c) => <div key={c.titleEn}><h4>{ur ? c.titleUr ?? c.titleEn : c.titleEn}</h4>{c.links.filter((l) => l.visible !== false).map((l) => <Link key={l.href + l.labelEn} href={l.href}>{ur ? l.labelUr ?? l.labelEn : l.labelEn}</Link>)}</div>) : <><div>
          <h4>{ur ? 'خریدار' : 'Shopping'}</h4>
          <Link href="/search">{ur ? 'تمام مصنوعات' : 'All products'}</Link>
          {on('official_store') && <Link href="/store/official">{t('officialStore')}</Link>}
          <Link href="/orders">{t('orders')}</Link>
          <Link href="/track">{ur ? 'آرڈر ٹریک کریں' : 'Track an order'}</Link>
          <Link href="/cart">{t('cart')}</Link>
        </div>
        <div>
          <h4>{ur ? 'کاروبار' : 'Business'}</h4>
          {on('show_sell_link') && <Link href="/seller">{t('seller')}</Link>}
          {on('show_rider_link') && <Link href="/rider">{t('rider')}</Link>}
          {on('show_footer_admin_link') && <Link href="/admin">{t('admin')}</Link>}
        </div>
        {on('show_policy_links') && <div>
          <h4>{ur ? 'معلومات' : 'Help & policies'}</h4>
          <Link href="/legal/terms">{ur ? 'شرائط' : 'Terms'}</Link>
          <Link href="/legal/privacy">{ur ? 'رازداری' : 'Privacy'}</Link>
          <Link href="/legal/returns">{ur ? 'واپسی کی پالیسی' : 'Returns'}</Link>
          <Link href="/delete-account">{ur ? 'اکاؤنٹ ختم کریں' : 'Delete my account'}</Link>
        </div>}</>}
      </div>
      <div className="container fbottom">{own?.copyrightEn || `© ${new Date().getFullYear()} Zahi Bazaar`} · {t('product')}</div>
    </footer>
  );
}

type DocLink = { labelEn: string; labelUr?: string; href: string; visible?: boolean };
/** Colours published in Admin → Website & branding. The site's own colours stay until the owner publishes others. */
function BrandColors() {
  const cfg = useConfig(), c = cfg?.edited.includes('branding') ? cfg.docs.branding?.colors as Record<string, string> | undefined : undefined;
  useEffect(() => {
    if (!c) return;
    const set: Record<string, string> = { '--blue': c.primary, '--zb-blue': c.primary, '--navy': c.navy, '--zb-navy': c.navy, '--orange': c.promo, '--zb-orange': c.promo, '--a1': c.promo };
    for (const [k, v] of Object.entries(set)) if (/^#[0-9a-f]{6}$/i.test(v ?? '')) document.documentElement.style.setProperty(k, v);
    return () => { for (const k of Object.keys(set)) document.documentElement.style.removeProperty(k); };
  }, [c]);
  return null;
}
/** The one-line message the owner can put above the whole site (Admin → Website → Announcement). */
function Announcement() {
  const a = useConfig()?.docs['website.announcement'] as { visible: boolean; textEn: string; textUr: string; href: string | null; background: string; textColor: string; startsAt?: string; endsAt?: string } | undefined;
  const { locale } = useI18n(), path = usePathname(), now = Date.now();
  if (!a?.visible || isWork(path) || (a.startsAt && Date.parse(a.startsAt) > now) || (a.endsAt && Date.parse(a.endsAt) < now)) return null;
  const text = locale === 'ur' ? a.textUr || a.textEn : a.textEn || a.textUr;
  if (!text) return null;
  const st = { background: a.background, color: a.textColor, textAlign: 'center' as const, padding: '8px 14px', display: 'block', fontWeight: 600, fontSize: 14 };
  return a.href ? <Link href={a.href} style={st} className="announce">{text}</Link> : <div style={st} className="announce" role="status">{text}</div>;
}

/** Light or dark, the service worker, and this phone's notifications. */
function Quiet() {
  const path = usePathname(), { locale } = useI18n();
  useEffect(() => { let chosen: string | null = null; try { chosen = localStorage.getItem('zb_locale'); } catch { /* private window */ } if (chosen === locale && isLoggedIn()) api('/auth/me', { method: 'PATCH', body: { locale } }).catch(() => {}); }, [locale]);
  useEffect(() => { applyTheme(path); const m = matchMedia('(prefers-color-scheme: dark)'), f = () => applyTheme(path); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, [path]);
  useEffect(() => { if ('serviceWorker' in navigator && window.isSecureContext) worker().catch(() => {}); let was = false;
    const f = () => { const now = isLoggedIn(); if (now && !was) keepPush(); was = now; }; f(); window.addEventListener('zb-auth', f); return () => window.removeEventListener('zb-auth', f); }, []);
  return null;
}
function DemoBar() {
  const mode = useLocalMode();
  if (mode === 'server') return (
    <div className="demo-bar server-bar" role="status">
      <b>SHOP SERVER</b> Running on the shop computer over WiFi. What you add here is real data, kept on that computer only (not on the internet).
      <span className="demo-ur" dir="rtl" lang="ur">دکان کا سرور: ڈیٹا صرف اسی کمپیوٹر پر</span>
    </div>
  );
  if (mode !== 'demo') return null;
  return (
    <div className="demo-bar" role="status">
      <b>DEMO</b> Test data on this computer only. No real orders, no internet needed. Password for every demo account: <code>{DEMO_PASSWORD}</code>
      <span className="demo-ur" dir="rtl" lang="ur">ڈیمو: صرف ٹیسٹ ڈیٹا، اصل آرڈر نہیں</span>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <LocaleProvider>
      <FlagsProvider>
        <BusyBar /><BrandColors /><Quiet />
        <Announcement />
        <DemoBar /><UpdateNotice />
        <Header />
        <main><div className="container">{children}</div></main>
        <Footer />
        <BottomNav />
      </FlagsProvider>
    </LocaleProvider>
  );
}
