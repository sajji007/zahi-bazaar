'use client';
import Link from '@/components/Link';
import { Msg, useApi } from '@/components/ui';

const NAME: Record<string, string> = { homepage: 'Pehla page: hisse, tarteeb, dikhana / chhupana', 'website.announcement': 'Upar wali lakeer (announcement)', 'website.menus': 'Menu', 'website.footer': 'Footer', branding: 'Naam, rang, Facebook waghera', email_branding: 'Email ki shakal', invoice_branding: 'Raseed ki shakal', mobile_app: 'App ki shakal', notification_branding: 'Notification ka naam', 'website.header': 'Upar wala hissa', 'store:a0000000-0000-4000-8000-000000000002': 'Mera Official Store' };
export default function ConfigDocs() {
  const { data, error } = useApi<{ docs: { doc_key: string; latest: number; has_draft: boolean }[] }>('/admin/config');
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Shakal aur naam</h1>
      <p className="muted">Pehle Draft save hota hai, phir aap dekh kar Publish karte hain. Purani shakal kabhi bhi wapas aa sakti hai.</p>
      <Msg error={error} />
      <table><thead><tr><th>Hissa</th><th>Version</th><th>Draft</th></tr></thead><tbody>
        {data?.docs.map((d) => <tr key={d.doc_key}><td><Link href={`/admin/config/${encodeURIComponent(d.doc_key)}`}>{NAME[d.doc_key] ?? d.doc_key}</Link></td><td>v{d.latest}</td><td>{d.has_draft ? <span className="badge orange">draft</span> : '—'}</td></tr>)}
      </tbody></table>
    </div>
  );
}
