'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';
import { askReason } from '@/components/admin';

type S = { key: string; section: string; label_en: string; label_ur: string | null; help_en: string; help_ur: string | null; value_type: string;
  value: unknown; default_value: unknown; requires_reauth: boolean; requires_app_build: boolean; override_count: number; allowed_scopes: string[] };

function Row({ s, onSaved, onError }: { s: S; onSaved: () => void; onError: (m: string) => void }) {
  const [v, setV] = useState(JSON.stringify(s.value));
  const [hist, setHist] = useState<{ old_value: unknown; new_value: unknown; changed_at: string; reason: string | null }[] | null>(null);
  const save = async () => {
    let value: unknown; try { value = JSON.parse(v); } catch { onError(`${s.label_en}: value must be valid (numbers plain, text in "quotes", true/false)`); return; }
    const reason = askReason(`change ${s.label_en}`); if (!reason) return;
    try { await api(`/admin/settings/${s.key}`, { method: 'PUT', body: { value, reason } }); onSaved(); } catch (e) { onError((e as Error).message); }
  };
  return (
    <tr>
      <td><b>{s.label_en}</b>{s.label_ur && <div dir="rtl" className="muted">{s.label_ur}</div>}<div className="muted">{s.help_en}</div>
        <code className="muted">{s.key}</code> {s.requires_reauth && <span className="badge red">security check</span>} {s.requires_app_build && <span className="badge orange">needs new app build</span>}
        {s.override_count > 0 && <span className="badge gray">{s.override_count} overrides</span>}</td>
      <td style={{ minWidth: 220 }}><input value={v} onChange={(e) => setV(e.target.value)} /><div className="muted">Default: {JSON.stringify(s.default_value)}</div></td>
      <td className="row">
        <button className="btn secondary" onClick={save}>Save</button>
        <button className="btn ghost" onClick={async () => { const reason = askReason(`reset ${s.label_en}`); if (reason) { try { await api(`/admin/settings/${s.key}/reset`, { method: 'POST', body: { reason } }); onSaved(); } catch (e) { onError((e as Error).message); } } }}>Reset to default</button>
        <button className="btn ghost" onClick={async () => setHist((await api<{ history: never[] }>(`/admin/settings/${s.key}/history`)).history)}>History</button>
        {hist && <div className="muted">{hist.length === 0 ? 'No changes yet' : hist.slice(0, 5).map((h, i) => <div key={i}>{new Date(h.changed_at).toLocaleString()}: {JSON.stringify(h.old_value)} → {JSON.stringify(h.new_value)} ({h.reason})</div>)}</div>}
      </td>
    </tr>
  );
}

export default function SettingsCenter() {
  const [section, setSection] = useState('');
  const [q, setQ] = useState('');
  const { data, error, reload } = useApi<{ sections: { key: string; en: string; ur?: string; help?: string }[] | string[]; settings: S[] }>(`/admin/settings?section=${section}&q=${encodeURIComponent(q)}`, [section, q]);
  const act = useAction();
  const sections = (data?.sections ?? []).map((s) => typeof s === 'string' ? { key: s, en: s } : s);
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Settings Center</h1>
      <p className="muted">All business rules live here, explained in plain words. Passwords, API keys and other credentials are never shown or stored here — they are kept in server secrets.</p>
      <div className="row"><input placeholder="Search settings" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 320 }} />
        <select value={section} onChange={(e) => setSection(e.target.value)} style={{ maxWidth: 280 }}><option value="">All sections</option>{sections.map((s) => <option key={s.key} value={s.key}>{s.en}</option>)}</select>
        <a className="btn ghost" href="#" onClick={async (e) => { e.preventDefault(); const r = await api('/admin/settings/export'); const blob = new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' });
          const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'zahi-bazaar-settings.json'; a.click(); }}>Export</a></div>
      <Msg error={error ?? act.error} ok={act.ok} />
      <table><thead><tr><th>Setting</th><th>Value</th><th></th></tr></thead><tbody>
        {data?.settings.map((s) => <Row key={s.key + JSON.stringify(s.value)} s={s} onSaved={() => { act.run(async () => reload(), 'Saved'); }} onError={(m) => act.run(async () => { throw new Error(m); })} />)}
      </tbody></table>
    </div>
  );
}
