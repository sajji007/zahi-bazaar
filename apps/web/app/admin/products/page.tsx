'use client';
import Link from '@/components/Link';
import { api } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';
import { askReason } from '@/components/admin';

export default function ProductReview() {
  const { data, error, reload } = useApi<{ products: { id: string; slug: string; title_en: string; business_name: string; is_restricted: boolean; updated_at: string }[] }>('/admin/products/review-queue');
  const act = useAction();
  const mod = (id: string, action: string) => {
    const note = action === 'approve' ? undefined : askReason(`${action} product`); if (action !== 'approve' && !note) return;
    act.run(() => api(`/admin/products/${id}/moderate`, { method: 'POST', body: { action, note } }), 'Done').then(reload);
  };
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Product review</h1>
      <Msg error={error ?? act.error} ok={act.ok} />
      <table><thead><tr><th>Product</th><th>Seller</th><th></th></tr></thead><tbody>
        {data?.products.map((p) => <tr key={p.id}><td>{p.title_en} {p.is_restricted && <span className="badge red">restricted category</span>}<div className="muted">{new Date(p.updated_at).toLocaleString()}</div></td><td>{p.business_name}</td>
          <td className="row"><button className="btn" onClick={() => mod(p.id, 'approve')}>Approve</button><button className="btn ghost" onClick={() => mod(p.id, 'reject')}>Reject</button></td></tr>)}
      </tbody></table>
      {data && data.products.length === 0 && <p className="muted">Nothing waiting for review.</p>}
      <p className="muted">Published products can be checked on the <Link href="/search">store search</Link>.</p>
    </div>
  );
}
