'use client';
// Warranty, PTA, new or used, brand and the specification table: asked only where the category has them.
import { useApi } from './ui';
type Facts = { warranty?: boolean; pta?: boolean; condition?: boolean; brand?: boolean; specs?: [string, string, string][] };
export type ItemFacts = { brandName: string; condition: string; warrantyKind: string; warrantyMonths: string; pta: string; attributes: Record<string, string> };
export const NO_FACTS: ItemFacts = { brandName: '', condition: 'new', warrantyKind: '', warrantyMonths: '', pta: '', attributes: {} };
export const factsBody = (f: ItemFacts) => ({ brandName: f.brandName.trim(), condition: f.condition, warrantyKind: f.warrantyKind || null, warrantyMonths: Number(f.warrantyMonths) > 0 ? Math.round(Number(f.warrantyMonths)) : null, pta: f.pta || null, attributes: f.attributes });
export function FactsForm({ categoryId, f, set }: { categoryId: string; f: ItemFacts; set: (f: ItemFacts) => void }) {
  const q = useApi<{ facts: Facts; brands: string[] }>(categoryId ? `/category-facts/${categoryId}` : null), a = q.data?.facts;
  if (!categoryId || !a || !Object.keys(a).length) return null;
  const Pick = ({ k, label, opts }: { k: 'condition' | 'pta' | 'warrantyKind'; label: string; opts: [string, string][] }) => <div><label>{label}</label><div className="seg wide" role="group" aria-label={label}>{opts.map(([v, t]) => <button key={v} type="button" className={f[k] === v ? 'on' : ''} aria-pressed={f[k] === v} onClick={() => set({ ...f, [k]: v })}>{t}</button>)}</div></div>;
  return <div className="stack factsform">
    {a.condition && <Pick k="condition" label="Naya ya purana" opts={[['new', 'Naya'], ['used', 'Istemal shuda'], ['refurbished', 'Theek kiya hua']]} />}
    {a.pta && <Pick k="pta" label="PTA" opts={[['approved', 'Approved'], ['not_approved', 'Approved nahi'], ['', 'Mobile nahi']]} />}
    {a.warranty && <><Pick k="warrantyKind" label="Warranty" opts={[['company', 'Company ki'], ['shop', 'Dukaan ki'], ['none', 'Nahi']]} />{['company', 'shop'].includes(f.warrantyKind) && <div><label htmlFor="wm">Kitne mahine ki</label><input id="wm" inputMode="numeric" value={f.warrantyMonths} placeholder="12" onChange={(e) => set({ ...f, warrantyMonths: e.target.value.replace(/\D/g, '').slice(0, 3) })} /></div>}</>}
    {a.brand && <div><label htmlFor="br">Brand (company)</label><input id="br" list="brands" value={f.brandName} maxLength={60} placeholder="Jaise: Samsung" onChange={(e) => set({ ...f, brandName: e.target.value })} /><datalist id="brands">{q.data!.brands.map((b) => <option key={b} value={b} />)}</datalist></div>}
    {a.specs && <details><summary>Tafseel ka table ({a.specs.map((s) => s[1]).join(', ')})</summary><div className="twoin" style={{ marginTop: 10 }}>{a.specs.map(([k, en]) => <label key={k}>{en}<input value={f.attributes[k] ?? ''} maxLength={80} onChange={(e) => set({ ...f, attributes: { ...f.attributes, [k]: e.target.value } })} /></label>)}</div></details>}</div>;
}
