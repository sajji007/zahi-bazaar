'use client';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, setAccessToken, setSession } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { Msg, useAction } from '@/components/ui';
import { DEMO_ACCOUNTS, DEMO_PASSWORD, demoCode, useIsDemo } from '@/lib/demo';
import QRCode from 'qrcode';
import { useFlag } from '@/lib/flags';

function Login() {
  const { t, locale } = useI18n();
  const ur = locale === 'ur';
  const router = useRouter();
  const next = useSearchParams().get('next') ?? '/';
  const [id, setId] = useState(''); const [pw, setPw] = useState(''); const [code, setCode] = useState('');
  const [stage, setStage] = useState<'login' | 'mfa' | 'enrol'>('login');
  const [secret, setSecret] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const IS_DEMO = useIsDemo();
  const canRegister = useFlag('customer_registration');
  const act = useAction();
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/';
  // Demo build: fill in the demo Super Admin's two-step code from the demo runtime on this computer.
  useEffect(() => { if (IS_DEMO && stage !== 'login') demoCode().then((c) => { if (c) setCode(c); }); }, [stage, IS_DEMO]);
  return (
    <div className="card stack narrow">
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
        if (r.mfaRequired && !r.mfaEnrolled) { const s = await api<{ secret: string; otpauthUrl?: string }>('/auth/mfa/setup', { method: 'POST' }); setSecret(s.secret);
          // QR code drawn in the browser from the key: nothing is sent anywhere
          if (s.otpauthUrl) setQr(await QRCode.toDataURL(s.otpauthUrl, { margin: 1, width: 220 }).catch(() => null));
          setStage('enrol'); }
        else if (r.mfaRequired) setStage('mfa');
        else router.push(safeNext);
      }); }}>
        <label>{ur ? 'موبائل نمبر یا ای میل' : 'Mobile number or email'}</label><input value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" required />
        <label>{ur ? 'پاس ورڈ' : 'Password'}</label><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" required />
        <p><button className="btn big" style={{ width: '100%' }} disabled={act.busy}>{t('login')}</button></p>
        <p className="row between"><Link href="/forgot">{ur ? 'پاس ورڈ بھول گئے؟' : 'Forgot password?'}</Link>{canRegister && <Link href={`/register?next=${encodeURIComponent(safeNext)}`}>{t('register')}</Link>}</p>
      </form>}
      {stage !== 'login' && <form onSubmit={(e) => { e.preventDefault(); act.run(async () => {
        setAccessToken((await api<{ accessToken: string }>('/auth/mfa/verify', { method: 'POST', body: { code } })).accessToken); router.push(safeNext);
      }); }}>
        {stage === 'enrol' && <div className="alert info stack">
          <span>Your role needs two-step verification. In an authenticator app (Google Authenticator, Microsoft Authenticator) tap <b>+</b>, scan this code (or type the key), then enter the 6-digit code it shows.</span>
          {qr && <img src={qr} alt="QR code for your authenticator app" width={180} height={180} style={{ background: '#fff', padding: 6, borderRadius: 8 }} />}
          <code style={{ wordBreak: 'break-all' }}>{secret}</code></div>}
        {IS_DEMO && <div className="alert info">Demo: the code is filled in for you. On a real server it comes from your authenticator app.</div>}
        <label>Authenticator code</label><input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={6} autoComplete="one-time-code" required />
        <p><button className="btn" disabled={act.busy}>Verify</button></p>
      </form>}
      <Msg error={act.error} />
    </div>
  );
}
export default function Page() { return <Suspense><Login /></Suspense>; }
