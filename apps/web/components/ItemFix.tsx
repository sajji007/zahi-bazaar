'use client';
// The owner corrects the name, kind or text of a shop's item. The shop is told why, and the last correction can be taken back.
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useSave } from './admin';
import { F, None, when } from './form';
import { Msg, useApi } from './ui';

type D = { on: boolean; product: { title_en: string; title_ur: string | null; category_id: string; description_en: string | null; description_ur: string | null; business_name: string }; categories: { id: string; name_en: string }[];
  edits: { id: string; before: Record<string, string | null>; after: Record<string, string | null>; reason: string; created_at: string; restored_at: string | null; by_name: string | null }[] };
const COL = [['titleEn', 'title_en', 'Naam (English)'], ['titleUr', 'title_ur', 'Naam (اردو)'], ['categoryId', 'category_id', 'Qism'], ['descriptionEn', 'description_en', 'Tafseel (English)'], ['descriptionUr', 'description_ur', 'Tafseel (اردو)']] as const;
export function ItemFix({ id, onClose }: { id: string; onClose: (changed: boolean) => void }) {
  const d = useApi<D>(`/admin/products/${id}/edit`), save = useSave(), [f, setF] = useState<Record<string, string> | null>(null), [why, setWhy] = useState(''), [did, setDid] = useState(false);
  const p = d.data?.product, now = (c: string) => (p as Record<string, string | null> | undefined)?.[c] ?? '';
  useEffect(() => { if (p) setF(Object.fromEntries(COL.map(([k, c]) => [k, now(c)]))); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [p]);
  const changed = f ? Object.fromEntries(COL.filter(([k, c]) => f[k].trim() !== now(c)).map(([k]) => [k, f[k].trim()])) : {};
  const done = () => { setDid(true); setWhy(''); d.reload(); }, cat = (v: string | null) => d.data?.categories.find((x) => x.id === v)?.name_en ?? v ?? 'khali';
  return <div className="askback" role="dialog" aria-modal="true" aria-label="Saman theek karein"><div className="fixbox"><div className="card stack">{save.dialog}
    <div className="row between"><h2 style={{ margin: 0 }}>Saman theek karein</h2><button type="button" className="btn ghost sm" onClick={() => onClose(did)}>Band karein</button></div>
    <Msg error={d.error} />{d.data && !d.data.on && <div className="alert info">Yeh sahulat Off hai. &quot;Is page ke On/Off&quot; se On karein.</div>}
    {f && d.data && <form className="stack" onSubmit={(e) => { e.preventDefault(); void save.run(() => api(`/admin/products/${id}`, { method: 'PATCH', body: { ...changed, reason: why } }), 'Theek kar diya. Dukaandar ko khabar chali gayi.', done); }}><small className="muted">{p!.business_name}. Qeemat aur stock sirf dukaandar badalta hai.</small>
      {COL.map(([k, , l]) => <F key={k} label={l} w="100%">{k === 'categoryId' ? <select value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}>{d.data!.categories.map((x) => <option key={x.id} value={x.id}>{x.name_en}</option>)}</select>
        : k.startsWith('desc') ? <textarea dir={k.endsWith('Ur') ? 'rtl' : undefined} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /> : <input dir={k.endsWith('Ur') ? 'rtl' : undefined} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}</F>)}
      {changed.categoryId && <div className="alert info">Qism badalne se naye orders par nayi qism ka commission lagega.</div>}
      <F label="Wajah (dukaandar parhega)" w="100%"><input required minLength={3} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Jaise: naam mein ghalti thi" /></F>
      <button className="btn" disabled={!d.data.on || save.busy || !Object.keys(changed).length || why.trim().length < 3}>Save karein</button></form>}
    {d.data && <><b>Pehle ki durustiyan</b>{d.data.edits.map((e, i) => <div key={e.id} className="row between"><small className="muted">{when(e.created_at)} · {e.by_name} · {e.reason}<br />{COL.filter(([, c]) => c in e.after).map(([, c, l]) => `${l}: ${c === 'category_id' ? `${cat(e.before[c])} se ${cat(e.after[c])}` : c.startsWith('title') ? `${e.before[c] ?? 'khali'} se ${e.after[c] ?? 'khali'}` : 'badli'}`).join(' · ')}</small>
      {e.restored_at ? <span className="badge gray">wapas kar di</span> : i === d.data!.edits.findIndex((x) => !x.restored_at) && <button type="button" className="btn ghost sm" disabled={!d.data!.on || save.busy} onClick={() => save.run(() => api(`/admin/products/${id}/restore`, { method: 'POST' }), 'Pehle jaisa kar diya', done)}>Pehle jaisa karein</button>}</div>)}{!d.data.edits.length && <None>Abhi tak kuch nahi badla.</None>}</>}
  </div></div></div>;
}
