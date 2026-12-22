'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Json, Msg, useAction, useApi } from '@/components/ui';
import { askReason } from '@/components/admin';
import { ConfigForm, hasForm } from '@/components/ConfigForm';

const DOC_NAME: Record<string, string> = { homepage: 'Pehla page (homepage)', 'website.announcement': 'Upar wali lakeer (announcement)', 'website.menus': 'Menu', 'website.footer': 'Footer', branding: 'Rang aur social links' };
type V = { data: unknown; version_no: number } | null;
export default function ConfigEditor() {
  const { doc } = useParams<{ doc: string }>();
  const key = decodeURIComponent(doc);
  const path = `/admin/config/${encodeURIComponent(key)}`;
  const { data, error, reload } = useApi<{ default: unknown; draft: V; published: V }>(path);
  const hist = useApi<{ versions: { version_no: number; status: string; note: string | null; created_at: string; published_at: string | null }[] }>(`${path}/history`);
  const [text, setText] = useState('');
  const [diff, setDiff] = useState<string[] | null>(null);
  const act = useAction();
  useEffect(() => { if (data) setText(JSON.stringify(data.draft?.data ?? data.published?.data ?? data.default, null, 2)); }, [data]);
  const after = () => { reload(); hist.reload(); };
  if (error) return <Msg error={error} />;
  if (!data) return null;
  let parsed: unknown = null, parseErr: string | null = null;
  try { parsed = JSON.parse(text); } catch (e) { parseErr = (e as Error).message; }
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>{DOC_NAME[key] ?? key}</h1>
      <div className="muted">Published v{data.published?.version_no ?? '—'} · Draft {data.draft ? `v${data.draft.version_no}` : 'none'}. The server validates every field; credentials are refused.</div>
      {hasForm(key) && parsed ? <ConfigForm doc={key} data={parsed as Record<string, unknown>} set={(d) => setText(JSON.stringify(d, null, 2))} /> : null}
      <details open={!hasForm(key)}><summary className="muted">Code ki shakal (sirf jaan-ne walon ke liye)</summary>
      <textarea value={text} onChange={(e) => setText(e.target.value)} style={{ minHeight: 380, fontFamily: 'monospace', fontSize: 13 }} spellCheck={false} />
      </details>
      {parseErr && <div className="alert err">JSON: {parseErr}</div>}
      <div className="row">
        <button className="btn secondary" disabled={act.busy || !!parseErr} onClick={() => act.run(() => api(`${path}/draft`, { method: 'PUT', body: { data: parsed } }), 'Draft saved').then(after)}>Save Draft</button>
        <button className="btn ghost" disabled={act.busy} onClick={() => act.run(async () => setDiff((await api<{ changedFields: string[] }>(`${path}/preview`)).changedFields))}>Preview changes</button>
        <button className="btn" disabled={act.busy} onClick={() => { const reason = askReason(`publish ${key}`); if (reason) act.run(() => api(`${path}/publish`, { method: 'POST', body: { reason } }), 'Published').then(after); }}>Publish</button>
        <button className="btn ghost" disabled={act.busy || !data.draft} onClick={() => act.run(() => api(`${path}/draft`, { method: 'DELETE' }), 'Draft discarded').then(after)}>Discard draft</button>
        <button className="btn danger" disabled={act.busy} onClick={() => { if (confirm('Copy the protected default into a new draft?')) act.run(() => api(`${path}/restore-default`, { method: 'POST' }), 'Default restored as draft').then(after); }}>Restore Default</button>
      </div>
      <Msg error={act.error} ok={act.ok} />
      {diff && <div className="card"><b>Fields changed compared with the live version:</b> {diff.length ? diff.join(', ') : 'none'}</div>}
      <div className="card"><h3 style={{ marginTop: 0 }}>Version history</h3>
        <table><thead><tr><th>Version</th><th>Status</th><th>Created</th><th></th></tr></thead><tbody>
          {hist.data?.versions.map((v) => <tr key={v.version_no}><td>v{v.version_no}</td><td>{v.status}</td><td>{new Date(v.created_at).toLocaleString()}</td>
            <td>{v.status !== 'draft' && <button className="btn ghost" onClick={() => act.run(() => api(`${path}/rollback`, { method: 'POST', body: { versionNo: v.version_no } }), `v${v.version_no} copied into a draft`).then(after)}>Restore as draft</button>}</td></tr>)}
        </tbody></table></div>
      <details><summary>Protected default</summary><Json v={data.default} /></details>
    </div>
  );
}
