'use client';
import { api } from '@/lib/api';
import { download } from '@/lib/download';
import { Msg, useAction, useApi } from '@/components/ui';
import { Controls } from '@/components/Controls';
import { ReauthBox } from '@/components/admin';

export default function Backups() {
  const health = useApi<{ db: string; ledgerBalanced: boolean; jobs: unknown; backups: unknown; time: string }>('/admin/system/health');
  const { data, error, reload } = useApi<{ backups: { id: string; kind: string; status: string; started_at: string; finished_at: string | null; byte_size: number | null; sha256: string | null; location: string | null; integrity_verified: boolean; error: string | null }[] }>('/admin/backups');
  const act = useAction();
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Backup aur sehat</h1>
      {health.data && <div className={`alert ${health.data.ledgerBalanced ? 'ok' : 'err'}`}>Database {health.data.db} · ledger {health.data.ledgerBalanced ? 'balanced' : 'NOT balanced'} · checked {new Date(health.data.time).toLocaleString()}</div>}
      <Msg error={error ?? health.error ?? act.error} ok={act.ok} />
      <p className="muted" style={{ margin: 0 }}>Poora backup computer wali Zahi Bazaar app rozana khud banati hai. Internet toot jaye to wahi qadam dobara karti hai.</p>
      <ReauthBox />
      <Controls flags={['alert_backup']} settings={[['backup.retries', 'Kitni dafa dobara koshish', 'Har qadam par. 0 = dobara koshish nahi'], ['backup.alert_days', 'Itne din backup na ho to mujhe batayein', '0 = khabar nahi']]} />
      <button className="btn secondary" style={{ width: 'fit-content' }} onClick={() => act.run(() => api('/admin/backups/request', { method: 'POST', body: {} }), 'Backup requested. The backup runner records the real result below.').then(reload)}>Request backup now</button>
      <div className="card stack"><b>Data ki file (Excel mein khulti hai)</b><div className="row">{[['orders', 'Orders'], ['products', 'Products'], ['sellers', 'Dukaanein'], ['categories', 'Categories'], ['settings', 'Settings'], ['audit', 'Audit log']].map(([k, t]) => <button key={k} className="btn ghost" onClick={() => act.run(async () => { await download(`/admin/export/${k}`, `zahi-bazaar-${k}.csv`); return true; }, 'File aa gayi')}>{t}</button>)}</div></div>
      <table><thead><tr><th>Started</th><th>Kind</th><th>Status</th><th>Size</th><th>Checksum</th><th>Restore tested</th></tr></thead><tbody>
        {data?.backups.map((b) => <tr key={b.id}><td>{new Date(b.started_at).toLocaleString()}</td><td>{b.kind}</td><td><span className={`badge ${b.status === 'succeeded' ? 'green' : b.status === 'failed' ? 'red' : 'gray'}`}>{b.status}</span>{b.error && <div className="muted">{b.error}</div>}</td>
          <td>{b.byte_size ? `${(b.byte_size / 1024).toFixed(0)} KB` : '—'}</td><td className="muted">{b.sha256?.slice(0, 12) ?? '—'}</td><td>{b.integrity_verified ? '✓' : '—'}</td></tr>)}
      </tbody></table>
    </div>
  );
}
