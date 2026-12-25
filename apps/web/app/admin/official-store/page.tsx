'use client';
import { useEffect, useState } from 'react';
import Link from '@/components/Link';
import { api, mediaUrl } from '@/lib/api';
import { uploadFile } from '@/lib/upload';
import { Msg, useAction, useApi } from '@/components/ui';

type Branding = { name: string; nameUr: string | null; logoKey: string | null; bannerKey: string | null; description: string | null; descriptionUr: string | null;
  colors: { primary: string; secondary: string; accent: string; background: string }; badge: { visible: boolean; labelEn: string; labelUr: string };
  homepage: { visible: boolean; position: number }; isActive: boolean };
type R = { store: { id: string; slug: string; products: number; orders: number; name: string; name_ur: string | null; description: string | null; description_ur: string | null; logo_key: string | null; banner_key: string | null; color: string | null }; docKey: string; default: Branding;
  draft: { data: Branding; version_no: number } | null; published: { data: Branding; version_no: number; published_at: string } | null; note: string };

export default function OfficialStoreEditor() {
  const { data, error, reload } = useApi<R>('/admin/official-store');
  const [f, setF] = useState<Branding | null>(null);
  const [start, setStart] = useState('');
  const act = useAction();
  useEffect(() => { if (!data) return;
    // what was changed in the shop itself (Meri dukaan) is the newest; an old draft must not undo it
    const b = structuredClone(data.published?.data ?? data.default), s = data.store;
    const now = { ...b, name: s.name, nameUr: s.name_ur, description: s.description, descriptionUr: s.description_ur, logoKey: s.logo_key, bannerKey: s.banner_key, colors: s.color ? { ...b.colors, primary: s.color } : b.colors };
    setF(now); setStart(JSON.stringify(now)); }, [data]);
  if (error) return <Msg error={error} />;
  if (!data || !f) return null;
  const doc = encodeURIComponent(data.docKey);
  const up = (k: 'logoKey' | 'bannerKey') => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    act.run(async () => { const u = await uploadFile(file, 'official_store'); setF((x) => ({ ...x!, [k]: u.key })); });
  };
  const live = () => act.run(async () => { await api(`/admin/config/${doc}/draft`, { method: 'PUT', body: { data: f } }); await api(`/admin/config/${doc}/publish`, { method: 'POST', body: { reason: 'Official Store ki shakal badli' } }); reload(); }, 'Live ho gaya. Home page par dekh lein.');
  const pic = (k: 'logoKey' | 'bannerKey', text: string) => <div className={`brandpic ${k}`}>{f[k] && !f[k]!.startsWith('/') ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={mediaUrl(f[k])} alt="" /> : <span>{k === 'logoKey' ? 'Zahi Bazaar ka logo lagega' : 'Abhi koi banner nahi'}</span>}
    <label className="btn ghost">{text}<input type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={up(k)} /></label></div>;
  const dirty = JSON.stringify(f) !== start;
  return (
    <div className="stack narrow brandpage">
      <h1>Naam, logo, banner</h1>
      <p className="muted">Yahan jo badlein, neeche <b>Save karein aur live karein</b> dabate hi website aur app par lag jata hai.</p>
      <div className="card stack">{pic('bannerKey', 'Banner chunein')}{pic('logoKey', 'Logo chunein')}</div>
      <div className="card stack">
        <label htmlFor="o1">Dukaan ka naam</label><input id="o1" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <label htmlFor="o2">نام (اردو)</label><input id="o2" dir="rtl" value={f.nameUr ?? ''} onChange={(e) => setF({ ...f, nameUr: e.target.value || null })} />
        <label htmlFor="o3">Dukaan ke bare mein (English)</label><textarea id="o3" value={f.description ?? ''} onChange={(e) => setF({ ...f, description: e.target.value || null })} />
        <label htmlFor="o4">دکان کے بارے میں (اردو)</label><textarea id="o4" dir="rtl" value={f.descriptionUr ?? ''} onChange={(e) => setF({ ...f, descriptionUr: e.target.value || null })} />
      </div>
      <div className="card stack">
        <label className="ck"><input type="checkbox" checked={f.homepage.visible} onChange={(e) => setF({ ...f, homepage: { ...f.homepage, visible: e.target.checked } })} /> Home page par dikhayein</label>
        <label className="ck"><input type="checkbox" checked={f.badge.visible} onChange={(e) => setF({ ...f, badge: { ...f.badge, visible: e.target.checked } })} /> Naam ke sath &quot;Official&quot; likha aaye</label>
        <label className="ck"><input type="checkbox" checked={f.isActive} onChange={(e) => { if (e.target.checked || confirm('Official Store gahak se bilkul chhup jayega. Theek hai?')) setF({ ...f, isActive: e.target.checked }); }} /> Dukaan chalu hai</label>
        <p className="muted">Home page par dukaan kis hisse ke upar ya neeche aaye, yeh <Link href="/admin/config/homepage">Pehla page</Link> mein ↑ ↓ se badalta hai. Rang, waqt aur elaan <Link href="/admin/store?tab=shop">Meri dukaan</Link> mein hain.</p>
      </div>
      <div className="savebar"><Msg error={act.error} ok={act.ok} />{dirty && !act.ok && <b>Tabdeeli abhi live nahi hui</b>}<button type="button" className="btn big wide" disabled={act.busy || !dirty} onClick={live}>{act.busy ? 'Ho raha hai…' : dirty ? 'Save karein aur live karein' : 'Sab live hai'}</button></div>
    </div>
  );
}
