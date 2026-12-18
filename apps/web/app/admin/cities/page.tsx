'use client';
import { Fragment, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';

type City = {
  id: string; slug: string; name_en: string; name_ur: string | null; launch_state: string; is_visible: boolean;
  province_name: string; district_name: string; approved_sellers: number; area_count: number;
  checkout_enabled: boolean; seller_registration: boolean; customer_registration: boolean; local_shopping: boolean;
  seller_self_delivery: boolean; zahi_rider_service: boolean; store_pickup: boolean; nationwide_outbound: boolean; nationwide_inbound: boolean;
};
type Province = { id: string; name_en: string };
type District = { id: string; province_id: string; name_en: string };

const LAUNCH: Record<string, string> = {
  coming_soon: 'Coming soon', pilot_preparation: 'Pilot preparation', soft_launch: 'Soft launch (open)', active: 'Active (open)', paused: 'Paused',
};
const SERVICES: [keyof City, string, string][] = [
  ['checkout_enabled', 'checkoutEnabled', 'Orders (checkout)'],
  ['seller_registration', 'sellerRegistration', 'New sellers can sign up'],
  ['customer_registration', 'customerRegistration', 'New customers can sign up'],
  ['local_shopping', 'localShopping', 'Local shops of this city'],
  ['seller_self_delivery', 'sellerSelfDelivery', 'Shop delivers itself'],
  ['store_pickup', 'storePickup', 'Pick up from shop'],
  ['zahi_rider_service', 'zahiRiderService', 'Zahi rider delivery'],
  ['nationwide_inbound', 'nationwideInbound', 'Receive parcels from other cities'],
  ['nationwide_outbound', 'nationwideOutbound', 'Send parcels to other cities'],
];

function Switch({ on, onClick, label, busy }: { on: boolean; onClick: () => void; label?: string; busy?: boolean }) {
  return <button type="button" className={on ? 'btn' : 'btn ghost'} disabled={busy} onClick={onClick} aria-pressed={on}
    style={{ padding: '4px 10px', minWidth: 64 }}>{on ? 'On' : 'Off'}{label ? ` · ${label}` : ''}</button>;
}

function CityDetail({ city, onChanged }: { city: City; onChanged: () => void }) {
  const cats = useApi<{ categories: { id: string; name_en: string; name_ur: string | null; parent_id: string | null; enabled: boolean }[] }>(`/admin/cities/${city.id}/categories`, [city.id]);
  const areas = useApi<{ areas: { id: string; name_en: string; name_ur: string | null; kind: string; is_serviceable: boolean }[] }>(`/admin/cities/${city.id}/areas`, [city.id]);
  const [area, setArea] = useState({ nameEn: '', nameUr: '', kind: 'area' });
  const act = useAction();
  const patch = (body: Record<string, unknown>) => act.run(() => api(`/admin/cities/${city.id}`, { method: 'PATCH', body: { ...body, reason: 'Changed in Admin → Cities' } }), 'Saved').then(onChanged);
  return (
    <div className="card stack" style={{ background: '#f8faff' }}>
      <h3 style={{ margin: 0 }}>{city.name_en} {city.name_ur && <span dir="rtl" className="muted">{city.name_ur}</span>}</h3>
      <Msg error={act.error ?? cats.error ?? areas.error} ok={act.ok} />
      <b>Services in this city</b>
      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
        {SERVICES.map(([col, key, label]) => <Switch key={key} on={!!city[col]} label={label} busy={act.busy} onClick={() => patch({ [key]: !city[col] })} />)}
      </div>
      <p className="muted" style={{ margin: 0 }}>Orders work only when the city is shown, its launch state is Soft launch or Active, and Orders (checkout) is On.</p>

      <b>Categories offered in this city</b>
      <p className="muted" style={{ margin: 0 }}>A category that is Off here is hidden from customers in this city, and sellers here cannot add products to it.</p>
      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
        {cats.data?.categories.map((c) => (
          <Switch key={c.id} on={c.enabled} label={c.name_en} busy={act.busy}
            onClick={() => act.run(() => api(`/admin/cities/${city.id}/categories/${c.id}`, { method: 'PUT', body: { enabled: !c.enabled } }), 'Saved').then(cats.reload)} />
        ))}
      </div>

      <b>Areas and mohallas ({areas.data?.areas.length ?? 0})</b>
      <p className="muted" style={{ margin: 0 }}>Customers pick their area at checkout, and shops choose which areas they deliver to.</p>
      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
        {areas.data?.areas.map((a) => (
          <Switch key={a.id} on={a.is_serviceable} label={a.name_en} busy={act.busy}
            onClick={() => act.run(() => api(`/admin/cities/${city.id}/areas/${a.id}`, { method: 'PATCH', body: { isServiceable: !a.is_serviceable } }), 'Saved').then(areas.reload)} />
        ))}
      </div>
      <form className="row" style={{ flexWrap: 'wrap', gap: 8 }} onSubmit={(e) => { e.preventDefault();
        act.run(() => api(`/admin/cities/${city.id}/areas`, { method: 'POST', body: { nameEn: area.nameEn, nameUr: area.nameUr || undefined, kind: area.kind } }), 'Area added')
          .then((r) => { if (r) { setArea({ nameEn: '', nameUr: '', kind: 'area' }); areas.reload(); onChanged(); } }); }}>
        <input placeholder="New area (English)" value={area.nameEn} onChange={(e) => setArea({ ...area, nameEn: e.target.value })} required style={{ maxWidth: 220 }} />
        <input placeholder="اردو نام (optional)" dir="rtl" value={area.nameUr} onChange={(e) => setArea({ ...area, nameUr: e.target.value })} style={{ maxWidth: 180 }} />
        <select value={area.kind} onChange={(e) => setArea({ ...area, kind: e.target.value })} style={{ maxWidth: 140 }}>
          {['area', 'mohalla', 'village', 'market', 'other'].map((k) => <option key={k}>{k}</option>)}</select>
        <button className="btn secondary" disabled={act.busy}>Add area</button>
      </form>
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
      act.run(() => api('/admin/cities', { method: 'POST', body: { districtId: f.districtId, slug, nameEn: f.nameEn, nameUr: f.nameUr || undefined } }), 'City added (hidden until you show it)')
        .then((r) => { if (r) { setF({ ...f, nameEn: '', nameUr: '' }); onAdded(); } }); }}>
      <b>Add a city or town</b>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <select value={f.provinceId} onChange={(e) => setF({ ...f, provinceId: e.target.value, districtId: '' })} required style={{ maxWidth: 220 }}>
          <option value="">Province…</option>{geo.data?.provinces.map((p) => <option key={p.id} value={p.id}>{p.name_en}</option>)}</select>
        <select value={f.districtId} onChange={(e) => setF({ ...f, districtId: e.target.value })} required style={{ maxWidth: 220 }}>
          <option value="">District…</option>{geo.data?.districts.filter((d) => d.province_id === f.provinceId).map((d) => <option key={d.id} value={d.id}>{d.name_en}</option>)}</select>
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <input placeholder="City name (English)" value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value })} required style={{ maxWidth: 220 }} />
        <input placeholder="شہر کا نام (اردو)" dir="rtl" value={f.nameUr} onChange={(e) => setF({ ...f, nameUr: e.target.value })} style={{ maxWidth: 220 }} />
        <button className="btn secondary" disabled={act.busy || !slug}>Add city</button>
      </div>
      <Msg error={act.error ?? geo.error} ok={act.ok} />
    </form>
  );
}

export default function Cities() {
  const { data, error, reload } = useApi<{ cities: City[] }>('/admin/cities');
  const act = useAction();
  const [q, setQ] = useState('');
  const [prov, setProv] = useState('');
  const [show, setShow] = useState<'shown' | 'hidden' | 'all'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const provinces = useMemo(() => [...new Set((data?.cities ?? []).map((c) => c.province_name))].sort(), [data]);
  const list = (data?.cities ?? []).filter((c) => (!prov || c.province_name === prov)
    && (show === 'all' || (show === 'shown') === c.is_visible)
    && (!q || `${c.name_en} ${c.name_ur ?? ''} ${c.district_name}`.toLowerCase().includes(q.toLowerCase())));
  const shownCount = (data?.cities ?? []).filter((c) => c.is_visible).length;
  const patch = (c: City, body: Record<string, unknown>, ask?: string) => {
    if (ask && !confirm(ask)) return;
    act.run(() => api(`/admin/cities/${c.id}`, { method: 'PATCH', body: { ...body, reason: 'Changed in Admin → Cities' } }), 'Saved').then(reload);
  };
  return (
    <div className="stack">
      <div className="row between"><h1 style={{ margin: 0 }}>Cities</h1>
        <button className="btn secondary" onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'Add a city'}</button></div>
      <p className="muted">All of Pakistan is listed. A city appears on the website and app only when <b>Shown</b> is On ({shownCount} shown now).
        Open a city to choose its services, categories and areas. Opening a city for orders is your decision.</p>
      {adding && <AddCity onAdded={reload} />}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <input placeholder="Search city or district…" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 260 }} />
        <select value={prov} onChange={(e) => setProv(e.target.value)} style={{ maxWidth: 240 }}><option value="">All provinces</option>{provinces.map((p) => <option key={p}>{p}</option>)}</select>
        <select value={show} onChange={(e) => setShow(e.target.value as typeof show)} style={{ maxWidth: 180 }}>
          <option value="all">Shown and hidden</option><option value="shown">Shown only</option><option value="hidden">Hidden only</option></select>
        <span className="muted">{list.length} cities</span>
      </div>
      <Msg error={error ?? act.error} ok={act.ok} />
      <table><thead><tr><th>City</th><th>Shown</th><th>Launch state</th><th>Orders</th><th>Sellers sign-up</th><th></th></tr></thead><tbody>
        {list.slice(0, 300).map((c) => <Fragment key={c.id}>
          <tr>
            <td>{c.name_en} {c.name_ur && <span dir="rtl" className="muted">{c.name_ur}</span>}
              <div className="muted">{c.district_name} · {c.province_name}{c.approved_sellers ? ` · ${c.approved_sellers} shops` : ''}{c.area_count ? ` · ${c.area_count} areas` : ''}</div></td>
            <td><Switch on={c.is_visible} busy={act.busy} onClick={() => patch(c, { isVisible: !c.is_visible }, c.is_visible ? `Hide ${c.name_en} from the website and app?` : undefined)} /></td>
            <td><select value={c.launch_state} onChange={(e) => patch(c, { launchState: e.target.value }, `Change ${c.name_en} to "${LAUNCH[e.target.value]}"?`)}>
              {Object.entries(LAUNCH).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
            <td><Switch on={c.checkout_enabled} busy={act.busy} onClick={() => patch(c, { checkoutEnabled: !c.checkout_enabled }, c.checkout_enabled ? undefined : `Open ${c.name_en} for orders?`)} /></td>
            <td><Switch on={c.seller_registration} busy={act.busy} onClick={() => patch(c, { sellerRegistration: !c.seller_registration })} /></td>
            <td><button className="btn ghost" onClick={() => setOpen(open === c.id ? null : c.id)}>{open === c.id ? 'Close' : 'Services & areas'}</button></td>
          </tr>
          {open === c.id && <tr><td colSpan={6}><CityDetail city={c} onChanged={reload} /></td></tr>}
        </Fragment>)}
      </tbody></table>
    </div>
  );
}
