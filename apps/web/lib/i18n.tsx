'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

type Locale = 'ur' | 'en';
const T = {
  en: {
    tagline: 'Shop Local. Shop Pakistan.', search: 'Search products, stores…', cart: 'Cart', login: 'Log in', register: 'Create account',
    orders: 'My orders', seller: 'Seller Center', admin: 'Admin', rider: 'Rider', chooseCity: 'Choose your city', comingSoon: 'Coming soon',
    addToCart: 'Add to cart', outOfStock: 'Out of stock', delivery: 'Delivery options', checkout: 'Place order (Cash on Delivery)',
    empty: 'Nothing here yet', officialStore: 'Official Store', localStores: 'Local stores', soldBy: 'Sold by', logout: 'Log out',
    product: 'A Product of Zahi Tech', loading: 'Loading…', save: 'Save', total: 'Total',
  },
  ur: {
    tagline: 'ایک بازار، پورا پاکستان', search: 'مصنوعات یا دکان تلاش کریں…', cart: 'کارٹ', login: 'لاگ اِن', register: 'اکاؤنٹ بنائیں',
    orders: 'میرے آرڈر', seller: 'سیلر سینٹر', admin: 'ایڈمن', rider: 'رائیڈر', chooseCity: 'اپنا شہر منتخب کریں', comingSoon: 'جلد آ رہا ہے',
    addToCart: 'کارٹ میں ڈالیں', outOfStock: 'اسٹاک ختم', delivery: 'ڈیلیوری کے طریقے', checkout: 'آرڈر کریں (کیش آن ڈیلیوری)',
    empty: 'ابھی یہاں کچھ نہیں', officialStore: 'آفیشل اسٹور', localStores: 'مقامی دکانیں', soldBy: 'فروخت کنندہ', logout: 'لاگ آؤٹ',
    product: 'زاہی ٹیک کی پیشکش', loading: 'لوڈ ہو رہا ہے…', save: 'محفوظ کریں', total: 'کل',
  },
} as const;
export type Key = keyof typeof T.en;

const Ctx = createContext<{ locale: Locale; t: (k: Key) => string; setLocale: (l: Locale) => void }>({
  locale: 'en', t: (k) => T.en[k], setLocale: () => {},
});

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>('en');
  useEffect(() => {
    const l = localStorage.getItem('zb_locale'); if (l === 'ur' || l === 'en') setLocale(l);
    // Settings Center → "Default language" (sent by FlagsProvider): only for a visitor who has not chosen a language himself
    const first = (e: Event) => { const d = (e as CustomEvent).detail; if (!localStorage.getItem('zb_locale') && (d === 'ur' || d === 'en')) setLocale(d); };
    window.addEventListener('zb-default-locale', first); return () => window.removeEventListener('zb-default-locale', first);
  }, []);
  const choose = (l: Locale) => { localStorage.setItem('zb_locale', l); setLocale(l); };
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'ur' ? 'rtl' : 'ltr';
  }, [locale]);
  return <Ctx.Provider value={{ locale, setLocale: choose, t: (k) => T[locale][k] }}>{children}</Ctx.Provider>;
}
export const useI18n = () => useContext(Ctx);
/** Pick the Urdu or English variant of a bilingual record field. */
export function pick(locale: Locale, en?: string | null, ur?: string | null) { return (locale === 'ur' && ur) ? ur : (en ?? ur ?? ''); }
