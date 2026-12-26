'use client';
// Google sends people back to this page. Usually they are logged in at once; a new customer is asked for the mobile number,
// somebody who already had an account for its password (once). Our Android app opens this page with ?app=… and gets the login back.
import Link from '@/components/Link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError, keepLogin, setSession } from '@/lib/api';
import { googleReady, takeTrip, toGoogle, type Trip } from '@/lib/google';
import { useI18n } from '@/lib/i18n';
import { useConfig, useFlagOn } from '@/lib/flags';
import { AuthFrame, PasswordInput, safePath } from '@/components/Auth';
import { Msg, useAction } from '@/components/ui';

type Answer = { step: 'done'; accessToken: string; refreshToken: string } | { step: 'app'; code: string } | { step: 'phone'; ticket: string; email: string; name: string } | { step: 'password'; ticket: string; account: string };
type View = 'wait' | 'failed' | Exclude<Answer, { step: 'done' }>;

export default function GoogleReturn() {
  const { locale } = useI18n(), ur = locale === 'ur', router = useRouter(), cfg = useConfig(), friends = useFlagOn('referral_system');
  const [view, setView] = useState<View>('wait'), [phone, setPhone] = useState(''), [pw, setPw] = useState(''), [ref, setRef] = useState(''), [staff, setStaff] = useState(false);
  const trip = useRef<Trip | null>(null), once = useRef(false), act = useAction();
  const toApp = (code: string) => { location.href = `zahibazaar://login?code=${encodeURIComponent(code)}`; };
  const take = (r: Answer) => {
    if (r.step === 'done') { keepLogin(trip.current!.keep); setSession(r); router.replace(safePath(trip.current!.next)); return; }
    setView(r); if (r.step === 'phone') setRef(trip.current?.ref ?? ''); if (r.step === 'app') toApp(r.code);
  };
  const ask = (path: string, body: object) => act.run(async () => {
    try { take(await api<Answer>(path, { method: 'POST', body: { ...body, remember: trip.current!.keep, app: trip.current!.app } })); }
    catch (x) { if ((x as ApiError & { details?: { portal?: string } }).details?.portal === 'admin') setStaff(true); setView((v) => (v === 'wait' || (x as ApiError).code === 'unauthenticated' && typeof v === 'object' && v.step === 'phone' ? 'failed' : v)); throw x; }
  });
  useEffect(() => {
    if (!cfg || once.current) return; once.current = true;
    const q = new URLSearchParams(location.search), app = q.get('app');
    if (app && /^[A-Za-z0-9_-]{43}$/.test(app)) { if (googleReady(cfg)) void toGoogle(cfg, { next: '/', keep: true, app }); else setView('failed'); return; }
    const code = q.get('code'), t = takeTrip(q.get('state')); trip.current = t;
    window.history.replaceState(null, '', '/login/google');   // the one-time code does not stay in the address or the history
    if (!code || !t) { setView('failed'); return; }
    void ask('/auth/google', { code, verifier: t.verifier, nonce: t.nonce, origin: location.origin });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg]);
  const back = <p className="authlink"><Link href="/login">{ur ? 'لاگ اِن پر واپس' : 'Back to login'}</Link></p>;
  if (view === 'wait') return <AuthFrame title={ur ? 'گوگل سے لاگ اِن' : 'Log in with Google'}><p className="muted" role="status">{ur ? 'ایک لمحہ…' : 'One moment…'}</p></AuthFrame>;
  if (view === 'failed') return <AuthFrame title={ur ? 'لاگ اِن نہیں ہوا' : 'Not logged in'}><Msg error={act.error ?? (ur ? 'گوگل سے لاگ اِن مکمل نہیں ہوا۔ دوبارہ کوشش کریں یا ای میل اور پاس ورڈ لکھیں۔' : 'The Google login was not finished. Try again, or use your email and password.')} />
    {staff ? <Link className="btn big wide" href="/admin/login">{ur ? 'ایڈمن لاگ اِن کھولیں' : 'Open the admin login'}</Link> : <Link className="btn big wide" href="/login">{ur ? 'لاگ اِن پر واپس' : 'Back to login'}</Link>}</AuthFrame>;
  if (view.step === 'app') return <AuthFrame title={ur ? 'لاگ اِن ہو گیا' : 'You are logged in'} sub={ur ? 'ایپ خود نہ کھلے تو یہ بٹن دبائیں۔' : 'If the app does not open by itself, press this button.'}><button type="button" className="btn big wide" onClick={() => toApp(view.code)}>{ur ? 'زاہی بازار ایپ کھولیں' : 'Open the Zahi Bazaar app'}</button></AuthFrame>;
  if (view.step === 'password') return (
    <AuthFrame title={ur ? 'آپ کا اکاؤنٹ پہلے سے ہے' : 'You already have an account'} sub={ur ? 'ایک دفعہ اس کا پاس ورڈ لکھیں۔ اگلی بار گوگل سے سیدھا لاگ اِن ہو گا۔' : 'Enter its password this once. Next time Google logs you straight in.'}>
      <form onSubmit={(e) => { e.preventDefault(); void ask('/auth/google/link', { ticket: view.ticket, password: pw }); }}>
        <p><b dir="ltr">{view.account}</b></p><label>{ur ? 'پاس ورڈ' : 'Password'}<PasswordInput value={pw} onChange={setPw} /></label>
        <p className="authlink"><Link href="/forgot">{ur ? 'پاس ورڈ بھول گئے؟' : 'Forgot password?'}</Link></p><Msg error={act.error} />
        <button className="btn big wide" disabled={act.busy}>{ur ? 'گوگل جوڑیں اور لاگ اِن کریں' : 'Connect Google and log in'}</button></form>{back}
    </AuthFrame>);
  return (
    <AuthFrame title={ur ? `خوش آمدید، ${view.name}` : `Welcome, ${view.name}`} sub={ur ? 'بس موبائل نمبر رہ گیا ہے، ڈیلیوری کے لیے۔' : 'Only your mobile number is missing, for delivery.'}>
      <form onSubmit={(e) => { e.preventDefault(); void ask('/auth/google/new', { ticket: view.ticket, phone, locale, ref: friends && ref ? ref : undefined }); }}>
        <p className="muted"><span dir="ltr">{view.email}</span></p>
        <label>{ur ? 'موبائل نمبر' : 'Mobile number'}<input value={phone} dir="ltr" autoComplete="tel" required inputMode="tel" placeholder="03XX XXXXXXX" onChange={(e) => setPhone(e.target.value)} /></label>
        {friends && <label>{ur ? 'دوست کا کوڈ (اگر ہے)' : 'Friend’s code (if you have one)'}<input dir="ltr" value={ref} maxLength={10} onChange={(e) => setRef(e.target.value.toUpperCase())} /></label>}
        <Msg error={act.error} /><button className="btn big wide" disabled={act.busy}>{ur ? 'اکاؤنٹ بنائیں' : 'Create account'}</button></form>{back}
    </AuthFrame>);
}
