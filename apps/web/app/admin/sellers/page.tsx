'use client';
import { useState } from 'react';
import { api, API_URL, freshToken } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';
import { askReason } from '@/components/admin';
import { ShopControl } from '@/components/ShopControl';
import { Controls } from '@/components/Controls';
import { MapLink } from '@/components/location';
import { Agreement, TaxNumbers } from '@/components/Agreement';
import { Toggle } from '@/components/admin';

type S = { id: string; business_name: string; status: string; city_id: string; owner_name?: string; contact_phone?: string; created_at: string };
type D = { agreement?: { on: boolean; missing: boolean }; seller: Record<string, any>; documents: { id: string; doc_type: string; status: string; storage_key: string | null; created_at: string }[];
  requirements: { doc_type: string; label_en: string; is_required: boolean }[]; commission: { outstanding: number; creditLimit: number; dueAt: string | null } | null };
const STATUS: Record<string, string> = { pending_verification: 'Waiting for approval', approved: 'Approved', rejected: 'Rejected', suspended: 'Suspended', temporarily_closed: 'Closed for now', removed: 'Hatai hui' };
const DO: Record<string, [string, string[]]> = { approve: ['Manzoor karein', ['pending_verification', 'rejected']], reject: ['Radd karein', ['pending_verification']], suspend: ['Rok dein', ['approved', 'temporarily_closed']], reinstate: ['Dobara kholein', ['suspended', 'temporarily_closed']],
  close_temporarily: ['Filhal band', ['approved']], remove: ['Dukaan hata dein', ['pending_verification', 'rejected', 'approved', 'suspended', 'temporarily_closed']] };

export default function Sellers() {
  const [status, setStatus] = useState('pending_verification');
  const [q, setQ] = useState(''), [find, setFind] = useState('');
  const { data, error, reload } = useApi<{ sellers: S[] }>(find ? `/admin/sellers?limit=100&q=${encodeURIComponent(find)}` : `/admin/sellers?limit=100&status=${status}`, [status, find]);
  const [open, setOpen] = useState<string | null>(null);
  const detail = useApi<D>(open ? `/admin/sellers/${open}` : null, [open]);
  const act = useAction();
  const feat = useApi<{ stores: { id: string; seller_id: string; ends_at: string }[] }>('/admin/featured-stores');
  const decide = (id: string, action: string) => {
    if (action === 'remove' && !confirm('Yeh dukaan hamesha ke liye hat jayegi: us ka page aur saman chhup jayega aur dukaandar ka daakhla band ho jayega. Yeh wapas nahi hoga. Orders aur hisab ka record rahega. Hata dein?')) return;
    const reason = action === 'approve' ? 'Documents verified' : askReason(`${action} seller`); if (!reason) return;
    act.run(() => api(`/admin/sellers/${id}/decision`, { method: 'POST', body: { action, reason } }), 'Ho gaya').then(() => { reload(); detail.reload(); });
  };
  const viewDoc = async (key: string) => {
    const token = await freshToken().catch(() => sessionStorage.getItem('zb_access'));
    const r = await fetch(`${API_URL}/v1/media/private?key=${encodeURIComponent(key)}`, { headers: { authorization: `Bearer ${token}` } });
    if (!r.ok) { alert('Could not open document'); return; }
    window.open(URL.createObjectURL(await r.blob()), '_blank', 'noopener');
  };
  return (
    <div className="stack">
      <h1>Dukaanein</h1>
      <form className="row" onSubmit={(e) => { e.preventDefault(); setOpen(null); setFind(q.trim()); }}><input type="search" aria-label="Dukaan talash karein" style={{ maxWidth: 280 }} placeholder="Dukaan, malik ya phone" value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) setFind(''); }} /><button className="btn secondary">Dhoondein</button>{find && <button type="button" className="btn ghost" onClick={() => { setQ(''); setFind(''); }}>Sab dikhayein</button>}</form>
      {!find && <select aria-label="Kaun si dukaanein" value={status} onChange={(e) => { setOpen(null); setStatus(e.target.value); }} style={{ maxWidth: 260 }}>{['pending_verification', 'approved', 'rejected', 'suspended', 'temporarily_closed', 'removed'].map((s) => <option key={s} value={s}>{STATUS[s]}</option>)}</select>}
      <Msg error={error ?? act.error} ok={act.ok} />
      <table><thead><tr><th>Business</th><th>Status</th><th></th></tr></thead><tbody>
        {data?.sellers.map((s) => <tr key={s.id}><td>{s.business_name}<div className="muted">{s.owner_name} · {s.contact_phone}</div></td><td><span className="badge">{STATUS[s.status] ?? s.status}</span></td>
          <td><button className="btn ghost" onClick={() => setOpen(s.id)}>Open</button></td></tr>)}
      </tbody></table>
      {data && !data.sellers.length && <p className="muted">{find ? 'Is naam ya number ki koi dukaan nahi mili.' : 'Is waqt yahan koi dukaan nahi. Upar se doosri qism chun kar dekhein.'}</p>}
      {open && detail.data && (
        <div className="card stack">
          <h3 style={{ margin: 0 }}>{detail.data.seller.business_name}</h3>
          <div className="muted">{detail.data.seller.shop_address}</div>
          <MapLink p={detail.data.seller} label="Shop on map" />
          <ShopControl key={open} s={detail.data.seller} commission={detail.data.commission} onDone={() => { detail.reload(); reload(); }} />
          <b>Documents</b>
          {(() => {
            const docs = detail.data.documents.filter((x) => x.storage_key); const reqs = detail.data.requirements ?? [];
            const latest = (t: string) => docs.find((d) => d.doc_type === t);
            const missing = reqs.filter((r) => r.is_required && latest(r.doc_type)?.status !== 'accepted');
            return <>
              {missing.length > 0
                ? <div className="alert info">Before approving, accept: {missing.map((m) => `${m.label_en}${latest(m.doc_type) ? '' : ' (not uploaded yet)'}`).join(', ')}.</div>
                : <div className="alert ok">All required documents are accepted. You can approve this shop.</div>}
              {reqs.map((r) => { const d = latest(r.doc_type); return (
                <div key={r.doc_type} className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <b style={{ minWidth: 120 }}>{r.label_en}</b>{!r.is_required && <span className="muted">(optional)</span>}
                  {!d ? <span className="badge gray">not uploaded</span> : <>
                    <span className={`badge ${d.status === 'accepted' ? 'green' : d.status === 'rejected' ? 'red' : 'orange'}`}>{d.status === 'submitted' ? 'waiting for review' : d.status}</span>
                    <button className="btn ghost" onClick={() => viewDoc(d.storage_key!)}>View</button>
                    {d.status !== 'accepted' && <button className="btn ghost" onClick={() => act.run(() => api(`/admin/sellers/${open}/documents/${d.id}`, { method: 'POST', body: { accept: true } }), 'Accepted').then(detail.reload)}>Accept</button>}
                    {d.status !== 'rejected' && <button className="btn ghost" onClick={() => { if (confirm('Reject this document? The seller will be asked to upload it again.')) act.run(() => api(`/admin/sellers/${open}/documents/${d.id}`, { method: 'POST', body: { accept: false } }), 'Rejected').then(detail.reload); }}>Reject</button>}
                  </>}
                </div>); })}
            </>;
          })()}
          <p className="muted">Naya kaghaz manzoor hote hi purani tasveer khud mit jati hai.</p>
          <Agreement key={open} sellerId={open} staff />
          <TaxNumbers key={`t${open}`} sellerId={open} ntn={detail.data.seller.ntn} strn={detail.data.seller.strn} onDone={detail.reload} />
          {detail.data.seller.status === 'approved' && <div className="row between"><span><b>&quot;Asli dukaan&quot; ka nishan</b><br /><small className="muted">Sirf tab dein jab aap ne dukaan khud dekhi ho aur saman asli ho.</small></span><Toggle on={!!detail.data.seller.is_verified} label="Asli dukaan ka nishan" disabled={act.busy} onClick={() => { const on = !detail.data!.seller.is_verified; if (on && !confirm('Kya aap ne yeh dukaan khud dekhi hai? Gahak is nishan par bharosa karega.')) return; act.run(() => api(`/admin/sellers/${open}/badge`, { method: 'PUT', body: { on } }), on ? 'Nishan de diya' : 'Nishan hata diya').then(detail.reload); }} /></div>}
          {detail.data.seller.status === 'approved' && (() => { const f = feat.data?.stores.find((x) => x.seller_id === open); return <div className="row between"><span className="muted">{f ? `Pehle page par "Numaya dukaan": ${new Date(f.ends_at).toLocaleDateString('en-PK')} tak` : 'Pehle page par numaya nahi.'}</span>
            <button className="btn ghost sm" onClick={() => f ? act.run(() => api(`/admin/featured-stores/${f.id}`, { method: 'DELETE' }), 'Hata di').then(feat.reload) : (() => { const d = Number(prompt('Kitne din ke liye?', '7')); if (d >= 1) act.run(() => api('/admin/featured-stores', { method: 'POST', body: { sellerId: open, days: Math.round(d) } }), 'Pehle page par aa gayi').then(feat.reload); })()}>{f ? 'Hatayein' : 'Pehle page par dikhayein'}</button></div>; })()}
          {detail.data.seller.status === 'approved' && <div className={`alert ${detail.data.seller.new_orders_restricted ? 'err' : 'info'} row between`}><span>{detail.data.seller.new_orders_restricted ? `Naye orders band: ${detail.data.seller.restriction_reason ?? ''}` : 'Naye orders aa sakte hain.'}</span>
            <button className="btn ghost sm" onClick={() => { const r = detail.data!.seller.new_orders_restricted; const reason = askReason(r ? 'naye orders kholna' : 'naye orders band karna'); if (reason) act.run(() => api(`/admin/sellers/${open}/restriction`, { method: 'POST', body: { restricted: !r, reason } }), r ? 'Orders khul gaye' : 'Naye orders band').then(detail.reload); }}>{detail.data.seller.new_orders_restricted ? 'Orders kholein' : 'Naye orders band karein'}</button></div>}
          <div className="row">{Object.entries(DO).filter(([, [, when]]) => when.includes(detail.data!.seller.status)).map(([a, [l]]) => <button key={a} className={a === 'approve' ? 'btn' : a === 'remove' ? 'btn ghost red' : 'btn ghost'} onClick={() => decide(open, a)}>{l}</button>)}</div>
        </div>
      )}
      <Controls flags={['admin_edit_shops', 'seller_registration', 'seller_agreement']} settings={[['seller.default_credit_limit', 'Nayi dukaan ki commission ki had', 'Is se zyada baqi ho to naye orders ruk jate hain'], ['seller.default_commission_due_days', 'Nayi dukaan kitne din mein commission de', 'Har dukaan ke liye alag bhi rakh sakte hain']]} />
    </div>
  );
}
