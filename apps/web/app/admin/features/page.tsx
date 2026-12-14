'use client';
import { api } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';
import { askReason } from '@/components/admin';

type F = { key: string; enabled: boolean; name_en: string | null; name_ur: string | null; description: string | null; category: string; depends_on: string[];
  dependents: string[]; allowed_scopes: string[]; overrides: { scope_type: string; scope_value: string; label: string; enabled: boolean }[] };

export default function FeatureManager() {
  const { data, error, reload } = useApi<{ features: F[] }>('/admin/features');
  const cities = useApi<{ cities: { id: string; name_en: string }[] }>('/admin/cities');
  const act = useAction();
  const set = (f: F, enabled: boolean | null, scope = 'global', scopeValue?: string, force = false) => {
    const reason = askReason(`${enabled === null ? 'remove override for' : enabled ? 'turn on' : 'turn off'} ${f.name_en ?? f.key}`); if (!reason) return;
    act.run(() => api(`/admin/features/${f.key}`, { method: 'PUT', body: { enabled, scope, scopeValue, force, reason } }), 'Saved').then((r) => {
      if (r) reload();
      else if (!force && confirm('This feature has dependent features or a dependency problem (see message). Force the change anyway? Existing orders and money records are never affected.')) set(f, enabled, scope, scopeValue, true);
    });
  };
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Feature Manager</h1>
      <p className="muted">Switches are enforced by the server, not only hidden in the app. Turning a feature off never changes existing orders, payments or records.</p>
      <Msg error={error ?? act.error} ok={act.ok} />
      <table><thead><tr><th>Feature</th><th>Global</th><th>City overrides</th></tr></thead><tbody>
        {data?.features.map((f) => (
          <tr key={f.key}>
            <td><b>{f.name_en ?? f.key}</b> {f.name_ur && <span dir="rtl" className="muted">{f.name_ur}</span>}<div className="muted">{f.description}</div>
              <code className="muted">{f.key}</code>{f.depends_on.length > 0 && <div className="muted">Needs: {f.depends_on.join(', ')}</div>}
              {f.dependents.length > 0 && <div className="muted">Used by: {f.dependents.join(', ')}</div>}</td>
            <td><button className={f.enabled ? 'btn' : 'btn ghost'} onClick={() => set(f, !f.enabled)}>{f.enabled ? 'ON' : 'OFF'}</button></td>
            <td>{f.overrides.map((o) => <div key={o.scope_type + o.scope_value}>{o.scope_type}: {o.label} = <b>{o.enabled ? 'on' : 'off'}</b>
                {o.scope_type === 'city' && <button className="btn ghost" style={{ padding: '2px 6px' }} onClick={() => set(f, null, 'city', o.scope_value)}>✕</button>}</div>)}
              {f.allowed_scopes.includes('city') && <select defaultValue="" onChange={(e) => { const [cid, v] = e.target.value.split('|'); e.target.value = ''; if (cid) set(f, v === 'on', 'city', cid); }}>
                <option value="">+ city override…</option>
                {cities.data?.cities.flatMap((c) => [<option key={c.id + 'on'} value={`${c.id}|on`}>{c.name_en}: on</option>, <option key={c.id + 'off'} value={`${c.id}|off`}>{c.name_en}: off</option>])}
              </select>}</td>
          </tr>
        ))}
      </tbody></table>
    </div>
  );
}
