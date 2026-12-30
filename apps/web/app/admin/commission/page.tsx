'use client';
// The owner sets the commission himself: the common rate, then per category, shop or city. Many boxes, one Save, from the day he chooses.
// Orders already placed keep the commission they were charged.
import { useMemo, useState } from 'react';
import { api, rs } from '@/lib/api';
import { Msg, useApi } from '@/components/ui';
import { useSave } from '@/components/admin';
import { Controls } from '@/components/Controls';
import { FreeDays } from '@/components/ShopControl';
import { day, None, Scroll, Tabs, when } from '@/components/form';

type Rule = { id: string; scope: string; city_id: string | null; category_id: string | null; seller_id: string | null; calc_type: string; rate_bps: number | null; fixed_amount: number | null; starts_at: string | null; ends_at: string | null; created_at: string };
type Old = Rule & { target: string | null; by_name: string | null; in_force: boolean; waiting: boolean };
type Cat = { id: string; parent_id: string | null; name_en: string; name_ur: string | null; is_active: boolean };
type Sum = { total: number; this_month: number; today: number };
type Overview = { categories: Cat[]; sellers: { id: string; business_name: string; city_name: string; commission_free_until: string | null }[]; cities: { id: string; name_en: string }[]; rules: Rule[]; upcoming: Rule[];
  earned: Sum & { orders: number }; delivered: Sum; moving: { amount: number; orders: number }; split: boolean; notice: boolean; history: boolean; noticeDays: number; trialDays: number;
  perShop: { id: string; business_name: string; commission: number; owed_from_cash: number; paid: number }[] };

const keyOf = (r: Rule) => `${r.scope}:${r.category_id ?? r.seller_id ?? r.city_id ?? ''}`;
const pct = (r?: Rule) => (r?.rate_bps == null || r.calc_type !== 'percentage' ? '' : String(Number(r.rate_bps) / 100));
const rate = (r: Rule) => (r.calc_type === 'fixed' ? `${rs(r.fixed_amount)} har adad` : `${pct(r)}%`);
const good = (v: string) => v.trim() === '' || (Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 50);
const dayIn = (n: number) => new Date(Date.now() + n * 86_400_000 + 5 * 3600_000).toISOString().slice(0, 10);
const SCOPE: Record<string, string> = { platform: 'Aam rate', category: 'Category', seller: 'Dukaan', city: 'Sheher', promotional: 'Khaas offer' };

export default function Commission() {
  const ov = useApi<Overview>('/admin/commission/overview'), save = useSave(), d = ov.data;
  const [tab, setTab] = useState('categories'), [box, setBox] = useState<Record<string, string>>({}), [from, setFrom] = useState<string | null>(null);
  const hist = useApi<{ rules: Old[] }>(tab === 'history' && d?.history ? '/admin/commission/history' : null, [tab]);
  const now = useMemo(() => { const m = new Map<string, Rule>(); for (const r of d?.rules ?? []) if (!m.has(keyOf(r))) m.set(keyOf(r), r); return m; }, [d]);
  const next = useMemo(() => new Map((d?.upcoming ?? []).map((r) => [keyOf(r), r])), [d]);
  const start = from ?? (d?.notice && d.sellers.length ? dayIn(d.noticeDays) : ''), later = start > dayIn(0);
  const changed = Object.entries(box).filter(([k, v]) => v.trim() !== pct(now.get(k))), bad = changed.some(([k, v]) => !good(v) || (k === 'platform:' && !v.trim()));
  const clears = changed.filter(([k, v]) => !v.trim() && now.has(k)), sets = changed.filter(([, v]) => v.trim());
  const again = () => { setBox({}); ov.reload(); hist.reload(); };
  const all = () => save.run(async () => {
    if (clears.length && later) throw new Error('Khali kiya hua khana foran lagta hai. "Kab se" mein "Abhi se" chunein, ya khali khana alag save karein.');
    if (sets.length) await api('/admin/commission-rules/bulk', { method: 'POST', body: { startsAt: later ? new Date(`${start}T00:00:00+05:00`).toISOString() : undefined, note: 'Commission page',
      items: sets.map(([k, v]) => { const [scope, id] = k.split(':'); return { scope, rateBps: Math.round(Number(v) * 100), ...(id ? { [`${scope}Id`]: id } : {}) }; }) } });
    for (const [k] of clears) await api(`/admin/commission-rules/${now.get(k)!.id}`, { method: 'DELETE' });
  }, later ? `Mehfooz. ${day(start)} se lagega.` : 'Mehfooz. Naye orders par lagega.', again);
  const stop = (r: Rule, ok: string) => save.run(() => api(`/admin/commission-rules/${r.id}`, { method: 'DELETE' }), ok, again);
  const target = (r: Rule) => r.category_id ? d?.categories.find((c) => c.id === r.category_id)?.name_en : r.seller_id ? d?.sellers.find((s) => s.id === r.seller_id)?.business_name : r.city_id ? d?.cities.find((c) => c.id === r.city_id)?.name_en : 'Sab par';
  // a plain function, not a component: a component made here would lose the cursor on every letter
  const field = (k: string, what: string, ph: string) => { const r = now.get(k), n = next.get(k), v = box[k] ?? pct(r); return <div>
    <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><input className="short" style={{ width: 84, borderColor: !good(v) ? 'var(--red)' : v.trim() !== pct(r) ? 'var(--orange)' : undefined }} inputMode="decimal" aria-label={`${what} commission %`} placeholder={ph} value={v} onChange={(e) => setBox({ ...box, [k]: e.target.value })} /> %</span>
    {r?.calc_type === 'fixed' && <small className="muted">Abhi {rate(r)}</small>}{n && <small className="badge orange">{day(n.starts_at)} se {rate(n)}</small>}</div>; };
  const top = (d?.categories ?? []).filter((c) => !c.parent_id), def = pct(now.get('platform:')) || '0';
  const cat = (c: Cat, sub = false) => <tr key={c.id}><td style={{ paddingInlineStart: sub ? 28 : undefined }}>{sub ? '↳ ' : ''}{c.name_en} {c.name_ur && <span dir="rtl" className="muted">{c.name_ur}</span>}{!c.is_active && <span className="muted"> (chhupi)</span>}</td><td>{field(`category:${c.id}`, c.name_en, sub ? 'upar wala' : `aam ${def}`)}</td></tr>;
  return <div className="stack">{save.dialog}
    <h1 style={{ margin: 0 }}>Commission aur kamai</h1>
    <p className="muted" style={{ margin: 0 }}>Commission saman ki qeemat par lagta hai, delivery par nahi. Pehle dukaan ka apna rate dekha jata hai, phir category, phir sheher, phir aam rate. Khali khana matlab us se agla rate. Purane orders kabhi nahi badalte.</p>
    <Msg error={ov.error} />
    {d && <><div className="card row between"><b>Aam rate (jahan aur koi rate na ho)</b>{field('platform:', 'Aam', '0')}</div>
    {d.upcoming.length > 0 && <div className="card stack"><b>Aane wale rate</b>{d.upcoming.map((r) => <div key={r.id} className="row between"><span>{target(r)}: <b>{rate(r)}</b><br /><small className="muted">{day(r.starts_at)} se</small></span><button type="button" className="btn ghost sm red" disabled={save.busy} onClick={() => stop(r, 'Naya rate rok diya. Purana chalta rahega.')}>Rok dein</button></div>)}</div>}
    <Tabs on={tab} pick={setTab} items={[['categories', 'Category'], ['shops', 'Dukaan'], ['cities', 'Sheher'], ['earnings', 'Kamai'], ...(d.history ? [['history', 'Pehle ke rate'] as [string, string]] : [])]} />
    {tab === 'categories' && <Scroll><table><thead><tr><th>Category</th><th>Commission</th></tr></thead><tbody>{top.map((c) => [cat(c), ...d.categories.filter((x) => x.parent_id === c.id).map((x) => cat(x, true))])}</tbody></table></Scroll>}
    {tab === 'shops' && <>{d.sellers.map((s) => <div key={s.id} className="card stack"><div className="row between"><span><b>{s.business_name}</b><br /><small className="muted">{s.city_name}</small></span>{field(`seller:${s.id}`, s.business_name, 'aam')}</div>
      <details><summary>Commission ke muft din{s.commission_free_until && new Date(s.commission_free_until) > new Date() ? `: ${day(s.commission_free_until)} tak` : ''}</summary><div style={{ marginTop: 10 }}><FreeDays id={s.id} until={s.commission_free_until} trial={d.trialDays} onDone={ov.reload} /></div></details></div>)}{!d.sellers.length && <None>Abhi koi manzoor dukaan nahi.</None>}</>}
    {tab === 'cities' && <Scroll><table><thead><tr><th>Sheher</th><th>Commission</th></tr></thead><tbody>{d.cities.map((c) => <tr key={c.id}><td>{c.name_en}</td><td>{field(`city:${c.id}`, c.name_en, `aam ${def}`)}</td></tr>)}</tbody></table></Scroll>}
    {tab === 'earnings' && <>{d.split ? <><b>Pohanch chuke orders ki pakki kamai</b><div className="kpi">{([['Aaj', d.delivered.today], ['Is mahine', d.delivered.this_month], ['Shuru se ab tak', d.delivered.total]] as const).map(([l, v]) => <div key={l} className="card">{l}<b>{rs(v)}</b></div>)}</div>
      <div className="card">Raste mein, abhi pakki nahi<b style={{ display: 'block', fontSize: 22 }}>{rs(d.moving.amount)}</b><small className="muted">{d.moving.orders} orders. Pohanchne par kamai mein aayega, cancel hua to nahi.</small></div></>
      : <div className="kpi">{([['Aaj', d.earned.today], ['Is mahine', d.earned.this_month], ['Shuru se ab tak', d.earned.total]] as const).map(([l, v]) => <div key={l} className="card">{l}<b>{rs(v)}</b></div>)}</div>}
      <p className="muted" style={{ margin: 0 }}>Dukaan khud pohanchaye aur cash le to commission aap ko deti hai (Finance mein &quot;Mil gayi&quot; dabayein). Zahi rider pohanchaye to commission aap ke paas hi rehta hai aur baqi dukaan ko jata hai.</p>
      <Scroll><table><thead><tr><th>Dukaan</th><th>Tamam orders ka commission</th><th>Jo cash dukaan ne liya</th><th>Aap ko mil chuka</th><th>Baqi</th></tr></thead><tbody>{d.perShop.map((s) => <tr key={s.id}><td>{s.business_name}</td><td>{rs(s.commission)}</td><td>{rs(s.owed_from_cash)}</td><td>{rs(s.paid)}</td><td><b>{rs(Math.max(0, Number(s.owed_from_cash) - Number(s.paid)))}</b></td></tr>)}</tbody></table></Scroll>{!d.perShop.length && <None>Abhi koi order nahi.</None>}</>}
    {tab === 'history' && <><Msg error={hist.error} />{hist.data?.rules.map((r) => <div key={r.id} className="card row between"><span><b>{r.target ?? SCOPE[r.scope]}: {rate(r)}</b> {r.in_force && <span className="badge green">chal raha hai</span>}{r.waiting && <span className="badge orange">aane wala</span>}<br /><small className="muted">{SCOPE[r.scope]} · {when(r.starts_at ?? r.created_at)} se{r.ends_at ? ` ${when(r.ends_at)} tak` : ''}{r.by_name ? ` · ${r.by_name}` : ''}</small></span>
      {!r.in_force && !r.waiting && r.calc_type === 'percentage' && r.scope !== 'promotional' && <button type="button" className="btn ghost sm" onClick={() => { setBox({ ...box, [keyOf(r)]: pct(r) }); }}>{box[keyOf(r)] === pct(r) ? 'Chun liya, neeche save karein' : 'Yeh rate dobara'}</button>}</div>)}</>}
    {changed.length > 0 && <div className="savebar" role="region" aria-label="Save"><span><b>{changed.length} tabdeeli</b>{bad && <small className="warn"> 0 se 50 tak ka number likhein</small>}</span>
      <span className="row"><select aria-label="Kab se" style={{ width: 150 }} value={later ? 'day' : 'now'} onChange={(e) => setFrom(e.target.value === 'now' ? '' : dayIn(Math.max(1, d.noticeDays)))}><option value="now">Abhi se</option><option value="day">Is din se</option></select>{later && <input type="date" aria-label="Kis din se" style={{ width: 160 }} min={dayIn(1)} value={start} onChange={(e) => setFrom(e.target.value)} />}
        <button type="button" className="btn" disabled={save.busy || bad} onClick={() => void all()}>Sab save karein</button><button type="button" className="btn ghost" onClick={() => setBox({})}>Rehne dein</button></span>{d.notice && <small className="muted">Dukaandaron ko naye rate ki khabar jayegi.</small>}</div>}
    <Controls flags={['commission_notice', 'commission_history', 'commission_split']} settings={[['commission.notice_days', 'Naya rate kitne din baad', 'Save karte waqt yahi tareekh pehle se likhi aati hai. Aap badal sakte hain'], ['seller.commission_free_trial_days', 'Nayi dukaan ke muft din', '0 = shuru se commission']]} onChange={ov.reload} /></>}
  </div>;
}
