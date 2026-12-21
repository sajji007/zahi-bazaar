'use client';
import Link from 'next/link';
import { NotificationBell } from './Notifications';
import { BusyBar } from './Busy';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { LocaleProvider, useI18n } from '@/lib/i18n';
import { api, getCity, isLoggedIn, setCity, setSession } from '@/lib/api';
import { DEMO_PASSWORD, useLocalMode } from '@/lib/demo';
import { FlagsProvider, useFlags } from '@/lib/flags';

type City = { id: string; slug: string; name_en: string; name_ur: string; launch_state: string };

export const CAT_ICON: Record<string, string> = {
  grocery: '🛒', 'drinking-water': '💧', food: '🍲', mobiles: '📱', electronics: '💡', fashion: '👕', 'home-kitchen': '🍳',
  'health-beauty': '🧴', 'baby-kids': '🧸', 'books-stationery': '📚', clothes: '👗', kapre: '👗', shoes: '👟', jewelry: '💍', jewellery: '💍',
  bakery: '🍞', meat: '🥩', vegetables: '🥬', fruits: '🍎', pharmacy: '💊', medicine: '💊', cosmetics: '💄', toys: '🧸', sports: '🏏',
};
type Cat = { id: string; slug: string; name_en: string; name_ur: string | null; parent_id: string | null };

function Header() {
  const { t, locale, setLocale } = useI18n();
  const on = useFlags();
  const router = useRouter();
  const [q, setQ] = useState('');
  const [cities, setCities] = useState<City[]>([]);
  const [cats, setCats] = useState<Cat[]>([]);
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
    // categories follow the chosen city (a city can switch categories off in Admin → Cities)
    const loadCats = () => api<{ categories: Cat[] }>('/categories').then((r) => setCats(r.categories.filter((c) => !c.parent_id))).catch(() => {});
    loadCats();
    window.addEventListener('zb-city', loadCats);
    return () => { window.removeEventListener('zb-auth', on); window.removeEventListener('zb-cart', readCart); window.removeEventListener('storage', readCart); window.removeEventListener('zb-city', loadCats); };
  }, []);
  const ur = locale === 'ur';
  return (
    <header className="header">
      <div className="topbar">
        <div className="container row between">
          <span>{on('show_topbar_message') && (ur ? 'مقامی خریدیں، پاکستانی خریدیں · کیش آن ڈیلیوری' : 'Shop Local. Shop Pakistan. · Cash on Delivery')}</span>
          <span className="nav">
            {on('show_sell_link') && <Link href="/seller">{ur ? 'دکان کھولیں' : 'Sell on Zahi Bazaar'}</Link>}
            {on('show_rider_link') && <Link href="/rider">{t('rider')}</Link>}
          </span>
        </div>
      </div>
      <div className="container row mainbar">
        <Link href="/" className="brand" aria-label="Zahi Bazaar home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-header.png" alt="Zahi Bazaar logo" />
          <span>ZAHI BAZAAR<small>{ur ? 'زاہی بازار' : 'A Product of Zahi Tech'}</small></span>
        </Link>
        {on('show_search') ? <form className="search" role="search" onSubmit={(e) => { e.preventDefault(); router.push(`/search?q=${encodeURIComponent(q)}`); }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} aria-label={t('search')} />
          <button className="btn" type="submit" aria-label={t('search')}>{ur ? 'تلاش' : 'Search'}</button>
        </form> : <div style={{ flex: 1 }} />}
        <nav className="nav icons">
          {on('show_language_switch') && (
            <span className="langpill" role="group" aria-label="Language">
              <button type="button" className={ur ? '' : 'on'} onClick={() => setLocale('en')} aria-pressed={!ur}>EN</button>
              <button type="button" className={ur ? 'on' : ''} onClick={() => setLocale('ur')} aria-pressed={ur} lang="ur">اردو</button>
            </span>
          )}
          {on('show_city_picker') && <label className="citysel">
            <span aria-hidden>📍</span>
            <select aria-label={t('chooseCity')} value={city ?? ''}
              onChange={(e) => { setCity(e.target.value, cities.find((c) => c.slug === e.target.value)?.id); setCityState(e.target.value); window.location.reload(); }}>
              <option value="" disabled>{t('chooseCity')}</option>
              {cities.map((c) => <option key={c.id} value={c.slug}>{ur ? (c.name_ur ?? c.name_en) : c.name_en}{c.launch_state === 'coming_soon' ? ` (${t('comingSoon')})` : ''}</option>)}
            </select>
          </label>}
          {authed ? <>
            <NotificationBell />
            <Link href="/orders">📦 <span>{t('orders')}</span></Link>
            <a href="#" onClick={(e) => { e.preventDefault(); api('/auth/logout', { method: 'POST' }).catch(() => {}).finally(() => { setSession(null); router.push('/'); }); }}>{t('logout')}</a>
          </> : on('show_login_button') && <Link href="/login">👤 <span>{t('login')}</span></Link>}
          {on('show_cart_button') && <Link href="/cart" className="cartlink">🛍️ <span>{t('cart')}</span>{cartCount > 0 && <b className="count">{cartCount}</b>}</Link>}
        </nav>
      </div>
      {cats.length > 0 && on('show_category_menu') && (
        <div className="catbar">
          <div className="container">
            {cats.map((c) => <Link key={c.id} href={`/search?category=${c.slug}`}><i aria-hidden>{CAT_ICON[c.slug] ?? '🏷️'}</i><span>{ur ? c.name_ur ?? c.name_en : c.name_en}</span></Link>)}
          </div>
        </div>
      )}
    </header>
  );
}

function Footer() {
  const { t, locale } = useI18n();
  const on = useFlags();
  const ur = locale === 'ur';
  if (!on('show_footer')) return null;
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
        </div>
        <div>
          <h4>{ur ? 'خریدار' : 'Shopping'}</h4>
          <Link href="/search">{ur ? 'تمام مصنوعات' : 'All products'}</Link>
          {on('official_store') && <Link href="/store/official">{t('officialStore')}</Link>}
          <Link href="/orders">{t('orders')}</Link>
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
        </div>}
      </div>
      <div className="container fbottom">© {new Date().getFullYear()} Zahi Bazaar · {t('product')}</div>
    </footer>
  );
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
        <BusyBar />
        <DemoBar />
        <Header />
        <main><div className="container">{children}</div></main>
        <Footer />
      </FlagsProvider>
    </LocaleProvider>
  );
}
