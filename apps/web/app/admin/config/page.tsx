'use client';
import Link from 'next/link';
import { Msg, useApi } from '@/components/ui';

const NAME: Record<string, string> = { homepage: 'Pehla page: hisse, tarteeb, dikhana / chhupana', 'website.announcement': 'Upar wali lakeer (announcement)', 'website.menus': 'Menu', 'website.footer': 'Footer', branding: 'Rang aur social links' };
export default function ConfigDocs() {
  const { data, error } = useApi<{ docs: { doc_key: string; latest: number; has_draft: boolean }[] }>('/admin/config');
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Website, homepage & branding</h1>
      <p className="muted">Every document is versioned: Save Draft → Preview → Publish. Restore Default and older versions are always available. Changes reach the website and app without a redeploy. Android launcher icon and splash changes need a new app build.</p>
      <Msg error={error} />
      <table><thead><tr><th>Document</th><th>Latest version</th><th>Draft</th></tr></thead><tbody>
        {data?.docs.map((d) => <tr key={d.doc_key}><td><Link href={`/admin/config/${encodeURIComponent(d.doc_key)}`}>{NAME[d.doc_key] ?? d.doc_key}</Link></td><td>v{d.latest}</td><td>{d.has_draft ? <span className="badge orange">draft</span> : '—'}</td></tr>)}
      </tbody></table>
    </div>
  );
}
