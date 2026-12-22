'use client';
import { useState } from 'react';
import { api, mediaUrl } from '@/lib/api';
import { uploadFile } from '@/lib/upload';
import { Msg, useAction, useApi } from '@/components/ui';
import { askReason } from '@/components/admin';
import { day, F, None } from '@/components/form';

type B = { id: string; image_key: string; link_url: string | null; alt_en: string | null; alt_ur: string | null; city_id: string | null; starts_at: string | null; ends_at: string | null; is_active: boolean };
const src = (k: string) => (k.startsWith('/') ? k : mediaUrl(k));
export default function Banners() {
  const l = useApi<{ banners: B[] }>('/admin/banners'), cities = useApi<{ cities: { id: string; name_en: string }[] }>('/cities'); const act = useAction();
  const empty = { imageKey: '', altEn: '', altUr: '', linkUrl: '', cityId: '', from: '', to: '' }; const [f, setF] = useState(empty);
  const move = (i: number, by: number) => { const ids = l.data!.banners.map((b) => b.id); [ids[i], ids[i + by]] = [ids[i + by], ids[i]]; act.run(() => api('/admin/banners/reorder', { method: 'POST', body: { ids } })).then(l.reload); };
  return <div className="stack"><h1 style={{ margin: 0 }}>Banners</h1><p className="muted" style={{ margin: 0 }}>Website ke pehle page ki badi tasveerein. Chaurri tasveer lagayein (1600 × 600 behtar hai).</p><Msg error={l.error ?? act.error} ok={act.ok} />
    <div className="card stack"><b>Naya banner</b><div className="row" style={{ alignItems: 'end' }}><F label="Tasveer" w={260}><input type="file" accept="image/*" onChange={(e) => { const file = e.target.files?.[0]; if (file) act.run(async () => { const r = await uploadFile(file, 'banner'); setF((x) => ({ ...x, imageKey: r.key })); }, 'Tasveer aa gayi'); }} /></F>
      <F label="Kya likha hai (English)" w={220}><input value={f.altEn} onChange={(e) => setF({ ...f, altEn: e.target.value })} /></F><F label="اردو" w={220}><input dir="rtl" value={f.altUr} onChange={(e) => setF({ ...f, altUr: e.target.value })} /></F><F label="Dabane par kahan jaye" w={220}><input placeholder="/search?category=grocery" value={f.linkUrl} onChange={(e) => setF({ ...f, linkUrl: e.target.value })} /></F></div>
      <div className="row" style={{ alignItems: 'end' }}><F label="Sheher"><select value={f.cityId} onChange={(e) => setF({ ...f, cityId: e.target.value })}><option value="">Sab</option>{cities.data?.cities.map((c) => <option key={c.id} value={c.id}>{c.name_en}</option>)}</select></F><F label="Kab se" w={150}><input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></F><F label="Kab tak" w={150}><input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></F>
        <button className="btn" disabled={!f.imageKey || act.busy} onClick={() => act.run(() => api('/admin/banners', { method: 'POST', body: { imageKey: f.imageKey, altEn: f.altEn || null, altUr: f.altUr || null, linkUrl: f.linkUrl || null, cityId: f.cityId || null, startsAt: f.from ? new Date(`${f.from}T00:00:00+05:00`).toISOString() : null, endsAt: f.to ? new Date(`${f.to}T23:59:59+05:00`).toISOString() : null } }), 'Banner lag gaya').then((r) => { if (r) { setF(empty); l.reload(); } })}>Banner lagayein</button></div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {f.imageKey && <img src={src(f.imageKey)} alt="Naya banner" style={{ maxHeight: 160, borderRadius: 10 }} />}</div>
    {l.data?.banners.map((b, i) => <div key={b.id} className="card row between" style={b.is_active ? undefined : { opacity: .55 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <span className="row"><img src={src(b.image_key)} alt="" width={150} style={{ borderRadius: 8 }} /><span><b>{b.alt_en ?? 'Banner'}</b><br /><small className="muted">{b.link_url ?? 'koi link nahi'}{b.starts_at ? ` · ${day(b.starts_at)} se` : ''}{b.ends_at ? ` · ${day(b.ends_at)} tak` : ''}</small></span></span>
      <span className="row"><button className="btn ghost sm" aria-label="Upar" disabled={i === 0} onClick={() => move(i, -1)}>↑</button><button className="btn ghost sm" aria-label="Neeche" disabled={i === l.data!.banners.length - 1} onClick={() => move(i, 1)}>↓</button>
        <button className="btn ghost sm" onClick={() => act.run(() => api(`/admin/banners/${b.id}`, { method: 'PATCH', body: { isActive: !b.is_active } })).then(l.reload)}>{b.is_active ? 'Band karein' : 'Chalayein'}</button>
        <button className="btn ghost sm red" onClick={() => { const reason = askReason('banner ko Trash mein'); if (reason) act.run(() => api(`/admin/trash/banner/${b.id}/delete`, { method: 'POST', body: { reason, confirm: true } }), 'Trash mein').then(l.reload); }}>Trash</button></span></div>)}
    {l.data && !l.data.banners.length && <None>Abhi koi banner nahi.</None>}</div>;
}
