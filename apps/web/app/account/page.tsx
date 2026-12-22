'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, isLoggedIn, setSession } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useFlag, useFlagOn } from '@/lib/flags';
import { useSupport } from '@/lib/place';
import { Msg, useAction, useApi } from '@/components/ui';
import { Icon } from '@/components/icons';

type Me = { user: { full_name: string; phone: string | null; email: string | null }; roles: { role: string }[] };
type Address = { id: string; recipient_name: string; phone: string; line1: string; area_name: string | null; city_name: string };
export default function Account() {
  const { t, locale, setLocale } = useI18n();
  const ur = locale === 'ur';
  const router = useRouter();
  const [authed, setAuthed] = useState<boolean | null>(null);
  useEffect(() => { const f = () => setAuthed(isLoggedIn()); f(); window.addEventListener('zb-auth', f); return () => window.removeEventListener('zb-auth', f); }, []);
  const me = useApi<Me>(authed ? '/auth/me' : null, [authed]);
  const ad = useApi<{ addresses: Address[] }>(authed ? '/me/addresses' : null, [authed]);
  const act = useAction();
  const support = useSupport();
  const sell = useFlag('show_sell_link'), policy = useFlag('show_policy_links'), wish = useFlagOn('wishlist'), help = useFlag('customer_support');
  if (authed === null) return null;
  const roles = me.data?.roles.map((r) => r.role) ?? [];
  const Row = ({ href, icon, text, out }: { href: string; icon: string; text: string; out?: boolean }) => out
    ? <a className="mrow" href={href} target="_blank" rel="noopener noreferrer"><Icon name={icon} /><span>{text}</span><Icon name="right" size={18} /></a>
    : <Link className="mrow" href={href}><Icon name={icon} /><span>{text}</span><Icon name="right" size={18} /></Link>;
  return (
    <div className="stack narrow">
      {authed ? <div className="card who"><span className="shoplogo">{(me.data?.user.full_name ?? ' ').slice(0, 1).toUpperCase()}</span><div><h1>{me.data?.user.full_name}</h1><p className="muted" dir="ltr">{me.data?.user.phone ?? me.data?.user.email}</p></div><button className="btn ghost sm" style={{ marginInlineStart: 'auto' }} onClick={() => { const n = prompt(ur ? 'آپ کا نام' : 'Your name', me.data?.user.full_name ?? ''); if (n && n.trim().length >= 2) act.run(() => api('/auth/me', { method: 'PATCH', body: { fullName: n.trim() } })).then(me.reload); }}>{ur ? 'نام بدلیں' : 'Change name'}</button></div>
        : <div className="card stack"><h1>{ur ? 'خوش آمدید' : 'Welcome'}</h1><p className="muted">{ur ? 'آرڈر کرنے اور ٹریک کرنے کے لیے اکاؤنٹ بنائیں۔' : 'Create an account to order and follow your orders.'}</p>
          <Link className="btn big" href="/register?next=/account">{t('register')}</Link><Link className="btn big ghost" href="/login?next=/account">{t('login')}</Link></div>}
      <div className="card menu">
        <Row href="/orders" icon="box" text={t('orders')} />
        {authed && wish && <Row href="/wishlist" icon="heart" text={ur ? 'محفوظ چیزیں' : 'Saved items'} />}
        {help && <Row href="/support" icon="help" text={ur ? 'مدد اور شکایت' : 'Help and complaints'} />}
        {!authed && <Row href="/track" icon="search" text={ur ? 'آرڈر ٹریک کریں' : 'Track an order'} />}
        {roles.includes('rider') && <Row href="/rider" icon="truck" text={ur ? 'میری ڈیلیوریاں' : 'My deliveries'} />}
        {sell && <Row href="/seller" icon="shop" text={roles.some((r) => r.startsWith('seller_')) ? (ur ? 'میری دکان' : 'My shop') : (ur ? 'اپنی دکان کھولیں' : 'Open your shop')} />}
        {support && <Row href={support} icon="chat" text={ur ? 'واٹس ایپ پر مدد' : 'Help on WhatsApp'} out />}
        <button className="mrow" onClick={() => setLocale(ur ? 'en' : 'ur')}><Icon name="help" /><span>{ur ? 'زبان: اردو' : 'Language: English'}</span><small lang={ur ? 'en' : 'ur'}>{ur ? 'English' : 'اردو'}</small></button>
      </div>
      {authed && (ad.data?.addresses.length ?? 0) > 0 && <div className="card stack"><h2>{ur ? 'میرے پتے' : 'My addresses'}</h2>
        {ad.data!.addresses.map((a) => <div key={a.id} className="row between addr"><span><b>{a.recipient_name}</b><small>{[a.line1, a.area_name, a.city_name].filter(Boolean).join(', ')}</small></span>
          <button className="btn ghost sm red" onClick={() => { if (confirm(ur ? 'یہ پتہ ہٹا دیں؟' : 'Remove this address?')) act.run(() => api(`/me/addresses/${a.id}`, { method: 'DELETE' })).then(ad.reload); }}>{ur ? 'ہٹائیں' : 'Remove'}</button></div>)}
        <Msg error={act.error} /></div>}
      {policy && <div className="card menu"><Row href="/legal/terms" icon="help" text={ur ? 'شرائط' : 'Terms'} /><Row href="/legal/privacy" icon="lock" text={ur ? 'رازداری' : 'Privacy'} /><Row href="/legal/returns" icon="box" text={ur ? 'واپسی کی پالیسی' : 'Returns'} /></div>}
      {authed && <div className="card menu">
        <button className="mrow" onClick={() => { api('/auth/logout', { method: 'POST' }).catch(() => {}).finally(() => { setSession(null); router.push('/'); }); }}><Icon name="out" /><span>{t('logout')}</span></button>
        <Row href="/delete-account" icon="trash" text={ur ? 'اکاؤنٹ ختم کریں' : 'Delete my account'} /></div>}
    </div>
  );
}
