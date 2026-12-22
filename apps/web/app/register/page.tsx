'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, setSession } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { Msg, useAction } from '@/components/ui';

function Register() {
  const { t, locale } = useI18n();
  const ur = locale === 'ur';
  const router = useRouter();
  const next = useSearchParams().get('next') ?? '/';
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/';
  const [f, setF] = useState({ fullName: '', phone: '', email: '', password: '' });
  const act = useAction();
  return (
    <form className="card stack narrow" onSubmit={(e) => { e.preventDefault(); act.run(async () => {
      setSession(await api('/auth/register', { method: 'POST', body: { fullName: f.fullName, phone: f.phone || undefined, email: f.email || undefined, password: f.password, locale } }));
      router.push(safeNext);
    }); }}>
      <h1>{t('register')}</h1>
      <p className="muted">{ur ? 'پہلے سے اکاؤنٹ ہے؟' : 'Already have an account?'} <Link href={`/login?next=${encodeURIComponent(safeNext)}`}>{t('login')}</Link></p>
      <label>{ur ? 'پورا نام' : 'Full name'}</label><input autoComplete="name" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} required />
      <label>{ur ? 'موبائل نمبر' : 'Mobile number'}</label><input value={f.phone} dir="ltr" autoComplete="tel" required inputMode="tel" placeholder="03XX XXXXXXX" onChange={(e) => setF({ ...f, phone: e.target.value })} />
      <label>{ur ? 'ای میل (اگر ہو)' : 'Email (optional)'}</label><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      <label>{ur ? 'پاس ورڈ (کم از کم 8 حروف)' : 'Password (at least 8 characters)'}</label><input type="password" minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required autoComplete="new-password" />
      <Msg error={act.error} />
      <button className="btn big" disabled={act.busy}>{t('register')}</button>
    </form>
  );
}

export default function Page() { return <Suspense><Register /></Suspense>; }
