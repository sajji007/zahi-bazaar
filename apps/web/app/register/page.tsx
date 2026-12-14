'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, setSession } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { Msg, useAction } from '@/components/ui';

export default function Register() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [f, setF] = useState({ fullName: '', phone: '', email: '', password: '' });
  const act = useAction();
  return (
    <form className="card stack" style={{ maxWidth: 420, margin: '0 auto' }} onSubmit={(e) => { e.preventDefault(); act.run(async () => {
      setSession(await api('/auth/register', { method: 'POST', body: { fullName: f.fullName, phone: f.phone || undefined, email: f.email || undefined, password: f.password, locale } }));
      router.push('/');
    }); }}>
      <h1>{t('register')}</h1>
      <label>Full name</label><input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} required />
      <label>Mobile number</label><input value={f.phone} inputMode="tel" placeholder="03XX XXXXXXX" onChange={(e) => setF({ ...f, phone: e.target.value })} />
      <label>Email (optional)</label><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      <label>Password (at least 8 characters)</label><input type="password" minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required autoComplete="new-password" />
      <p className="muted">Phone verification by SMS will be switched on once the SMS provider is configured.</p>
      <button className="btn" disabled={act.busy}>{t('register')}</button>
      <Msg error={act.error} />
    </form>
  );
}
