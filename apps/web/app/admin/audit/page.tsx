'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Json, Msg, useAction, useApi } from '@/components/ui';

type E = { id: string; created_at: string; actor_name: string | null; action: string; entity_type: string; entity_id: string; reason: string | null; before: unknown; after: unknown };
export default function Audit() {
  const [q, setQ] = useState('');
  const { data, error } = useApi<{ entries: E[] }>(`/admin/audit?q=${encodeURIComponent(q)}`, [q]);
  const act = useAction();
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Audit log</h1>
      <p className="muted">Every admin change: who, what, when, old and new value, and the reason. Entries can not be edited or deleted.</p>
      <input placeholder="Search action, record type, reason…" value={q} onChange={(e) => setQ(e.target.value)} />
      <Msg error={error ?? act.error} ok={act.ok} />
      <table><thead><tr><th>Time</th><th>Admin</th><th>Action</th><th>Record</th><th>Reason</th><th></th></tr></thead><tbody>
        {data?.entries.map((e) => <tr key={e.id}><td>{new Date(e.created_at).toLocaleString()}</td><td>{e.actor_name ?? 'system'}</td><td>{e.action}</td><td>{e.entity_type}<div className="muted">{e.entity_id}</div></td><td>{e.reason}</td>
          <td><details><summary>Change</summary><Json v={{ before: e.before, after: e.after }} /></details>
            {/^(setting|config)/.test(e.action) && <button className="btn ghost" onClick={() => { const reason = prompt('Reason for rollback'); if (reason) act.run(() => api(`/admin/audit/${e.id}/rollback`, { method: 'POST', body: { reason } }), 'Rolled back'); }}>Roll back</button>}</td></tr>)}
      </tbody></table>
    </div>
  );
}
