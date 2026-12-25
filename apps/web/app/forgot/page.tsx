'use client';
// Forgotten password. By email when codes by email are switched on; otherwise (and for accounts that only have a mobile
// number) Zahi Bazaar staff send the code to the account's own number on WhatsApp.
import Link from '@/components/Link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useConfig } from '@/lib/flags';
import { useSupport } from '@/lib/place';
import { Msg, useAction } from '@/components/ui';
import { AuthFrame, CodeInput, PasswordInput } from '@/components/Auth';

function Forgot() {
  const { t, locale } = useI18n(), ur = locale === 'ur', admin = useSearchParams().get('for') === 'admin', login = admin ? '/admin/login' : '/login';
  const cfg = useConfig(), codes = cfg?.emailCodes === true, support = useSupport();
  const [f, setF] = useState({ identifier: '', code: '', newPassword: '' }), [step, setStep] = useState<'ask' | 'code' | 'done'>('ask');
  const act = useAction(), isEmail = f.identifier.includes('@');
  const wa = support ? `${support}${support.includes('?') ? '&' : '?'}text=${encodeURIComponent(`Assalam o Alaikum, Zahi Bazaar ka password bhool gaya hoon. Mera number: ${f.identifier}`)}` : null;
  if (step === 'done') return <AuthFrame title={ur ? 'نیا پاس ورڈ لگ گیا' : 'New password saved'} sub={ur ? 'باقی تمام فونوں سے لاگ آؤٹ ہو گیا ہے۔' : 'You were logged out everywhere else.'}><Link className="btn big wide" href={login}>{t('login')}</Link></AuthFrame>;
  if (step === 'ask') return (
    <AuthFrame title={ur ? 'پاس ورڈ بھول گئے؟' : 'Forgot your password?'} sub={codes ? (ur ? 'اپنی ای میل لکھیں، ہم کوڈ بھیج دیں گے۔' : 'Enter your email and we will send you a code.') : (ur ? 'زاہی بازار آپ کے اپنے نمبر پر کوڈ بھیجے گا۔' : 'Zahi Bazaar sends a code to your own number.')}>
      <form onSubmit={(e) => { e.preventDefault(); act.run(async () => {
        if (codes && isEmail) await api('/auth/password/forgot', { method: 'POST', body: { email: f.identifier.trim() } });
        setStep('code');
      }); }}>
        <label>{codes ? (ur ? 'ای میل (یا پرانا موبائل نمبر)' : 'Email (or older mobile number)') : (ur ? 'ای میل یا موبائل نمبر' : 'Email or mobile number')}<input dir="ltr" inputMode="email" autoCapitalize="none" autoComplete="username" value={f.identifier} onChange={(e) => setF({ ...f, identifier: e.target.value })} required minLength={5} /></label>
        <Msg error={act.error} />
        <p><button className="btn big wide" disabled={act.busy || !cfg}>{codes && isEmail ? (ur ? 'کوڈ بھیجیں' : 'Send code') : (ur ? 'آگے' : 'Next')}</button></p>
      </form><p className="authlink"><Link href={login}>{ur ? 'لاگ اِن پر واپس' : 'Back to login'}</Link></p>
    </AuthFrame>);
  return (
    <AuthFrame title={ur ? 'نیا پاس ورڈ' : 'New password'}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); act.run(async () => { await api('/auth/password/reset', { method: 'POST', body: { ...f, identifier: f.identifier.trim() } }); setStep('done'); }); }}>
        {codes && isEmail ? <p>{ur ? 'اگر اس پتے پر اکاؤنٹ ہے تو کوڈ پہنچ گیا ہو گا:' : 'If an account uses this address, the code is on its way:'} <b dir="ltr">{f.identifier}</b></p>
          : <>{wa && <a className="btn secondary wide" href={wa} target="_blank" rel="noopener noreferrer">{ur ? 'واٹس ایپ پر کوڈ منگوائیں' : 'Ask for a code on WhatsApp'}</a>}
            <p className="muted">{wa ? (ur ? 'کوڈ صرف اسی نمبر پر بھیجا جائے گا جس پر اکاؤنٹ بنا ہے۔' : 'The code is sent only to the number the account was made with.') : (ur ? 'زاہی بازار سے رابطہ کریں، کوڈ آپ کے اسی نمبر پر بھیجا جائے گا۔' : 'Contact Zahi Bazaar and a code will be sent to that same number.')}</p></>}
        <label>{ur ? '6 ہندسوں کا کوڈ' : '6-digit code'}<CodeInput value={f.code} onChange={(code) => setF({ ...f, code })} /></label>
        <label>{ur ? 'نیا پاس ورڈ (کم از کم 8 حروف)' : 'New password (at least 8 characters)'}<PasswordInput fresh value={f.newPassword} onChange={(newPassword) => setF({ ...f, newPassword })} /></label>
        <Msg error={act.error} />
        <button className="btn big wide" disabled={act.busy || f.code.length !== 6}>{ur ? 'نیا پاس ورڈ لگائیں' : 'Save new password'}</button>
        <button type="button" className="linkbtn blue" onClick={() => { setStep('ask'); setF({ ...f, code: '' }); }}>{ur ? 'کوڈ نہیں ملا؟ پیچھے جائیں' : 'No code? Go back'}</button>
      </form>
    </AuthFrame>
  );
}
export default function Page() { return <Suspense><Forgot /></Suspense>; }
