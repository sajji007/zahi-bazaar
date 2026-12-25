'use client';
import Link from '@/components/Link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { uploadFile } from '@/lib/upload';
import { Blocks, type Block } from '@/components/Blocks';
import { Msg, useAction, useApi } from '@/components/ui';
import { askReason } from '@/components/admin';
import { day, F, None } from '@/components/form';

type P = { id: string; slug: string; title_en: string; status: string; updated_at: string };
type Full = P & { title_ur: string | null; blocks: Block[]; seo_title: string | null; seo_description: string | null };
const ST: Record<string, [string, string]> = { draft: ['Draft', 'gray'], published: ['Live', 'green'], unpublished: ['Band', 'orange'], archived: ['Archive', 'gray'] };
const KIND: Record<Block['type'], string> = { heading: 'Surkhi', text: 'Likhai', image: 'Tasveer', button: 'Button', faq: 'Sawal jawab', divider: 'Lakeer' };
const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const empty = { id: '', slug: '', titleEn: '', titleUr: '', seoDescription: '', blocks: [] as Block[] };
export default function Pages() {
  const l = useApi<{ pages: P[] }>('/admin/pages'); const act = useAction(); const [f, setF] = useState<typeof empty | null>(null);
  const setB = (i: number, p: Partial<Block>) => setF({ ...f!, blocks: f!.blocks.map((b, j) => (j === i ? { ...b, ...p } : b)) });
  const move = (i: number, by: number) => { const b = [...f!.blocks]; [b[i], b[i + by]] = [b[i + by], b[i]]; setF({ ...f!, blocks: b }); };
  const save = () => act.run(async () => { const body = { slug: f!.slug || slugOf(f!.titleEn), titleEn: f!.titleEn, titleUr: f!.titleUr || null, seoDescription: f!.seoDescription || null, blocks: f!.blocks };
    return f!.id ? api(`/admin/pages/${f!.id}`, { method: 'PATCH', body }) : api('/admin/pages', { method: 'POST', body }); }, 'Page mehfooz. Website par lane ke liye "Live karein".').then((r) => { if (r) { setF(null); l.reload(); } });
  const edit = (id: string) => act.run(async () => { const p = await api<Full>(`/admin/pages/${id}`); setF({ id, slug: p.slug, titleEn: p.title_en, titleUr: p.title_ur ?? '', seoDescription: p.seo_description ?? '', blocks: p.blocks }); });
  return <div className="stack"><div className="row between"><h1 style={{ margin: 0 }}>Apne pages</h1>{!f && <button className="btn" onClick={() => setF(empty)}>Naya page</button>}</div>
    <p className="muted" style={{ margin: 0 }}>Jaise &quot;Hamare baare mein&quot; ya &quot;Seller kaise banein&quot;. Privacy aur Returns ke liye <Link href="/admin/legal">Policies</Link> dekhein.</p><Msg error={l.error ?? act.error} ok={act.ok} />
    {f && <div className="card stack"><div className="row" style={{ alignItems: 'end' }}><F label="Title (English)" w={240}><input value={f.titleEn} onChange={(e) => setF({ ...f, titleEn: e.target.value })} /></F><F label="عنوان" w={240}><input dir="rtl" value={f.titleUr} onChange={(e) => setF({ ...f, titleUr: e.target.value })} /></F>
      <F label="Pata: /pages/…" w={200}><input placeholder={slugOf(f.titleEn)} value={f.slug} onChange={(e) => setF({ ...f, slug: slugOf(e.target.value) })} /></F></div><F label="Google ke liye ek jumla" w="100%"><input maxLength={170} value={f.seoDescription} onChange={(e) => setF({ ...f, seoDescription: e.target.value })} /></F>
      {f.blocks.map((b, i) => <div key={i} className="card stack" style={{ background: 'var(--zb-bg)' }}><div className="row between"><b>{KIND[b.type]}</b><span className="row"><button className="btn ghost sm" disabled={!i} aria-label="Upar" onClick={() => move(i, -1)}>↑</button><button className="btn ghost sm" disabled={i === f.blocks.length - 1} aria-label="Neeche" onClick={() => move(i, 1)}>↓</button><button className="btn ghost sm red" onClick={() => setF({ ...f, blocks: f.blocks.filter((_, j) => j !== i) })}>Hatayein</button></span></div>
        {b.type === 'image' && <input type="file" accept="image/*" aria-label="Tasveer" onChange={(e) => { const file = e.target.files?.[0]; if (file) act.run(async () => { const r = await uploadFile(file, 'banner'); setB(i, { key: r.key }); }, 'Tasveer aa gayi'); }} />}
        {b.type !== 'divider' && <div className="two">{b.type === 'text' ? <><textarea aria-label="English" placeholder="English" value={b.en ?? ''} onChange={(e) => setB(i, { en: e.target.value })} /><textarea aria-label="Urdu" dir="rtl" placeholder="اردو" value={b.ur ?? ''} onChange={(e) => setB(i, { ur: e.target.value })} /></> : <><input aria-label="English" placeholder={b.type === 'faq' ? 'Question' : 'English'} value={b.en ?? ''} onChange={(e) => setB(i, { en: e.target.value })} /><input aria-label="Urdu" dir="rtl" placeholder={b.type === 'faq' ? 'سوال' : 'اردو'} value={b.ur ?? ''} onChange={(e) => setB(i, { ur: e.target.value })} /></>}</div>}
        {b.type === 'faq' && <div className="two"><textarea aria-label="Answer English" placeholder="Answer" value={b.answerEn ?? ''} onChange={(e) => setB(i, { answerEn: e.target.value })} /><textarea aria-label="Answer Urdu" dir="rtl" placeholder="جواب" value={b.answerUr ?? ''} onChange={(e) => setB(i, { answerUr: e.target.value })} /></div>}
        {b.type === 'button' && <input aria-label="Link" placeholder="/register" value={b.href ?? ''} onChange={(e) => setB(i, { href: e.target.value })} />}</div>)}
      <div className="row">{(Object.keys(KIND) as Block['type'][]).map((k) => <button key={k} className="btn ghost sm" onClick={() => setF({ ...f, blocks: [...f.blocks, { type: k }] })}>+ {KIND[k]}</button>)}</div>
      <details><summary>Kaisa dikhega</summary><Blocks blocks={f.blocks} /></details>
      <div className="row"><button className="btn" disabled={act.busy || f.titleEn.trim().length < 2} onClick={save}>Mehfooz karein</button><button className="btn ghost" onClick={() => setF(null)}>Chhor dein</button></div></div>}
    {l.data?.pages.map((p) => <div key={p.id} className="card row between"><span><b>{p.title_en}</b> <span className={`badge ${ST[p.status]?.[1]}`}>{ST[p.status]?.[0]}</span><br /><small className="muted">/pages/{p.slug} · {day(p.updated_at)}</small></span>
      <span className="row"><button className="btn ghost sm" onClick={() => edit(p.id)}>Badlein</button>{p.status === 'published' ? <><Link className="btn ghost sm" href={`/pages/${p.slug}`}>Dekhein</Link><button className="btn ghost sm" onClick={() => act.run(() => api(`/admin/pages/${p.id}/unpublish`, { method: 'POST' }), 'Website se hat gaya').then(l.reload)}>Band karein</button></>
        : <button className="btn sm" onClick={() => act.run(() => api(`/admin/pages/${p.id}/publish`, { method: 'POST' }), 'Live ho gaya').then(l.reload)}>Live karein</button>}
        <button className="btn ghost sm red" onClick={() => { const reason = askReason('page ko Trash mein'); if (reason) act.run(() => api(`/admin/trash/cms_page/${p.id}/delete`, { method: 'POST', body: { reason, confirm: true } }), 'Trash mein').then(l.reload); }}>Trash</button></span></div>)}
    {l.data && !l.data.pages.length && !f && <None>Abhi koi page nahi.</None>}</div>;
}
