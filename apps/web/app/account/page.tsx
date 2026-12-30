'use client';
import { leaveApp } from '@/lib/inapp';
import Link from '@/components/Link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, isLoggedIn, setSession } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useFlag, useFlagOn } from '@/lib/flags';
import { useSupport } from '@/lib/place';
import { Msg, useAction, useApi } from '@/components/ui';
import { Icon } from '@/components/icons';
import { orderGroup, type OrderGroup } from '@/lib/labels';
import { PasswordInput } from '@/components/Auth';
import { AddressEdit, type FullAddress } from '@/components/Care';
import { VerifyEmail } from '@/components/VerifyEmail';
import { useConfig } from '@/lib/flags';
import { PushCard } from '@/components/PushCard';
import { turnOff } from '@/lib/push';
import { getTheme, setTheme, type Theme } from '@/lib/theme';

type Me = { user: { full_name: string; phone: string | null; email: string | null; email_verified_at?: string | null }; roles: { role: string }[] };
export default function Account() {
  const { t, locale, setLocale } = useI18n();
  const ur = locale === 'ur';
  const router = useRouter();
  const [authed, setAuthed] = useState<boolean | null>(null);
  useEffect(() => { const f = () => setAuthed(isLoggedIn()); f(); window.addEventListener('zb-auth', f); return () => window.removeEventListener('zb-auth', f); }, []);
  const me = useApi<Me>(authed ? '/auth/me' : null, [authed]);
  const ad = useApi<{ addresses: FullAddress[] }>(authed ? '/me/addresses' : null, [authed]);
  const orders = useApi<{ orders: { shipment_statuses: string[] | null; status: string }[] }>(authed ? '/orders?limit=50' : null, [authed]).data?.orders ?? [];
  const count = (k: OrderGroup) => (k === 'wait' || k === 'way' ? orders.filter((o) => orderGroup(o) === k).length : 0);
  const act = useAction(), fixOn = useFlagOn('address_edit'), [fix, setFix] = useState('');
  const support = useSupport();
  const sell = useFlag('show_sell_link'), policy = useFlag('show_policy_links'), wish = useFlagOn('wishlist'), chat = useFlagOn('chat'), help = useFlag('customer_support'), riders = useFlagOn('rider_registration');
  const offers = useFlagOn('coupons'), coins = useFlagOn('loyalty_program'), friends = useFlagOn('referral_system'), follow = useFlagOn('follow_shops'), bulk = useFlagOn('bulk_requests');
  if (authed === null) return null;
  const roles = me.data?.roles.map((r) => r.role) ?? [];
  const Row = ({ href, icon, text, out }: { href: string; icon: string; text: string; out?: boolean }) => out
    ? <a className="mrow" href={href} target="_blank" rel="noopener noreferrer"><Icon name={icon} /><span>{text}</span><Icon name="right" size={18} /></a>
    : <Link className="mrow" href={href}><Icon name={icon} /><span>{text}</span><Icon name="right" size={18} /></Link>;
  return (
    <div className="stack narrow">
      {authed ? <div className="card who"><span className="shoplogo">{(me.data?.user.full_name ?? ' ').slice(0, 1).toUpperCase()}</span><div><h1>{me.data?.user.full_name}</h1><p className="muted" dir="ltr">{me.data?.user.phone ?? me.data?.user.email}</p></div><button className="btn ghost sm" style={{ marginInlineStart: 'auto' }} onClick={() => { const n = prompt(ur ? 'آپ کا نام' : 'Your name', me.data?.user.full_name ?? ''); if (n && n.trim().length >= 2) act.run(() => api('/auth/me', { method: 'PATCH', body: { fullName: n.trim() } })).then(me.reload); }}>{ur ? 'نام بدلیں' : 'Change name'}</button></div>
        : <div className="card stack"><h1>{ur ? 'خوش آمدید' : 'Welcome'}</h1><p className="muted">{ur ? 'آرڈر کرنے اور ٹریک کرنے کے لیے اکاؤنٹ بنائیں۔' : 'Create an account to order and follow your orders.'}</p>
          <Link className="btn big wide" href="/register?next=/account">{t('register')}</Link><Link className="btn big ghost wide" href="/login?next=/account">{t('login')}</Link></div>}
      {authed && <div className="card ostat"><div className="shead"><h2>{t('orders')}</h2><Link href="/orders">{ur ? 'سب دیکھیں' : 'See all'}</Link></div>
        <div>{([['wait', 'cash', ur ? 'منظوری' : 'To confirm'], ['way', 'truck', ur ? 'راستے میں' : 'On the way'], ['done', 'star', ur ? 'مل گئے' : 'Received'], ['back', 'box', ur ? 'واپس / منسوخ' : 'Returned']] as const).map(([k, i, l]) => <Link key={k} href={`/orders?show=${k}`}><span><Icon name={i} size={25} />{count(k) > 0 && <b>{count(k)}</b>}</span>{l}</Link>)}</div></div>}
      {authed && me.data && <EmailCard email={me.data.user.email} ok={!!me.data.user.email_verified_at} onDone={me.reload} />}
      {authed && <PushCard ur={ur} />}
      <div className="card menu">
        {!authed && <Row href="/orders" icon="box" text={t('orders')} />}
        {authed && chat && <Row href="/chat" icon="chat" text={ur ? 'دکانوں سے بات چیت' : 'Chats with shops'} />}
        {authed && (offers || coins || friends) && <Row href="/account/offers" icon="tag" text={ur ? 'کوپن اور آفر' : 'Coupons and offers'} />}
        {authed && follow && <Row href="/account/shops" icon="shop" text={ur ? 'میری پسند کی دکانیں' : 'Shops you follow'} />}
        {authed && bulk && <Row href="/account/requests" icon="box" text={ur ? 'زیادہ سامان کے ریٹ' : 'Prices for many pieces'} />}
        {authed && wish && <Row href="/wishlist" icon="heart" text={ur ? 'محفوظ چیزیں' : 'Saved items'} />}
        {help && <Row href="/support" icon="help" text={ur ? 'مدد اور شکایت' : 'Help and complaints'} />}
        {!authed && <Row href="/track" icon="search" text={ur ? 'آرڈر ٹریک کریں' : 'Track an order'} />}
        {roles.includes('rider') && <Row href="/rider" icon="truck" text={ur ? 'میری ڈیلیوریاں' : 'My deliveries'} />}
        {!roles.includes('rider') && riders && <Row href="/rider" icon="truck" text={ur ? 'رائیڈر بنیں' : 'Become a rider'} />}
        {authed && <Row href="/account/notifications" icon="bell" text={ur ? 'اطلاعات آن / آف' : 'Notifications on / off'} />}
        {sell && <Row href="/seller" icon="shop" text={roles.some((r) => r.startsWith('seller_')) ? (ur ? 'میری دکان' : 'My shop') : (ur ? 'اپنی دکان کھولیں' : 'Open your shop')} />}
        {support && <Row href={support} icon="chat" text={ur ? 'واٹس ایپ پر مدد' : 'Help on WhatsApp'} out />}
        <button className="mrow" onClick={() => setLocale(ur ? 'en' : 'ur')}><Icon name="globe" /><span>{ur ? 'زبان: اردو' : 'Language: English'}</span><small lang={ur ? 'en' : 'ur'}>{ur ? 'English' : 'اردو'}</small></button>
        <ThemeRow ur={ur} />
      </div>
      {authed && (ad.data?.addresses.length ?? 0) > 0 && <div className="card stack"><h2>{ur ? 'میرے پتے' : 'My addresses'}</h2>
        {ad.data!.addresses.map((a) => fix === a.id ? <AddressEdit key={a.id} a={a} onDone={(saved) => { setFix(''); if (saved) ad.reload(); }} /> : <div key={a.id} className="row between addr"><span><b>{a.recipient_name}</b><small>{[a.line1, a.area_name, a.city_name].filter(Boolean).join(', ')}</small></span>
          <span className="row" style={{ flex: 'none' }}>{fixOn && <button className="btn ghost sm" onClick={() => setFix(a.id)}>{ur ? 'بدلیں' : 'Change'}</button>}<button className="btn ghost sm red" onClick={() => { if (confirm(ur ? 'یہ پتہ ہٹا دیں؟' : 'Remove this address?')) act.run(() => api(`/me/addresses/${a.id}`, { method: 'DELETE' })).then(ad.reload); }}>{ur ? 'ہٹائیں' : 'Remove'}</button></span></div>)}
        <Msg error={act.error} /></div>}
      {policy && <div className="card menu"><Row href="/legal/terms" icon="help" text={ur ? 'شرائط' : 'Terms'} /><Row href="/legal/privacy" icon="lock" text={ur ? 'رازداری' : 'Privacy'} /><Row href="/legal/returns" icon="box" text={ur ? 'واپسی کی پالیسی' : 'Returns'} /></div>}
      {authed && <div className="card menu">
        <button className="mrow" onClick={async () => { leaveApp(); await turnOff(); api('/auth/logout', { method: 'POST' }).catch(() => {}).finally(() => { setSession(null); router.push('/'); }); }}><Icon name="out" /><span>{t('logout')}</span></button>
        <Row href="/delete-account" icon="trash" text={ur ? 'اکاؤنٹ ختم کریں' : 'Delete my account'} /></div>}
    </div>
  );
}

/** Light, dark, or as the phone is set. */
function ThemeRow({ ur }: { ur: boolean }) {
  const [t, setT] = useState<Theme>('auto');
  useEffect(() => setT(getTheme()), []);
  return <div className="mrow themerow"><Icon name="moon" /><span>{ur ? 'رنگ' : 'Colours'}</span><span className="seg" role="group" aria-label={ur ? 'رنگ' : 'Colours'}>{([['auto', ur ? 'فون جیسا' : 'Phone'], ['light', ur ? 'روشن' : 'Light'], ['dark', ur ? 'گہرا' : 'Dark']] as const).map(([k, l]) =>
    <button key={k} type="button" className={t === k ? 'on' : ''} aria-pressed={t === k} onClick={() => { setTheme(k); setT(k); }}>{l}</button>)}</span></div>;
}

/** The login email: shows it, confirms it, or lets an older mobile-number account add one. Hidden while codes by email are off. */
function EmailCard({ email, ok, onDone }: { email: string | null; ok: boolean; onDone: () => void }) {
  const ur = useI18n().locale === 'ur', codes = useConfig()?.emailCodes === true, act = useAction();
  const [open, setOpen] = useState(false), [to, setTo] = useState(email ?? ''), [pw, setPw] = useState(''), [sent, setSent] = useState(false);
  if (!codes) return null;
  if (!open) return <div className="card row between emailrow"><span><small>{email ? (ok ? (ur ? 'ای میل' : 'Email') : (ur ? 'ای میل کی تصدیق باقی ہے' : 'Email, not confirmed yet')) : (ur ? 'پاس ورڈ بھولنے پر کام آئے گی' : 'Helps if you forget your password')}</small>
    <b dir={email ? 'ltr' : undefined}>{email ?? (ur ? 'ای میل شامل کریں' : 'Add your email')}</b></span><button className="btn ghost sm" onClick={() => { if (ok) setTo(''); setOpen(true); }}>{email ? (ok ? (ur ? 'بدلیں' : 'Change') : (ur ? 'تصدیق کریں' : 'Confirm')) : (ur ? 'شامل کریں' : 'Add')}</button></div>;
  if (sent) return <div className="card"><VerifyEmail email={to.trim()} password={pw} onDone={() => { setSent(false); setOpen(false); onDone(); }} /></div>;
  const same = !!email && to.trim().toLowerCase() === email.toLowerCase();
  return <form className="card stack" onSubmit={(e) => { e.preventDefault(); act.run(async () => { await api('/auth/email/request', { method: 'POST', body: { email: to.trim(), password: pw || undefined } }); setSent(true); }); }}>
    <h2>{email ? (ur ? 'ای میل کی تصدیق کریں' : 'Confirm your email') : (ur ? 'ای میل شامل کریں' : 'Add your email')}</h2>
    <p className="muted">{ur ? 'اس سے لاگ اِن ہو گا اور پاس ورڈ بھولنے پر کوڈ ملے گا۔' : 'You log in with it, and get a code there if you forget your password.'}</p>
    <label>{ur ? 'ای میل' : 'Email'}<input type="email" dir="ltr" required value={to} onChange={(e) => setTo(e.target.value)} autoComplete="email" /></label>
    {!same && <label>{ur ? 'موجودہ پاس ورڈ' : 'Your current password'}<PasswordInput value={pw} onChange={setPw} /></label>}
    <Msg error={act.error} /><button className="btn" disabled={act.busy}>{ur ? 'کوڈ بھیجیں' : 'Send code'}</button></form>;
}
