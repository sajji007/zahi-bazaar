'use client';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, setAccessToken, setSession } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { Msg, useAction } from '@/components/ui';
import { IS_DEMO, DEMO_ACCOUNTS, DEMO_PASSWORD, demoCode } from '@/lib/demo';

function Login() {
  const { t } = useI18n();
  const router = useRouter();
  const next = useSearchParams().get('next') ?? '/';
  const [id, setId] = useState(''); const [pw, setPw] = useState(''); const [code, setCode] = useState('');
  const [stage, setStage] = useState<'login' | 'mfa' | 'enrol'>('login');
  const [secret, setSecret] = useState<string | null>(null);
  const act = useAction();
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/';
  // Demo build: fill in the demo Super Admin's two-step code from the demo runtime on this computer.
  useEffect(() => { if (IS_DEMO && stage !== 'login') demoCode().then((c) => { if (c) setCode(c); }); }, [stage]);
  return (
    <div className="card stack" style={{ maxWidth: 420, margin: '0 auto' }}>
      <h1>{t('login')}</h1>
      {IS_DEMO && stage === 'login' && <div className="alert info stack">
        <span>Demo accounts (password <code>{DEMO_PASSWORD}</code>). Click one to fill it in:</span>
        <div className="demo-accounts">{DEMO_ACCOUNTS.map((a) => (
          <button type="button" key={a.phone} className="btn secondary" onClick={() => { setId(a.phone); setPw(DEMO_PASSWORD); }}>{a.label}</button>
        ))}</div>
      </div>}
      {stage === 'login' && <form onSubmit={(e) => { e.preventDefault(); act.run(async () => {
        const r = await api<{ accessToken: string; refreshToken: string; mfaRequired: boolean; mfaEnrolled: boolean }>('/auth/login', { method: 'POST', body: { identifier: id, password: pw } });
        setSession(r);
        if (r.mfaRequired && !r.mfaEnrolled) { const s = await api<{ secret: string; otpauthUrl?: string }>('/auth/mfa/setup', { method: 'POST' }); setSecret(s.secret); setStage('enrol'); }
        else if (r.mfaRequired) setStage('mfa');
        else router.push(safeNext);
      }); }}>
        <label>Mobile number or email</label><input value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" required />
        <label>Password</label><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" required />
        <p><button className="btn" disabled={act.busy}>{t('login')}</button></p>
      </form>}
      {stage !== 'login' && <form onSubmit={(e) => { e.preventDefault(); act.run(async () => {
        setAccessToken((await api<{ accessToken: string }>('/auth/mfa/verify', { method: 'POST', body: { code } })).accessToken); router.push(safeNext);
      }); }}>
        {stage === 'enrol' && <div className="alert info">Your role needs two-step verification. Add this key to an authenticator app (Google Authenticator, Microsoft Authenticator), then enter the 6-digit code.<br /><code style={{ wordBreak: 'break-all' }}>{secret}</code></div>}
        {IS_DEMO && <div className="alert info">Demo: the code is filled in for you. On a real server it comes from your authenticator app.</div>}
        <label>Authenticator code</label><input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={6} autoComplete="one-time-code" required />
        <p><button className="btn" disabled={act.busy}>Verify</button></p>
      </form>}
      <Msg error={act.error} />
      <p className="muted"><Link href="/register">{t('register')}</Link></p>
    </div>
  );
}
export default function Page() { return <Suspense><Login /></Suspense>; }
