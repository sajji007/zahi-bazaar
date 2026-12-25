'use client';
// Public page: Google Play asks for a web address where people can ask for their account to be deleted.
import Link from '@/components/Link';
import { useEffect, useState } from 'react';
import { api, isLoggedIn, setSession } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { Msg, useAction } from '@/components/ui';

export default function DeleteAccount() {
  const { t, locale } = useI18n();
  const ur = locale === 'ur';
  const [authed, setAuthed] = useState(false);
  const [sure, setSure] = useState(false);
  const [done, setDone] = useState(false);
  const act = useAction();
  useEffect(() => setAuthed(isLoggedIn()), []);
  if (done) return <div className="card stack narrow"><h1>{ur ? 'درخواست مل گئی' : 'Request received'}</h1><p>{ur ? 'آپ کا اکاؤنٹ بند کر دیا گیا ہے۔ آپ کی ذاتی معلومات ہماری ٹیم ہٹا دے گی۔' : 'Your account is closed now. Our team will remove your personal details.'}</p><Link className="btn" href="/">Zahi Bazaar</Link></div>;
  return (
    <div className="card stack narrow">
      <h1>{ur ? 'زاہی بازار اکاؤنٹ ختم کریں' : 'Delete your Zahi Bazaar account'}</h1>
      <p>{ur ? 'یہ ہٹا دیا جائے گا: آپ کا نام، موبائل نمبر، ای میل، پاس ورڈ، محفوظ پتے، پسندیدہ چیزیں اور پیغامات۔' : 'Removed: your name, mobile number, email, password, saved addresses, wishlist and notifications.'}</p>
      <p>{ur ? 'یہ رکھا جائے گا: پرانے آرڈر اور رسیدوں کا ریکارڈ، کیونکہ حساب کتاب کے لیے ضروری ہے۔' : 'Kept: records of past orders and payments, including the delivery address written on them, because shops need them for their accounts.'}</p>
      <p>{ur ? 'کھلے آرڈر پہلے مکمل یا منسوخ ہونے چاہئیں۔ دکان کے مالک پہلے دکان بند کروائیں۔' : 'Open orders must be finished or cancelled first. Shop owners need to close their shop first.'}</p>
      {authed ? <>
        <label className="check"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} /> {ur ? 'میں سمجھ گیا، یہ واپس نہیں ہو سکتا' : 'I understand this cannot be undone'}</label>
        <button className="btn danger" disabled={!sure || act.busy} onClick={() => act.run(async () => { await api('/auth/deletion-request', { method: 'POST', body: {} }); setSession(null); setDone(true); })}>{ur ? 'اکاؤنٹ ختم کریں' : 'Delete my account'}</button>
      </> : <p><Link className="btn" href="/login?next=/delete-account">{t('login')}</Link> <span className="muted">{ur ? 'پہلے لاگ ان کریں تاکہ ہمیں معلوم ہو کہ اکاؤنٹ آپ کا ہے۔' : 'Log in first, so we know the account is yours.'}</span></p>}
      <Msg error={act.error} />
    </div>
  );
}
