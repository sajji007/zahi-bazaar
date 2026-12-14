'use client';
import { api } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';
import { askReason, ReauthBox } from '@/components/admin';

export default function Trash() {
  const { data, error, reload } = useApi<{ items: { type: string; id: string; label: string; deleted_at: string; delete_reason: string | null; purgeable: boolean }[]; retentionDays: number }>('/admin/trash');
  const act = useAction();
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Trash</h1>
      <p className="muted">Deleted items stay here for {data?.retentionDays ?? 30} days and can be restored. Completed orders, payments, settlements, audit logs and legal records can never be permanently deleted.</p>
      <Msg error={error ?? act.error} ok={act.ok} />
      <table><thead><tr><th>Item</th><th>Deleted</th><th>Reason</th><th></th></tr></thead><tbody>
        {data?.items.map((i) => <tr key={i.type + i.id}><td><span className="badge gray">{i.type}</span> {i.label}</td><td>{new Date(i.deleted_at).toLocaleString()}</td><td>{i.delete_reason}</td>
          <td className="row"><button className="btn secondary" onClick={() => { const reason = askReason(`restore ${i.label}`); if (reason) act.run(() => api(`/admin/trash/${i.type}/${i.id}/restore`, { method: 'POST', body: { reason } }), 'Restored').then(reload); }}>Restore</button>
            {i.purgeable && <button className="btn danger" onClick={() => {
              const reason = askReason(`permanently delete ${i.label}`); if (!reason) return;
              const confirmText = prompt('Type DELETE PERMANENTLY to confirm. This cannot be undone.'); if (confirmText !== 'DELETE PERMANENTLY') return;
              act.run(() => api(`/admin/trash/${i.type}/${i.id}/purge`, { method: 'POST', body: { reason, confirmText } }), 'Permanently deleted').then(reload);
            }}>Delete permanently</button>}</td></tr>)}
      </tbody></table>
      <ReauthBox />
    </div>
  );
}
