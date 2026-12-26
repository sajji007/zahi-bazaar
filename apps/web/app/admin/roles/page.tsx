'use client';
// Staff: who works here, adding somebody in three steps, and jobs of the owner's own making. The permission codes stay on the server; people read plain words.
import { useState } from 'react';
import { api } from '@/lib/api';
import { Icon } from '@/components/icons';
import { Msg, useAction, useApi } from '@/components/ui';
import { useSave } from '@/components/admin';

type Role = { code: string; name_en: string; description: string | null; is_system: boolean; requires_mfa: boolean; permissions: string[]; members: number; archived_at: string | null };
type Staff = { id: string; permissions: string[]; full_name: string; phone: string | null; email: string | null; mfa_enabled: boolean; last_login_at: string | null; roles: { code: string; name: string; mfa: boolean; cityId: string | null; city: string | null }[] };
type Person = { id: string; full_name: string; phone: string | null; email: string | null; status: string; shop_or_rider: boolean };
const SHOP_SIDE = ['customer', 'rider', 'seller_owner', 'seller_manager', 'seller_catalog', 'seller_delivery'];
const JOBS: Record<string, [string, string]> = {
  support_agent: ['Shikayat aur madad', 'Orders dekhna, gahak ki shikayat aur wapsi. Paisa aur settings nahi.'],
  admin_staff: ['Daftar ka staff', 'Orders, dukaan aur saman ki manzoori, banner, shikayat. Paisa aur settings nahi.'],
  city_manager: ['Sheher ka manager', 'Aik sheher ka poora kaam: dukaanein, riders, orders, hisaab.'],
  finance: ['Hisaab kitab', 'Commission, dukaan ki adaigi, refund aur report.'],
  super_admin: ['Poora admin', 'Aap ke barabar sab kuch, settings aur paisa bhi. Sirf bohat bharose wale ko dein.'],
};
const GROUPS: [string, [string, string][]][] = [
  ['Roz ka kaam', [['orders.view_all', 'Orders dekhna'], ['orders.manage', 'Order ki halat badalna'], ['shipments.manage', 'Rider aur courier lagana'], ['support.handle', 'Shikayat, wapsi, password ki madad'], ['reports.view', 'Report dekhna'], ['data.export', 'File utarna (Excel)'], ['data.import', 'File se data dalna']]],
  ['Dukaanein aur saman', [['sellers.view', 'Dukaanein dekhna'], ['sellers.verify', 'Dukaan manzoor ya band karna'], ['documents.view', 'Shanakhti card dekhna'], ['sellers.create', 'Nayi dukaan banana'], ['products.moderate', 'Saman manzoor karna'], ['sellers.manage_catalog', 'Dukaan ka saman badalna'], ['categories.manage', 'Categories'], ['riders.manage', 'Riders'], ['fraud.review', 'Dhoke ki jaanch']]],
  ['Mera Official Store', [['official_store.manage', 'Saman aur orders'], ['official_store.stock', 'Stock aur khareedari'], ['official_store.finance', 'Munafa aur kharcha']]],
  ['Paisa', [['finance.view', 'Hisaab dekhna'], ['settlements.manage', 'Dukaan ko adaigi'], ['refunds.approve', 'Refund manzoor karna'], ['finance.adjust.request', 'Hisaab mein tabdeeli maangna'], ['finance.adjust.approve', 'Hisaab ki tabdeeli manzoor karna'], ['commission.manage', 'Commission'], ['fees.manage', 'Fees'], ['coupons.manage', 'Coupons']]],
  ['Website', [['banners.manage', 'Banners'], ['website.manage', 'Homepage aur menu'], ['branding.manage', 'Rang aur logo'], ['pages.manage', 'Apne pages'], ['legal.manage', 'Policies'], ['seo.manage', 'Google ki maloomat'], ['config.rollback', 'Purani shakal wapas lana']]],
  ['Settings aur hifazat', [['settings.view', 'Settings dekhna'], ['settings.manage', 'Settings badalna'], ['features.manage', 'On/Off switches'], ['flags.manage', 'Purane switches'], ['city.manage', 'Sheher kholna ya band karna'], ['geo.manage', 'Ilaqay aur delivery zone'], ['couriers.manage', 'Courier'], ['audit.view', 'Kis ne kya badla'], ['trash.view', 'Trash dekhna'], ['trash.restore', 'Trash se wapas lana'], ['trash.purge', 'Hamesha ke liye mitana'], ['backups.view', 'Backup dekhna'], ['backups.manage', 'Backup banana'], ['system.health.view', 'System ka haal'], ['staff.manage', 'Staff rakhna aur hatana'], ['roles.manage', 'Apne kaam banana']]],
];
const LABEL = new Map(GROUPS.flatMap(([, x]) => x)), title = (r: { code: string; name_en?: string; name?: string }) => r.code.startsWith('person_') ? 'Apni ijazatein' : JOBS[r.code]?.[0] ?? r.name_en ?? r.name ?? r.code;
const seen = (d: string | null) => (d ? `Aakhri login ${new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' })}` : 'Abhi login nahi kiya');

type Groups = [string, [string, string][]][];
const SELF = 'self';   // "Khud chunein": ticks instead of a ready job
function Ticks({ groups, value, onChange }: { groups: Groups; value: string[]; onChange: (v: string[]) => void }) {
  return <>{groups.map(([g, items]) => <fieldset key={g}><legend>{g}</legend>{items.map(([c, l]) => <label key={c} className="ck"><input type="checkbox" checked={value.includes(c)} onChange={(e) => onChange(e.target.checked ? [...value, c] : value.filter((x) => x !== c))} /> {l}</label>)}</fieldset>)}</>;
}
/** Easy to read out: no 0/O, 1/l. */
const makePw = () => { const pick = (from: string, n: number) => [...crypto.getRandomValues(new Uint32Array(n))].map((x) => from[x % from.length]).join(''); return `${pick('ABCDEFGHJKMNPQRSTUVWXYZ', 1)}${pick('abcdefghjkmnpqrstuvwxyz', 5)}-${pick('23456789', 4)}`; };
export default function StaffPage() {
  const roles = useApi<{ roles: Role[]; permissions: { code: string; description: string }[] }>('/admin/roles'), list = useApi<{ me: string; staff: Staff[] }>('/admin/staff'), cities = useApi<{ cities: { id: string; name_en: string }[] }>('/cities');
  const find = useAction(), save = useSave(), [q, setQ] = useState(''), [who, setWho] = useState<Person | null>(null), [job, setJob] = useState(''), [city, setCity] = useState('');
  const [fresh1, setFresh1] = useState(true), [nw, setNw] = useState({ name: '', login: '', pw: '' }), [card, setCard] = useState<null | { name: string; login: string; pw: string; mfa: boolean }>(null), [pwFor, setPwFor] = useState<null | { id: string; pw: string }>(null), [copied, setCopied] = useState(false), [own1, setOwn1] = useState<string[]>([]), [tick, setTick] = useState<null | { id: string; perms: string[] }>(null);
  const [edit, setEdit] = useState<null | { code: string | null; name: string; perms: string[] }>(null);
  const jobs = (roles.data?.roles ?? []).filter((r) => !SHOP_SIDE.includes(r.code) && !r.code.startsWith('person_') && !r.archived_at), order = Object.keys(JOBS), sorted = [...jobs].sort((a, b) => (order.indexOf(a.code) + 1 || 4.5) - (order.indexOf(b.code) + 1 || 4.5));
  const own = jobs.filter((r) => !r.is_system), chosen = jobs.find((r) => r.code === job), reload = () => { roles.reload(); list.reload(); };
  const create = () => { if (!chosen && !(job === SELF && own1.length)) return; if (job === 'super_admin' && !confirm(`${nw.name} ko aap ke barabar poora ikhtiyar milega, paisa aur settings bhi. Pakka?`)) return;
    let mfaNow = false; void save.run(() => api<{ needsAuthenticator: boolean }>('/admin/staff', { method: 'POST', body: { fullName: nw.name, login: nw.login.trim(), password: nw.pw, ...(job === SELF ? { permissions: own1 } : { roleCode: job }), cityId: city || null } }).then((r) => { mfaNow = r.needsAuthenticator; }), `${nw.name} ab staff mein hai`, () => { setCard({ ...nw, login: nw.login.trim(), mfa: mfaNow }); setOwn1([]); setCopied(false); setNw({ name: '', login: '', pw: '' }); setJob(''); setCity(''); reload(); }); };
  const note = card && `Zahi Bazaar staff login\nPata: ${window.location.origin}/admin/login\nLogin: ${card.login}\nPassword: ${card.pw}${card.mfa ? '\nPehli dafa apne phone par Google Authenticator app se QR code scan karein.' : ''}`;
  const add = () => { if (!who || !chosen) return; if (job === 'super_admin' && !confirm(`${who.full_name} ko aap ke barabar poora ikhtiyar milega, paisa aur settings bhi. Pakka?`)) return;
    void save.run(() => api(`/admin/staff/${who.id}/roles`, { method: 'POST', body: { roleCode: job, cityId: city || null } }), `${who.full_name} ab staff mein hai`, () => { setWho(null); setQ(''); setJob(''); setCity(''); reload(); }); };
  const take = (s: Staff, r: Staff['roles'][number]) => { if (confirm(`${s.full_name} se "${title(r)}" wapas lein? Woh foran logout ho jayega.`)) void save.run(() => api(`/admin/staff/${s.id}/roles`, { method: 'POST', body: { roleCode: r.code, cityId: r.cityId, remove: true } }), 'Kaam wapas le liya', reload); };
  const fresh = (s: Staff) => { if (confirm(`${s.full_name} ka authenticator dobara lagwayein? Agle login par naya QR code aayega. Yeh sirf tab karein jab phone gum ya kharab ho.`)) void save.run(() => api(`/admin/staff/${s.id}/new-authenticator`, { method: 'POST' }), 'Agle login par naya QR code aayega', reload); };
  const store = () => { if (!edit) return; const name = edit.name.trim(), code = `job_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'kaam'}_${Date.now().toString(36).slice(-4)}`;
    void save.run(() => (edit.code ? api(`/admin/roles/${edit.code}`, { method: 'PATCH', body: { nameEn: name, permissions: edit.perms } }) : api('/admin/roles', { method: 'POST', body: { code, nameEn: name, permissions: edit.perms } })), 'Kaam mehfooz ho gaya', () => { setEdit(null); reload(); }); };
  const drop = (r: Role) => { if (confirm(`"${r.name_en}" khatam karein? ${r.members ? `${r.members} log is ki ijazat kho denge.` : ''}`)) void save.run(() => api(`/admin/roles/${r.code}`, { method: 'PATCH', body: { archived: true } }), 'Kaam khatam', () => { setEdit(null); reload(); }); };
  const extra = (roles.data?.permissions ?? []).filter((p) => !LABEL.has(p.code)).map((p) => [p.code, p.description] as [string, string]), groups: Groups = [...GROUPS, ...(extra.length ? [['Aur', extra] as Groups[number]] : [])];
  const picker = <>
        <div className="jobs" role="radiogroup" aria-label="Kaam">{sorted.map((r) => <button key={r.code} type="button" role="radio" aria-checked={job === r.code} className={job === r.code ? 'on' : ''} onClick={() => setJob(r.code)}><b>{title(r)}</b><small>{JOBS[r.code]?.[1] ?? r.permissions.map((p) => LABEL.get(p) ?? p).join(', ')}</small></button>)}{fresh1 && <button type="button" role="radio" aria-checked={job === SELF} className={job === SELF ? 'on' : ''} onClick={() => setJob(SELF)}><b>Khud chunein</b><small>Aik aik ijazat par tick lagayein</small></button>}</div>
        {(job === 'city_manager' || (chosen && !chosen.is_system)) && <label>{job === 'city_manager' ? 'Kaun sa sheher' : 'Sirf aik sheher (zaroori nahi)'}<select value={city} onChange={(e) => setCity(e.target.value)}><option value="">{job === 'city_manager' ? 'Chunein' : 'Tamam sheher'}</option>{cities.data?.cities.map((c) => <option key={c.id} value={c.id}>{c.name_en}</option>)}</select></label>}
  </>;
  return <div className="stack staffpage">{save.dialog}
    <h1 style={{ margin: 0 }}>Staff</h1><Msg error={roles.error ?? list.error} />
    <div className="card stack"><h2>Naya staff rakhein</h2>
      <div className="seg" role="group" aria-label="Account"><button type="button" className={fresh1 ? 'on' : ''} aria-pressed={fresh1} onClick={() => { setFresh1(true); setWho(null); setJob(''); }}>Naya account banayein</button><button type="button" className={fresh1 ? '' : 'on'} aria-pressed={!fresh1} onClick={() => { setFresh1(false); setCard(null); setJob(''); }}>Account pehle se hai</button></div>
      {fresh1 && card && <div className="alert ok stack readylogin"><b>{card.name} ka login tayyar hai. Yeh usay de dein:</b><p dir="ltr" style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere', margin: '8px 0' }}>{note}</p>
        <p style={{ margin: '0 0 8px' }}>Password yahan dobara nazar nahi aayega.</p><div className="row"><button type="button" className="btn sm" onClick={() => { navigator.clipboard?.writeText(note!).then(() => setCopied(true)).catch(() => {}); }}>{copied ? 'Copy ho gaya' : 'Copy karein'}</button><button type="button" className="btn ghost sm" onClick={() => setCard(null)}>Theek hai</button></div></div>}
      {fresh1 && !card && <form className="stack" onSubmit={(e) => { e.preventDefault(); create(); }}>
        <label>Staff ka naam<input required minLength={2} maxLength={80} value={nw.name} onChange={(e) => setNw({ ...nw, name: e.target.value })} autoComplete="off" /></label>
        <label>Staff ka mobile number ya email<input required minLength={5} dir="ltr" value={nw.login} onChange={(e) => setNw({ ...nw, login: e.target.value })} autoComplete="off" autoCapitalize="none" /></label>
        <label htmlFor="staffpw">Password</label><div className="row" style={{ marginTop: -8 }}><input id="staffpw" required minLength={8} maxLength={128} dir="ltr" value={nw.pw} onChange={(e) => setNw({ ...nw, pw: e.target.value })} autoComplete="off" autoCapitalize="none" style={{ maxWidth: 240 }} /><button type="button" className="btn ghost sm" onClick={() => setNw({ ...nw, pw: makePw() })}>Khud bana do</button></div>
        <p className="hint" style={{ margin: '6px 0 12px' }}>Kam se kam 8, huroof aur hindse dono. Apna password staff ko kabhi na dein.</p>
        <b>Kya kaam dena hai?</b>{picker}{job === SELF && <Ticks groups={groups} value={own1} onChange={setOwn1} />}{chosen?.requires_mfa && <p className="muted" style={{ margin: 0 }}>Pehli dafa login par us ki screen par QR code aayega. Woh apne phone ki Google Authenticator app se scan kare. Aap wala authenticator us se alag hai.</p>}
        <div><button className="btn" disabled={save.busy || (job === SELF ? !own1.length : !chosen) || (job === 'city_manager' && !city)}>Account banayein</button></div></form>}
      {!fresh1 && <><p className="muted" style={{ margin: 0 }}>Uska mobile number ya email likhein jis se zahi.pk par account bana hai.</p>
      <form className="row" onSubmit={(e) => { e.preventDefault(); setWho(null); void find.run(async () => { setWho((await api<{ person: Person }>(`/admin/staff/find?q=${encodeURIComponent(q.trim())}`)).person); }); }}>
        <input aria-label="Mobile number ya email" placeholder="0300 1234567 ya email" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 300 }} /><button className="btn" disabled={find.busy || q.trim().length < 5}>Dhoondein</button></form><Msg error={find.error} /></>}
      {who && <div className="row"><Icon name="user" /><span className="staffone"><b>{who.full_name}</b><small>{[who.phone, who.email].filter(Boolean).join(', ')}</small></span></div>}
      {who && who.id === list.data?.me && <div className="alert err">Yeh aap ka apna account hai.</div>}
      {who?.shop_or_rider && <div className="alert err">Yeh account kisi dukaan ya rider ka hai. Staff ke liye alag number ya email se naya account banwayein.</div>}
      {who && !who.shop_or_rider && who.id !== list.data?.me && <><b>Kya kaam dena hai?</b>
        {picker}
        {chosen && <p className="muted" style={{ margin: 0 }}>Woh zahi.pk/admin/login par apne isi number ya email aur password se andar aayega{chosen.requires_mfa ? '. Pehli dafa Google Authenticator ka QR code scan karna hoga' : ''}. Yeh account phir khareedari ke liye login nahi hoga.</p>}
        <div><button type="button" className="btn" disabled={save.busy || !chosen || (job === 'city_manager' && !city)} onClick={add}>Staff mein shamil karein</button></div></>}
    </div>
    <div className="card stack"><h2>Aap ka staff ({list.data?.staff.length ?? 0})</h2>
      {list.data?.staff.map((s) => <div key={s.id} className="addr stack staffone"><div><b>{s.full_name}</b>{s.id === list.data!.me && <span className="badge gray">Aap</span>}<small>{[s.phone, s.email].filter(Boolean).join(', ')}</small><small>{seen(s.last_login_at)}</small></div>
        {s.roles.map((r) => <div key={r.code + r.cityId} className="row between"><span className="badge green">{title(r)}{r.city ? `, ${r.city}` : ''}</span>{s.id !== list.data!.me && <button type="button" className="btn ghost sm" disabled={save.busy} onClick={() => take(s, r)}>Kaam wapas lein</button>}</div>)}
        {s.id !== list.data!.me && !s.roles.some((r) => r.code === 'super_admin') && (tick?.id === s.id
          ? <form className="stack" onSubmit={(e) => { e.preventDefault(); void save.run(() => api(`/admin/staff/${s.id}/permissions`, { method: 'PUT', body: { permissions: tick.perms } }), `${s.full_name} ki ijazatein badal gayin`, () => { setTick(null); reload(); }); }}><b>{s.full_name} kya kya kar sakta hai?</b>
            <Ticks groups={groups} value={tick.perms} onChange={(perms) => setTick({ id: s.id, perms })} /><p className="hint" style={{ margin: 0 }}>Mehfooz karte hi woh logout hoga aur agle login se yeh ijazatein chalengi. Paisa, dukaan ki manzoori, shanakhti card, settings aur staff ki ijazat ho to authenticator lagega.</p>
            <div className="row"><button className="btn sm" disabled={save.busy || !tick.perms.length}>Mehfooz karein</button><button type="button" className="btn ghost sm" onClick={() => setTick(null)}>Rehne dein</button></div></form>
          : <div><small>{s.permissions.map((x) => LABEL.get(x) ?? x).join(', ')}</small><button type="button" className="btn ghost sm" onClick={() => setTick({ id: s.id, perms: s.permissions })}>Ijazatein badlein (tick)</button></div>)}
        {s.id !== list.data!.me && (pwFor?.id === s.id ? <form className="row" onSubmit={(e) => { e.preventDefault(); void save.run(() => api(`/admin/staff/${s.id}/password`, { method: 'POST', body: { password: pwFor.pw } }), 'Naya password lag gaya. Staff ko bata dein', () => setPwFor(null)); }}>
          <input aria-label="Naya password" required minLength={8} maxLength={128} dir="ltr" value={pwFor.pw} onChange={(e) => setPwFor({ id: s.id, pw: e.target.value })} autoComplete="off" autoCapitalize="none" style={{ maxWidth: 200 }} /><button className="btn sm" disabled={save.busy}>Mehfooz karein</button><button type="button" className="btn ghost sm" onClick={() => setPwFor(null)}>Rehne dein</button></form>
          : <div><button type="button" className="btn ghost sm" onClick={() => setPwFor({ id: s.id, pw: makePw() })}>Password bhool gaya? Naya lagayein</button></div>)}
        {s.id !== list.data!.me && s.mfa_enabled && <div><button type="button" className="btn ghost sm" disabled={save.busy} onClick={() => fresh(s)}>Phone gum? Naya authenticator</button></div>}</div>)}
    </div>
    <div className="card stack"><div className="row between"><h2>Apne banaye kaam</h2>{!edit && <button type="button" className="btn ghost" onClick={() => setEdit({ code: null, name: '', perms: [] })}>+ Naya kaam</button>}</div>
      <p className="muted" style={{ margin: 0 }}>Upar wale paanch kaam aam taur par kaafi hain. Kisi ko sirf chand cheezein dikhani hon to apna kaam banayein.</p>
      {!edit && own.map((r) => <div key={r.code} className="row between addr"><span><b>{r.name_en}</b><small>{r.permissions.map((p) => LABEL.get(p) ?? p).join(', ')}</small><small>{r.members} log</small></span><button type="button" className="btn ghost sm" onClick={() => setEdit({ code: r.code, name: r.name_en, perms: r.permissions })}>Badlein</button></div>)}
      {edit && <form className="stack" onSubmit={(e) => { e.preventDefault(); store(); }}><label>Kaam ka naam<input required minLength={2} maxLength={60} placeholder="Jaise Order wala" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
        <Ticks groups={groups} value={edit.perms} onChange={(perms) => setEdit({ ...edit, perms })} />
        <div className="row"><button className="btn" disabled={save.busy || edit.name.trim().length < 2 || !edit.perms.length}>Mehfooz karein</button><button type="button" className="btn ghost" onClick={() => setEdit(null)}>Rehne dein</button>
          {edit.code && <button type="button" className="btn ghost" disabled={save.busy} onClick={() => drop(own.find((r) => r.code === edit.code)!)}>Yeh kaam khatam karein</button>}</div></form>}
    </div>
  </div>;
}
