'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, isLoggedIn, rs } from '@/lib/api';
import { uploadFile } from '@/lib/upload';
import { Msg, useAction, useApi } from '@/components/ui';
import { LocationPicker, MapLink, type Point } from '@/components/location';

const STATUS_LABEL: Record<string, string> = { pending_verification: 'Waiting for approval', rejected: 'Not approved', suspended: 'Suspended', temporarily_closed: 'Closed for now', draft: 'Draft' };
const TAB_LABEL: Record<string, string> = { dashboard: 'Dashboard', products: 'Products', orders: 'Orders', documents: 'Documents' };
const DASH_LABEL: Record<string, string> = {
  new_orders: 'New orders', in_progress: 'In progress', delivered_30d: 'Delivered (30 days)', sales_30d: 'Sales (30 days)',
  payable: 'Owed to you', commissionReceivable: 'Commission due', net: 'Balance',
};
type Mine = { id: string; business_name: string; status: string; city_id: string; new_orders_restricted: boolean; restriction_reason: string | null; rejection_reason: string | null;
  shop_address?: string; latitude?: number | null; longitude?: number | null };
const NEXT: Record<string, string[]> = {
  pending: ['confirmed', 'cancelled'], confirmed: ['preparing', 'cancelled'], preparing: ['ready_for_pickup', 'assigned_for_delivery', 'shipped'],
  assigned_for_delivery: ['out_for_delivery'], out_for_delivery: ['delivered', 'delivery_failed'], ready_for_pickup: ['delivered'], delivery_failed: ['out_for_delivery', 'returned'],
};

function Register({ onDone }: { onDone: () => void }) {
  const cities = useApi<{ cities: { id: string; name_en: string; name_ur: string | null; seller_registration: boolean; launch_state: string }[] }>('/cities');
  const [f, setF] = useState({ businessName: '', ownerName: '', contactPhone: '', cityId: '', shopAddress: '', storeName: '' });
  const [loc, setLoc] = useState<Point | null>(null);
  const act = useAction();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const open = cities.data?.cities.filter((c) => c.seller_registration) ?? [];
  return (
    <form className="card stack" style={{ maxWidth: 560 }} onSubmit={(e) => { e.preventDefault(); act.run(() => api('/seller/register', { method: 'POST', body: { ...f, storeName: f.storeName || f.businessName, ...(loc ?? {}) } }), 'Shop details saved. Now upload your documents.').then((r) => r && onDone()); }}>
      <h2 style={{ marginTop: 0 }}>Become a Zahi Bazaar seller</h2>
      <ol className="muted" style={{ margin: 0, paddingInlineStart: 18 }}>
        <li><b>Shop details</b> (this form)</li>
        <li>Upload your <b>CNIC front and back</b> and a <b>shop photo</b> (next screen)</li>
        <li>Zahi Bazaar checks them and approves your shop. Then you add your products.</li>
      </ol>
      <label>Shop / business name</label><input value={f.businessName} onChange={set('businessName')} required />
      <label>Owner name (as on CNIC)</label><input value={f.ownerName} onChange={set('ownerName')} required />
      <label>Contact mobile</label><input value={f.contactPhone} onChange={set('contactPhone')} inputMode="tel" placeholder="03001234567" required />
      <label>City</label><select value={f.cityId} onChange={set('cityId')} required><option value="">—</option>{open.map((c) => <option key={c.id} value={c.id}>{c.name_en}{c.name_ur ? ` · ${c.name_ur}` : ''}</option>)}</select>
      {cities.data && !open.length && <div className="alert info">Seller sign-up is not open in any city yet.</div>}
      <label>Shop address</label><input value={f.shopAddress} onChange={set('shopAddress')} placeholder="Bazaar, street, landmark" required />
      <label>Shop location on the map (optional, best done standing at the shop)</label>
      <LocationPicker value={loc} onChange={setLoc} />
      <label>Store name shown to customers (leave empty to use the shop name)</label><input value={f.storeName} onChange={set('storeName')} />
      <button className="btn" disabled={act.busy}>Next: upload documents</button>
      <Msg error={act.error} ok={act.ok} />
    </form>
  );
}

type DocState = { requirements: { doc_type: string; label_en: string; label_ur: string | null; is_required: boolean }[];
  documents: { id: string; doc_type: string; status: string; created_at: string }[] };
const DOC_STATUS: Record<string, [string, string]> = {
  submitted: ['Waiting for review', 'orange'], pending: ['Waiting for review', 'orange'], accepted: ['Accepted', 'green'], rejected: ['Rejected: upload again', 'red'],
};

/** Verification checklist: what is needed, what was uploaded, and the review result. Shown until the shop is approved. */
function Documents({ sellerId, compact }: { sellerId: string; compact?: boolean }) {
  const st = useApi<DocState>(`/seller/${sellerId}/documents`, [sellerId]);
  const act = useAction();
  const upload = (docType: string, file?: File) => file && act.run(async () => {
    const u = await uploadFile(file, 'seller_document', sellerId);
    await api(`/seller/${sellerId}/documents`, { method: 'POST', body: { docType, storageKey: u.key } });
    st.reload();
  }, 'Uploaded. Zahi Bazaar will review it.');
  const latest = (t: string) => st.data?.documents.find((d) => d.doc_type === t);
  const missing = st.data?.requirements.filter((r) => r.is_required && !['accepted', 'submitted', 'pending'].includes(latest(r.doc_type)?.status ?? '')) ?? [];
  return (
    <div className="card stack" style={{ maxWidth: 620 }}>
      <h3 style={{ marginTop: 0 }}>{compact ? 'Step 2: verification documents' : 'Verification documents'}</h3>
      {missing.length > 0
        ? <div className="alert info">Please upload: {missing.map((m) => m.label_en).join(', ')}. Your shop can be approved after these are checked.</div>
        : st.data && <div className="alert ok">All required documents are uploaded. Zahi Bazaar will review them.</div>}
      {st.data?.requirements.map((r) => { const d = latest(r.doc_type); const [label, tone] = DOC_STATUS[d?.status ?? ''] ?? ['Not uploaded', 'gray'];
        return (
          <div key={r.doc_type} className="row between" style={{ flexWrap: 'wrap', gap: 8, borderBottom: '1px solid var(--zb-border)', paddingBottom: 8 }}>
            <div><b>{r.label_en}</b> {r.label_ur && <span dir="rtl" className="muted">{r.label_ur}</span>} {r.is_required ? '' : <span className="muted">(optional)</span>}
              <div><span className={`badge ${tone}`}>{label}</span></div></div>
            {d?.status !== 'accepted' && <label className="btn secondary" style={{ cursor: 'pointer' }}>{d ? 'Upload again' : 'Upload'}
              <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" style={{ display: 'none' }} disabled={act.busy}
                onChange={(e) => { upload(r.doc_type, e.target.files?.[0]); e.target.value = ''; }} /></label>}
          </div>
        ); })}
      <p className="muted" style={{ margin: 0 }}>Photo or PDF, up to 8 MB. Documents are stored privately: only you and the Zahi Bazaar verification team can open them.</p>
      <Msg error={act.error ?? st.error} ok={act.ok} />
    </div>
  );
}

function Products({ sellerId }: { sellerId: string }) {
  const list = useApi<{ products: { id: string; slug: string; title_en: string; status: string; moderation_note: string | null }[] }>(`/seller/${sellerId}/products`);
  const cats = useApi<{ categories: { id: string; name_en: string }[] }>('/categories');
  const [f, setF] = useState({ titleEn: '', titleUr: '', categoryId: '', descriptionEn: '', price: '', salePrice: '', stock: '1', sku: '', allowCourier: false });
  const [img, setImg] = useState<File | null>(null);
  const act = useAction();
  const create = () => act.run(async () => {
    const r = await api<{ id: string }>(`/seller/${sellerId}/products`, { method: 'POST', body: {
      titleEn: f.titleEn, titleUr: f.titleUr || undefined, categoryId: f.categoryId, descriptionEn: f.descriptionEn || undefined, allowCourier: f.allowCourier,
      variants: [{ sku: f.sku || `SKU-${Date.now()}`, price: Math.round(Number(f.price) * 100), salePrice: f.salePrice ? Math.round(Number(f.salePrice) * 100) : null, stock: Number(f.stock) }] } });
    if (img) { const u = await uploadFile(img, 'product', sellerId); await api(`/seller/${sellerId}/products/${r.id}/media`, { method: 'POST', body: { mediaId: u.id } }); }
    list.reload();
  }, 'Product saved as draft. Submit it for review when ready.');
  return (
    <div className="two">
      <div className="stack">
        <table><thead><tr><th>Product</th><th>Status</th><th></th></tr></thead><tbody>
          {list.data?.products.map((p) => <tr key={p.id}><td>{p.title_en}{p.moderation_note && <div className="muted">{p.moderation_note}</div>}</td><td><span className="badge">{p.status}</span></td>
            <td>{['draft', 'rejected'].includes(p.status) && <button className="btn ghost" onClick={() => act.run(() => api(`/seller/${sellerId}/products/${p.id}/submit`, { method: 'POST' }), 'Sent for review').then(list.reload)}>Submit</button>}
              {p.status === 'published' && <Link href={`/p/${p.slug}`}>View</Link>}</td></tr>)}
        </tbody></table>
      </div>
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Add product</h3>
        <label>Title (English)</label><input value={f.titleEn} onChange={(e) => setF({ ...f, titleEn: e.target.value })} />
        <label>عنوان (اردو)</label><input dir="rtl" value={f.titleUr} onChange={(e) => setF({ ...f, titleUr: e.target.value })} />
        <label>Category</label><select value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}><option value="">—</option>{cats.data?.categories.map((c) => <option key={c.id} value={c.id}>{c.name_en}</option>)}</select>
        <label>Description</label><textarea value={f.descriptionEn} onChange={(e) => setF({ ...f, descriptionEn: e.target.value })} />
        <div className="row"><div><label>Price (Rs)</label><input type="number" min={1} value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></div>
          <div><label>Sale price (Rs)</label><input type="number" min={0} value={f.salePrice} onChange={(e) => setF({ ...f, salePrice: e.target.value })} /></div>
          <div><label>Stock</label><input type="number" min={0} value={f.stock} onChange={(e) => setF({ ...f, stock: e.target.value })} /></div></div>
        <label>SKU</label><input value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} />
        <label><input type="checkbox" checked={f.allowCourier} onChange={(e) => setF({ ...f, allowCourier: e.target.checked })} /> Also sell nationwide by courier</label>
        <label>Photo (JPG, PNG or WEBP, up to 5 MB)</label><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setImg(e.target.files?.[0] ?? null)} />
        <p><button className="btn" disabled={act.busy || !f.titleEn || !f.categoryId || !f.price} onClick={create}>Save product</button></p>
        <Msg error={act.error} ok={act.ok} />
      </div>
    </div>
  );
}

function Orders({ sellerId }: { sellerId: string }) {
  const list = useApi<{ orders: { id: string; sub_number: string; order_number: string; status: string; delivery_method: string; items_total: number; cod_amount: number; customer_name: string; area_name: string | null; created_at: string }[] }>(`/seller/${sellerId}/orders`);
  const act = useAction();
  const move = (id: string, to: string) => {
    let body: Record<string, string> = { to };
    if (to === 'delivered') { const code = prompt('Enter the customer\'s confirmation code'); if (!code) return; body = { to, code }; }
    if (['cancelled', 'delivery_failed'].includes(to)) { const r = prompt('Reason'); if (!r) return; body = { to, failedReason: r, note: r }; }
    act.run(() => api(`/seller/${sellerId}/orders/${id}/status`, { method: 'POST', body }), 'Updated').then(list.reload);
  };
  return (
    <div className="stack"><Msg error={act.error} ok={act.ok} />
      <table><thead><tr><th>Order</th><th>Customer</th><th>Method</th><th>Amount</th><th>Status</th><th>Next step</th></tr></thead><tbody>
        {list.data?.orders.map((o) => <tr key={o.id}><td>{o.sub_number}<div className="muted">{new Date(o.created_at).toLocaleString()}</div></td><td>{o.customer_name}<div className="muted">{o.area_name}</div></td>
          <td>{o.delivery_method.replace('_', ' ')}</td><td>{rs(o.items_total)}<div className="muted">COD {rs(o.cod_amount)}</div></td><td><span className="badge">{o.status}</span></td>
          <td className="row">{(NEXT[o.status] ?? []).filter((s) => o.delivery_method === 'courier' || s !== 'shipped').map((s) => <button key={s} className="btn ghost" disabled={act.busy} onClick={() => move(o.id, s)}>{s.replaceAll('_', ' ')}</button>)}</td></tr>)}
      </tbody></table>
    </div>
  );
}

function ShopLocation({ seller, onSaved }: { seller: Mine; onSaved: () => void }) {
  const [edit, setEdit] = useState(false);
  const [loc, setLoc] = useState<Point | null>(null);
  const act = useAction();
  const save = () => loc && act.run(() => api(`/seller/${seller.id}/location`, { method: 'PUT', body: loc }), 'Shop location saved').then((r) => { if (r) { setEdit(false); setLoc(null); onSaved(); } });
  return (
    <div className="card stack">
      <div className="row between"><b>Shop location</b>
        {!edit && <button type="button" className="btn ghost" onClick={() => setEdit(true)}>{seller.latitude != null ? 'Update location' : 'Set location'}</button>}</div>
      <MapLink p={seller} label="Shop on map" />
      {edit && <>
        <LocationPicker value={loc} onChange={setLoc} />
        <div className="row"><button type="button" className="btn" disabled={!loc || act.busy} onClick={save}>Save location</button>
          <button type="button" className="btn ghost" onClick={() => { setEdit(false); setLoc(null); }}>Cancel</button></div>
      </>}
      <Msg error={act.error} ok={act.ok} />
    </div>
  );
}

export default function SellerCenter() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [tab, setTab] = useState('dashboard');
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => setAuthed(isLoggedIn()), []);
  const mine = useApi<{ sellers: Mine[] }>(authed ? '/seller/mine' : null, [authed]);
  const seller = mine.data?.sellers.find((s) => s.id === sel) ?? mine.data?.sellers[0];
  const dash = useApi<{ counts: Record<string, number>; lowStock: number; balances: Record<string, number>; commission: Record<string, unknown> }>(seller?.status === 'approved' ? `/seller/${seller.id}/dashboard` : null, [seller?.id]);
  if (authed === false) return <div className="card">Please <Link href="/login?next=/seller">log in</Link> or <Link href="/register">create an account</Link> to open the Seller Center.</div>;
  if (!mine.data) return <Msg error={mine.error} />;
  if (!seller) return <Register onDone={mine.reload} />;
  return (
    <div className="stack">
      <div className="row between"><h1 style={{ margin: 0 }}>Seller Center · {seller.business_name}</h1>
        {mine.data.sellers.length > 1 && <select style={{ width: 'auto' }} value={seller.id} onChange={(e) => setSel(e.target.value)}>{mine.data.sellers.map((s) => <option key={s.id} value={s.id}>{s.business_name}</option>)}</select>}</div>
      {seller.status !== 'approved' && <div className="alert info">Status: <b>{STATUS_LABEL[seller.status] ?? seller.status.replaceAll('_', ' ')}</b>. {seller.rejection_reason ?? (seller.status === 'pending_verification' ? 'Upload your documents below. Zahi Bazaar will check them and approve your shop.' : '')}</div>}
      {['pending_verification', 'rejected'].includes(seller.status) && <Documents sellerId={seller.id} compact />}
      {seller.new_orders_restricted && <div className="alert err">New orders are paused: {seller.restriction_reason}</div>}
      <ShopLocation seller={seller} onSaved={mine.reload} />
      <div className="tabs">{['dashboard', 'products', 'orders', 'documents'].map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{TAB_LABEL[t]}</button>)}</div>
      {tab === 'dashboard' && (dash.data ? <div className="kpi">
        {Object.entries(dash.data.counts ?? {}).map(([k, v]) => <div key={k} className="card">{DASH_LABEL[k] ?? k.replaceAll('_', ' ')}<b>{k === 'sales_30d' ? rs(Number(v)) : v}</b></div>)}
        <div className="card">Low stock items<b>{dash.data.lowStock}</b></div>
        {Object.entries(dash.data.balances ?? {}).map(([k, v]) => <div key={k} className="card">{DASH_LABEL[k] ?? k.replaceAll('_', ' ')}<b>{rs(v)}</b></div>)}
      </div> : <p className="muted">The dashboard opens after approval.</p>)}
      {tab === 'products' && <Products sellerId={seller.id} />}
      {tab === 'orders' && <Orders sellerId={seller.id} />}
      {tab === 'documents' && !['pending_verification', 'rejected'].includes(seller.status) && <Documents sellerId={seller.id} />}
    </div>
  );
}
