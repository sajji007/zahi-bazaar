'use client';
import { useState } from 'react';
import { api, rs } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';
import { ReauthBox } from '@/components/admin';

export default function Finance() {
  const ov = useApi<{ trialBalance: { debit: number; credit: number }; accounts: { code: string; name: string; debit: number; credit: number }[] }>('/admin/finance/overview');
  const pays = useApi<{ payments: { id: string; business_name: string; amount: number; method: string; reference: string | null; status: string; created_at: string }[] }>('/admin/finance/commission-payments');
  const [sellerId, setSellerId] = useState('');
  const [settle, setSettle] = useState({ id: '', reference: '' });
  const act = useAction();
  const tb = ov.data?.trialBalance;
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Finance</h1>
      <Msg error={ov.error ?? act.error} ok={act.ok} />
      {tb && <div className={`alert ${tb.debit === tb.credit ? 'ok' : 'err'}`}>Ledger: debits {rs(tb.debit)} · credits {rs(tb.credit)} — {tb.debit === tb.credit ? 'balanced' : 'NOT BALANCED, investigate now'}</div>}
      <table><thead><tr><th>Account</th><th>Debit</th><th>Credit</th></tr></thead><tbody>
        {ov.data?.accounts.map((a) => <tr key={a.code}><td>{a.name} <code className="muted">{a.code}</code></td><td>{rs(a.debit)}</td><td>{rs(a.credit)}</td></tr>)}</tbody></table>
      <h3>Commission payments from sellers</h3>
      <table><thead><tr><th>Seller</th><th>Amount</th><th>Method</th><th>Status</th><th></th></tr></thead><tbody>
        {pays.data?.payments.map((p) => <tr key={p.id}><td>{p.business_name}</td><td>{rs(p.amount)}</td><td>{p.method} {p.reference}</td><td>{p.status}</td>
          <td>{p.status === 'submitted' && <div className="row"><button className="btn" onClick={() => act.run(() => api(`/admin/finance/commission-payments/${p.id}/verify`, { method: 'POST', body: { accept: true } }), 'Verified').then(() => { pays.reload(); ov.reload(); })}>Verify</button>
            <button className="btn ghost" onClick={() => act.run(() => api(`/admin/finance/commission-payments/${p.id}/verify`, { method: 'POST', body: { accept: false, note: prompt('Why?') ?? undefined } }), 'Rejected').then(pays.reload)}>Reject</button></div>}</td></tr>)}
      </tbody></table>
      <div className="two">
        <div className="card"><h3 style={{ marginTop: 0 }}>Create seller settlement</h3>
          <label>Seller ID</label><input value={sellerId} onChange={(e) => setSellerId(e.target.value)} />
          <p><button className="btn secondary" onClick={() => act.run(async () => { const r = await api<{ id?: string }>('/admin/finance/settlements', { method: 'POST', body: { sellerId } }); if (r.id) setSettle({ ...settle, id: r.id }); }, 'Settlement created. A different finance officer must mark it paid.')}>Create</button></p></div>
        <div className="card"><h3 style={{ marginTop: 0 }}>Mark settlement paid</h3>
          <p className="muted">Maker-checker: the person who created a settlement cannot pay it.</p>
          <label>Settlement ID</label><input value={settle.id} onChange={(e) => setSettle({ ...settle, id: e.target.value })} />
          <label>Bank / wallet reference</label><input value={settle.reference} onChange={(e) => setSettle({ ...settle, reference: e.target.value })} />
          <p><button className="btn" onClick={() => act.run(() => api(`/admin/finance/settlements/${settle.id}/pay`, { method: 'POST', body: { reference: settle.reference } }), 'Marked paid').then(ov.reload)}>Mark paid</button></p></div>
      </div>
      <ReauthBox />
    </div>
  );
}
