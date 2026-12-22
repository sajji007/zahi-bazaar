'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';
import { askReason } from '@/components/admin';
import { F } from '@/components/form';

type C = { id: string; parent_id: string | null; slug: string; name_en: string; name_ur: string | null; returns_allowed: boolean; return_window_days: number; is_restricted: boolean; local_only: boolean; is_prohibited: boolean; is_active: boolean; sort_order: number };
const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const empty = { id: '', nameEn: '', nameUr: '', parentId: '', days: '', returnsAllowed: true, isRestricted: false, localOnly: false, isActive: true, sortOrder: '100' };
export default function Categories() {
  const l = useApi<{ categories: C[] }>('/admin/categories'); const act = useAction(); const [f, setF] = useState(empty);
  const all = l.data?.categories ?? [], roots = all.filter((c) => !c.parent_id || !all.some((x) => x.id === c.parent_id));
  const save = () => { const body = { nameEn: f.nameEn.trim(), nameUr: f.nameUr.trim() || undefined, parentId: f.parentId || null, returnsAllowed: f.returnsAllowed, returnWindowDays: f.days ? Number(f.days) : undefined, isRestricted: f.isRestricted, localOnly: f.localOnly, isActive: f.isActive, sortOrder: Number(f.sortOrder) || 100 };
    act.run(() => f.id ? api(`/admin/categories/${f.id}`, { method: 'PATCH', body }) : api('/admin/categories', { method: 'POST', body: { ...body, slug: slugOf(f.nameEn) } }), 'Category mehfooz').then((r) => { if (r) { setF(empty); l.reload(); } }); };
  const row = (c: C, sub = false) => <div key={c.id} className="row between addr" style={{ paddingInlineStart: sub ? 24 : 0, opacity: c.is_active ? 1 : .55 }}><span><b>{c.name_en}</b> {c.name_ur}<small>{c.returns_allowed ? `${c.return_window_days} din wapsi` : 'wapsi nahi'}{c.is_restricted ? ' · har product check hota hai' : ''}{c.local_only ? ' · sirf apne sheher mein' : ''}{c.is_prohibited ? ' · mana hai' : ''}{c.is_active ? '' : ' · band'}</small></span>
    <span className="row"><button className="btn ghost sm" onClick={() => { setF({ id: c.id, nameEn: c.name_en, nameUr: c.name_ur ?? '', parentId: c.parent_id ?? '', days: String(c.return_window_days), returnsAllowed: c.returns_allowed, isRestricted: c.is_restricted, localOnly: c.local_only, isActive: c.is_active, sortOrder: String(c.sort_order) }); scrollTo({ top: 0, behavior: 'smooth' }); }}>Badlein</button>
      <button className="btn ghost sm red" onClick={() => { const reason = askReason(`${c.name_en} ko Trash mein`); if (reason) act.run(() => api(`/admin/trash/category/${c.id}/delete`, { method: 'POST', body: { reason, confirm: true } }), 'Trash mein chali gayi').then(l.reload); }}>Trash</button></span></div>;
  return <div className="stack"><h1 style={{ margin: 0 }}>Categories</h1><Msg error={l.error ?? act.error} ok={act.ok} />
    <form className="card stack" onSubmit={(e) => { e.preventDefault(); save(); }}><b>{f.id ? 'Category badlein' : 'Nayi category'}</b>
      <div className="row" style={{ alignItems: 'end' }}><F label="Naam (English)"><input required minLength={2} value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value })} /></F><F label="Naam (اردو)"><input dir="rtl" value={f.nameUr} onChange={(e) => setF({ ...f, nameUr: e.target.value })} /></F>
        <F label="Kis ke andar"><select value={f.parentId} onChange={(e) => setF({ ...f, parentId: e.target.value })}><option value="">Alag category</option>{roots.filter((c) => c.id !== f.id).map((c) => <option key={c.id} value={c.id}>{c.name_en}</option>)}</select></F>
        <F label="Wapsi ke din" w={110}><input inputMode="numeric" placeholder="7" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })} /></F><F label="Tarteeb" w={90}><input inputMode="numeric" value={f.sortOrder} onChange={(e) => setF({ ...f, sortOrder: e.target.value })} /></F></div>
      <div className="row">{([['returnsAllowed', 'Wapsi ho sakti hai'], ['isRestricted', 'Har product pehle check ho'], ['localOnly', 'Sirf apne sheher mein deliver ho (courier nahi)'], ['isActive', 'Website par dikhe']] as const).map(([k, t]) => <label key={k} className="row" style={{ gap: 6, margin: 0, fontWeight: 400 }}><input type="checkbox" checked={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} /> {t}</label>)}</div>
      <div className="row"><button className="btn" disabled={act.busy}>Mehfooz karein</button>{f.id && <button type="button" className="btn ghost" onClick={() => setF(empty)}>Chhor dein</button>}</div></form>
    <div className="card">{roots.map((c) => <div key={c.id}>{row(c)}{all.filter((x) => x.parent_id === c.id).map((x) => row(x, true))}</div>)}</div></div>;
}
