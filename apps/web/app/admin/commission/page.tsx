'use client';
// Commission & earnings: the owner sets the commission himself — a default for everything, then per category
// (clothes, jewelry, shoes…), per shop and per city. Orders already placed keep the commission they were charged.
import { useEffect, useMemo, useState } from 'react';
import { api, rs } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';
import { ReauthBox } from '@/components/admin';

type Rule = { id: string; scope: string; city_id: string | null; category_id: string | null; seller_id: string | null; calc_type: string;
  rate_bps: number | null; fixed_amount: number | null; created_at: string };
type Cat = { id: string; parent_id: string | null; slug: string; name_en: string; name_ur: string | null; is_active: boolean };
type Overview = {
  categories: Cat[]; sellers: { id: string; business_name: string; city_name: string }[]; cities: { id: string; name_en: string }[];
  rules: Rule[]; earned: { total: number; this_month: number; today: number; orders: number };
  perShop: { id: string; business_name: string; commission: number; owed_from_cash: number; paid: number }[];
};

const pct = (bps: number | null | undefined) => (bps == null ? '' : String(Number(bps) / 100));
const toBps = (v: string) => Math.round(Number(v) * 100);
const validPct = (v: string) => v.trim() !== '' && !Number.isNaN(Number(v)) && Number(v) >= 0 && Number(v) <= 50;

function RateBox({ value, onSave, onClear, busy, placeholder }: { value: string; onSave: (v: string) => void; onClear?: () => void; busy: boolean; placeholder?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => { setV(value); }, [value]); // after saving, show what is stored now
  const changed = v !== value;
  return (
    <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
      <input value={v} onChange={(e) => setV(e.target.value)} inputMode="decimal" placeholder={placeholder} style={{ width: 80 }} aria-label="Commission %" />
      <span>%</span>
      <button className="btn" style={{ padding: '6px 12px' }} disabled={busy || !changed || !validPct(v)} onClick={() => onSave(v)}>Save</button>
      {onClear && value !== '' && <button className="btn ghost" style={{ padding: '6px 10px' }} disabled={busy} onClick={onClear}>Use default</button>}
    </div>
  );
}

export default function Commission() {
  const ov = useApi<Overview>('/admin/commission/overview');
  const act = useAction();
  const [tab, setTab] = useState<'categories' | 'shops' | 'cities' | 'earnings'>('categories');
  const [newCat, setNewCat] = useState({ nameEn: '', nameUr: '', parentId: '' });
  const d = ov.data;

  const ruleFor = useMemo(() => {
    const m = new Map<string, Rule>();
    for (const r of d?.rules ?? []) {
      const k = `${r.scope}:${r.category_id ?? r.seller_id ?? r.city_id ?? ''}`;
      if (!m.has(k)) m.set(k, r);
    }
    return m;
  }, [d]);
  const def = ruleFor.get('platform:');
  const save = (scope: string, target: Record<string, string>, v: string, what: string) =>
    act.run(() => api('/admin/commission-rules', { method: 'POST', body: { scope, ...target, calcType: 'percentage', rateBps: toBps(v), note: `Set in Admin → Commission (${what})` } }),
      `${what}: ${v}% saved. New orders use it; old orders keep their commission.`).then(ov.reload);
  const clear = (r: Rule | undefined, what: string) => r && act.run(() => api(`/admin/commission-rules/${r.id}`, { method: 'DELETE' }), `${what}: back to the default`).then(ov.reload);
  const top = (d?.categories ?? []).filter((c) => !c.parent_id);
  const subs = (id: string) => (d?.categories ?? []).filter((c) => c.parent_id === id);
  const catRow = (c: Cat, indent = false) => {
    const r = ruleFor.get(`category:${c.id}`);
    return (
      <tr key={c.id}>
        <td style={{ paddingLeft: indent ? 28 : undefined }}>{indent ? '↳ ' : ''}{c.name_en} {c.name_ur && <span dir="rtl" className="muted">{c.name_ur}</span>}
          {!c.is_active && <span className="muted"> (hidden)</span>}</td>
        <td><RateBox value={pct(r?.rate_bps)} placeholder={indent ? 'as above' : `default ${pct(def?.rate_bps) || 0}`} busy={act.busy}
          onSave={(v) => save('category', { categoryId: c.id }, v, c.name_en)} onClear={() => clear(r, c.name_en)} /></td>
      </tr>
    );
  };
  const slug = newCat.nameEn.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Commission &amp; earnings · کمیشن اور کمائی</h1>
      <p className="muted" style={{ margin: 0 }}>You set the commission yourself. It is a % of the product price (not the delivery charge).
        Which one applies: a shop&apos;s own % first, then the category&apos;s %, then the city&apos;s %, then the default. Leave a box empty to use the default.
        Changes apply to new orders only.</p>
      <Msg error={ov.error ?? act.error} ok={act.ok} />
      <ReauthBox />

      <div className="card row" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <b>Default commission for everything</b>
        <RateBox value={pct(def?.rate_bps)} busy={act.busy} onSave={(v) => save('platform', {}, v, 'Default')} />
        <span className="muted">Example: 5 = 5%, 0 = free, 2.5 = 2.5%</span>
      </div>

      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {([['categories', 'By category'], ['shops', 'By shop'], ['cities', 'By city'], ['earnings', 'Earnings']] as const).map(([k, l]) =>
          <button key={k} className={tab === k ? 'btn secondary' : 'btn ghost'} onClick={() => setTab(k)}>{l}</button>)}
      </div>

      {tab === 'categories' && (
        <div className="stack">
          <table><thead><tr><th>Category</th><th>Commission</th></tr></thead><tbody>
            {top.map((c) => [catRow(c), ...subs(c.id).map((s) => catRow(s, true))])}
          </tbody></table>
          <form className="card row" style={{ gap: 8, flexWrap: 'wrap' }} onSubmit={(e) => { e.preventDefault();
            act.run(() => api('/admin/categories', { method: 'POST', body: { slug, nameEn: newCat.nameEn.trim(), nameUr: newCat.nameUr.trim() || undefined,
              parentId: newCat.parentId || null } }), `Category "${newCat.nameEn}" added`).then((r) => { if (r) { setNewCat({ nameEn: '', nameUr: '', parentId: '' }); ov.reload(); } }); }}>
            <b style={{ width: '100%' }}>Add a category (for example Clothes, Jewelry, Shoes)</b>
            <input placeholder="Name (English)" value={newCat.nameEn} onChange={(e) => setNewCat({ ...newCat, nameEn: e.target.value })} required style={{ maxWidth: 200 }} />
            <input placeholder="نام (اردو)" dir="rtl" value={newCat.nameUr} onChange={(e) => setNewCat({ ...newCat, nameUr: e.target.value })} style={{ maxWidth: 180 }} />
            <select value={newCat.parentId} onChange={(e) => setNewCat({ ...newCat, parentId: e.target.value })} style={{ maxWidth: 220 }}>
              <option value="">Main category (shows in the top bar)</option>
              {top.map((c) => <option key={c.id} value={c.id}>Inside {c.name_en}</option>)}</select>
            <button className="btn secondary" disabled={act.busy || slug.length < 2}>Add category</button>
          </form>
        </div>
      )}

      {tab === 'shops' && (
        <table><thead><tr><th>Shop</th><th>City</th><th>Own commission (empty = category/default)</th></tr></thead><tbody>
          {d?.sellers.map((s) => {
            const r = ruleFor.get(`seller:${s.id}`);
            return <tr key={s.id}><td>{s.business_name}</td><td>{s.city_name}</td>
              <td><RateBox value={pct(r?.rate_bps)} placeholder="—" busy={act.busy} onSave={(v) => save('seller', { sellerId: s.id }, v, s.business_name)} onClear={() => clear(r, s.business_name)} /></td></tr>;
          })}
          {d && d.sellers.length === 0 && <tr><td colSpan={3} className="muted">No approved shops yet.</td></tr>}
        </tbody></table>
      )}

      {tab === 'cities' && (
        <table><thead><tr><th>City</th><th>City commission (empty = default)</th></tr></thead><tbody>
          {d?.cities.map((c) => {
            const r = ruleFor.get(`city:${c.id}`);
            return <tr key={c.id}><td>{c.name_en}</td>
              <td><RateBox value={pct(r?.rate_bps)} placeholder="—" busy={act.busy} onSave={(v) => save('city', { cityId: c.id }, v, c.name_en)} onClear={() => clear(r, c.name_en)} /></td></tr>;
          })}
        </tbody></table>
      )}

      {tab === 'earnings' && d && (
        <div className="stack">
          <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
            <div className="card"><div className="muted">Today</div><b>{rs(d.earned.today)}</b></div>
            <div className="card"><div className="muted">This month</div><b>{rs(d.earned.this_month)}</b></div>
            <div className="card"><div className="muted">All time</div><b>{rs(d.earned.total)}</b></div>
            <div className="card"><div className="muted">Orders</div><b>{d.earned.orders}</b></div>
          </div>
          <p className="muted" style={{ margin: 0 }}>When a shop delivers itself and collects the cash, it owes you the commission. It sends it by bank, JazzCash or Easypaisa
            and you tap Verify in Admin → Finance. When a Zahi rider delivers, you keep the commission and pay the rest to the shop (Finance → Settlement).</p>
          <table><thead><tr><th>Shop</th><th>Commission (all orders)</th><th>From cash the shop collected</th><th>Paid to you (verified)</th><th>Shop still owes</th></tr></thead><tbody>
            {d.perShop.map((s) => <tr key={s.id}><td>{s.business_name}</td><td>{rs(s.commission)}</td><td>{rs(s.owed_from_cash)}</td><td>{rs(s.paid)}</td>
              <td><b>{rs(Math.max(0, Number(s.owed_from_cash) - Number(s.paid)))}</b></td></tr>)}
            {d.perShop.length === 0 && <tr><td colSpan={5} className="muted">No orders yet.</td></tr>}
          </tbody></table>
        </div>
      )}
    </div>
  );
}
