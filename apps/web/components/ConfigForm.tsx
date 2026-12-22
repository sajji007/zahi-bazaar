'use client';
// Plain forms for the website documents (homepage, announcement, menu, footer, branding). The owner never has to touch code.
import { uploadFile } from '@/lib/upload';
import { mediaUrl } from '@/lib/api';
import { Msg, useAction } from './ui';
import { F } from './form';

type D = Record<string, any>;
type P = { doc: string; data: D; set: (d: D) => void };
const SECTION: Record<string, string> = { banners: 'Banners', official_store: 'Official Store', categories: 'Categories', flash_sale: 'Flash sale', local_stores: 'Sheher ki dukaanein', product_showcase: 'Products ki qataar', featured_stores: 'Numaya dukaanein',
  recently_viewed: 'Haal hi mein dekha', promo_block: 'Paigham ka dabba', free_delivery: 'Free delivery wale', custom_html_free_text: 'Likhai' };
const swap = <T,>(a: T[], i: number, by: number) => { const b = [...a]; [b[i], b[i + by]] = [b[i + by], b[i]]; return b; };
export const hasForm = (doc: string) => ['homepage', 'website.announcement', 'website.menus', 'website.footer', 'branding'].includes(doc);
const Move = ({ i, n, go }: { i: number; n: number; go: (by: number) => void }) => <><button type="button" className="btn ghost sm" aria-label="Upar" disabled={!i} onClick={() => go(-1)}>↑</button><button type="button" className="btn ghost sm" aria-label="Neeche" disabled={i === n - 1} onClick={() => go(1)}>↓</button></>;

function Links({ list, set }: { list: D[]; set: (l: D[]) => void }) {
  const up = (i: number, p: D) => set(list.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return <>{list.map((l, i) => <div key={i} className="row" style={{ alignItems: 'end' }}><F label="English" w={150}><input value={l.labelEn} onChange={(e) => up(i, { labelEn: e.target.value })} /></F><F label="اردو" w={150}><input dir="rtl" value={l.labelUr ?? ''} onChange={(e) => up(i, { labelUr: e.target.value })} /></F><F label="Kahan jaye" w={200}><input value={l.href} onChange={(e) => up(i, { href: e.target.value })} /></F>
    <label className="row" style={{ gap: 6, margin: 0, fontWeight: 400 }}><input type="checkbox" checked={l.visible !== false} onChange={(e) => up(i, { visible: e.target.checked })} /> Dikhe</label><Move i={i} n={list.length} go={(by) => set(swap(list, i, by))} /><button type="button" className="btn ghost sm red" onClick={() => set(list.filter((_, j) => j !== i))}>Hatayein</button></div>)}
    <div><button type="button" className="btn ghost sm" onClick={() => set([...list, { labelEn: 'New link', href: '/', visible: true }])}>+ Link</button></div></>;
}

export function ConfigForm({ doc, data, set }: P) {
  const act = useAction();
  if (doc === 'website.announcement') return <div className="card stack"><label className="row" style={{ gap: 8 }}><input type="checkbox" checked={!!data.visible} onChange={(e) => set({ ...data, visible: e.target.checked })} /> Website ke upar yeh lakeer dikhayein</label>
    <F label="Paigham (English)" w="100%"><input value={data.textEn} onChange={(e) => set({ ...data, textEn: e.target.value })} /></F><F label="پیغام (اردو)" w="100%"><input dir="rtl" value={data.textUr} onChange={(e) => set({ ...data, textUr: e.target.value })} /></F>
    <div className="row"><F label="Dabane par kahan jaye"><input placeholder="/search" value={data.href ?? ''} onChange={(e) => set({ ...data, href: e.target.value || null })} /></F><F label="Rang" w={80}><input type="color" value={data.background} onChange={(e) => set({ ...data, background: e.target.value.toUpperCase() })} /></F><F label="Likhai ka rang" w={100}><input type="color" value={data.textColor} onChange={(e) => set({ ...data, textColor: e.target.value.toUpperCase() })} /></F></div></div>;
  if (doc === 'homepage') { const s = data.sections as D[], put = (l: D[]) => set({ ...data, sections: l }), up = (i: number, p: D) => put(s.map((x, j) => (j === i ? { ...x, ...p } : x)));
    return <div className="stack">{s.map((x, i) => <div key={x.id} className="card row" style={{ alignItems: 'end', opacity: x.visible ? 1 : .6 }}><b style={{ width: 170 }}>{SECTION[x.template] ?? x.template}</b><F label="Naam (English)" w={160}><input value={x.titleEn ?? ''} onChange={(e) => up(i, { titleEn: e.target.value })} /></F><F label="نام" w={160}><input dir="rtl" value={x.titleUr ?? ''} onChange={(e) => up(i, { titleUr: e.target.value })} /></F>
        {['promo_block', 'custom_html_free_text'].includes(x.template) && <><F label="Likhai (English)" w={240}><input value={x.textEn ?? ''} onChange={(e) => up(i, { textEn: e.target.value })} /></F><F label="لکھائی" w={240}><input dir="rtl" value={x.textUr ?? ''} onChange={(e) => up(i, { textUr: e.target.value })} /></F></>}
        <F label="Kahan dikhe" w={140}><select value={x.showOn ?? 'all'} onChange={(e) => up(i, { showOn: e.target.value })}><option value="all">Har jagah</option><option value="mobile">Sirf phone</option><option value="desktop">Sirf computer</option></select></F>
        <label className="row" style={{ gap: 6, margin: 0, fontWeight: 400 }}><input type="checkbox" checked={x.visible} onChange={(e) => up(i, { visible: e.target.checked })} /> Dikhe</label><Move i={i} n={s.length} go={(by) => put(swap(s, i, by))} /><button type="button" className="btn ghost sm red" onClick={() => put(s.filter((_, j) => j !== i))}>Hatayein</button></div>)}
      <div className="row"><F label="Naya hissa" w={220}><select value="" onChange={(e) => { const t = e.target.value; if (t) put([...s, { id: `s-${t.replace(/_/g, '-').slice(0, 20)}-${Date.now().toString(36).slice(-4)}`, template: t, visible: true, layout: 'row', showOn: 'all', ...(t === 'product_showcase' ? { source: 'popular', titleEn: 'Popular', titleUr: 'مقبول' } : {}) }]); }}><option value="">Chunein…</option>{Object.entries(SECTION).filter(([k]) => k !== 'free_delivery').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></F></div></div>; }
  if (doc === 'website.menus') return <div className="card stack"><p className="muted" style={{ margin: 0 }}>Yeh links computer par website ke upar dikhte hain (zyada se zyada 6).</p><Links list={data.main} set={(l) => set({ ...data, main: l })} /></div>;
  if (doc === 'website.footer') { const c = data.columns as D[], put = (l: D[]) => set({ ...data, columns: l });
    return <div className="stack">{c.map((x, i) => <div key={i} className="card stack"><div className="row" style={{ alignItems: 'end' }}><F label="Hissa (English)"><input value={x.titleEn} onChange={(e) => put(c.map((y, j) => (j === i ? { ...y, titleEn: e.target.value } : y)))} /></F><F label="حصہ"><input dir="rtl" value={x.titleUr ?? ''} onChange={(e) => put(c.map((y, j) => (j === i ? { ...y, titleUr: e.target.value } : y)))} /></F><Move i={i} n={c.length} go={(by) => put(swap(c, i, by))} /><button type="button" className="btn ghost sm red" onClick={() => put(c.filter((_, j) => j !== i))}>Hissa hatayein</button></div><Links list={x.links} set={(l) => put(c.map((y, j) => (j === i ? { ...y, links: l } : y)))} /></div>)}
      <div className="row" style={{ alignItems: 'end' }}><button type="button" className="btn ghost" onClick={() => put([...c, { titleEn: 'New', links: [] }])}>+ Hissa</button><F label="Aakhri line" w={320}><input value={data.copyrightEn} onChange={(e) => set({ ...data, copyrightEn: e.target.value })} /></F></div></div>; }
  if (doc === 'branding') return <div className="card stack"><div className="row">{([['primary', 'Neela'], ['navy', 'Gehra neela'], ['promo', 'Narangi']] as const).map(([k, l]) => <F key={k} label={l} w={110}><input type="color" value={data.colors[k]} onChange={(e) => set({ ...data, colors: { ...data.colors, [k]: e.target.value.toUpperCase() } })} /></F>)}</div>
    <div className="row">{['facebook', 'instagram', 'tiktok', 'youtube', 'whatsapp'].map((k) => <F key={k} label={k} w={230}><input placeholder="https://…" value={data.social?.[k] ?? ''} onChange={(e) => set({ ...data, social: { ...data.social, [k]: e.target.value || null } })} /></F>)}</div>
    <p className="muted" style={{ margin: 0 }}>Manzoor shuda ZB logo website aur app mein laga hua hai. App ka icon badalne ke liye nayi app banani parti hai.</p>
    <F label="Invoice ka logo" w={260}><input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) act.run(async () => { const r = await uploadFile(f, 'branding'); set({ ...data, logoKey: r.key }); }, 'Logo aa gaya'); }} /></F>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {data.logoKey && <img src={data.logoKey.startsWith('/') ? data.logoKey : mediaUrl(data.logoKey)} alt="Logo" style={{ maxHeight: 70, width: 'fit-content' }} />}<Msg error={act.error} ok={act.ok} /></div>;
  return null;
}
