'use client';
// Customers and shop owners. Staff have their own page (/admin/login); the server keeps the two apart.
import Link from '@/components/Link';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, ApiError, keepLogin, setSession } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { Msg, useAction } from '@/components/ui';
import { AuthFrame, GoogleButton, PasswordInput, RememberTick, safePath } from '@/components/Auth';
import { DEMO_ACCOUNTS, DEMO_PASSWORD, useIsDemo } from '@/lib/demo';
import { useFlag } from '@/lib/flags';

function Login() {
  const { t, locale } = useI18n(), ur = locale === 'ur', router = useRouter();
  const next = safePath(useSearchParams().get('next')), forAdmin = next === '/admin' || next.startsWith('/admin/');
  const [id, setId] = useState(''), [pw, setPw] = useState(''), [staff, setStaff] = useState(false), [keep, setKeep] = useState(true);
  const demo = useIsDemo(), canRegister = useFlag('customer_registration'), act = useAction();
  useEffect(() => { if (forAdmin) router.replace(`/admin/login?next=${encodeURIComponent(next)}`); }, [forAdmin, next, router]);
  if (forAdmin) return null;
  return (
    <AuthFrame title={t('login')} sub={ur ? 'اپنے آرڈر، پتے اور محفوظ چیزیں دیکھیں۔' : 'See your orders, addresses and saved items.'}>
      {demo && <div className="alert info stack"><span>Demo accounts (password <code>{DEMO_PASSWORD}</code>):</span>
        <div className="demo-accounts">{DEMO_ACCOUNTS.filter((a) => !a.label.includes('Admin')).map((a) => <button type="button" key={a.phone} className="btn secondary" onClick={() => { setId(a.phone); setPw(DEMO_PASSWORD); }}>{a.label}</button>)}
          <Link className="btn ghost" href="/admin/login">Super Admin</Link></div></div>}
      <GoogleButton next={next} keep={keep} />
      <form onSubmit={(e) => { e.preventDefault(); setStaff(false); act.run(async () => {
        try { const r = await api('/auth/login', { method: 'POST', body: { identifier: id.trim(), password: pw, portal: 'shop', remember: keep } }); keepLogin(keep); setSession(r); router.push(next); }
        catch (x) { if ((x as ApiError).code === 'forbidden' && (x as ApiError & { details?: { portal?: string } }).details?.portal === 'admin') setStaff(true); else throw x; }
      }); }}>
        <label>{ur ? 'ای میل' : 'Email'}<input dir="ltr" value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" inputMode="email" autoCapitalize="none" required placeholder="name@example.com" /></label>
        <p className="hint">{ur ? 'پرانا اکاؤنٹ موبائل نمبر سے بنا ہے؟ وہی نمبر لکھ دیں۔' : 'Older account made with a mobile number? Enter that number.'}</p>
        <label>{ur ? 'پاس ورڈ' : 'Password'}<PasswordInput value={pw} onChange={setPw} /></label>
        <RememberTick on={keep} set={setKeep} />
        <p className="authlink"><Link href="/forgot">{ur ? 'پاس ورڈ بھول گئے؟' : 'Forgot password?'}</Link></p>
        <Msg error={act.error} />
        {staff && <div className="alert info">{ur ? 'یہ عملے کا اکاؤنٹ ہے۔' : 'This is a staff account.'} <Link href="/admin/login">{ur ? 'ایڈمن لاگ اِن کھولیں' : 'Open the admin login'}</Link></div>}
        <button className="btn big wide" disabled={act.busy}>{t('login')}</button>
      </form>
      {canRegister && <><div className="or"><span>{ur ? 'نئے ہیں؟' : 'New here?'}</span></div><Link className="btn big ghost wide" href={`/register?next=${encodeURIComponent(next)}`}>{t('register')}</Link></>}
    </AuthFrame>
  );
}
export default function Page() { return <Suspense><Login /></Suspense>; }
