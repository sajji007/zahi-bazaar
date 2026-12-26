'use client';
import { Suspense, useState } from 'react';
import Link from '@/components/Link';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, setSession } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useConfig, useFlagOn } from '@/lib/flags';
import { Msg, useAction } from '@/components/ui';
import { AuthFrame, GoogleButton, PasswordInput, safePath } from '@/components/Auth';
import { VerifyEmail } from '@/components/VerifyEmail';

function Register() {
  const { t, locale } = useI18n(), ur = locale === 'ur', router = useRouter(), sp = useSearchParams(), next = safePath(sp.get('next')), friends = useFlagOn('referral_system');
  const [ref, setRef] = useState((sp.get('ref') ?? '').replace(/[^A-Za-z0-9]/g, '').slice(0, 10).toUpperCase());
  const [f, setF] = useState({ fullName: '', email: '', phone: '', password: '' }), [sent, setSent] = useState(false);
  const act = useAction(), codes = useConfig()?.emailCodes === true, go = () => router.push(next);
  if (sent) return <AuthFrame title={ur ? 'ای میل کی تصدیق' : 'Confirm your email'}><VerifyEmail email={f.email.trim()} onDone={go} onSkip={go} /></AuthFrame>;
  return (
    <AuthFrame title={t('register')} sub={<>{ur ? 'پہلے سے اکاؤنٹ ہے؟' : 'Already have an account?'} <Link href={`/login?next=${encodeURIComponent(next)}`}>{t('login')}</Link></>}>
      <GoogleButton next={next} reference={friends ? ref : undefined} />
      <form onSubmit={(e) => { e.preventDefault(); act.run(async () => {
        setSession(await api('/auth/register', { method: 'POST', body: { fullName: f.fullName, email: f.email.trim(), phone: f.phone, password: f.password, locale, ref: friends && ref ? ref : undefined } }));
        // the account exists now; a problem with the email must not look like a failed sign-up
        if (codes && await api('/auth/email/request', { method: 'POST', body: { email: f.email.trim() } }).then(() => true).catch(() => false)) setSent(true); else go();
      }); }}>
        <label>{ur ? 'پورا نام' : 'Full name'}<input autoComplete="name" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} required minLength={2} maxLength={80} /></label>
        <label>{ur ? 'ای میل' : 'Email'}<input type="email" dir="ltr" autoComplete="email" placeholder="name@example.com" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required maxLength={120} /></label>
        <label>{ur ? 'موبائل نمبر (ڈیلیوری کے لیے)' : 'Mobile number (for delivery)'}<input value={f.phone} dir="ltr" autoComplete="tel" required inputMode="tel" placeholder="03XX XXXXXXX" onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
        <label>{ur ? 'پاس ورڈ' : 'Password'}<PasswordInput fresh value={f.password} onChange={(password) => setF({ ...f, password })} /></label>
        <p className="hint">{ur ? 'کم از کم 8 حروف، جن میں حرف اور ہندسہ دونوں ہوں۔' : 'At least 8 characters, with letters and numbers.'}</p>
        {friends && <label>{ur ? 'دوست کا کوڈ (اگر ہے)' : 'Friend’s code (if you have one)'}<input dir="ltr" value={ref} maxLength={10} autoCapitalize="characters" onChange={(e) => setRef(e.target.value.toUpperCase())} /></label>}
        <Msg error={act.error} />
        <button className="btn big wide" disabled={act.busy}>{t('register')}</button>
      </form>
    </AuthFrame>
  );
}
export default function Page() { return <Suspense><Register /></Suspense>; }
