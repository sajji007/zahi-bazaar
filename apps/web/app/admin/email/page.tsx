'use client';
// Which company sends our emails (one at a time), and the keys for "Continue with Google". A key is written once and never shown again;
// switching on first tries it for real.
import { useState } from 'react';
import { api } from '@/lib/api';
import { Msg, useApi } from '@/components/ui';
import { Toggle, useSave } from '@/components/admin';
import { Icon } from '@/components/icons';

type Saved = { code: string; enabled: boolean; publicId: string | null; testedAt: string | null };
type Co = { code: string; name: string; color: string; note: string; id?: string; secret: string; site: string; steps: string[] };
const MAIL: Co[] = [
  { code: 'resend', name: 'Resend', color: '#D9CCFF', note: 'Pilot ke liye. Muft: roz 100, mahine ki 3,000.', secret: 'API key (re_ se shuru)', site: 'https://resend.com/api-keys',
    steps: ['resend.com par muft account banayein.', 'Domains mein zahi.pk dalein aur uske records Cloudflare mein lagayein. "Verified" ka intezar karein.', 'API Keys mein "Create API key" dabayein. Ijazat "Sending access" chunein.', 'Key copy kar ke neeche dalein. Woh dobara nazar nahi aati.'] },
  { code: 'cloudflare', name: 'Cloudflare', color: '#FFD12E', note: '$5 wale plan ke sath. Mahine ki 3,000 shamil.', id: 'Account ID (32 huroof)', secret: 'API token', site: 'https://dash.cloudflare.com/profile/api-tokens',
    steps: ['Pehle Cloudflare ka $5 Workers plan chalu ho.', 'Compute, phir Email Service, phir Email Sending mein "Onboard Domain" se zahi.pk chunein.', 'API Tokens mein naya token banayein, ijazat "Email Sending: Edit".', 'Account ID Workers ke page par daayen taraf hoti hai. Dono neeche dalein.'] },
  { code: 'brevo', name: 'Brevo', color: '#BDF0D2', note: 'Muft: roz 300, magar email ke neeche un ka naam aata hai.', secret: 'API key (xkeysib- se shuru)', site: 'https://app.brevo.com/settings/keys/api',
    steps: ['brevo.com par account banayein.', 'Senders and Domains mein zahi.pk dal kar tasdeeq karein.', 'SMTP and API mein nayi API key banayein aur neeche dalein.'] },
  { code: 'mailjet', name: 'Mailjet', color: '#C6E6FF', note: 'Muft: roz 200, mahine ki 6,000.', id: 'API key', secret: 'Secret key', site: 'https://app.mailjet.com/account/apikeys',
    steps: ['mailjet.com par account banayein.', 'Sender domains mein zahi.pk dal kar tasdeeq karein.', 'API key management se dono keys neeche dalein.'] },
];
const GOOGLE: Co = { code: 'google', name: 'Google se login', color: '#FFC3DC', note: 'Muft. On hote hi login par "Continue with Google" aa jayega.', id: 'Client ID', secret: 'Client secret', site: 'https://console.cloud.google.com/auth/clients',
  steps: ['Google Cloud mein naya project "Zahi Bazaar" banayein.', 'Branding mein naam, apni email aur domain zahi.pk likhein.', 'Audience mein "External" chunein aur "Publish app" dabayein.', 'Clients mein "Create client", qisam "Web application".', 'Authorised redirect URI mein bilkul yeh likhein: https://zahi.pk/login/google', 'Client ID aur Client secret neeche dalein. Secret dobara nazar nahi aata.'] };

function Company({ co, s, save, onDone, to }: { co: Co; s?: Saved; save: ReturnType<typeof useSave>; onDone: () => void; to: string | null }) {
  const [open, setOpen] = useState(false), [id, setId] = useState(''), [key, setKey] = useState(''), mail = co.code !== 'google';
  const put = () => void save.run(() => api(`/admin/outside/${co.code}`, { method: 'PUT', body: { publicId: co.id ? id.trim() : undefined, secret: key.trim() } }), `${co.name}: key mehfooz. Ab On karein`, () => { setId(''); setKey(''); setOpen(false); onDone(); });
  const flip = () => void save.run(() => api(`/admin/outside/${co.code}/switch`, { method: 'POST', body: { on: !s!.enabled } }), s!.enabled ? `${co.name}: Off` : mail ? `${co.name}: On. Test email ${to} par bheji hai, dekh lein` : `${co.name}: On`, onDone);
  const drop = () => { if (confirm(`${co.name} ki key mita dein? Dobara chalane ke liye nayi key dalni hogi.`)) void save.run(() => api(`/admin/outside/${co.code}`, { method: 'DELETE' }), 'Key mit gayi', onDone); };
  return <section className="swgroup" data-service={co.code}><header style={{ background: co.color }}><Icon name={mail ? 'chat' : 'user'} size={26} /><div><h2>{co.name}</h2><small>{co.note}</small></div>{s?.enabled && <span className="badge green">Chal raha hai</span>}</header>
    <div className="swlist"><div className="sw"><div className="swrow"><div><b>{s ? (s.enabled ? 'On' : 'Key mehfooz hai') : 'Key abhi nahi dali'}</b>{s && !s.enabled && mail && <small>On karte hi pehle aap ko test email jayegi. Na jaye to On nahi hoga.</small>}{s?.publicId && <small dir="ltr" style={{ overflowWrap: 'anywhere' }}>{s.publicId}</small>}</div>
      <Toggle on={!!s?.enabled} label={co.name} disabled={save.busy || !s} onClick={flip} /></div></div>
      {open ? <form className="stack" style={{ padding: '6px 0 12px' }} onSubmit={(e) => { e.preventDefault(); put(); }}>
        <ol className="keysteps">{co.steps.map((x) => <li key={x}>{x}</li>)}</ol><p style={{ margin: 0 }}><a className="btn ghost sm" href={co.site} target="_blank" rel="noopener noreferrer">{co.name === 'Google se login' ? 'Google Cloud' : co.name} kholein</a></p>
        {co.id && <label>{co.id}<input required minLength={8} dir="ltr" value={id} onChange={(e) => setId(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} /></label>}
        <label>{co.secret}<input required minLength={8} type="password" dir="ltr" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="new-password" /></label>
        <p className="hint" style={{ margin: 0 }}>Key sirf yahan dalein. Kisi ko WhatsApp ya chat mein na bhejein.</p>
        <div className="row"><button className="btn sm" disabled={save.busy}>Key mehfooz karein</button><button type="button" className="btn ghost sm" onClick={() => setOpen(false)}>Rehne dein</button></div></form>
        : <div className="row" style={{ padding: '4px 0 12px' }}><button type="button" className="btn ghost sm" onClick={() => setOpen(true)}>{s ? 'Nayi key dalein' : 'Key kaise milegi aur dalna'}</button>{s && !s.enabled && <button type="button" className="btn ghost sm" disabled={save.busy} onClick={drop}>Key mitayein</button>}</div>}
    </div></section>;
}
export default function EmailAdmin() {
  const q = useApi<{ from: string; to: string | null; services: Saved[] }>('/admin/outside'), save = useSave(), [from, setFrom] = useState<string | null>(null), of = (c: string) => q.data?.services.find((s) => s.code === c), on = MAIL.find((m) => of(m.code)?.enabled);
  return <div className="stack switches"><h1>Email aur Google</h1>{save.dialog}<Msg error={q.error} />
    {q.data && <><div className={`alert ${on ? 'ok' : 'info'}`}>{on ? <>Email ab <b>{on.name}</b> se ja rahi hai. Password bhoolne par gahak ko code email par milega.</> : 'Abhi koi email service On nahi. Password bhoolne wale ko code aap khud dete hain.'}</div>
      <h2 style={{ marginBottom: 0 }}>Email kis se jaye</h2><p className="muted" style={{ margin: 0 }}>Aik waqt mein aik hi chalti hai. Doosri On karein to pehli khud Off ho jati hai.</p>
      {MAIL.map((co) => <Company key={co.code} co={co} s={of(co.code)} save={save} onDone={q.reload} to={q.data!.to} />)}
      <form className="card stack" onSubmit={(e) => { e.preventDefault(); void save.run(() => api('/admin/outside/from', { method: 'PUT', body: { email: from ?? q.data!.from } }), 'Pata mehfooz', () => { setFrom(null); q.reload(); }); }}><label>Email kis pate se aaye<input type="email" required dir="ltr" value={from ?? q.data.from} onChange={(e) => setFrom(e.target.value)} /></label>
        <p className="hint" style={{ margin: 0 }}>zahi.pk wala pata hi rakhein, warna email spam mein ja sakti hai.</p>{from !== null && from !== q.data.from && <div><button className="btn sm" disabled={save.busy}>Mehfooz karein</button></div>}</form>
      <h2 style={{ marginBottom: 0 }}>Login</h2><Company co={GOOGLE} s={of('google')} save={save} onDone={q.reload} to={null} /></>}
  </div>;
}
