'use client';
import { useState } from 'react';
import { api, setAccessToken } from '@/lib/api';
import { Msg, useAction } from './ui';
import { DEMO_PASSWORD, demoCode, useIsDemo } from '@/lib/demo';

/** Sensitive admin actions need a fresh password + authenticator check (valid for 10 minutes). */
export function ReauthBox() {
  const [pw, setPw] = useState(''); const [code, setCode] = useState('');
  const act = useAction();
  const isDemo = useIsDemo();
  return (
    <form className="card" onSubmit={(e) => { e.preventDefault(); act.run(async () => {
      const r = await api<{ accessToken?: string }>('/auth/reauth', { method: 'POST', body: { password: pw, code: code || undefined } });
      if (r.accessToken) setAccessToken(r.accessToken);
      setPw(''); setCode('');
    }, 'Confirmed for the next 10 minutes'); }}>
      <b>Security check</b> <span className="muted">— needed before sensitive changes (roles, finance, permanent delete).</span>
      <div className="row"><input type="password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} style={{ maxWidth: 220 }} autoComplete="current-password" />
        <input placeholder="Authenticator code" value={code} onChange={(e) => setCode(e.target.value)} style={{ maxWidth: 180 }} inputMode="numeric" />
        {isDemo && <button type="button" className="btn secondary" onClick={async () => { setPw(DEMO_PASSWORD); setCode((await demoCode()) ?? ''); }}>Fill demo</button>}
        <button className="btn secondary" disabled={act.busy}>Confirm</button></div>
      <Msg error={act.error} ok={act.ok} />
    </form>
  );
}

/** Asks for a reason (stored in the audit log). Returns null when the admin cancels. */
export function askReason(what: string, min = 3): string | null {
  const r = prompt(`Reason for: ${what}`);
  if (r === null) return null;
  if (r.trim().length < min) { alert(`Please give a reason of at least ${min} characters.`); return null; }
  return r.trim();
}
