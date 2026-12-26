'use client';
// The staff door. Only accounts that work for Zahi Bazaar get in here, and always with the authenticator code.
import Link from '@/components/Link';
import QRCode from 'qrcode';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, keepLogin, setAccessToken, setSession } from '@/lib/api';
import { Msg, useAction } from '@/components/ui';
import { CodeInput, PasswordInput, RememberTick, safePath } from '@/components/Auth';
import { Icon } from '@/components/icons';
import { inApp } from '@/lib/inapp';
import { DEMO_ACCOUNTS, DEMO_PASSWORD, demoCode, useIsDemo } from '@/lib/demo';

function AdminLogin() {
  const router = useRouter(), want = safePath(useSearchParams().get('next'), '/admin'), next = want.startsWith('/admin') && !want.startsWith('/admin/login') ? want : '/admin';
  const [id, setId] = useState(''), [pw, setPw] = useState(''), [code, setCode] = useState(''), [keep, setKeep] = useState(true);
  const [stage, setStage] = useState<'login' | 'mfa' | 'enrol'>('login'), [secret, setSecret] = useState(''), [qr, setQr] = useState<string | null>(null), [link, setLink] = useState(''), [copied, setCopied] = useState(false);
  const demo = useIsDemo(), act = useAction();
  useEffect(() => { if (demo && stage !== 'login') demoCode().then((c) => { if (c) setCode(c); }); }, [stage, demo]);
  return (
    <div className="adlogin"><div className="adcard" dir="ltr">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <div className="adbrand"><img src="/brand/logo-header.png" alt="" width={48} height={48} /><span><b>Zahi Bazaar</b><small>Admin</small></span><Icon name="lock" /></div>
      <ol className="adsteps"><li className={stage === 'login' ? 'on' : 'done'}>Login aur password</li><li className={stage === 'login' ? '' : 'on'}>Authenticator code</li></ol>
      {stage === 'login' ? <form onSubmit={(e) => { e.preventDefault(); act.run(async () => {
        const r = await api<{ accessToken: string; refreshToken: string; mfaRequired: boolean; mfaEnrolled: boolean }>('/auth/login', { method: 'POST', body: { identifier: id.trim(), password: pw, portal: 'admin', remember: keep } }); keepLogin(keep);
        setSession(r);
        if (!r.mfaRequired) { router.push(next); return; }
        if (r.mfaEnrolled) { setStage('mfa'); return; }
        const s = await api<{ secret: string; otpauthUrl?: string }>('/auth/mfa/setup', { method: 'POST' }); setSecret(s.secret);
        // QR code drawn in the browser from the key: nothing is sent anywhere
        if (s.otpauthUrl) setLink(s.otpauthUrl); if (s.otpauthUrl) setQr(await QRCode.toDataURL(s.otpauthUrl, { margin: 1, width: 220 }).catch(() => null));
        setStage('enrol');
      }); }}>
        {demo && <button type="button" className="btn secondary wide" onClick={() => { setId(DEMO_ACCOUNTS.find((a) => a.label === 'Super Admin')!.phone); setPw(DEMO_PASSWORD); }}>Demo Super Admin bharein</button>}
        <label>Email ya mobile number<input value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" autoCapitalize="none" required /></label>
        <label>Password<PasswordInput value={pw} onChange={setPw} /></label>
        <RememberTick roman on={keep} set={setKeep} />
        <Msg error={act.error} />
        <button className="btn big wide" disabled={act.busy}>Aage</button>
        <p className="authlink"><Link href="/forgot?for=admin">Password bhool gaye?</Link></p>
      </form> : <form className="stack" onSubmit={(e) => { e.preventDefault(); act.run(async () => {
        setAccessToken((await api<{ accessToken: string }>('/auth/mfa/verify', { method: 'POST', body: { code } })).accessToken); router.push(next);
      }); }}>
        {stage === 'enrol' && <><p>Pehli dafa: phone par <b>Google Authenticator</b> kholein, <b>+</b> dabayein aur yeh QR scan karein. Phir app ka 6 hindson ka code neeche likhein.</p>
          {qr && <img src={qr} alt="QR code for your authenticator app" width={190} height={190} className="qr" />}
          <p className="hint">Isi phone par ho to QR scan nahi ho sakta: {inApp() ? 'neeche wali key copy karein' : 'neeche ka button dabayein, ya key copy karein'} aur authenticator mein + ke baad &quot;Setup key&quot; mein dalein. <code style={{ wordBreak: 'break-all' }}>{secret}</code></p>
          <div className="row">{link && !inApp() && <a className="btn ghost sm" href={link}>Authenticator mein kholein</a>}<button type="button" className="btn ghost sm" onClick={() => { navigator.clipboard?.writeText(secret).then(() => setCopied(true)).catch(() => {}); }}>{copied ? 'Copy ho gayi' : 'Key copy karein'}</button></div></>}
        {stage === 'mfa' && <p>Apni authenticator app se 6 hindson ka code likhein.</p>}
        {demo && <div className="alert info">Demo: code khud bhar diya gaya hai.</div>}
        <label>Authenticator code<CodeInput value={code} onChange={setCode} /></label>
        <Msg error={act.error} />
        <button className="btn big wide" disabled={act.busy || code.length !== 6}>Admin kholein</button>
      </form>}
      <p className="authlink"><Link href="/">Dukaan par wapas</Link></p>
    </div></div>
  );
}
export default function Page() { return <Suspense><AdminLogin /></Suspense>; }
