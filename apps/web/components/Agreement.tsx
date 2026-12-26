'use client';
// The shop's agreement: read, sign with a finger, print. Staff see the signed copy and can print it too.
import { useEffect, useRef, useState } from 'react';
import { api, rs } from '@/lib/api';
import { printPage } from '@/lib/print';
import { agreementPdf } from '@/lib/agreement-pdf';
import { Icon } from './icons';
import { Msg, useAction, useApi } from './ui';

type Facts = { operator: { name: string; address: string; ntn: string }; shop: { business: string; store: string; owner: string; phone: string; address: string; ntn: string | null; strn: string | null };
  commission: { scope: string; type: string; bps: number; fixed: number; categoryEn: string | null; categoryUr: string | null }[]; freeUntil: string | null; dueDays: number | null };
type Signed = { version: number; signed_name: string; signature_path: string; facts: Facts; body_en: string; body_ur: string; body_hash: string; signed_at: string };
export type Agr = { on: boolean; missing: boolean; text: { version: number; body_en: string; body_ur: string | null } | null; facts: Facts; signed: Signed | null; ntnNeeded: boolean };
const W = 600, H = 200;
const date = (d: string) => new Date(d).toLocaleString('en-PK', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const rate = (c: Facts['commission'][number]) => `${c.categoryEn ?? (c.scope === 'seller' ? 'Aap ki dukaan' : c.scope === 'city' ? 'Aap ka sheher' : c.scope === 'promotional' ? 'Khaas riayat' : 'Baqi sab saman')}: ${c.type === 'fixed' ? `${rs(c.fixed)} fi adad` : `${c.bps / 100}%`}`;
const safe = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const rows = (f: Facts): [string, string][] => [['Zahi Bazaar', [f.operator.name, f.operator.address, f.operator.ntn && `NTN ${f.operator.ntn}`].filter(Boolean).join(', ')], ['Dukaan', `${f.shop.business}${f.shop.store !== f.shop.business ? ` (${f.shop.store})` : ''}`], ['Malik', f.shop.owner], ['Mobile', f.shop.phone], ['Pata', f.shop.address],
  ...(f.shop.ntn || f.shop.strn ? [['Tax number', [f.shop.ntn && `NTN ${f.shop.ntn}`, f.shop.strn && `STRN ${f.shop.strn}`].filter(Boolean).join(', ')] as [string, string]] : []),
  ['Commission', f.commission.length ? f.commission.map(rate).join('. ') : 'Abhi koi commission muqarrar nahi. Muqarrar hone se pehle aap ko bataya jayega.'], ...(f.freeUntil && new Date(f.freeUntil) > new Date() ? [['Commission muft', `${date(f.freeUntil)} tak`] as [string, string]] : [])];

/** Headings are the lines "1. What this is"; the rest are paragraphs. */
function Text({ body, ur }: { body: string; ur: boolean }) {
  return <div className="agrtext" dir={ur ? 'rtl' : 'ltr'} lang={ur ? 'ur' : 'en'}>{body.split(/\n\s*\n/).map((b, i) => { const [h, ...r] = b.split('\n'); return <section key={i}><h3>{h}</h3><p>{r.join(' ')}</p></section>; })}</div>;
}
export function printAgreement(s: Signed) {
  const part = (body: string, dir: string) => body.split(/\n\s*\n/).map((b) => { const [h, ...r] = b.split('\n'); return `<h3 dir="${dir}">${safe(h)}</h3><p dir="${dir}">${safe(r.join(' '))}</p>`; }).join('');
  printPage(`<h1>Seller Agreement / <span lang="ur">دکان کا معاہدہ</span></h1><table>${rows(s.facts).map(([k, v]) => `<tr><th>${safe(k)}</th><td dir="auto">${safe(v)}</td></tr>`).join('')}</table>
    <div class="u">${part(s.body_ur, 'rtl')}</div><div class="e">${part(s.body_en, 'ltr')}</div>
    <div class="sig"><div><svg viewBox="0 0 ${W} ${H}" width="240" height="80"><path d="${safe(s.signature_path)}" fill="none" stroke="#111" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg><b>${safe(s.signed_name)}</b><small>${safe(s.facts.shop.business)}</small></div><div><b>${safe(s.facts.operator.name)}</b><small>Zahi Bazaar</small></div></div>
    <p class="foot">Version ${s.version}. Signed on ${safe(date(s.signed_at))}. Check code ${safe(s.body_hash.slice(0, 16))}</p>`,
  '@page{margin:14mm}body{font:12px/1.5 "Anek Latin",Arial;color:#111;margin:0}h1{font-size:20px;margin:0 0 10px}h3{font-size:12.5px;margin:9px 0 1px}p{margin:0}table{border-collapse:collapse;width:100%;margin-bottom:8px}th,td{border:1px solid #bbb;padding:4px 7px;text-align:left;vertical-align:top}th{width:110px}.u,[lang=ur]{font-family:"Zahi Nastaliq",serif}.u{line-height:2.2}.e{break-before:page}.e{font-size:11px;line-height:1.42}.e h3{font-size:11.5px;margin:7px 0 1px}.sig{display:flex;justify-content:space-between;align-items:flex-end;margin-top:12px;break-inside:avoid}.sig>div{width:44%}.sig svg{display:block;height:64px;width:192px}.sig b{display:block;border-top:1px solid #111;padding-top:4px}.sig small,.foot{display:block;color:#555}.foot{margin-top:14px;font-size:10px}');
}

/** The same agreement as a PDF file, to read or send on. Before signing it is the text as it stands now, and says so. */
const pdfOf = (d: Agr) => { const s = d.missing ? null : d.signed, facts = s?.facts ?? d.facts, en = s?.body_en ?? d.text!.body_en, ur = s?.body_ur ?? d.text!.body_ur;
  return agreementPdf({ rows: rows(facts), parts: [...(ur ? [{ body: ur, rtl: true }] : []), { body: en, rtl: false }], sign: s ? { path: s.signature_path, name: s.signed_name, shop: facts.shop.business, operator: facts.operator.name, box: [W, H] } : null,
    foot: s ? `Version ${s.version}. Signed on ${date(s.signed_at)}. Check code ${s.body_hash.slice(0, 16)}` : `Version ${d.text!.version}. Not signed yet.`, name: `Zahi-Bazaar-Agreement${s ? '' : '-not-signed'}.pdf` }); };

/** A box to sign in with a finger or the mouse. Gives the line as plain points, no picture. */
function SignPad({ onChange }: { onChange: (path: string) => void }) {
  const box = useRef<SVGSVGElement>(null), [path, setPath] = useState(''), down = useRef(false);
  const at = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(); return `${Math.round(Math.max(0, Math.min(W, ((e.clientX - r.left) / r.width) * W)))} ${Math.round(Math.max(0, Math.min(H, ((e.clientY - r.top) / r.height) * H)))}`; };
  const add = (s: string) => setPath((p) => (p.length > 28_000 ? p : p ? `${p} ${s}` : s));
  useEffect(() => { onChange(path); }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="signpad"><svg ref={box} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Dastkhat ka khana" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); down.current = true; add(`M${at(e)}`); }} onPointerMove={(e) => { if (down.current) add(`L${at(e)}`); }} onPointerUp={() => { down.current = false; }} onPointerCancel={() => { down.current = false; }}>
    <line x1="30" x2={W - 30} y1="160" y2="160" stroke="#C9C5D8" strokeWidth="2" /><path d={path} fill="none" stroke="#14121F" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /></svg>
    {!path && <span>Yahan ungli se dastkhat karein</span>}{path && <button type="button" className="btn ghost sm" onClick={() => setPath('')}>Dobara</button>}</div>;
}

export function Agreement({ sellerId, staff, onSigned }: { sellerId: string; staff?: boolean; onSigned?: () => void }) {
  const q = useApi<Agr>(`/seller/${sellerId}/agreement`), act = useAction(), d = q.data, [open, setOpen] = useState(false), [ur, setUr] = useState(true), [f, setF] = useState({ name: '', agree: false, adult: false, path: '' });
  if (!d?.on || !d.text) return null;
  const s = d.signed, read = s && !d.missing ? { en: s.body_en, ur: s.body_ur, facts: s.facts } : { en: d.text.body_en, ur: d.text.body_ur ?? '', facts: d.facts };
  const sign = () => act.run(() => api(`/seller/${sellerId}/agreement`, { method: 'POST', body: { version: d.text!.version, name: f.name.trim(), agree: true, adult: true, path: f.path } }), 'Dastkhat ho gaye. Shukriya!').then((r) => { if (r) { q.reload(); setOpen(false); onSigned?.(); } });
  return <div className="card stack agr"><div className="row between"><b><Icon name="page" size={19} /> Zahi Bazaar aur dukaan ka agreement</b><span className={`badge ${d.missing ? 'orange' : 'green'}`}>{d.missing ? (s ? 'Naya agreement aaya hai' : 'Dastkhat baqi') : 'Dastkhat ho gaye'}</span></div>
    {s && <p className="muted">{s.signed_name} ne {date(s.signed_at)} ko dastkhat kiye (version {s.version}).</p>}
    <div className="row"><button type="button" className={`btn${d.missing && !staff ? '' : ' ghost'}`} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Band karein' : d.missing && !staff ? 'Parhein aur dastkhat karein' : 'Agreement parhein'}</button>
      <button type="button" className="btn ghost" disabled={act.busy} onClick={() => act.run(async () => { await pdfOf(d); return true; }, 'PDF Downloads mein aa gayi')}>Download karein (PDF)</button>
      {s && <button type="button" className="btn ghost" onClick={() => printAgreement(s)}>Print karein</button>}</div>
    {open && <><div className="seg" role="group" aria-label="Zaban"><button type="button" className={ur ? 'on' : ''} onClick={() => setUr(true)}>اردو</button><button type="button" className={ur ? '' : 'on'} onClick={() => setUr(false)}>English</button></div>
      <dl className="specs">{rows(read.facts).map(([k, v]) => <div key={k}><dt>{k}</dt><dd dir="auto">{v}</dd></div>)}</dl><Text body={ur && read.ur ? read.ur : read.en} ur={ur && !!read.ur} />
      {d.missing && !staff && <form className="stack signform" onSubmit={(e) => { e.preventDefault(); sign(); }}>
        <label>Aap ka poora naam (shanakhti card wala)<input required minLength={3} maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <SignPad onChange={(path) => setF((x) => ({ ...x, path }))} />
        <label className="ck"><input type="checkbox" checked={f.agree} onChange={(e) => setF({ ...f, agree: e.target.checked })} /> Main ne agreement parh liya hai aur mujhe manzoor hai</label>
        <label className="ck"><input type="checkbox" checked={f.adult} onChange={(e) => setF({ ...f, adult: e.target.checked })} /> Meri umar 18 saal ya zyada hai aur main is dukaan ki taraf se dastkhat kar sakta hoon</label>
        <Msg error={act.error} /><button className="btn big" disabled={act.busy || !f.agree || !f.adult || f.name.trim().length < 3 || f.path.length < 60}>Dastkhat mukammal karein</button></form>}</>}
    <Msg ok={act.ok} error={open && d.missing && !staff ? '' : act.error} />{!staff && (d.ntnNeeded || d.facts.shop.ntn) && <TaxNumbers sellerId={sellerId} ntn={d.facts.shop.ntn} strn={d.facts.shop.strn} needed={d.ntnNeeded} onDone={q.reload} />}</div>;
}
export function TaxNumbers({ sellerId, ntn, strn, needed, onDone }: { sellerId: string; ntn: string | null; strn: string | null; needed?: boolean; onDone: () => void }) {
  const act = useAction(), [f, setF] = useState({ ntn: ntn ?? '', strn: strn ?? '' }), same = f.ntn === (ntn ?? '') && f.strn === (strn ?? '');
  return <details open={needed && !ntn}><summary><b>Tax number {ntn ? '' : needed ? '(zaroori hai)' : ''}</b></summary><form className="stack" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); act.run(() => api(`/seller/${sellerId}/tax`, { method: 'PUT', body: f }), 'Mehfooz').then((r) => r && onDone()); }}>
    <div className="twoin"><label>NTN<input dir="ltr" value={f.ntn} placeholder="1234567-8" maxLength={20} onChange={(e) => setF({ ...f, ntn: e.target.value.trim() })} /></label><label>STRN (agar hai)<input dir="ltr" value={f.strn} maxLength={20} onChange={(e) => setF({ ...f, strn: e.target.value.trim() })} /></label></div>
    <Msg error={act.error} ok={act.ok} />{!same && <div><button className="btn sm" disabled={act.busy}>Mehfooz karein</button></div>}</form></details>;
}
