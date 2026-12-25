'use client';
// The first Super Admin of a fresh marketplace. The one-time code is in the part of the address after "#", which browsers never send to a server.
import Link from '@/components/Link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { PasswordInput } from '@/components/Auth';
import { Icon } from '@/components/icons';
import { Msg, useAction } from '@/components/ui';

export default function AdminSetup() {
  const [code, setCode] = useState<string | null>(null), [f, setF] = useState({ name: '', email: '', pw: '', pw2: '' }), [done, setDone] = useState(false), act = useAction();
  useEffect(() => setCode(decodeURIComponent(window.location.hash.slice(1))), []);
  if (code === null) return null;
  const differs = f.pw2.length > 0 && f.pw !== f.pw2;
  return <div className="adlogin"><div className="adcard" dir="ltr">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <div className="adbrand"><img src="/brand/logo-header.png" alt="" width={48} height={48} /><span><b>Zahi Bazaar</b><small>Naya admin account</small></span><Icon name="lock" /></div>
    {done ? <><p>Account ban gaya. Ab isi email aur password se andar jayein. Wahan authenticator ka QR code aayega, use phone se scan karna hai.</p><Link className="btn big wide" href="/admin/login">Andar jayein</Link></>
      : !code ? <p>Yeh page sirf us khaas link se khulta hai jo aap ko diya gaya hai.</p>
      : <form onSubmit={(e) => { e.preventDefault(); act.run(() => api('/auth/admin-setup', { method: 'POST', body: { code, fullName: f.name, email: f.email.trim(), password: f.pw } })).then((r) => { if (r) { setDone(true); window.history.replaceState(null, '', '/admin/setup'); } }); }}>
        <p className="hint">Yeh link sirf aik dafa chalta hai. Password kisi ko na batayein.</p>
        <label>Aap ka naam<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" required minLength={2} /></label>
        <label>Email<input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} type="email" autoComplete="username" autoCapitalize="none" required /></label>
        <label>Naya password (kam se kam 10 huroof)<PasswordInput value={f.pw} onChange={(v) => setF({ ...f, pw: v })} fresh /></label>
        <label>Wohi password dobara<PasswordInput value={f.pw2} onChange={(v) => setF({ ...f, pw2: v })} fresh /></label>
        <Msg error={differs ? 'Dono password aik jaise nahi' : act.error} />
        <button className="btn big wide" disabled={act.busy || differs || f.pw.length < 10 || !f.pw2}>Account banayein</button></form>}
  </div></div>;
}
