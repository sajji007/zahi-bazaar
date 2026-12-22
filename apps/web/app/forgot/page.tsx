'use client';
// Forgotten password without paid SMS: Zahi Bazaar staff send a 6-digit code to the account's own number on WhatsApp.
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useSupport } from '@/lib/place';
import { Msg, useAction } from '@/components/ui';

export default function Forgot() {
  const { t, locale } = useI18n();
  const ur = locale === 'ur';
  const support = useSupport();
  const [f, setF] = useState({ identifier: '', code: '', newPassword: '' });
  const [done, setDone] = useState(false);
  const act = useAction();
  const ask = support ? `${support}${support.includes('?') ? '&' : '?'}text=${encodeURIComponent(`Assalam o Alaikum, Zahi Bazaar ka password bhool gaya hoon. Mera number: ${f.identifier}`)}` : null;
  if (done) return <div className="card stack narrow"><h1>{ur ? 'نیا پاس ورڈ لگ گیا' : 'New password saved'}</h1><Link className="btn big" href="/login">{t('login')}</Link></div>;
  return (
    <form className="card stack narrow" onSubmit={(e) => { e.preventDefault(); act.run(async () => { await api('/auth/password/reset', { method: 'POST', body: f }); setDone(true); }); }}>
      <h1>{ur ? 'پاس ورڈ بھول گئے؟' : 'Forgot your password?'}</h1>
      <label>{ur ? 'آپ کا موبائل نمبر' : 'Your mobile number'}<input dir="ltr" inputMode="tel" autoComplete="username" placeholder="03XX XXXXXXX" value={f.identifier} onChange={(e) => setF({ ...f, identifier: e.target.value })} required /></label>
      {ask ? <><a className="btn secondary" href={ask} target="_blank" rel="noopener noreferrer">{ur ? 'واٹس ایپ پر کوڈ منگوائیں' : 'Ask for a code on WhatsApp'}</a>
        <p className="muted">{ur ? 'کوڈ صرف اسی نمبر پر بھیجا جائے گا جس پر اکاؤنٹ بنا ہے۔' : 'The code is sent only to the number the account was made with.'}</p></>
        : <p className="muted">{ur ? 'زاہی بازار سے رابطہ کریں، کوڈ آپ کے اسی نمبر پر بھیجا جائے گا۔' : 'Contact Zahi Bazaar and a code will be sent to that same number.'}</p>}
      <label>{ur ? '6 ہندسوں کا کوڈ' : '6-digit code'}<input dir="ltr" inputMode="numeric" maxLength={6} autoComplete="one-time-code" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.replace(/\D/g, '') })} required /></label>
      <label>{ur ? 'نیا پاس ورڈ (کم از کم 8 حروف)' : 'New password (at least 8 characters)'}<input type="password" minLength={8} autoComplete="new-password" value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} required /></label>
      <Msg error={act.error} />
      <button className="btn big" disabled={act.busy || f.code.length !== 6}>{ur ? 'نیا پاس ورڈ لگائیں' : 'Save new password'}</button>
    </form>
  );
}
