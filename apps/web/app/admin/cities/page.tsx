'use client';
import { useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { whereAmINow } from '@/lib/nearest';
import { Msg, useAction, useApi } from '@/components/ui';

type City = {
  id: string; slug: string; name_en: string; name_ur: string | null; launch_state: string; is_visible: boolean;
  province_name: string; district_name: string; approved_sellers: number; area_count: number;
  checkout_enabled: boolean; seller_registration: boolean; customer_registration: boolean; local_shopping: boolean;
  seller_self_delivery: boolean; latitude?: number | string | null; zahi_rider_service: boolean; store_pickup: boolean; nationwide_outbound: boolean; nationwide_inbound: boolean;
};
type Province = { id: string; name_en: string };
type District = { id: string; province_id: string; name_en: string };

/** A Google Maps link or "29.58, 72.23" → a point. */
const readPoint = (x: string) => { const m = x.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) ?? x.match(/(-?\d{1,2}\.\d{3,})\s*(?:,|%2C)\s*\+?(-?\d{1,3}\.\d{3,})/); return m ? { latitude: Number(m[1]), longitude: Number(m[2]) } : null; };
function PlaceOnMap({ name, has, busy, save }: { name: string; has: boolean; busy: boolean; save: (p: { latitude: number; longitude: number }) => void }) {
  const [open, setOpen] = useState(false), [txt, setTxt] = useState(''), [err, setErr] = useState('');
  const put = (p: { latitude: number; longitude: number } | null, bad: string) => { if (!p) { setErr(bad); return; } setErr(''); setOpen(false); setTxt(''); save({ latitude: Math.round(p.latitude * 1e6) / 1e6, longitude: Math.round(p.longitude * 1e6) / 1e6 }); };
  if (!open) return <button type="button" className="swmore" onClick={() => setOpen(true)}>{has ? 'Naqshe par hai, jagah badlein' : 'Naqshe par lagayein'}</button>;
  return <div className="stack mapset"><button type="button" className="btn" disabled={busy} onClick={async () => put(await whereAmINow(), 'Location nahi mili. Phone ki location on karein.')}>Main abhi {name} mein khara hoon</button>
    <div className="row"><input aria-label="Google Maps ka link" placeholder="Ya Google Maps se jagah ka number" value={txt} onChange={(e) => setTxt(e.target.value)} /><button type="button" className="btn ghost" disabled={busy || !txt} onClick={() => put(readPoint(txt), 'Is mein jagah nahi mili. Google Maps mein jagah par der tak dabayein, jo number aaye (29.58, 72.23) woh yahan likhein.')}>Lagayein</button></div>
    {err && <Msg error={err} />}</div>;
}
const LAUNCH: Record<string, string> = {
  coming_soon: 'Jald aa raha hai', pilot_preparation: 'Tayari', soft_launch: 'Khula (shuruaat)', active: 'Khula', paused: 'Ruka hua',
};
const SERVICES: [keyof City, string, string][] = [
  ['checkout_enabled', 'checkoutEnabled', 'Orders'],
  ['seller_registration', 'sellerRegistration', 'Nayi dukaanein'],
  ['customer_registration', 'customerRegistration', 'Naye gahak'],
  ['local_shopping', 'localShopping', 'Is sheher ki dukaanein'],
  ['seller_self_delivery', 'sellerSelfDelivery', 'Dukaan khud delivery kare'],
  ['store_pickup', 'storePickup', 'Dukaan se khud uthana'],
  ['zahi_rider_service', 'zahiRiderService', 'Zahi rider'],
  ['nationwide_inbound', 'nationwideInbound', 'Bahar se parcel aayein'],
  ['nationwide_outbound', 'nationwideOutbound', 'Bahar parcel jayein'],
];

function Switch({ on, onClick, label, busy }: { on: boolean; onClick: () => void; label?: string; busy?: boolean }) {
  return <button type="button" className={on ? 'btn' : 'btn ghost'} disabled={busy} onClick={onClick} aria-pressed={on}
    style={{ padding: '4px 10px', minWidth: 64 }}>{on ? 'On' : 'Off'}{label ? ` · ${label}` : ''}</button>;
}

/** Correct the name of one place, or take it off the list (asked twice on the page itself). */
function AreaEdit({ a, busy, save, remove }: { a: { name_en: string; name_ur: string | null }; busy: boolean; save: (b: { nameEn: string; nameUr: string }) => Promise<boolean>; remove: () => void }) {
  const [open, setOpen] = useState<'' | 'name' | 'gone'>(''), [en, setEn] = useState(a.name_en), [ur, setUr] = useState(a.name_ur ?? '');
  if (open === 'name') return <form className="row" style={{ marginTop: 8 }} onSubmit={(e) => { e.preventDefault(); void save({ nameEn: en.trim(), nameUr: ur.trim() }).then((ok) => { if (ok) setOpen(''); }); }}>
    <input aria-label="Naya naam (English)" value={en} minLength={2} required onChange={(e) => setEn(e.target.value)} /><input aria-label="Naya naam (Urdu)" dir="rtl" value={ur} onChange={(e) => setUr(e.target.value)} />
    <button className="btn sm" disabled={busy}>Save karein</button><button type="button" className="btn ghost sm" onClick={() => setOpen('')}>Rehne dein</button></form>;
  if (open === 'gone') return <div className="row" style={{ marginTop: 8 }}><span>{a.name_en} hata dein? Purane orders par asar nahi.</span><button type="button" className="btn ghost sm red" disabled={busy} onClick={remove}>Haan, hata dein</button><button type="button" className="btn ghost sm" onClick={() => setOpen('')}>Rehne dein</button></div>;
  return <div className="row" style={{ marginTop: 4 }}><button type="button" className="btn ghost sm" onClick={() => { setEn(a.name_en); setUr(a.name_ur ?? ''); setOpen('name'); }}>Naam badlein</button><button type="button" className="btn ghost sm red" onClick={() => setOpen('gone')}>Delete</button></div>;
}

function CityDetail({ city, onChanged }: { city: City; onChanged: () => void }) {
  const cats = useApi<{ categories: { id: string; name_en: string; name_ur: string | null; parent_id: string | null; enabled: boolean }[] }>(`/admin/cities/${city.id}/categories`, [city.id]);
  const areas = useApi<{ areas: { id: string; name_en: string; name_ur: string | null; kind: string; is_serviceable: boolean; latitude: number | string | null }[] }>(`/admin/cities/${city.id}/areas`, [city.id]);
  const [area, setArea] = useState({ nameEn: '', nameUr: '', kind: 'area' });
  const act = useAction();
  const patch = (body: Record<string, unknown>) => act.run(() => api(`/admin/cities/${city.id}`, { method: 'PATCH', body: { ...body, reason: 'Changed in Admin → Cities' } }), 'Saved').then(onChanged);
  return (
    <div className="stack citydetail">
      <Msg error={act.error ?? cats.error ?? areas.error} ok={act.ok} />
      <b>Mohalle ({areas.data?.areas.length ?? 0})</b>
      <p className="muted">Gahak order par apna mohalla chunta hai aur dukaan har mohalle ka charge alag rakh sakti hai. Jo mohalla naqshe par ho, woh gahak ki location se khud chun liya jata hai.</p>
      <form className="row" onSubmit={(e) => { e.preventDefault();
        act.run(() => api(`/admin/cities/${city.id}/areas`, { method: 'POST', body: { nameEn: area.nameEn, nameUr: area.nameUr || undefined, kind: area.kind } }), 'Mohalla shamil ho gaya')
          .then((r) => { if (r) { setArea({ nameEn: '', nameUr: '', kind: 'area' }); areas.reload(); onChanged(); } }); }}>
        <input placeholder="Mohalle ka naam (English)" value={area.nameEn} onChange={(e) => setArea({ ...area, nameEn: e.target.value })} required />
        <input placeholder="نام (اردو)" dir="rtl" value={area.nameUr} onChange={(e) => setArea({ ...area, nameUr: e.target.value })} />
        <button className="btn" disabled={act.busy}>Mohalla dalein</button>
      </form>
      {areas.data?.areas.map((a) => <div key={a.id} className="arearow"><div className="row between"><span>{a.name_en} {a.name_ur && <span dir="rtl" className="muted">{a.name_ur}</span>}</span><Switch on={a.is_serviceable} busy={act.busy}
        onClick={() => act.run(() => api(`/admin/cities/${city.id}/areas/${a.id}`, { method: 'PATCH', body: { isServiceable: !a.is_serviceable } }), 'Mehfooz').then(areas.reload)} /></div>
        <PlaceOnMap name={a.name_en} has={a.latitude != null} busy={act.busy} save={(p) => act.run(() => api(`/admin/cities/${city.id}/areas/${a.id}`, { method: 'PATCH', body: p }), `${a.name_en} naqshe par lag gaya`).then(areas.reload)} />
        <AreaEdit a={a} busy={act.busy} save={(b) => act.run(() => api(`/admin/cities/${city.id}/areas/${a.id}`, { method: 'PATCH', body: b }), 'Naam badal gaya').then((r) => { if (r) areas.reload(); return !!r; })}
          remove={() => act.run(() => api(`/admin/cities/${city.id}/areas/${a.id}`, { method: 'DELETE' }), `${a.name_en} hata diya`).then((r) => { if (r) { areas.reload(); onChanged(); } })} /></div>)}
      <details><summary>Aur settings</summary><div className="stack" style={{ marginTop: 12 }}>
        <b>Sheher naqshe par</b><PlaceOnMap name={city.name_en} has={city.latitude != null} busy={act.busy} save={(p) => patch(p)} />
        <b>Sahulatein</b><div className="row">{SERVICES.map(([col, key, label]) => <Switch key={key} on={!!city[col]} label={label} busy={act.busy} onClick={() => patch({ [key]: !city[col] })} />)}</div>
        <b>Haalat</b><select value={city.launch_state} onChange={(e) => patch({ launchState: e.target.value })}>{Object.entries(LAUNCH).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <b>Is sheher ki categories</b><div className="row">{cats.data?.categories.map((c) => <Switch key={c.id} on={c.enabled} label={c.name_en} busy={act.busy}
          onClick={() => act.run(() => api(`/admin/cities/${city.id}/categories/${c.id}`, { method: 'PUT', body: { enabled: !c.enabled } }), 'Mehfooz').then(cats.reload)} />)}</div></div></details>
    </div>
  );
}

function AddCity({ onAdded }: { onAdded: () => void }) {
  const geo = useApi<{ provinces: Province[]; districts: District[] }>('/admin/provinces');
  const [f, setF] = useState({ provinceId: '', districtId: '', nameEn: '', nameUr: '' });
  const act = useAction();
  const slug = f.nameEn.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return (
    <form className="card stack" style={{ maxWidth: 560 }} onSubmit={(e) => { e.preventDefault();
      act.run(() => api('/admin/cities', { method: 'POST', body: { districtId: f.districtId, slug, nameEn: f.nameEn, nameUr: f.nameUr || undefined } }), 'Sheher shamil ho gaya. Ab "Kholein" dabayein.')
        .then((r) => { if (r) { setF({ ...f, nameEn: '', nameUr: '' }); onAdded(); } }); }}>
      <b>Naya sheher ya qasba</b>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <select value={f.provinceId} onChange={(e) => setF({ ...f, provinceId: e.target.value, districtId: '' })} required style={{ maxWidth: 220 }}>
          <option value="">Province…</option>{geo.data?.provinces.map((p) => <option key={p.id} value={p.id}>{p.name_en}</option>)}</select>
        <select value={f.districtId} onChange={(e) => setF({ ...f, districtId: e.target.value })} required style={{ maxWidth: 220 }}>
          <option value="">District…</option>{geo.data?.districts.filter((d) => d.province_id === f.provinceId).map((d) => <option key={d.id} value={d.id}>{d.name_en}</option>)}</select>
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <input placeholder="City name (English)" value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value })} required style={{ maxWidth: 220 }} />
        <input placeholder="شہر کا نام (اردو)" dir="rtl" value={f.nameUr} onChange={(e) => setF({ ...f, nameUr: e.target.value })} style={{ maxWidth: 220 }} />
        <button className="btn secondary" disabled={act.busy || !slug}>Shamil karein</button>
      </div>
      <Msg error={act.error ?? geo.error} ok={act.ok} />
    </form>
  );
}

const isOpen = (c: City) => c.is_visible && ['soft_launch', 'active'].includes(c.launch_state) && c.checkout_enabled;
/** One tap opens a town with everything a customer and a shop there need; one tap closes it. Its data always stays. */
const OPEN = { isVisible: true, launchState: 'active', checkoutEnabled: true, sellerRegistration: true, customerRegistration: true, localShopping: true, sellerSelfDelivery: true };
const CLOSE = { isVisible: false, launchState: 'paused', checkoutEnabled: false, sellerRegistration: false };

export default function Cities() {
  const { data, error, reload } = useApi<{ cities: City[] }>('/admin/cities'), act = useAction();
  const [q, setQ] = useState(''), [prov, setProv] = useState(''), [open, setOpen] = useState<string | null>(null), [adding, setAdding] = useState(false);
  const all = data?.cities ?? [], provinces = useMemo(() => [...new Set((data?.cities ?? []).map((c) => c.province_name))].sort(), [data]);
  const t = q.trim().toLowerCase(), live = all.filter(isOpen);
  const found = all.filter((c) => (!prov || c.province_name === prov) && (!t || `${c.name_en} ${c.name_ur ?? ''} ${c.district_name}`.toLowerCase().includes(t)));
  const patch = (c: City, body: Record<string, unknown>, ok: string, ask?: string) => { if (ask && !confirm(ask)) return; act.run(() => api(`/admin/cities/${c.id}`, { method: 'PATCH', body: { ...body, reason: 'Admin: Sheher' } }), ok).then(reload); };
  const row = (c: City) => { const on = isOpen(c); return <article key={c.id} className="card cityrow">
    <div className="row between"><div><b>{c.name_en}</b> {c.name_ur && <span dir="rtl" className="muted">{c.name_ur}</span>}<small className="muted">{c.district_name}, {c.province_name}{c.approved_sellers ? `. ${c.approved_sellers} dukaanein` : ''}{c.area_count ? `. ${c.area_count} mohalle` : ''}</small></div>
      <button type="button" role="switch" aria-checked={on} className={`btn citysw${on ? ' on' : ''}`} disabled={act.busy} onClick={() => on
        ? patch(c, CLOSE, `${c.name_en} band ho gaya`, `${c.name_en} band kar dein? Gahak ko yeh sheher nazar nahi aayega aur naye order nahi aayenge. Data mehfooz rahega.`)
        : patch(c, OPEN, `${c.name_en} khul gaya`, `${c.name_en} khol dein? Yahan ke gahak order kar sakenge aur dukaandar darkhwast de sakenge.`)}>{on ? 'Khula hai' : 'Kholein'}</button></div>
    <button type="button" className="swmore" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>{open === c.id ? 'Band karein' : 'Mohalle aur tafseel'}</button>
    {open === c.id && <CityDetail city={c} onChanged={reload} />}
  </article>; };
  return (
    <div className="stack">
      <h1>Sheher</h1>
      <p className="muted">Har sheher ka apna button hai. Aik sheher kholne ya band karne se doosre par asar nahi parta.</p>
      <Msg error={error ?? act.error} ok={act.ok} />
      <h2>Khule sheher ({live.length})</h2>
      {live.map(row)}
      <h2>Aur sheher kholein</h2>
      <input type="search" className="bigsearch" aria-label="Sheher talash karein" placeholder="Sheher ya zila likhein" value={q} onChange={(e) => setQ(e.target.value)} />
      <select aria-label="Sooba" value={prov} onChange={(e) => setProv(e.target.value)}><option value="">Tamam soobe</option>{provinces.map((p) => <option key={p}>{p}</option>)}</select>
      {found.filter((c) => !isOpen(c)).slice(0, t || prov ? 60 : 12).map(row)}
      {!t && !prov && <p className="muted">Poora Pakistan shamil hai ({all.length} sheher). Upar naam likh kar dhoondein.</p>}
      <button type="button" className="btn ghost" onClick={() => setAdding(!adding)}>{adding ? 'Band karein' : 'List mein nahi? Naya sheher ya qasba dalein'}</button>
      {adding && <AddCity onAdded={reload} />}
    </div>
  );
}
