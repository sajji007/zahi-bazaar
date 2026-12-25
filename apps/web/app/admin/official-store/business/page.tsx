'use client';
// Official Store as a business: what was bought, where it lies, what it cost, who must be paid, and the real profit.
import Link from '@/components/Link';
import { useState } from 'react';
import { api, newIdempotencyKey, rs } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';
import { askReason, ReauthBox } from '@/components/admin';
import { day, F, None, Scroll, Tabs, toPaisa, when } from '@/components/form';

type W = { id: string; name: string; address: string | null; is_default: boolean; is_active: boolean; units: number };
type Sup = { id: string; name: string; phone: string | null; is_active: boolean; owed: number };
type PO = { id: string; po_number: string; status: string; created_at: string; expected_on: string | null; supplier_name: string; warehouse_name: string; total: number; units: number; received: number };
type St = { variant_id: string; product_id: string; sku: string; title_en: string; options: Record<string, string>; status: string; price: number; on_hand: number; reserved: number; low_stock_threshold: number; value: number; unit_cost: number | null; by_warehouse: Record<string, number> | null };
type Ov = { warehouses: W[]; suppliers: Sup[]; orders: PO[]; stock: St[]; canSeeMoney: boolean };
const PO_TEXT: Record<string, [string, string]> = { ordered: ['Maal aana baqi', 'orange'], partially_received: ['Kuch aa gaya', 'orange'], received: ['Mukammal', 'green'], cancelled: ['Mansookh', 'gray'] };
const nameOf = (s: St) => `${s.title_en}${Object.keys(s.options ?? {}).length ? ` (${Object.values(s.options).join(', ')})` : ''}`;

export default function Business() {
  const [tab, setTab] = useState('stock');
  const ov = useApi<Ov>('/admin/official/overview');
  const d = ov.data;
  return (
    <div className="stack">
      <div className="row between"><h1 style={{ margin: 0 }}>Official Store ka karobar</h1><span className="row"><Link className="btn secondary" href="/admin/store">Products aur orders</Link><Link className="btn ghost" href="/admin/official-store">Naam, logo aur rang</Link></span></div>
      <p className="muted" style={{ margin: 0 }}>Yahan khareedari, stock ki asal qeemat, supplier ka hisab, kharche aur munafa hai. Marketplace ke commission ka hisab is se alag hai.</p>
      <Tabs on={tab} pick={setTab} items={[['stock', 'Stock'], ['orders', 'Khareedari', d?.orders.filter((o) => ['ordered', 'partially_received'].includes(o.status)).length], ['suppliers', 'Suppliers'],
        ['warehouses', 'Godaam'], ...(d?.canSeeMoney ? [['expenses', 'Kharche'], ['profit', 'Munafa']] as [string, string][] : [])]} />
      <Msg error={ov.error} />
      {!d ? !ov.error && <None>Khul raha hai…</None> : <>
        {tab === 'stock' && <Stock d={d} reload={ov.reload} />}
        {tab === 'orders' && <Orders d={d} reload={ov.reload} />}
        {tab === 'suppliers' && <Suppliers d={d} reload={ov.reload} />}
        {tab === 'warehouses' && <Warehouses d={d} reload={ov.reload} />}
        {tab === 'expenses' && <Expenses />}
        {tab === 'profit' && <Profit />}
      </>}
    </div>
  );
}
type P = { d: Ov; reload: () => void };

function Stock({ d, reload }: P) {
  const act = useAction();
  const [open, setOpen] = useState<St | null>(null);
  const [f, setF] = useState({ from: '', to: '', qty: '', cost: '' });
  const wh = (id: string) => d.warehouses.find((w) => w.id === id)?.name ?? '—';
  const go = (fn: () => Promise<unknown>, ok: string) => act.run(fn, ok).then((r) => { if (r) { setOpen(null); reload(); } });
  const hist = useApi<{ events: { kind: string; qty: number; value: number; reason: string | null; created_at: string; warehouse: string; to_warehouse: string | null; po_number: string | null; by_name: string | null }[] }>(open ? `/admin/official/stock/${open.variant_id}/history` : null, [open?.variant_id]);
  const KIND: Record<string, string> = { receipt: 'Maal aaya', purchase_return: 'Supplier ko wapas', transfer: 'Godaam badla', damage: 'Kharab', count_up: 'Ginti mein zyada', count_down: 'Ginti mein kam' };
  return <>
    <Msg error={act.error} ok={act.ok} />
    <div className="kpi">
      <div className="card"><span className="muted">Kul maal</span><b>{d.stock.reduce((a, s) => a + s.on_hand, 0)}</b></div>
      <div className="card"><span className="muted">Khareed ki qeemat</span><b>{rs(d.stock.reduce((a, s) => a + Number(s.value), 0))}</b></div>
      <div className="card"><span className="muted">Kam ya khatam</span><b>{d.stock.filter((s) => s.on_hand - s.reserved <= s.low_stock_threshold).length}</b></div>
    </div>
    <Scroll><table><thead><tr><th>Product</th><th>Maujood</th><th>Kahan</th><th>Khareed / unit</th><th>Bikri</th><th></th></tr></thead><tbody>
      {d.stock.map((s) => <tr key={s.variant_id}><td>{nameOf(s)}<div className="muted">{s.sku}</div></td>
        <td>{s.on_hand}{s.reserved > 0 && <div className="muted">{s.reserved} orders mein</div>}{s.on_hand - s.reserved <= s.low_stock_threshold && <span className="badge red">kam</span>}</td>
        <td className="muted">{Object.entries(s.by_warehouse ?? {}).map(([w, n]) => `${wh(w)}: ${n}`).join(', ') || '—'}</td>
        <td>{s.unit_cost ? rs(s.unit_cost) : s.on_hand > 0 ? <span className="badge orange">likhi nahi</span> : '—'}</td><td>{rs(s.price)}</td>
        <td><button className="btn ghost sm" onClick={() => { setOpen(s); setF({ from: Object.keys(s.by_warehouse ?? {})[0] ?? '', to: '', qty: '', cost: '' }); }}>Kholein</button></td></tr>)}
    </tbody></table></Scroll>
    {!d.stock.length && <None>Official Store mein abhi koi product nahi. Pehle "Products aur orders" se product banayein, phir yahan khareedari likhein.</None>}
    {open && <div className="card stack">
      <div className="row between"><b>{nameOf(open)}</b><button className="btn ghost sm" onClick={() => setOpen(null)}>Band karein</button></div>
      <div className="row" style={{ alignItems: 'end' }}>
        <F label="Kis godaam se"><select value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })}><option value="">Chunein…</option>{Object.entries(open.by_warehouse ?? {}).map(([w, n]) => <option key={w} value={w}>{wh(w)} ({n})</option>)}</select></F>
        <F label="Kitne" w={90}><input inputMode="numeric" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /></F>
        <F label="Kis godaam mein"><select value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })}><option value="">—</option>{d.warehouses.filter((w) => w.is_active && w.id !== f.from).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></F>
        <button className="btn secondary" disabled={!f.from || !f.to || !Number(f.qty) || act.busy} onClick={() => go(() => api('/admin/official/stock/transfer', { method: 'POST', body: { variantId: open.variant_id, from: f.from, to: f.to, qty: Number(f.qty), key: newIdempotencyKey() } }), 'Maal doosre godaam mein chala gaya')}>Godaam badlein</button>
        <button className="btn danger" disabled={!f.from || !Number(f.qty) || act.busy} onClick={() => { const reason = askReason(`${f.qty} kharab ya gum`); if (reason) go(() => api('/admin/official/stock/damage', { method: 'POST', body: { variantId: open.variant_id, warehouseId: f.from, qty: Number(f.qty), reason, key: newIdempotencyKey() } }), 'Kharab maal nikaal diya, nuqsan hisab mein likh diya'); }}>Kharab / gum</button>
      </div>
      {d.canSeeMoney && open.on_hand > 0 && <div className="row" style={{ alignItems: 'end' }}>
        <F label="Ek ki asal khareed (Rs)"><input inputMode="decimal" placeholder={open.unit_cost ? String(open.unit_cost / 100) : ''} value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} /></F>
        <button className="btn secondary" disabled={toPaisa(f.cost) === undefined || act.busy} onClick={() => go(() => api(`/admin/official/stock/${open.variant_id}/cost`, { method: 'PUT', body: { unitCost: toPaisa(f.cost) } }), 'Khareed ki qeemat lag gayi')}>Qeemat lagayein</button>
        <small className="muted">Sirf us maal ke liye jo pehle se para hai. Naya maal &quot;Khareedari&quot; se likhein.</small></div>}
      <b>Is product ki tareekh</b>
      {hist.data?.events.map((e, i) => <div key={i} className="muted">{when(e.created_at)} · {KIND[e.kind] ?? e.kind} · {e.qty} · {e.warehouse}{e.to_warehouse ? ` → ${e.to_warehouse}` : ''}{e.po_number ? ` · ${e.po_number}` : ''}{e.reason ? ` · ${e.reason}` : ''}{e.by_name ? ` · ${e.by_name}` : ''}</div>)}
      {hist.data && !hist.data.events.length && <None>Abhi kuch nahi.</None>}
      <ReauthBox />
    </div>}
  </>;
}

function Orders({ d, reload }: P) {
  const act = useAction();
  const [n, setN] = useState({ supplierId: '', warehouseId: d.warehouses.find((w) => w.is_default)?.id ?? '', expectedOn: '', note: '' });
  const [rows, setRows] = useState([{ variantId: '', qty: '', cost: '' }]);
  const [open, setOpen] = useState<string | null>(null);
  const one = useApi<{ order: PO & { note: string | null }; items: { id: string; title_en: string; sku: string; qty: number; received_qty: number; returned_qty: number; unit_cost: number }[] }>(open ? `/admin/official/purchase-orders/${open}` : null, [open]);
  const [q, setQ] = useState<Record<string, string>>({});
  const good = rows.filter((r) => r.variantId && Number(r.qty) > 0 && toPaisa(r.cost) !== undefined);
  const total = good.reduce((a, r) => a + Number(r.qty) * toPaisa(r.cost)!, 0);
  const set = (i: number, p: Partial<(typeof rows)[0]>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const picked = () => Object.entries(q).filter(([, v]) => Number(v) > 0).map(([itemId, v]) => ({ itemId, qty: Number(v) }));
  const done = () => { setQ({}); one.reload(); reload(); };
  return <>
    <Msg error={act.error} ok={act.ok} />
    <div className="card stack">
      <b>Naya purchase order</b>
      {!d.suppliers.some((s) => s.is_active) ? <None>Pehle &quot;Suppliers&quot; mein supplier ka naam likhein.</None> : <>
        <div className="row" style={{ alignItems: 'end' }}>
          <F label="Supplier"><select value={n.supplierId} onChange={(e) => setN({ ...n, supplierId: e.target.value })}><option value="">Chunein…</option>{d.suppliers.filter((s) => s.is_active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></F>
          <F label="Kis godaam mein aayega"><select value={n.warehouseId} onChange={(e) => setN({ ...n, warehouseId: e.target.value })}>{d.warehouses.filter((w) => w.is_active).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></F>
          <F label="Kab tak" w={150}><input type="date" value={n.expectedOn} onChange={(e) => setN({ ...n, expectedOn: e.target.value })} /></F></div>
        {rows.map((r, i) => <div key={i} className="row" style={{ alignItems: 'end' }}>
          <F label="Product" w={280}><select value={r.variantId} onChange={(e) => set(i, { variantId: e.target.value })}><option value="">Chunein…</option>{d.stock.map((s) => <option key={s.variant_id} value={s.variant_id}>{nameOf(s)} · {s.sku}</option>)}</select></F>
          <F label="Kitne" w={90}><input inputMode="numeric" value={r.qty} onChange={(e) => set(i, { qty: e.target.value })} /></F>
          <F label="Ek ki khareed Rs" w={130}><input inputMode="decimal" value={r.cost} onChange={(e) => set(i, { cost: e.target.value })} /></F>
          {rows.length > 1 && <button className="btn ghost sm" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Hatayein</button>}</div>)}
        <div className="row between"><button className="btn ghost" onClick={() => setRows([...rows, { variantId: '', qty: '', cost: '' }])}>+ Aur product</button><b>Kul {rs(total)}</b>
          <button className="btn" disabled={!n.supplierId || !n.warehouseId || !good.length || good.length !== rows.length || act.busy} onClick={() => act.run(() => api('/admin/official/purchase-orders', { method: 'POST', body: { supplierId: n.supplierId, warehouseId: n.warehouseId,
            expectedOn: n.expectedOn || undefined, note: n.note || undefined, items: good.map((r) => ({ variantId: r.variantId, qty: Number(r.qty), unitCost: toPaisa(r.cost) })) } }), 'Purchase order ban gaya. Jab maal aaye to usay kholkar "Maal aa gaya" dabayein.').then((r) => { if (r) { setRows([{ variantId: '', qty: '', cost: '' }]); reload(); } })}>Order likhein</button></div></>}
    </div>
    <Scroll><table><thead><tr><th>Order</th><th>Supplier</th><th>Raqam</th><th>Aaya</th><th></th></tr></thead><tbody>
      {d.orders.map((o) => <tr key={o.id}><td>{o.po_number}<div className="muted">{day(o.created_at)}</div></td><td>{o.supplier_name}</td><td>{rs(o.total)}</td><td>{o.received} / {o.units} <span className={`badge ${PO_TEXT[o.status][1]}`}>{PO_TEXT[o.status][0]}</span></td>
        <td><button className="btn ghost sm" onClick={() => { setOpen(o.id); setQ({}); }}>Kholein</button></td></tr>)}</tbody></table></Scroll>
    {!d.orders.length && <None>Abhi koi purchase order nahi.</None>}
    {open && one.data && (() => { const o = one.data.order, live = ['ordered', 'partially_received'].includes(o.status); return <div className="card stack">
      <div className="row between"><b>{o.po_number} · {o.supplier_name}</b><button className="btn ghost sm" onClick={() => setOpen(null)}>Band karein</button></div>
      <Scroll><table><thead><tr><th>Product</th><th>Mangwaya</th><th>Aaya</th><th>Wapas gaya</th><th>Ab kitne</th></tr></thead><tbody>
        {one.data.items.map((i) => <tr key={i.id}><td>{i.title_en}<div className="muted">{i.sku} · {rs(i.unit_cost)}</div></td><td>{i.qty}</td><td>{i.received_qty}</td><td>{i.returned_qty}</td>
          <td><input aria-label={`Tadaad ${i.title_en}`} style={{ width: 80 }} inputMode="numeric" value={q[i.id] ?? ''} onChange={(e) => setQ({ ...q, [i.id]: e.target.value })} /></td></tr>)}</tbody></table></Scroll>
      <div className="row">
        {live && <button className="btn ghost" onClick={() => setQ(Object.fromEntries(one.data!.items.map((i) => [i.id, String(i.qty - i.received_qty)])))}>Baqi sab likh dein</button>}
        {live && <button className="btn" disabled={!picked().length || act.busy} onClick={() => act.run(() => api(`/admin/official/purchase-orders/${o.id}/receive`, { method: 'POST', body: { items: picked(), key: newIdempotencyKey() } }), 'Maal stock mein aa gaya').then((r) => r && done())}>Maal aa gaya</button>}
        <button className="btn ghost red" disabled={!picked().length || act.busy} onClick={() => { const reason = askReason('Supplier ko wapas'); if (reason) act.run(() => api(`/admin/official/purchase-orders/${o.id}/return`, { method: 'POST', body: { items: picked(), reason, key: newIdempotencyKey() } }), 'Maal wapas gaya, supplier ka bill kam ho gaya').then((r) => r && done()); }}>Supplier ko wapas</button>
        {live && <button className="btn ghost red" disabled={act.busy} onClick={() => { const reason = askReason('Order band karna'); if (reason) act.run(() => api(`/admin/official/purchase-orders/${o.id}/close`, { method: 'POST', body: { reason } }), 'Order band ho gaya').then((r) => r && done()); }}>{o.status === 'ordered' ? 'Mansookh karein' : 'Baqi maal nahi aayega'}</button>}
      </div></div>; })()}
  </>;
}

function Suppliers({ d, reload }: P) {
  const act = useAction();
  const [f, setF] = useState({ name: '', phone: '', address: '' });
  const [open, setOpen] = useState<Sup | null>(null);
  const [pay, setPay] = useState({ amount: '', method: 'cash', reference: '' });
  const st = useApi<{ owed: number; entries: { kind: string; memo: string | null; posted_at: string; paid_or_returned: number; bought: number }[] }>(open && d.canSeeMoney ? `/admin/official/suppliers/${open.id}/statement` : null, [open?.id, d]);
  const K: Record<string, string> = { purchase_receipt: 'Maal liya', purchase_return: 'Maal wapas', supplier_payment: 'Paise diye' };
  return <>
    <Msg error={act.error} ok={act.ok} />
    <form className="card row" style={{ alignItems: 'end' }} onSubmit={(e) => { e.preventDefault(); act.run(() => api('/admin/official/suppliers', { method: 'POST', body: { name: f.name, phone: f.phone || null, address: f.address || null } }), 'Supplier likh liya').then((r) => { if (r) { setF({ name: '', phone: '', address: '' }); reload(); } }); }}>
      <F label="Supplier ka naam"><input required minLength={2} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></F><F label="Mobile" w={150}><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></F>
      <F label="Pata" w={220}><input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></F><button className="btn" disabled={act.busy}>Shamil karein</button></form>
    <Scroll><table><thead><tr><th>Supplier</th><th>Dena hai</th><th></th></tr></thead><tbody>
      {d.suppliers.map((s) => <tr key={s.id} style={s.is_active ? undefined : { opacity: .55 }}><td>{s.name}<div className="muted">{s.phone}</div></td><td>{rs(s.owed)}</td>
        <td className="row">{d.canSeeMoney && <button className="btn ghost sm" onClick={() => { setOpen(s); setPay({ amount: s.owed > 0 ? String(s.owed / 100) : '', method: 'cash', reference: '' }); }}>Hisab aur payment</button>}
          <button className="btn ghost sm" onClick={() => act.run(() => api(`/admin/official/suppliers/${s.id}`, { method: 'PATCH', body: { isActive: !s.is_active } })).then(reload)}>{s.is_active ? 'Band karein' : 'Bahaal karein'}</button></td></tr>)}</tbody></table></Scroll>
    {!d.suppliers.length && <None>Abhi koi supplier nahi.</None>}
    {open && <div className="card stack"><div className="row between"><b>{open.name}: {rs(st.data?.owed ?? open.owed)} dena hai</b><button className="btn ghost sm" onClick={() => setOpen(null)}>Band karein</button></div>
      <div className="row" style={{ alignItems: 'end' }}><F label="Kitne diye (Rs)" w={130}><input inputMode="decimal" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></F>
        <F label="Kaise" w={150}><select value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}><option value="cash">Cash</option><option value="bank_transfer">Bank</option><option value="jazzcash">JazzCash</option><option value="easypaisa">Easypaisa</option><option value="cheque">Cheque</option></select></F>
        <F label="Reference"><input value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></F>
        <button className="btn" disabled={!toPaisa(pay.amount) || act.busy} onClick={() => act.run(() => api(`/admin/official/suppliers/${open.id}/payments`, { method: 'POST', body: { amount: toPaisa(pay.amount), method: pay.method, reference: pay.reference || undefined, key: newIdempotencyKey() } }), 'Payment hisab mein likh di').then((r) => { if (r) { setPay({ ...pay, amount: '' }); reload(); } })}>Payment likhein</button></div>
      <small className="muted">Yeh sirf hisab likhta hai; paise aap khud bhejte hain.</small>
      {st.data?.entries.map((e, i) => <div key={i} className="row between muted"><span>{when(e.posted_at)} · {K[e.kind] ?? e.kind} {e.memo ? `· ${e.memo}` : ''}</span><b>{Number(e.bought) ? `+ ${rs(e.bought)}` : `− ${rs(e.paid_or_returned)}`}</b></div>)}
      <ReauthBox /></div>}
  </>;
}

function Warehouses({ d, reload }: P) {
  const act = useAction(); const [f, setF] = useState({ name: '', address: '' });
  const patch = (id: string, body: object) => act.run(() => api(`/admin/official/warehouses/${id}`, { method: 'PATCH', body }), 'Ho gaya').then(reload);
  return <>
    <Msg error={act.error} ok={act.ok} />
    <form className="card row" style={{ alignItems: 'end' }} onSubmit={(e) => { e.preventDefault(); act.run(() => api('/admin/official/warehouses', { method: 'POST', body: { name: f.name, address: f.address || undefined } }), 'Godaam ban gaya').then((r) => { if (r) { setF({ name: '', address: '' }); reload(); } }); }}>
      <F label="Godaam ka naam"><input required minLength={2} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></F><F label="Pata" w={240}><input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></F><button className="btn" disabled={act.busy}>Banayein</button></form>
    {d.warehouses.map((w) => <div key={w.id} className="card row between" style={w.is_active ? undefined : { opacity: .55 }}><span><b>{w.name}</b> {w.is_default && <span className="badge green">asal godaam</span>}<br /><small className="muted">{w.units} units{w.address ? ` · ${w.address}` : ''}</small></span>
      <span className="row">{!w.is_default && <button className="btn ghost sm" onClick={() => patch(w.id, { isDefault: true })}>Asal godaam banayein</button>}{!w.is_default && <button className="btn ghost sm" onClick={() => patch(w.id, { isActive: !w.is_active })}>{w.is_active ? 'Band karein' : 'Kholein'}</button>}</span></div>)}
    <p className="muted">Bikri par maal pehle asal godaam se nikalta hai, phir doosron se.</p>
  </>;
}

const CAT: Record<string, string> = { rent: 'Kiraya', salaries: 'Tankhwah', packing: 'Packing', transport: 'Transport', utilities: 'Bijli / pani / net', marketing: 'Marketing', repairs: 'Marammat', other: 'Doosra' };
function Expenses() {
  const l = useApi<{ expenses: { id: string; category: string; amount: number; note: string | null; created_at: string; reversed: boolean }[] }>('/admin/official/expenses');
  const act = useAction(); const [f, setF] = useState({ category: 'rent', amount: '', note: '' });
  return <>
    <Msg error={act.error ?? l.error} ok={act.ok} />
    <form className="card row" style={{ alignItems: 'end' }} onSubmit={(e) => { e.preventDefault(); act.run(() => api('/admin/official/expenses', { method: 'POST', body: { category: f.category, amount: toPaisa(f.amount), note: f.note || undefined, key: newIdempotencyKey() } }), 'Kharcha likh liya').then((r) => { if (r) { setF({ ...f, amount: '', note: '' }); l.reload(); } }); }}>
      <F label="Kis cheez ka"><select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></F>
      <F label="Rs" w={130}><input required inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></F><F label="Note" w={240}><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></F><button className="btn" disabled={!toPaisa(f.amount) || act.busy}>Kharcha likhein</button></form>
    {l.data?.expenses.map((e) => <div key={e.id} className="card row between" style={e.reversed ? { opacity: .55 } : undefined}><span><b>{CAT[e.category]}</b> · {rs(e.amount)} {e.reversed && <span className="badge gray">wapas liya gaya</span>}<br /><small className="muted">{when(e.created_at)}{e.note ? ` · ${e.note}` : ''}</small></span>
      {!e.reversed && <button className="btn ghost sm red" onClick={() => { const reason = askReason('ghalat kharcha wapas lena'); if (reason) act.run(() => api(`/admin/official/expenses/${e.id}/reverse`, { method: 'POST', body: { reason } }), 'Kharcha wapas le liya').then(l.reload); }}>Ghalat tha</button>}</div>)}
    {l.data && !l.data.expenses.length && <None>Abhi koi kharcha nahi.</None>}
    <ReauthBox />
  </>;
}

type Pr = Record<'sales' | 'delivery' | 'discounts' | 'refunds' | 'netSales' | 'cogs' | 'grossProfit' | 'stockLoss' | 'expenses' | 'commission' | 'netProfit' | 'itemsWithoutCost', number> & { from: string; to: string; today: { stockValue: number; cash: number; owedToSuppliers: number } };
function Profit() {
  const [r, setR] = useState({ from: '', to: '' });
  const p = useApi<Pr>(`/admin/official/profit?from=${r.from}&to=${r.to}`, [r.from, r.to]); const d = p.data;
  const line = (label: string, v: number, minus = false, strong = false) => <tr><td>{strong ? <b>{label}</b> : label}</td><td style={{ textAlign: 'end', color: strong && v < 0 ? 'var(--zb-bad)' : undefined }}>{strong ? <b>{rs(v)}</b> : `${minus && v ? '− ' : ''}${rs(v)}`}</td></tr>;
  return <>
    <div className="row"><F label="Kab se" w={160}><input type="date" value={r.from || d?.from || ''} onChange={(e) => setR({ ...r, from: e.target.value })} /></F><F label="Kab tak" w={160}><input type="date" value={r.to || d?.to || ''} onChange={(e) => setR({ ...r, to: e.target.value })} /></F></div>
    <Msg error={p.error} />
    {d && <>
      {d.itemsWithoutCost > 0 && <div className="alert info">{d.itemsWithoutCost} products ki khareed ki qeemat likhi nahi, is liye un ka munafa asal se zyada nazar aayega. &quot;Stock&quot; mein qeemat lagayein.</div>}
      <table style={{ maxWidth: 520 }}><tbody>{line('Bikri', d.sales)}{line('Delivery ke paise', d.delivery)}{line('Discount', d.discounts, true)}{line('Wapas kiye paise', d.refunds, true)}{line('Khalis bikri', d.netSales, false, true)}
        {line('Beche hue maal ki khareed', d.cogs, true)}{line('Kacha munafa', d.grossProfit, false, true)}{line('Kharab ya gum maal', d.stockLoss, true)}{line('Kharche', d.expenses, true)}{d.commission ? line('Marketplace commission', d.commission, true) : null}{line('Asal munafa', d.netProfit, false, true)}</tbody></table>
      <div className="kpi"><div className="card"><span className="muted">Aaj stock ki qeemat</span><b>{rs(d.today.stockValue)}</b></div><div className="card"><span className="muted">Suppliers ko dena</span><b>{rs(d.today.owedToSuppliers)}</b></div>
        <div className="card"><span className="muted">Store ka cash (hisab se)</span><b>{rs(d.today.cash)}</b></div></div>
      <p className="muted">Bikri tab gini jati hai jab order customer ko mil jaye. Is feature ke lagne se pehle ke orders is report mein nahi. Agar cash minus mein ho to matlab hai aap ne apni jeb se lagaya.</p></>}
  </>;
}
