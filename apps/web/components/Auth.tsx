'use client';
// Shared parts of the account pages: the frame, a password box that can be shown, and the two-step check.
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

export function CodeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <input className="otp" dir="ltr" inputMode="numeric" maxLength={6} autoComplete="one-time-code" placeholder="••••••" value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))} required />;
}
export const safePath = (next: string | null, or = '/') => (next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : or);
