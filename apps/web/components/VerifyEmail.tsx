'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { Msg, useAction } from './ui';
import { CodeInput } from './Auth';

/** The 6-digit code that was sent to an email address. The caller has already asked for it. */
export function VerifyEmail({ email, onDone, onSkip, password }: { email: string; onDone: () => void; onSkip?: () => void; password?: string }) {
  const ur = useI18n().locale === 'ur', [code, setCode] = useState(''), act = useAction();
  return <form className="stack" onSubmit={(e) => { e.preventDefault(); act.run(async () => { await api('/auth/email/confirm', { method: 'POST', body: { email, code } }); onDone(); }); }}>
    <p>{ur ? 'ہم نے 6 ہندسوں کا کوڈ اس پتے پر بھیجا ہے:' : 'We sent a 6-digit code to'} <b dir="ltr">{email}</b></p>
    <CodeInput value={code} onChange={setCode} />
    <p className="hint">{ur ? 'نہ ملے تو اسپیم فولڈر دیکھیں۔ کوڈ 10 منٹ تک چلتا ہے۔' : 'Not there? Look in the spam folder. The code works for 10 minutes.'}</p>
    <Msg error={act.error} ok={act.ok} />
    <button className="btn big wide" disabled={act.busy || code.length !== 6}>{ur ? 'تصدیق کریں' : 'Confirm'}</button>
    <div className="row between"><button type="button" className="linkbtn blue" onClick={() => act.run(() => api('/auth/email/request', { method: 'POST', body: { email, password } }), ur ? 'نیا کوڈ بھیج دیا' : 'New code sent')}>{ur ? 'کوڈ دوبارہ بھیجیں' : 'Send again'}</button>
      {onSkip && <button type="button" className="linkbtn blue" onClick={onSkip}>{ur ? 'بعد میں' : 'Later'}</button>}</div>
  </form>;
}
