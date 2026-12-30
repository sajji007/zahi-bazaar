'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { api, setAccessToken, type ApiError } from '@/lib/api';
import { Msg, useAction } from './ui';
import { DEMO_PASSWORD, demoCode, useIsDemo } from '@/lib/demo';

/** Sensitive admin actions need a fresh password + authenticator check (valid for 10 minutes). */
export function ReauthBox({ onDone }: { onDone?: () => void }) {
  const [pw, setPw] = useState(''); const [code, setCode] = useState('');
  const act = useAction();
  const isDemo = useIsDemo();
  return (
    <form className="card" onSubmit={(e) => { e.preventDefault(); act.run(async () => {
      const r = await api<{ accessToken?: string }>('/auth/reauth', { method: 'POST', body: { password: pw, code: code || undefined } });
      if (r.accessToken) setAccessToken(r.accessToken);
      setPw(''); setCode(''); onDone?.();
    }, 'Theek hai. Agle kuch minute dobara nahi poocha jayega'); }}>
      <b>Tasdeeq</b> <span className="muted">Khaas tabdeeli se pehle apna password aur authenticator ka code likhein.</span>
      <div className="row"><input type="password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} style={{ maxWidth: 220 }} autoComplete="current-password" />
        <input placeholder="Authenticator code" value={code} onChange={(e) => setCode(e.target.value)} style={{ maxWidth: 180 }} inputMode="numeric" />
        {isDemo && <button type="button" className="btn secondary" onClick={async () => { setPw(DEMO_PASSWORD); setCode((await demoCode()) ?? ''); }}>Fill demo</button>}
        <button className="btn secondary" disabled={act.busy}>Tasdeeq karein</button></div>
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

/** Saving on the admin side. When the server wants the password again it is asked right there, and then the same change is made. */
export function useSave() {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [ok, setOk] = useState<string | null>(null), [wait, setWait] = useState<null | (() => void)>(null);
  // Good news leaves by itself, so it never sits on a button; an error stays until it is read.
  useEffect(() => { if (!ok) return; const t = setTimeout(() => setOk(null), 5000); return () => clearTimeout(t); }, [ok]);
  const run = async (fn: () => Promise<unknown>, done: string, after?: () => void): Promise<void> => {
    setBusy(true); setError(null); setOk(null);
    try { await fn(); setOk(done); after?.(); }
    catch (e) { if ((e as ApiError).code === 'reauth_required') setWait(() => () => { setWait(null); void run(fn, done, after); }); else setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const dialog: ReactNode = <>{wait && <div className="askback" role="dialog" aria-modal="true" aria-label="Tasdeeq"><div><ReauthBox onDone={wait} /><button type="button" className="btn ghost" onClick={() => setWait(null)}>Rehne dein</button></div></div>}
    {(error || ok) && <div className={`toast ${error ? 'err' : 'ok'}`} role={error ? 'alert' : 'status'}><span>{error ?? ok}</span><button type="button" aria-label="Band karein" onClick={() => { setError(null); setOk(null); }}>×</button></div>}</>;
  return { run, busy, dialog };
}
/** One big switch. */
export const Toggle = ({ on, label, disabled, onClick }: { on: boolean; label: string; disabled?: boolean; onClick: () => void }) =>
  <button type="button" role="switch" aria-checked={on} aria-label={label} className={`tgl${on ? ' on' : ''}`} disabled={disabled} onClick={onClick}><i /><span>{on ? 'On' : 'Off'}</span></button>;
