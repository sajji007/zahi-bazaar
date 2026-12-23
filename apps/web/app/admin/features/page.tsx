'use client';
import { api } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';
import { askReason } from '@/components/admin';

type O = { scope_type: string; scope_value: string; label: string; enabled: boolean };
type F = { key: string; enabled: boolean; name_en: string | null; name_ur: string | null; description: string | null; category: string; depends_on: string[];
  not_built: string | null; dependents: string[]; allowed_scopes: string[]; overrides: O[] };

const GROUPS: [string, string][] = [
  ['display', 'Website & app display (show / hide)'], ['marketplace', 'Marketplace'], ['accounts', 'Accounts'], ['customer', 'Customer features'],
  ['delivery', 'Delivery'], ['payments', 'Payments'], ['marketing', 'Marketing'], ['system', 'System'],
];
// The app sends platform "android", the website "web".
const PLATFORMS: [string, string][] = [['web', 'Website'], ['android', 'App']];

// The switches the owner uses most, in plain words. The full list is below them.
const QUICK: [string, string, string][] = [
  ['store_pickup', 'Dukaan se khud uthana (pickup)', 'Off: gahak ko sirf ghar par delivery milti hai'],
  ['seller_self_delivery', 'Dukaan ki apni delivery', 'Dukaandar khud ghar tak pohanchata hai'],
  ['zahi_rider_network', 'Zahi rider delivery', 'Sheher mein bhi on hona chahiye: Cities & areas'],
  ['chat', 'Gahak aur dukaan ki chat', 'Off: chat ka button aur pichli baatein chhup jati hain, mit-ti nahi'],
  ['seller_registration', 'Nayi dukaanon ka register hona', 'Off: naye dukaandar darkhwast nahi de sakte'],
  ['customer_registration', 'Naye gahak ka account banana', ''],
  ['flash_sales', 'Flash sales', 'Dukaandar thori der ke liye qeemat kam kar sakte hain'],
  ['coupons', 'Coupons', ''],
  ['wishlist', 'Baad ke liye rakhna (wishlist)', ''],
  ['customer_support', 'Madad aur shikayat', ''],
  ['bank_transfer', 'Bank transfer se ada karna', 'Pehle Settings Center mein bank ki maloomat likhein'],
  ['cod', 'Cash on delivery', 'Filhal ada karne ka yehi tareeqa hai, isay on rakhein'],
  ['product_reviews', 'Gahak ki raaye (reviews)', ''],
];

export default function FeatureManager() {
  const { data, error, reload } = useApi<{ features: F[] }>('/admin/features');
  const cities = useApi<{ cities: { id: string; name_en: string }[] }>('/admin/cities');
  const act = useAction();
  const set = (f: F, enabled: boolean | null, scope = 'global', scopeValue?: string, force = false, why?: string) => {
    // display switches only show or hide a part of the page, so they need no reason
    const reason = why ?? (f.category === 'display' ? 'Display switch' : askReason(`${enabled === null ? 'remove override for' : enabled ? 'turn on' : 'turn off'} ${f.name_en ?? f.key}`));
    if (!reason) return;
    act.run(() => api(`/admin/features/${f.key}`, { method: 'PUT', body: { enabled, scope, scopeValue, force, reason } }), enabled === false ? 'Turned off: hidden on the website and in the app within a minute' : 'Saved').then((r) => {
      if (r) reload();
      else if (!force && confirm('This feature has dependent features or a dependency problem (see message). Force the change anyway? Existing orders and money records are never affected.')) set(f, enabled, scope, scopeValue, true, why);
    });
  };
  const platformOn = (f: F, pl: string) => !f.overrides.some((o) => o.scope_type === 'platform' && o.scope_value === pl && !o.enabled);
  const groups = GROUPS.map(([cat, title]) => [cat, title, data?.features.filter((f) => (f.category ?? 'system') === cat) ?? []] as const)
    .concat([['other', 'Other', data?.features.filter((f) => !GROUPS.some(([c]) => c === (f.category ?? 'system'))) ?? []] as const]);
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>On/Off switches</h1>
      <p className="muted">Tick to show / switch on, untick to hide / switch off. The website and the Android app follow within a minute, with no new app version.
        Switches are enforced by the server, not only hidden in the app. Turning a feature off never changes existing orders, payments or records.</p>
      <Msg error={error ?? act.error} ok={act.ok} />
      {data && <div className="card stack"><h2>Zyada istemal hone wale</h2>
        {QUICK.map(([key, label, help]) => { const f = data.features.find((x) => x.key === key); return f && (
          <div key={key} className="row between addr" style={{ flexWrap: 'nowrap' }}><span><b>{label}</b>{help && <small>{help}</small>}</span>
            <button type="button" role="switch" aria-checked={f.enabled} aria-label={label} className={`onoff${f.enabled ? ' on' : ''}`} disabled={act.busy} onClick={() => set(f, !f.enabled, 'global', undefined, false, 'Quick switch')}>{f.enabled ? 'ON' : 'OFF'}</button></div>); })}</div>}
      <h2>Tamam switches</h2>
      {groups.filter(([, , list]) => list.length > 0).map(([cat, title, list]) => (
        <div key={cat} className="card stack">
          <h3 style={{ margin: 0 }}>{title}</h3>
          <table><thead><tr><th>Feature</th><th>On</th><th>Website / App</th><th>City overrides</th></tr></thead><tbody>
            {list.map((f) => (
              <tr key={f.key}>
                <td><b>{f.name_en ?? f.key}</b> {f.name_ur && <span dir="rtl" className="muted">{f.name_ur}</span>}<div className="muted">{f.description}</div>
                  {f.not_built && <div className="alert info" style={{ margin: '4px 0' }}>{f.key === 'guest_checkout' ? 'Pakka usool: order sirf account ke sath. Yeh switch band rehta hai.' : `Abhi nahi bana: ${f.not_built}`}</div>}
                  <code className="muted">{f.key}</code>{f.depends_on.length > 0 && <div className="muted">Needs: {f.depends_on.join(', ')}</div>}
                  {f.dependents.length > 0 && <div className="muted">Used by: {f.dependents.join(', ')}</div>}</td>
                <td><label className="row" style={{ gap: 6, cursor: 'pointer' }}>
                  <input type="checkbox" checked={f.enabled} disabled={act.busy || (!!f.not_built && !f.enabled)} onChange={(e) => set(f, e.target.checked)} style={{ width: 20, height: 20 }} />
                  <b>{f.enabled ? 'ON' : 'OFF'}</b></label></td>
                <td>{f.allowed_scopes.includes('platform') ? PLATFORMS.map(([pl, label]) => (
                  <label key={pl} className="row" style={{ gap: 6, cursor: 'pointer', opacity: f.enabled ? 1 : 0.5 }}>
                    <input type="checkbox" checked={f.enabled && platformOn(f, pl)} disabled={!f.enabled || act.busy}
                      onChange={(e) => set(f, e.target.checked ? null : false, 'platform', pl)} /> {label}</label>
                )) : <span className="muted">Both</span>}</td>
                <td>{f.overrides.filter((o) => o.scope_type !== 'platform').map((o) => <div key={o.scope_type + o.scope_value}>{o.scope_type}: {o.label} = <b>{o.enabled ? 'on' : 'off'}</b>
                    {o.scope_type === 'city' && <button className="btn ghost" style={{ padding: '2px 6px' }} onClick={() => set(f, null, 'city', o.scope_value)}>✕</button>}</div>)}
                  {f.allowed_scopes.includes('city') && <select defaultValue="" onChange={(e) => { const [cid, v] = e.target.value.split('|'); e.target.value = ''; if (cid) set(f, v === 'on', 'city', cid); }}>
                    <option value="">+ city override…</option>
                    {cities.data?.cities.flatMap((c) => [<option key={c.id + 'on'} value={`${c.id}|on`}>{c.name_en}: on</option>, <option key={c.id + 'off'} value={`${c.id}|off`}>{c.name_en}: off</option>])}
                  </select>}</td>
              </tr>
            ))}
          </tbody></table>
        </div>
      ))}
    </div>
  );
}
