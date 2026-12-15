'use client';
import { useState } from 'react';
import { api, API_URL } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';
import { askReason } from '@/components/admin';
import { MapLink } from '@/components/location';

type S = { id: string; business_name: string; status: string; city_id: string; owner_name?: string; contact_phone?: string; created_at: string };
type D = { seller: Record<string, any>; documents: { id: string; doc_type: string; status: string; storage_key: string }[] };

export default function Sellers() {
  const [status, setStatus] = useState('pending_verification');
  const { data, error, reload } = useApi<{ sellers: S[] }>(`/admin/sellers?status=${status}`, [status]);
  const [open, setOpen] = useState<string | null>(null);
  const detail = useApi<D>(open ? `/admin/sellers/${open}` : null, [open]);
  const act = useAction();
  const decide = (id: string, action: string) => {
    const reason = action === 'approve' ? 'Documents verified' : askReason(`${action} seller`); if (!reason) return;
    act.run(() => api(`/admin/sellers/${id}/decision`, { method: 'POST', body: { action, reason } }), `Seller ${action}d`).then(() => { reload(); detail.reload(); });
  };
  const viewDoc = async (key: string) => {
    const r = await fetch(`${API_URL}/v1/media/private?key=${encodeURIComponent(key)}`, { headers: { authorization: `Bearer ${sessionStorage.getItem('zb_access')}` } });
    if (!r.ok) { alert('Could not open document'); return; }
    window.open(URL.createObjectURL(await r.blob()), '_blank', 'noopener');
  };
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Sellers</h1>
      <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ maxWidth: 260 }}>{['pending_verification', 'approved', 'rejected', 'suspended', 'temporarily_closed'].map((s) => <option key={s}>{s}</option>)}</select>
      <Msg error={error ?? act.error} ok={act.ok} />
      <table><thead><tr><th>Business</th><th>Status</th><th></th></tr></thead><tbody>
        {data?.sellers.map((s) => <tr key={s.id}><td>{s.business_name}<div className="muted">{s.owner_name} · {s.contact_phone}</div></td><td><span className="badge">{s.status}</span></td>
          <td><button className="btn ghost" onClick={() => setOpen(s.id)}>Open</button></td></tr>)}
      </tbody></table>
      {open && detail.data && (
        <div className="card stack">
          <h3 style={{ margin: 0 }}>{detail.data.seller.business_name}</h3>
          <div className="muted">{detail.data.seller.shop_address}</div>
          <MapLink p={detail.data.seller} label="Shop on map" />
          <b>Documents</b>
          {detail.data.documents.map((d) => <div key={d.id} className="row">{d.doc_type} <span className="badge gray">{d.status}</span>
            <button className="btn ghost" onClick={() => viewDoc(d.storage_key)}>View</button>
            {d.status !== 'accepted' && <button className="btn ghost" onClick={() => act.run(() => api(`/admin/sellers/${open}/documents/${d.id}`, { method: 'POST', body: { accept: true } }), 'Accepted').then(detail.reload)}>Accept</button>}
            {d.status !== 'rejected' && <button className="btn ghost" onClick={() => { if (confirm('Reject this document?')) act.run(() => api(`/admin/sellers/${open}/documents/${d.id}`, { method: 'POST', body: { accept: false } }), 'Rejected').then(detail.reload); }}>Reject</button>}</div>)}
          <div className="row">{['approve', 'reject', 'suspend', 'reinstate', 'close_temporarily'].map((a) => <button key={a} className={a === 'approve' ? 'btn' : 'btn ghost'} onClick={() => decide(open, a)}>{a.replace('_', ' ')}</button>)}</div>
        </div>
      )}
    </div>
  );
}
