'use client';
import Link from '@/components/Link';
import { useState } from 'react';
import { api, rs } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';
import { askReason } from '@/components/admin';
import { Controls } from '@/components/Controls';
import { ItemFix } from '@/components/ItemFix';
import { None, Scroll } from '@/components/form';

type P = { id: string; slug: string; title_en: string; status: string; business_name: string; category_name: string; price: number | null; stock: number | null; moderation_note: string | null };
const ST: Record<string, [string, string]> = { published: ['Live', 'green'], pending_review: ['Check baqi', 'orange'], draft: ['Draft', 'gray'], rejected: ['Radd', 'red'], archived: ['Chhupa hua', 'gray'] };
export default function Catalogue() {
  const [q, setQ] = useState(''), [find, setFind] = useState(''), [status, setStatus] = useState(''), [page, setPage] = useState(1), [fix, setFix] = useState('');
  const l = useApi<{ products: P[] }>(`/admin/catalogue?limit=50&page=${page}&q=${encodeURIComponent(find)}${status ? `&status=${status}` : ''}`, [find, status, page]); const act = useAction();
  return <div className="stack"><h1 style={{ margin: 0 }}>Tamam products</h1>
    <form className="row" onSubmit={(e) => { e.preventDefault(); setPage(1); setFind(q.trim()); }}><input aria-label="Talash" style={{ maxWidth: 260 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Product ya dukaan ka naam" /><button className="btn secondary">Dhoondein</button>
      <select aria-label="Status" style={{ maxWidth: 180 }} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">Sab</option>{Object.entries(ST).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select></form>
    <Msg error={l.error ?? act.error} ok={act.ok} />
    <Scroll><table><thead><tr><th>Product</th><th>Qeemat</th><th>Stock</th><th>Halat</th><th></th></tr></thead><tbody>
      {l.data?.products.map((p) => <tr key={p.id}><td>{p.status === 'published' ? <Link href={`/p/${p.slug}`}>{p.title_en}</Link> : p.title_en}<div className="muted">{p.business_name} · {p.category_name}</div></td><td>{p.price ? rs(p.price) : '—'}</td><td>{p.stock ?? 0}</td><td><span className={`badge ${ST[p.status]?.[1] ?? 'gray'}`}>{ST[p.status]?.[0] ?? p.status}</span></td>
        <td className="row"><button className="btn ghost sm" onClick={() => setFix(p.id)}>Theek karein</button>{p.status === 'published' && <button className="btn ghost sm" onClick={() => { const note = askReason('product website se hatana'); if (note) act.run(() => api(`/admin/products/${p.id}/moderate`, { method: 'POST', body: { action: 'unpublish', note } }), 'Website se hata diya; dukaandar ko wajah bata di').then(l.reload); }}>Website se hatayein</button>}
          <button className="btn ghost sm red" onClick={() => { const reason = askReason(`${p.title_en} ko Trash mein`); if (reason) act.run(() => api(`/admin/trash/product/${p.id}/delete`, { method: 'POST', body: { reason, confirm: true } }), 'Trash mein chala gaya. Wahan se wapas aa sakta hai.').then(l.reload); }}>Trash</button></td></tr>)}</tbody></table></Scroll>
    {l.data && !l.data.products.length && <None>Kuch nahi mila.</None>}
    <div className="row">{page > 1 && <button className="btn ghost" onClick={() => setPage(page - 1)}>Pichla</button>}{l.data?.products.length === 50 && <button className="btn ghost" onClick={() => setPage(page + 1)}>Agla</button>}</div>
    {fix && <ItemFix id={fix} onClose={(ch) => { setFix(''); if (ch) l.reload(); }} />}
    <Controls flags={['admin_edit_products', 'product_photo_rule', 'product_sizes_form']} settings={[['product.min_photos', 'Kam se kam kitni tasveerein', 'Tab chalta hai jab "Saman ki tasveer zaroori" On ho'], ['product.require_moderation', 'Naya saman pehle main dekhoon', 'Off: dukaandar ka saman foran nazar aata hai']]} />
  </div>;
}
