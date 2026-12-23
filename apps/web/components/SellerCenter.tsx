'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, isLoggedIn, mediaUrl, rs } from '@/lib/api';
import { useFlagOn } from '@/lib/flags';
import { uploadFile } from '@/lib/upload';
import { Msg, useAction, useApi } from '@/components/ui';
import { ProductFile, ProductOptions, SellerCoupons, SellerMoney, SellerReturns, SellerReviews, SellerTeam } from '@/components/SellerMore';
import { PushCard } from '@/components/PushCard';
import { ChatList, ChatRoom } from '@/components/Chat';
import { LocationPicker, MapLink, type Point } from '@/components/location';

const STATUS_LABEL: Record<string, string> = { pending_verification: 'Waiting for approval', rejected: 'Not approved', suspended: 'Suspended', temporarily_closed: 'Closed for now', draft: 'Draft' };
const TAB_LABEL: Record<string, string> = { dashboard: 'Home', orders: 'Orders', chat: 'Chat', products: 'Products', shop: 'Meri dukaan', delivery: 'Delivery', documents: 'Documents', earnings: 'Kamai', returns: 'Wapsi', money: 'Hisab', coupons: 'Coupons', reviews: 'Raaye', team: 'Team' };
const TAB_ICON: Record<string, string> = { dashboard: '🏠', orders: '📦', chat: '💬', products: '🏷️', shop: '🏪', delivery: '🚚', documents: '📄', earnings: '💰', returns: '↩️', money: '🧾', coupons: '🎟️', reviews: '⭐', team: '👥' };
const UR_DAYS = ['Itwar', 'Peer', 'Mangal', 'Budh', 'Jumeraat', 'Juma', 'Hafta'];
const PRODUCT_STATUS: Record<string, string> = { draft: 'Draft (not sent)', pending_review: 'Waiting for Zahi Bazaar check', published: 'Live', rejected: 'Needs changes', archived: 'Hidden' };
const ORDER_STATUS: Record<string, string> = {
  pending: 'New order', confirmed: 'Accepted', preparing: 'Being prepared', ready_for_pickup: 'Ready for pickup', assigned_for_delivery: 'Rider assigned',
  shipped: 'Sent by courier', out_for_delivery: 'Out for delivery', delivered: 'Delivered', completed: 'Completed', cancelled: 'Cancelled',
  delivery_failed: 'Delivery failed', returned: 'Returned' };
const ACTION_LABEL: Record<string, string> = {
  confirmed: 'Accept', cancelled: 'Cancel', preparing: 'Start preparing', ready_for_pickup: 'Ready for pickup', assigned_for_delivery: 'Give to rider',
  shipped: 'Sent by courier', out_for_delivery: 'Out for delivery', delivered: 'Delivered', delivery_failed: 'Could not deliver', returned: 'Returned to shop' };
const SETUP_LABEL: Record<string, [string, string]> = {
  documents: ['Upload CNIC front and back', 'documents'], approved: ['Zahi Bazaar approves your shop', 'documents'], location: ['Set your shop on the map', ''],
  delivery: ['Set delivery charges and areas', 'delivery'], first_product: ['Add your first product', 'products'], live: ['First product goes live', 'products'] };
/** How a delivery time reads for customers: "30 min", "1 hour", "1.5 hours", "1 day". */
function etaText(m: number): string {
  if (!m || m < 1) return '—';
  if (m < 60) return `${m} min`;
  if (m < 1440) { const h = Math.round(m / 30) / 2; return `${h} hour${h === 1 ? '' : 's'}`; }
  const d = Math.round(m / 1440); return `${d} day${d === 1 ? '' : 's'}`;
}
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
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

type ProductRow = { id: string; slug: string; title_en: string; status: string; moderation_note: string | null; image_key: string | null;
  variants: { id: string; sku: string; price: number; salePrice: number | null; onHand: number | null; reserved: number | null }[] | null };
type ProductDetail = { product: { id: string; slug: string; status: string; title_en: string; title_ur: string | null; description_en: string | null;
  category_id: string; moderation_note: string | null; was_live: boolean; publish_at: string | null; unpublish_at: string | null };
  variants: { id: string; sku: string; price: number; sale_price: number | null; is_active: boolean; options: Record<string, string> | null; on_hand: number | null; reserved: number | null }[];
  images: { id: string; storage_key: string }[] };

/** Stock for one item: − / + one, or type the new count. Changes go live at once (no review). */
function StockBox({ sellerId, v, onDone }: { sellerId: string; v: { id: string; onHand: number | null; reserved: number | null }; onDone: () => void }) {
  const act = useAction();
  const [val, setVal] = useState(String(v.onHand ?? 0));
  useEffect(() => setVal(String(v.onHand ?? 0)), [v.onHand]);
  const setTo = (next: number) => {
    const delta = next - (v.onHand ?? 0);
    if (!Number.isInteger(next) || next < 0 || delta === 0) return;
    act.run(() => api(`/seller/${sellerId}/inventory/${v.id}/adjust`, { method: 'POST', body: { delta, reason: 'Stock updated by the shop', kind: delta > 0 ? 'stock_in' : 'adjustment' } }), 'Stock saved').then(onDone);
  };
  return (
    <div>
      <div className="row" style={{ gap: 4 }}>
        <button type="button" className="btn ghost" style={{ padding: '2px 10px' }} disabled={act.busy || (v.onHand ?? 0) <= 0} onClick={() => setTo((v.onHand ?? 0) - 1)} aria-label="One less">−</button>
        <input type="number" min={0} value={val} onChange={(e) => setVal(e.target.value)} onBlur={() => setTo(Number(val))}
          onKeyDown={(e) => { if (e.key === 'Enter') setTo(Number(val)); }} style={{ width: 70, textAlign: 'center' }} aria-label="Stock" />
        <button type="button" className="btn ghost" style={{ padding: '2px 10px' }} disabled={act.busy} onClick={() => setTo((v.onHand ?? 0) + 1)} aria-label="One more">+</button>
      </div>
      {(v.reserved ?? 0) > 0 && <div className="muted" style={{ fontSize: 12 }}>{v.reserved} in open orders</div>}
      {act.error && <div className="alert err" style={{ fontSize: 12 }}>{act.error}</div>}
    </div>
  );
}

function EditProduct({ sellerId, id, cats, onClose }: { sellerId: string; id: string; cats: { id: string; name_en: string }[]; onClose: (changed: boolean) => void }) {
  const d = useApi<ProductDetail>(`/seller/${sellerId}/products/${id}`, [id]);
  const [f, setF] = useState<null | { titleEn: string; titleUr: string; descriptionEn: string; categoryId: string; price: string; salePrice: string }>(null);
  const act = useAction();
  useEffect(() => {
    if (!d.data || f) return;
    const v = d.data.variants[0];
    setF({ titleEn: d.data.product.title_en, titleUr: d.data.product.title_ur ?? '', descriptionEn: d.data.product.description_en ?? '',
      categoryId: d.data.product.category_id, price: v ? String(Number(v.price) / 100) : '', salePrice: v?.sale_price != null ? String(Number(v.sale_price) / 100) : '' });
  }, [d.data, f]);
  if (!d.data || !f) return <div className="card"><Msg error={d.error} />{!d.error && 'Loading…'}</div>;
  const pr = d.data.product; const v = d.data.variants[0];
  const priceN = Number(f.price), saleN = f.salePrice ? Number(f.salePrice) : null;
  const priceErr = !(priceN > 0) ? 'Enter the price in rupees, above 0.' : null;
  const saleErr = saleN != null && (!(saleN > 0) || saleN >= priceN) ? `Discount price must be lower than the price (Rs ${f.price}). Leave it empty if there is no discount.` : null;
  const textChanged = f.titleEn !== pr.title_en || f.titleUr !== (pr.title_ur ?? '') || f.descriptionEn !== (pr.description_en ?? '') || f.categoryId !== pr.category_id;
  const save = () => (priceErr || saleErr) ? undefined : act.run(async () => {
    if (textChanged) await api(`/seller/${sellerId}/products/${id}`, { method: 'PATCH', body: { titleEn: f.titleEn, titleUr: f.titleUr || undefined,
      descriptionEn: f.descriptionEn || undefined, categoryId: f.categoryId } });
    if (v) await api(`/seller/${sellerId}/variants/${v.id}`, { method: 'PATCH', body: { price: Math.round(priceN * 100), salePrice: saleN != null ? Math.round(saleN * 100) : null } });
    onClose(true);
  }, textChanged && pr.status === 'published' ? 'Saved. The new text is checked by Zahi Bazaar before it shows.' : 'Saved');
  const addPhoto = (file?: File) => file && act.run(async () => {
    const u = await uploadFile(file, 'product', sellerId);
    await api(`/seller/${sellerId}/products/${id}/media`, { method: 'POST', body: { mediaId: u.id, sortOrder: d.data!.images.length } });
    d.reload();
  }, 'Photo added');
  const removePhoto = (pmId: string) => confirm('Remove this photo?') && act.run(async () => { await api(`/seller/${sellerId}/products/${id}/media/${pmId}`, { method: 'DELETE' }); d.reload(); }, 'Photo removed');
  return (
    <div className="card stack">
      <div className="row between"><h3 style={{ margin: 0 }}>Edit product</h3><button type="button" className="btn ghost" onClick={() => onClose(false)}>Close</button></div>
      <p className="muted" style={{ margin: 0 }}>Price, discount and stock change at once. Changing the title, description or category of a live product sends it to Zahi Bazaar for a quick check first.</p>
      <label>Title (English)</label><input value={f.titleEn} onChange={(e) => setF({ ...f, titleEn: e.target.value })} />
      <label>عنوان (اردو)</label><input dir="rtl" value={f.titleUr} onChange={(e) => setF({ ...f, titleUr: e.target.value })} />
      <label>Category</label><select value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}>{cats.map((c) => <option key={c.id} value={c.id}>{c.name_en}</option>)}</select>
      <label>Description</label><textarea value={f.descriptionEn} onChange={(e) => setF({ ...f, descriptionEn: e.target.value })} />
      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div><label>Price (Rs)</label><input type="number" min={1} value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></div>
        <div><label>Discount price (Rs, optional)</label><input type="number" min={0} value={f.salePrice} placeholder="Leave empty if no discount" onChange={(e) => setF({ ...f, salePrice: e.target.value })} /></div>
      </div>
      {priceErr && <div className="alert err">{priceErr}</div>}
      {saleErr && <div className="alert err">{saleErr}</div>}
      {textChanged && pr.status === 'published' && <div className="alert info">These text changes will be checked before customers see them.</div>}
      <b>Photos</b>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {d.data.images.map((im) => <div key={im.id} style={{ position: 'relative' }}>
          <img src={mediaUrl(im.storage_key)} alt="" width={84} height={84} style={{ objectFit: 'cover', borderRadius: 8 }} />
          <button type="button" className="btn ghost" style={{ position: 'absolute', top: 2, right: 2, padding: '0 6px', background: '#fff' }} onClick={() => removePhoto(im.id)} aria-label="Remove photo">×</button></div>)}
        <label className="btn secondary" style={{ cursor: 'pointer' }}>Add photo<input type="file" accept="image/jpeg,image/png,image/webp" style={{ display: 'none' }}
          onChange={(e) => { addPhoto(e.target.files?.[0]); e.target.value = ''; }} /></label>
      </div>
      <ProductOptions sellerId={sellerId} productId={id} variants={d.data.variants} publishAt={pr.publish_at} unpublishAt={pr.unpublish_at} onDone={d.reload} />
      <p><button className="btn" disabled={act.busy || !!priceErr || !!saleErr || f.titleEn.trim().length < 3} onClick={save}>{act.busy ? 'Saving…' : 'Save changes'}</button></p>
      <Msg error={act.error} ok={act.ok} />
    </div>
  );
}

function Products({ sellerId }: { sellerId: string }) {
  const list = useApi<{ products: ProductRow[] }>(`/seller/${sellerId}/products?limit=100`);
  const cats = useApi<{ categories: { id: string; name_en: string }[] }>('/categories');
  const [editing, setEditing] = useState<string | null>(null);
  const [f, setF] = useState({ titleEn: '', titleUr: '', categoryId: '', descriptionEn: '', price: '', salePrice: '', stock: '1', sku: '', allowCourier: false });
  const [img, setImg] = useState<File | null>(null);
  const act = useAction();
  const rowAct = useAction();
  // Checked here first, so the seller sees exactly what to fix next to the field.
  const priceN = Number(f.price), saleN = f.salePrice ? Number(f.salePrice) : null;
  const priceErr = f.price && !(priceN > 0) ? 'Enter the price in rupees, above 0.' : null;
  const saleErr = saleN != null && (!(saleN > 0) || saleN >= priceN) ? `Sale price must be lower than the price (Rs ${f.price || '?'}). Leave it empty if there is no discount.` : null;
  const titleErr = f.titleEn && f.titleEn.trim().length < 3 ? 'Title must be at least 3 letters.' : null;
  const create = () => (priceErr || saleErr || titleErr) ? undefined : act.run(async () => {
    const r = await api<{ id: string }>(`/seller/${sellerId}/products`, { method: 'POST', body: {
      titleEn: f.titleEn, titleUr: f.titleUr || undefined, categoryId: f.categoryId, descriptionEn: f.descriptionEn || undefined, allowCourier: f.allowCourier,
      variants: [{ sku: f.sku || `SKU-${Date.now()}`, price: Math.round(Number(f.price) * 100), salePrice: f.salePrice ? Math.round(Number(f.salePrice) * 100) : null, stock: Number(f.stock) }] } });
    if (img) { const u = await uploadFile(img, 'product', sellerId); await api(`/seller/${sellerId}/products/${r.id}/media`, { method: 'POST', body: { mediaId: u.id } }); }
    setF({ titleEn: '', titleUr: '', categoryId: f.categoryId, descriptionEn: '', price: '', salePrice: '', stock: '1', sku: '', allowCourier: false }); setImg(null);
    list.reload();
  }, 'Product saved. Tap "Send for check" next to it so Zahi Bazaar can put it live.');
  const rowDo = (path: string, method: string, ok: string, ask?: string) => { if (ask && !confirm(ask)) return; rowAct.run(() => api(`/seller/${sellerId}/products/${path}`, { method }), ok).then(list.reload); };
  return (
    <div className="two">
      <div className="stack">
        <Msg error={rowAct.error ?? list.error} ok={rowAct.ok} />
        <ProductFile sellerId={sellerId} onDone={list.reload} />
        {list.data && !list.data.products.length && <p className="muted">No products yet. Add your first one with the form.</p>}
        <table><thead><tr><th>Product</th><th>Price</th><th>Stock</th><th></th></tr></thead><tbody>
          {list.data?.products.map((p) => { const v = p.variants?.[0]; return <tr key={p.id}>
            <td><div className="row" style={{ gap: 8 }}><img src={mediaUrl(p.image_key)} alt="" width={44} height={44} style={{ objectFit: 'cover', borderRadius: 6 }} />
              <div>{p.title_en}<div><span className={`badge ${p.status === 'published' ? 'green' : p.status === 'rejected' ? 'red' : p.status === 'archived' ? 'gray' : 'orange'}`}>{PRODUCT_STATUS[p.status] ?? p.status}</span></div>
              {p.moderation_note && <div className="muted">{p.moderation_note}</div>}</div></div></td>
            <td>{v ? <>{rs(v.salePrice ?? v.price)}{v.salePrice != null && <div className="muted" style={{ textDecoration: 'line-through' }}>{rs(v.price)}</div>}</> : '—'}</td>
            <td>{v && <StockBox sellerId={sellerId} v={v} onDone={list.reload} />}</td>
            <td className="row" style={{ flexWrap: 'wrap', gap: 4 }}>
              <button className="btn secondary" onClick={() => setEditing(p.id)}>Edit</button>
              {['draft', 'rejected'].includes(p.status) && <button className="btn ghost" disabled={rowAct.busy} onClick={() => rowDo(`${p.id}/submit`, 'POST', 'Sent for check')}>Send for check</button>}
              {p.status === 'published' && <Link className="btn ghost" href={`/p/${p.slug}`}>View</Link>}
              <button className="btn ghost" disabled={rowAct.busy} onClick={() => rowDo(`${p.id}/duplicate`, 'POST', 'Copy ban gayi (Draft). Edit kar ke stock likhein.')}>Copy</button>
              {p.status !== 'archived' ? <button className="btn ghost" disabled={rowAct.busy} onClick={() => rowDo(`${p.id}/archive`, 'POST', 'Hidden from customers', `Hide "${p.title_en}" from customers? You can show it again later.`)}>Hide</button>
                : <button className="btn ghost" disabled={rowAct.busy} onClick={() => rowDo(`${p.id}/unarchive`, 'POST', 'Shown again')}>Show</button>}
              <button className="btn ghost" style={{ color: 'var(--zb-bad)' }} disabled={rowAct.busy} onClick={() => rowDo(p.id, 'DELETE', 'Product deleted', `Delete "${p.title_en}" for good? Past orders keep their own copy.`)}>Delete</button>
            </td></tr>; })}
        </tbody></table>
      </div>
      {editing ? <EditProduct sellerId={sellerId} id={editing} cats={cats.data?.categories ?? []} onClose={(changed) => { setEditing(null); if (changed) list.reload(); }} /> :
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Add product</h3>
        <label>Title (English)</label><input value={f.titleEn} onChange={(e) => setF({ ...f, titleEn: e.target.value })} />
        {titleErr && <div className="alert err">{titleErr}</div>}
        <label>عنوان (اردو)</label><input dir="rtl" value={f.titleUr} onChange={(e) => setF({ ...f, titleUr: e.target.value })} />
        <label>Category</label><select value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}><option value="">—</option>{cats.data?.categories.map((c) => <option key={c.id} value={c.id}>{c.name_en}</option>)}</select>
        <label>Description</label><textarea value={f.descriptionEn} onChange={(e) => setF({ ...f, descriptionEn: e.target.value })} />
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <div><label>Price (Rs)</label><input type="number" min={1} value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} />
            <div className="muted" style={{ fontSize: 12 }}>Normal price of the item</div></div>
          <div><label>Discount price (Rs, optional)</label><input type="number" min={0} value={f.salePrice} onChange={(e) => setF({ ...f, salePrice: e.target.value })} placeholder="Leave empty if no discount" />
            <div className="muted" style={{ fontSize: 12 }}>Must be lower than the price</div></div>
          <div><label>Stock</label><input type="number" min={0} value={f.stock} onChange={(e) => setF({ ...f, stock: e.target.value })} />
            <div className="muted" style={{ fontSize: 12 }}>How many you have</div></div></div>
        {priceErr && <div className="alert err">{priceErr}</div>}
        {saleErr && <div className="alert err">{saleErr}</div>}
        <label>SKU</label><input value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} />
        <label><input type="checkbox" checked={f.allowCourier} onChange={(e) => setF({ ...f, allowCourier: e.target.checked })} /> Also sell nationwide by courier</label>
        <label>Photo (JPG, PNG or WEBP, up to 5 MB)</label><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setImg(e.target.files?.[0] ?? null)} />
        <p><button className="btn" disabled={act.busy || !f.titleEn || !f.categoryId || !f.price || !!priceErr || !!saleErr || !!titleErr} onClick={create}>Save product</button></p>
        <Msg error={act.error} ok={act.ok} />
      </div>}
    </div>
  );
}

function Orders({ sellerId }: { sellerId: string }) {
  const list = useApi<{ orders: { id: string; sub_number: string; order_number: string; status: string; delivery_method: string; items_total: number; cod_amount: number;
    customer_name: string; customer_phone: string | null; address_line: string | null; landmark: string | null; area_name: string | null; staff_id: string | null; created_at: string }[] }>(`/seller/${sellerId}/orders`);
  const team = useApi<{ staff: { user_id: string; role_code: string; full_name: string }[] }>(`/seller/${sellerId}/staff`);
  const drivers = [...new Map((team.data?.staff ?? []).filter((x) => x.role_code !== 'seller_catalog').map((x) => [x.user_id, x])).values()];
  const act = useAction();
  useEffect(() => { const t = setInterval(list.reload, 30000); return () => clearInterval(t); }, [list.reload]);
  const move = (id: string, to: string) => {
    let body: Record<string, string> = { to };
    if (to === 'delivered') { const code = prompt('Enter the confirmation code the customer tells you'); if (!code) return; body = { to, code }; }
    if (['cancelled', 'delivery_failed'].includes(to)) { const r = prompt('Reason (the customer will see it)'); if (!r) return; body = { to, failedReason: r, note: r }; }
    act.run(() => api(`/seller/${sellerId}/orders/${id}/status`, { method: 'POST', body }), 'Updated').then(list.reload);
  };
  const wa = (phone: string, o: { customer_name: string; sub_number: string; status: string }) => `https://wa.me/${phone.replace(/[^0-9]/g, '').replace(/^0/, '92')}?text=${encodeURIComponent(
    `Assalam o Alaikum ${o.customer_name}, aap ka Zahi Bazaar order ${o.sub_number}: ${ORDER_STATUS[o.status] ?? o.status}.`)}`;
  return (
    <div className="stack"><Msg error={act.error ?? list.error} ok={act.ok} />
      {list.data && !list.data.orders.length && <p className="muted">No orders yet. New orders appear here, and the page checks every 30 seconds.</p>}
      <table><thead><tr><th>Order</th><th>Customer</th><th>Delivery</th><th>Amount</th><th>Status</th><th>Next step</th></tr></thead><tbody>
        {list.data?.orders.map((o) => <tr key={o.id} style={o.status === 'pending' ? { background: '#fff6e8' } : undefined}>
          <td>{o.sub_number}<div className="muted">{new Date(o.created_at).toLocaleString()}</div></td>
          <td>{o.customer_name}<div className="muted">{[o.address_line, o.area_name, o.landmark].filter(Boolean).join(', ')}</div>
            {o.customer_phone && <div className="row" style={{ gap: 6 }}><a href={`tel:${o.customer_phone}`}>Call</a><a href={wa(o.customer_phone, o)} target="_blank" rel="noopener noreferrer">WhatsApp</a></div>}</td>
          <td>{({ seller_delivery: 'Shop delivers', zahi_rider: 'Zahi rider', courier: 'Courier', pickup: 'Customer picks up' } as Record<string, string>)[o.delivery_method] ?? o.delivery_method}
            {drivers.length > 1 && o.delivery_method === 'seller_delivery' && ['confirmed', 'preparing', 'assigned_for_delivery'].includes(o.status) && <select aria-label="Kaun le kar jaye" style={{ marginTop: 6 }} disabled={act.busy} value={o.staff_id ?? ''}
              onChange={(e) => act.run(() => api(`/seller/${sellerId}/orders/${o.id}/assign`, { method: 'POST', body: { staffUserId: e.target.value } }), 'Updated').then(list.reload)}><option value="" disabled>Kaun le kar jaye?</option>{drivers.map((x) => <option key={x.user_id} value={x.user_id}>{x.full_name}</option>)}</select>}</td>
          <td>{rs(o.items_total)}<div className="muted">Collect {rs(o.cod_amount)}</div></td>
          <td><span className={`badge ${o.status === 'pending' ? 'orange' : ''}`}>{ORDER_STATUS[o.status] ?? o.status}</span></td>
          <td className="row" style={{ flexWrap: 'wrap', gap: 4 }}>{(NEXT[o.status] ?? []).filter((x) => o.delivery_method === 'courier' || x !== 'shipped')
            .filter((x) => o.delivery_method !== 'pickup' || !['assigned_for_delivery', 'out_for_delivery'].includes(x))
            .map((x) => <button key={x} className={x === 'cancelled' || x === 'delivery_failed' ? 'btn ghost' : 'btn secondary'} disabled={act.busy} onClick={() => move(o.id, x)}>{ACTION_LABEL[x] ?? x}</button>)}</td></tr>)}
      </tbody></table>
    </div>
  );
}

type DeliveryData = {
  settings: { self_delivery_enabled: boolean; default_charge: number; free_delivery_above: number | null; minimum_order: number; estimated_minutes: number;
    working_hours: { start: string; end: string }; weekly_holidays: number[]; paused: boolean; daily_capacity: number | null } | null;
  coverage: { area_id: string | null; zone_id: string | null; charge: number | null }[];
  areas: { id: string; name_en: string; name_ur: string | null }[];
  store: { pickup_enabled: boolean; pickup_address: string | null } | null;
};

/** Delivery charges, hours and areas, plus store pickup: one simple form. Amounts are typed in rupees. */
function Delivery({ sellerId, onSaved }: { sellerId: string; onSaved?: () => void }) {
  const d = useApi<DeliveryData>(`/seller/${sellerId}/delivery`, [sellerId]);
  const pickupOn = useFlagOn('store_pickup');
  const [f, setF] = useState<null | { self: boolean; charge: string; freeAbove: string; minOrder: string; minutes: string; start: string; end: string; holidays: number[]; paused: boolean;
    pickup: boolean; pickupAddress: string; allAreas: boolean; areas: Record<string, string> }>(null);
  const act = useAction();
  useEffect(() => {
    if (!d.data || f) return;
    const st = d.data.settings;
    const areaRows = d.data.coverage.filter((c) => c.area_id);
    setF({ self: st?.self_delivery_enabled ?? true, charge: String((st?.default_charge ?? 10000) / 100), freeAbove: st?.free_delivery_above != null ? String(st.free_delivery_above / 100) : '',
      minOrder: String((st?.minimum_order ?? 0) / 100), minutes: String(st?.estimated_minutes ?? 60),
      start: st?.working_hours?.start ?? '09:00', end: st?.working_hours?.end ?? '21:00', holidays: st?.weekly_holidays ?? [], paused: st?.paused ?? false,
      pickup: d.data.store?.pickup_enabled ?? false, pickupAddress: d.data.store?.pickup_address ?? '',
      allAreas: areaRows.length === 0, areas: Object.fromEntries(areaRows.map((c) => [c.area_id!, c.charge != null ? String(c.charge / 100) : ''])) });
  }, [d.data, f]);
  if (!d.data || !f) return <Msg error={d.error} />;
  const paisa = (v: string) => Math.round(Number(v || '0') * 100);
  const save = () => act.run(async () => {
    await api(`/seller/${sellerId}/delivery-settings`, { method: 'PUT', body: { selfDeliveryEnabled: f.self, defaultCharge: paisa(f.charge),
      freeDeliveryAbove: f.freeAbove ? paisa(f.freeAbove) : null, minimumOrder: paisa(f.minOrder), estimatedMinutes: Math.min(10080, Math.max(10, Math.round(Number(f.minutes || '60')))),
      workingHours: { start: f.start, end: f.end }, weeklyHolidays: f.holidays, paused: f.paused, dailyCapacity: null } });
    await api(`/seller/${sellerId}/coverage`, { method: 'PUT', body: { entries: f.allAreas ? [] : Object.entries(f.areas).map(([areaId, ch]) => ({ areaId, charge: ch ? paisa(ch) : null })) } });
    await api(`/seller/${sellerId}/store`, { method: 'PATCH', body: { pickupEnabled: f.pickup, ...(f.pickupAddress ? { pickupAddress: f.pickupAddress } : {}) } });
    onSaved?.();
  }, 'Delivery settings saved');
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch });
  return (
    <div className="card stack" style={{ maxWidth: 680 }}>
      <h3 style={{ marginTop: 0 }}>{pickupOn ? 'Delivery and pickup' : 'Delivery'}</h3>
      <label><input type="checkbox" checked={f.self} onChange={(e) => set({ self: e.target.checked })} /> My shop delivers orders itself</label>
      {f.self && <>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <div><label>Delivery charge (Rs)</label><input type="number" min={0} value={f.charge} onChange={(e) => set({ charge: e.target.value })} style={{ maxWidth: 140 }} /></div>
          <div><label>Free delivery above (Rs, optional)</label><input type="number" min={0} value={f.freeAbove} onChange={(e) => set({ freeAbove: e.target.value })} style={{ maxWidth: 160 }} /></div>
          <div><label>Minimum order (Rs)</label><input type="number" min={0} value={f.minOrder} onChange={(e) => set({ minOrder: e.target.value })} style={{ maxWidth: 140 }} /></div>
          <div><label>Delivery time (minutes)</label><input type="number" min={10} step={5} value={f.minutes} onChange={(e) => set({ minutes: e.target.value })} style={{ maxWidth: 120 }} />
            <div className="row" style={{ gap: 4, flexWrap: 'wrap', marginTop: 4 }}>{[30, 45, 60, 90, 120].map((m) => (
              <button key={m} type="button" className={Number(f.minutes) === m ? 'btn' : 'btn ghost'} style={{ padding: '2px 8px' }} onClick={() => set({ minutes: String(m) })}>{m < 60 ? `${m} min` : m % 60 ? `${m / 60} hr` : `${m / 60} hr`}</button>))}</div>
            <div className="muted" style={{ fontSize: 12 }}>Customers see: {etaText(Number(f.minutes) || 0)}</div></div>
        </div>
        <b>Where do you deliver?</b>
        <label><input type="radio" checked={f.allAreas} onChange={() => set({ allAreas: true })} /> All areas of my city, same charge</label>
        <label><input type="radio" checked={!f.allAreas} onChange={() => set({ allAreas: false })} disabled={!d.data.areas.length} /> Only the areas I tick (each can have its own charge)</label>
        {!d.data.areas.length && <p className="muted" style={{ margin: 0 }}>Zahi Bazaar has not added areas for your city yet, so you deliver to the whole city.</p>}
        {!f.allAreas && <div className="stack" style={{ gap: 4 }}>{d.data.areas.map((a) => { const on = a.id in f.areas; return (
          <div key={a.id} className="row" style={{ gap: 8 }}>
            <label style={{ minWidth: 200 }}><input type="checkbox" checked={on} onChange={(e) => { const next = { ...f.areas }; if (e.target.checked) next[a.id] = ''; else delete next[a.id]; set({ areas: next }); }} /> {a.name_en} {a.name_ur && <span dir="rtl" className="muted">{a.name_ur}</span>}</label>
            {on && <input type="number" min={0} placeholder={`Charge (Rs), empty = ${f.charge}`} value={f.areas[a.id]} onChange={(e) => set({ areas: { ...f.areas, [a.id]: e.target.value } })} style={{ maxWidth: 200 }} />}
          </div>); })}</div>}
      </>}
      <b>Shop timings</b>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div><label>Opens</label><input type="time" value={f.start} onChange={(e) => set({ start: e.target.value })} /></div>
        <div><label>Closes</label><input type="time" value={f.end} onChange={(e) => set({ end: e.target.value })} /></div>
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>Weekly off: {DAYS.map((dname, i) => <label key={dname}><input type="checkbox" checked={f.holidays.includes(i)}
        onChange={(e) => set({ holidays: e.target.checked ? [...f.holidays, i] : f.holidays.filter((x) => x !== i) })} /> {dname}</label>)}</div>
      {pickupOn && <><label><input type="checkbox" checked={f.pickup} onChange={(e) => set({ pickup: e.target.checked })} /> Customers can also pick up from my shop</label>
      {f.pickup && <input placeholder="Pickup address (leave empty to use the shop address)" value={f.pickupAddress} onChange={(e) => set({ pickupAddress: e.target.value })} />}</>}
      <label><input type="checkbox" checked={f.paused} onChange={(e) => set({ paused: e.target.checked })} /> Pause my delivery for now (shop on leave or too busy)</label>
      <p><button className="btn" disabled={act.busy} onClick={save}>Save delivery settings</button></p>
      <Msg error={act.error} ok={act.ok} />
    </div>
  );
}

type ShopData = { shop: { business_name: string; owner_name: string; contact_phone: string | null; contact_email: string | null; shop_address: string | null;
  name: string; name_ur: string | null; slug: string; description: string | null; description_ur: string | null; logo_key: string | null } };

/** "My shop": what customers see (name, logo, about) and the shop's contact details. Timings and pickup are on the Delivery tab. */
function MyShop({ sellerId, isOwner, onSaved }: { sellerId: string; isOwner: boolean; onSaved: () => void }) {
  const d = useApi<ShopData>(`/seller/${sellerId}/shop`, [sellerId]);
  const [f, setF] = useState<null | { name: string; nameUr: string; description: string; descriptionUr: string; phone: string; address: string }>(null);
  const act = useAction();
  useEffect(() => {
    if (!d.data || f) return;
    const sh = d.data.shop;
    setF({ name: sh.name, nameUr: sh.name_ur ?? '', description: sh.description ?? '', descriptionUr: sh.description_ur ?? '', phone: sh.contact_phone ?? '', address: sh.shop_address ?? '' });
  }, [d.data, f]);
  if (!d.data || !f) return <Msg error={d.error} />;
  const sh = d.data.shop;
  const save = () => act.run(async () => {
    await api(`/seller/${sellerId}/store`, { method: 'PATCH', body: { name: f.name, nameUr: f.nameUr, description: f.description, descriptionUr: f.descriptionUr } });
    if (isOwner) await api(`/seller/${sellerId}/profile`, { method: 'PATCH', body: { contactPhone: f.phone || undefined, shopAddress: f.address || undefined } });
    d.reload(); onSaved();
  }, 'Shop details saved');
  const logo = (file?: File) => file && act.run(async () => {
    const u = await uploadFile(file, 'store_logo', sellerId);
    await api(`/seller/${sellerId}/store`, { method: 'PATCH', body: { logoKey: u.key } });
    d.reload();
  }, 'Logo saved');
  return (
    <div className="card stack" style={{ maxWidth: 640 }}>
      <h3 style={{ marginTop: 0 }}>My shop</h3>
      <div className="row" style={{ gap: 12 }}>
        <img src={mediaUrl(sh.logo_key)} alt="Shop logo" width={72} height={72} style={{ objectFit: 'cover', borderRadius: 12, background: '#fff' }} />
        <label className="btn secondary" style={{ cursor: 'pointer' }}>{sh.logo_key ? 'Change logo' : 'Add logo'}<input type="file" accept="image/jpeg,image/png,image/webp" style={{ display: 'none' }}
          onChange={(e) => { logo(e.target.files?.[0]); e.target.value = ''; }} /></label>
        <Link href={`/store/${sh.slug}`} className="btn ghost">See my shop page</Link>
      </div>
      <label>Shop name shown to customers</label><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <label>دکان کا نام (اردو)</label><input dir="rtl" value={f.nameUr} onChange={(e) => setF({ ...f, nameUr: e.target.value })} />
      <label>About the shop</label><textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="What you sell, since when, anything special" />
      <label>دکان کے بارے میں (اردو)</label><textarea dir="rtl" value={f.descriptionUr} onChange={(e) => setF({ ...f, descriptionUr: e.target.value })} />
      {isOwner && <>
        <label>Shop mobile number</label><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" />
        <label>Shop address</label><input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
      </>}
      <p className="muted" style={{ margin: 0 }}>Map location is at the top of this page. Timings and delivery are on the Delivery tab.</p>
      <p><button className="btn" disabled={act.busy || f.name.trim().length < 2} onClick={save}>{act.busy ? 'Saving…' : 'Save shop details'}</button></p>
      <Msg error={act.error} ok={act.ok} />
    </div>
  );
}

function Setup({ steps, onGo }: { steps: { key: string; done: boolean }[]; onGo: (tab: string) => void }) {
  const [open, setOpen] = useState(false);
  const left = steps.filter((x) => !x.done).length;
  if (!left) return null;
  const next = steps.find((x) => !x.done)!;
  const [nextLabel, nextTab] = SETUP_LABEL[next.key] ?? [next.key, ''];
  const pct = Math.round(((steps.length - left) / steps.length) * 100);
  return (
    <div className="card stack">
      <div className="row between"><b>Dukaan tayyar: {steps.length - left} / {steps.length}</b>
        <span>Agla kaam: {nextTab ? <a href="#" onClick={(e) => { e.preventDefault(); onGo(nextTab); }}>{nextLabel}</a> : nextLabel}</span></div>
      <div className="progress"><i style={{ width: `${pct}%` }} /></div>
      <a href="#" className="muted" onClick={(e) => { e.preventDefault(); setOpen(!open); }}>{open ? 'Chhupayein' : 'Poori list dekhein'}</a>
      {open && steps.map((x) => { const [label, tab] = SETUP_LABEL[x.key] ?? [x.key, '']; return (
        <div key={x.key} className="row" style={{ gap: 8 }}>
          <span className={`badge ${x.done ? 'green' : 'gray'}`}>{x.done ? 'Ho gaya' : 'Baqi'}</span>
          {!x.done && tab ? <a href="#" onClick={(e) => { e.preventDefault(); onGo(tab); }}>{label}</a> : <span>{label}</span>}
        </div>); })}
    </div>
  );
}

/** "Dukaan khuli hai / band hai" switch. A closed shop takes no new orders; customers see when it opens. */
function OpenSwitch({ sellerId }: { sellerId: string }) {
  const d = useApi<{ shop: { is_closed_now: boolean; opens_at: string | null; closes_at: string | null }; open: { open: boolean; opensText: string | null } }>(`/seller/${sellerId}/shop`, [sellerId]);
  const act = useAction();
  if (!d.data) return null;
  const closedNow = d.data.shop.is_closed_now;
  const open = d.data.open.open;
  return (
    <div className={`card openbar ${open ? 'isopen' : 'isclosed'}`}>
      <div><b>{open ? '🟢 Dukaan khuli hai' : '🔴 Dukaan band hai'}</b>
        <div className="muted">{open ? (d.data.shop.opens_at ? `Waqt: ${d.data.shop.opens_at} – ${d.data.shop.closes_at}` : 'Har waqt orders aa sakte hain')
          : closedNow ? 'Naye orders ruke hue hain' : `Naye orders ruke hue hain${d.data.open.opensText ? ` · khulegi: ${d.data.open.opensText}` : ''}`}</div></div>
      <button className={closedNow ? 'btn' : 'btn ghost'} disabled={act.busy} onClick={() => act.run(() => api(`/seller/${sellerId}/hours`, { method: 'PUT', body: { closedNow: !closedNow } })).then(d.reload)}>
        {closedNow ? 'Dukaan kholein' : 'Abhi band karein'}</button>
      <Msg error={act.error} />
    </div>
  );
}

function ShopHours({ sellerId }: { sellerId: string }) {
  const d = useApi<{ shop: { opens_at: string | null; closes_at: string | null; closed_days: number[] } }>(`/seller/${sellerId}/shop`, [sellerId]);
  const [f, setF] = useState<null | { allDay: boolean; opens: string; closes: string; off: number[] }>(null);
  const act = useAction();
  useEffect(() => { if (d.data && !f) { const sh = d.data.shop; setF({ allDay: !sh.opens_at, opens: sh.opens_at ?? '09:00', closes: sh.closes_at ?? '22:00', off: (sh.closed_days ?? []).map(Number) }); } }, [d.data, f]);
  if (!f) return null;
  const save = () => act.run(() => api(`/seller/${sellerId}/hours`, { method: 'PUT', body: { opensAt: f.allDay ? null : f.opens, closesAt: f.allDay ? null : f.closes, closedDays: f.off } }), 'Waqt save ho gaya');
  return (
    <div className="card stack">
      <b>🕘 Dukaan ka waqt</b>
      <label className="row" style={{ gap: 8, fontWeight: 400 }}><input type="checkbox" checked={f.allDay} onChange={(e) => setF({ ...f, allDay: e.target.checked })} /> Har waqt khuli (24 ghante)</label>
      {!f.allDay && <div className="row"><label style={{ margin: 0 }}>Khulti hai <input type="time" value={f.opens} onChange={(e) => setF({ ...f, opens: e.target.value })} style={{ width: 130 }} /></label>
        <label style={{ margin: 0 }}>Band hoti hai <input type="time" value={f.closes} onChange={(e) => setF({ ...f, closes: e.target.value })} style={{ width: 130 }} /></label></div>}
      <div><div className="muted">Chhutti ke din</div><div className="row" style={{ gap: 6 }}>{UR_DAYS.map((n, i) => (
        <button key={n} type="button" className={f.off.includes(i) ? 'btn' : 'btn ghost'} style={{ padding: '6px 10px' }}
          onClick={() => setF({ ...f, off: f.off.includes(i) ? f.off.filter((x) => x !== i) : [...f.off, i] })}>{n}</button>))}</div></div>
      <div><button className="btn" disabled={act.busy} onClick={save}>Waqt save karein</button></div>
      <Msg error={act.error} ok={act.ok} />
    </div>
  );
}

/** Kamai: this week's (or month's) sales, commission and best-selling products. */
function Earnings({ sellerId }: { sellerId: string }) {
  const [days, setDays] = useState(7);
  const r = useApi<{ totals: { orders: number; sales: number; commission: number; delivered: number; cancelled: number };
    perDay: { day: string; sales: number; orders: number }[]; topProducts: { title: string; qty: number; amount: number }[] }>(`/seller/${sellerId}/report?days=${days}`, [days]);
  const max = Math.max(1, ...(r.data?.perDay ?? []).map((d) => Number(d.sales)));
  return (
    <div className="stack">
      <div className="row">{[[7, 'Is hafte'], [30, '30 din']].map(([n, l]) => <button key={n} className={days === n ? 'btn secondary' : 'btn ghost'} onClick={() => setDays(Number(n))}>{l}</button>)}</div>
      <Msg error={r.error} />
      {r.data && <>
        <div className="tiles">
          <div className="tile2 green"><b>{rs(r.data.totals.sales)}</b>Sale</div>
          <div className="tile2 blue"><b>{r.data.totals.orders}</b>Orders</div>
          <div className="tile2 orange"><b>{r.data.totals.delivered}</b>Pohanch gaye</div>
          <div className="tile2 navy"><b>{rs(r.data.totals.commission)}</b>Zahi Bazaar commission</div>
        </div>
        <div className="card"><b>Roz ki sale</b>
          <div className="bars">{r.data.perDay.map((d) => <div key={d.day} title={`${d.day}: ${rs(d.sales)}`}><i style={{ height: `${Math.max(4, Math.round(Number(d.sales) / max * 100))}%` }} /><span>{d.day.slice(8)}</span></div>)}
            {r.data.perDay.length === 0 && <span className="muted">Is dauran koi sale nahi.</span>}</div></div>
        <div className="card"><b>Sab se zyada bikne wali cheezein</b>
          {r.data.topProducts.map((p) => <div key={p.title} className="row between" style={{ padding: '6px 0', borderBottom: '1px solid var(--zb-border)' }}><span>{p.title}</span><span><b>{p.qty}</b> · {rs(p.amount)}</span></div>)}
          {r.data.topProducts.length === 0 && <p className="muted">Abhi koi nahi.</p>}</div>
      </>}
    </div>
  );
}

/** Beeps once (no sound file needed). Browsers allow it after the seller has clicked anywhere on the page. */
function beep() {
  try { const C = (window as unknown as { AudioContext: typeof AudioContext }).AudioContext; const ctx = new C(); const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(ctx.destination); g.gain.setValueAtTime(0.2, ctx.currentTime); o.start(); o.stop(ctx.currentTime + 0.4); } catch { /* no sound */ }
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

/** `official`: the owner's own shop inside the admin side. Everything works the same, only that one shop is shown. */
export default function SellerCenter({ official = false }: { official?: boolean }) {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [tab, setTab] = useState('dashboard');
  const [sel, setSel] = useState<string | null>(null), [chatId, setChatId] = useState<string | null>(null), chat = useFlagOn('chat');
  // a notification on the phone opens the right place: /seller?tab=orders, /seller?tab=chat&chat=…
  useEffect(() => { const q = new URLSearchParams(window.location.search), t = q.get('tab'); if (t && t in TAB_LABEL) setTab(t); setChatId(q.get('chat')); }, []);
  useEffect(() => setAuthed(isLoggedIn()), []);
  const mine = useApi<{ sellers: Mine[] }>(authed ? '/seller/mine' : null, [authed]);
  const shops = (mine.data?.sellers ?? []).filter((s) => !official || (s as Mine & { official?: boolean }).official);
  const seller = shops.find((s) => s.id === sel) ?? shops[0];
  const dash = useApi<{ counts: Record<string, number>; lowStock: number; balances: Record<string, number>; commission: Record<string, unknown> }>(seller?.status === 'approved' ? `/seller/${seller.id}/dashboard` : null, [seller?.id]);
  const setup = useApi<{ steps: { key: string; done: boolean }[] }>(seller ? `/seller/${seller.id}/setup` : null, [seller?.id, tab]);
  // new-order alert: checks every 30 seconds while the Seller Center is open
  const [newOrders, setNewOrders] = useState<number | null>(null), [unread, setUnread] = useState(0);
  const [alertMsg, setAlertMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!seller || seller.status !== 'approved') return;
    let last: number | null = null;
    const check = () => api<{ counts: { new_orders: number; unread_chats?: number } }>(`/seller/${seller.id}/dashboard`).then((r) => {
      const n = r.counts?.new_orders ?? 0; setUnread(r.counts?.unread_chats ?? 0);
      if (last !== null && n > last) { beep(); setAlertMsg(`${n - last} new order${n - last > 1 ? 's' : ''}! Open Orders to accept.`); if (document.hidden) document.title = '(New order) Zahi Bazaar'; }
      last = n; setNewOrders(n);
    }).catch(() => {});
    check();
    const t = setInterval(check, 30000);
    const vis = () => { if (!document.hidden) document.title = 'Zahi Bazaar'; };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, [seller?.id, seller?.status]);
  if (authed === false) return <div className="card">Please <Link href="/login?next=/seller">log in</Link> or <Link href="/register">create an account</Link> to open the Seller Center.</div>;
  if (!mine.data) return <Msg error={mine.error} />;
  if (!seller) return official ? <div className="alert info">Is account ko Official Store chalane ki ijazat nahi (official_store.manage).</div> : <Register onDone={mine.reload} />;
  const approved = seller.status === 'approved';
  const tabs = ['dashboard', 'orders', ...(chat && approved ? ['chat'] : []), 'products', 'shop', 'delivery', 'documents', ...(approved ? ['earnings', 'money', 'returns', 'coupons', 'reviews', 'team'] : [])];
  const owner = (seller as Mine & { myRoles?: string[] }).myRoles?.includes('seller_owner') ?? true;
  return (
    <div className="stack seller3">
      <div className="row between">
        <div><div className="muted">{official ? 'Meri apni dukaan' : 'Assalam o Alaikum'}</div><h1 style={{ margin: 0 }}>{official ? 'Products, orders aur kamai' : seller.business_name}</h1></div>
        {shops.length > 1 && <select style={{ width: 'auto' }} value={seller.id} onChange={(e) => setSel(e.target.value)}>{shops.map((s) => <option key={s.id} value={s.id}>{s.business_name}</option>)}</select>}</div>
      {!approved && <div className="alert info">Status: <b>{STATUS_LABEL[seller.status] ?? seller.status.replaceAll('_', ' ')}</b>. {seller.rejection_reason ?? (seller.status === 'pending_verification' ? 'Neeche apne documents upload karein. Zahi Bazaar check kar ke aap ki dukaan approve karega.' : '')}</div>}
      {['pending_verification', 'rejected'].includes(seller.status) && <Documents sellerId={seller.id} compact />}
      {seller.new_orders_restricted && <div className="alert err">Naye orders ruke hue hain: {seller.restriction_reason}</div>}
      {alertMsg && <div className="alert ok row between" role="status"><span>{alertMsg}</span><span className="row" style={{ gap: 6 }}>
        <button className="btn" onClick={() => { setTab('orders'); setAlertMsg(null); }}>Orders kholein</button><button className="btn ghost" onClick={() => setAlertMsg(null)}>Band karein</button></span></div>}
      {setup.data && !(seller as Mine & { official?: boolean }).official && <Setup steps={setup.data.steps} onGo={setTab} />}
      {approved && tab === 'dashboard' && <PushCard ur={false} shop />}
      {approved && tab === 'dashboard' && dash.data && (
        <div className="tiles">
          <a href="#" className="tile2 red" onClick={(e) => { e.preventDefault(); setTab('orders'); }}><b>{dash.data.counts.new_orders ?? 0}</b>Naye orders</a>
          <a href="#" className="tile2 orange" onClick={(e) => { e.preventDefault(); setTab('orders'); }}><b>{dash.data.counts.in_progress ?? 0}</b>Chal rahe orders</a>
          <a href="#" className="tile2 blue" onClick={(e) => { e.preventDefault(); setTab('products'); }}><b>{dash.data.counts.products_live ?? 0}</b>Live products{dash.data.lowStock ? ` · ${dash.data.lowStock} kam stock` : ''}</a>
          <a href="#" className="tile2 green" onClick={(e) => { e.preventDefault(); setTab('earnings'); }}><b>{rs(Number(dash.data.counts.sales_today ?? 0))}</b>Aaj ki sale</a>
        </div>
      )}
      <div className="sgrid" role="tablist">{tabs.map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
        <span className="aico">{TAB_ICON[t]}</span>{TAB_LABEL[t]}{t === 'orders' && newOrders ? <span className="acount">{newOrders}</span> : t === 'chat' && unread ? <span className="acount">{unread}</span> : null}</button>)}</div>
      {tab === 'dashboard' && <>
        {approved && <OpenSwitch sellerId={seller.id} />}
        <ShopLocation seller={seller} onSaved={mine.reload} />
        {dash.data ? <div className="kpi">
          {Object.entries(dash.data.balances ?? {}).map(([k, v]) => <div key={k} className="card">{DASH_LABEL[k] ?? k.replaceAll('_', ' ')}<b>{rs(v)}</b></div>)}
          <div className="card">{DASH_LABEL.sales_30d}<b>{rs(Number(dash.data.counts.sales_30d ?? 0))}</b></div>
        </div> : !approved && <p className="muted">Dukaan approve hone ke baad yahan hisaab dikhega.</p>}
      </>}
      {tab === 'chat' && approved && (chatId ? <ChatRoom key={chatId} id={chatId} ur={false} onBack={() => setChatId(null)} /> : <ChatList key={seller.id} sellerId={seller.id} ur={false} onOpen={setChatId} />)}
      {tab === 'products' && <Products sellerId={seller.id} />}
      {tab === 'orders' && <Orders sellerId={seller.id} />}
      {tab === 'delivery' && <Delivery sellerId={seller.id} onSaved={setup.reload} />}
      {tab === 'shop' && <><MyShop sellerId={seller.id} isOwner={(seller as Mine & { myRoles?: string[] }).myRoles?.includes('seller_owner') ?? true} onSaved={mine.reload} />
        {approved && <ShopHours sellerId={seller.id} />}</>}
      {tab === 'documents' && !['pending_verification', 'rejected'].includes(seller.status) && <Documents sellerId={seller.id} />}
      {tab === 'earnings' && approved && <Earnings sellerId={seller.id} />}
      {tab === 'returns' && <SellerReturns sellerId={seller.id} />}
      {tab === 'money' && <SellerMoney sellerId={seller.id} owner={owner} />}
      {tab === 'coupons' && <SellerCoupons sellerId={seller.id} owner={owner} />}
      {tab === 'reviews' && <SellerReviews sellerId={seller.id} />}
      {tab === 'team' && <SellerTeam sellerId={seller.id} owner={owner} />}
    </div>
  );
}
