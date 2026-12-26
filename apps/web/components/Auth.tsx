'use client';
// Shared parts of the account pages: the frame, a password box that can be shown, and the two-step check.
import { useConfig } from '@/lib/flags';
import { googleReady, toGoogle } from '@/lib/google';
import { useState, type ReactNode } from 'react';
import { useI18n } from '@/lib/i18n';
import { Icon } from './icons';

export function AuthFrame({ title, sub, children }: { title: string; sub?: ReactNode; children: ReactNode }) {
  const ur = useI18n().locale === 'ur';
  return <div className="auth"><aside className="auth-side" aria-hidden>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="/brand/logo-header.png" alt="" width={56} height={56} /><b>{ur ? 'اپنے شہر کا بازار، آپ کے گھر تک' : 'Your city’s bazaar, at your door'}</b>
    <ul><li><Icon name="cash" />{ur ? 'سامان ملنے پر ادائیگی' : 'Pay when it arrives'}</li><li><Icon name="truck" />{ur ? 'ہر آرڈر کی خبر' : 'Follow every order'}</li><li><Icon name="shop" />{ur ? 'آپ کے شہر کی دکانیں' : 'Shops from your own city'}</li></ul></aside>
    <div className="auth-main"><h1>{title}</h1>{sub && <p className="muted">{sub}</p>}{children}</div></div>;
}

export function PasswordInput({ value, onChange, fresh }: { value: string; onChange: (v: string) => void; fresh?: boolean }) {
  const ur = useI18n().locale === 'ur', [show, setShow] = useState(false);
  return <span className="pwbox"><input type={show ? 'text' : 'password'} dir="ltr" value={value} onChange={(e) => onChange(e.target.value)} required minLength={fresh ? 8 : 1} maxLength={128}
    autoComplete={fresh ? 'new-password' : 'current-password'} /><button type="button" onClick={() => setShow(!show)} aria-pressed={show}>{show ? (ur ? 'چھپائیں' : 'Hide') : (ur ? 'دکھائیں' : 'Show')}</button></span>;
}

/** Ticked: this phone stays logged in. Not ticked: nothing is kept, the login ends when the app or window is closed. The password itself is never stored. */
export function RememberTick({ on, set, roman }: { on: boolean; set: (v: boolean) => void; roman?: boolean }) {
  const ur = useI18n().locale === 'ur' && !roman;
  return <label className="remember"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /><span><b>{roman ? 'Login yaad rakhein' : ur ? 'لاگ اِن یاد رکھیں' : 'Keep me logged in'}</b>
    <small>{roman ? 'Sirf apne phone par tick karein. Tick na ho to band karte hi login khatam.' : ur ? 'صرف اپنے فون پر۔ ٹِک نہ ہو تو بند کرتے ہی لاگ اِن ختم۔' : 'Only on your own phone. Without it the login ends when you close this.'}</small></span></label>;
}

/** Shown only when the owner has switched Google login on and its keys are on the server. */
export function GoogleButton({ next, keep = true, reference }: { next: string; keep?: boolean; reference?: string }) {
  const ur = useI18n().locale === 'ur', cfg = useConfig(), [busy, setBusy] = useState(false);
  if (!googleReady(cfg)) return null;
  return <><button type="button" className="btn big ghost wide googlebtn" disabled={busy} onClick={() => { setBusy(true); toGoogle(cfg!, { next, keep, ref: reference || undefined }).catch(() => setBusy(false)); }}>{ur ? 'گوگل سے جاری رکھیں' : 'Continue with Google'}</button><div className="or"><span>{ur ? 'یا' : 'or'}</span></div></>;
}

export function CodeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <input className="otp" dir="ltr" inputMode="numeric" maxLength={6} autoComplete="one-time-code" placeholder="••••••" value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))} required />;
}
export const safePath = (next: string | null, or = '/') => (next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : or);
