'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { LocaleProvider, useI18n } from '@/lib/i18n';
import { api, getCity, isLoggedIn, setCity, setSession } from '@/lib/api';

type City = { id: string; slug: string; name_en: string; name_ur: string; launch_state: string };

function Header() {
  const { t, locale, setLocale } = useI18n();
  const router = useRouter();
  const [q, setQ] = useState('');
  const [cities, setCities] = useState<City[]>([]);
  const [city, setCityState] = useState<string | null>(null);
  const [authed, setAuthed] = useState(false);
  useEffect(() => {
    setCityState(getCity()); setAuthed(isLoggedIn());
    const on = () => setAuthed(isLoggedIn());
    window.addEventListener('zb-auth', on);
    api<{ cities: City[] }>('/cities').then((r) => setCities(r.cities)).catch(() => {});
    return () => window.removeEventListener('zb-auth', on);
  }, []);
  return (
    <header className="header">
      <div className="container row">
        <Link href="/" className="brand" aria-label="Zahi Bazaar home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-header.png" alt="Zahi Bazaar logo" />
          <span>ZAHI BAZAAR<small>{t('tagline')}</small></span>
        </Link>
        <form className="search" onSubmit={(e) => { e.preventDefault(); router.push(`/search?q=${encodeURIComponent(q)}`); }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} aria-label={t('search')} />
          <button className="btn" type="submit">⌕</button>
        </form>
        <nav className="nav">
          <select aria-label={t('chooseCity')} value={city ?? ''} style={{ width: 'auto', padding: '6px' }}
            onChange={(e) => { setCity(e.target.value, cities.find((c) => c.slug === e.target.value)?.id); setCityState(e.target.value); window.location.reload(); }}>
            <option value="" disabled>{t('chooseCity')}</option>
            {cities.map((c) => <option key={c.id} value={c.slug}>{locale === 'ur' ? c.name_ur : c.name_en}{c.launch_state === 'coming_soon' ? ` (${t('comingSoon')})` : ''}</option>)}
          </select>
          <Link href="/cart">{t('cart')}</Link>
          {authed ? <>
            <Link href="/orders">{t('orders')}</Link>
            <a href="#" onClick={(e) => { e.preventDefault(); api('/auth/logout', { method: 'POST' }).catch(() => {}).finally(() => { setSession(null); router.push('/'); }); }}>{t('logout')}</a>
          </> : <Link href="/login">{t('login')}</Link>}
          <button className="btn ghost" style={{ color: '#fff', padding: '6px 10px' }} onClick={() => setLocale(locale === 'ur' ? 'en' : 'ur')}>
            {locale === 'ur' ? 'English' : 'اردو'}
          </button>
        </nav>
      </div>
    </header>
  );
}

function Footer() {
  const { t } = useI18n();
  return (
    <footer className="footer">
      <div className="container row between">
        <div><b>ZAHI BAZAAR</b> · زاہی بازار<br />{t('product')}</div>
        <div className="nav">
          <Link href="/seller">{t('seller')}</Link>
          <Link href="/legal/terms">Terms</Link>
          <Link href="/legal/privacy">Privacy</Link>
          <Link href="/legal/returns">Returns</Link>
          <Link href="/rider">{t('rider')}</Link>
          <Link href="/admin">{t('admin')}</Link>
        </div>
      </div>
    </footer>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <LocaleProvider>
      <Header />
      <main><div className="container">{children}</div></main>
      <Footer />
    </LocaleProvider>
  );
}
