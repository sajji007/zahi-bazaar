'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { uploadFile } from '@/lib/upload';
import { Msg, useAction, useApi } from '@/components/ui';
import { askReason } from '@/components/admin';

type Branding = { name: string; nameUr: string | null; logoKey: string | null; bannerKey: string | null; description: string | null; descriptionUr: string | null;
  colors: { primary: string; secondary: string; accent: string; background: string }; badge: { visible: boolean; labelEn: string; labelUr: string };
  homepage: { visible: boolean; position: number }; isActive: boolean };
type R = { store: { id: string; slug: string; products: number; orders: number; name: string; name_ur: string | null; description: string | null; description_ur: string | null; logo_key: string | null; banner_key: string | null; color: string | null }; docKey: string; default: Branding;
  draft: { data: Branding; version_no: number } | null; published: { data: Branding; version_no: number; published_at: string } | null; note: string };

export default function OfficialStoreEditor() {
  const { data, error, reload } = useApi<R>('/admin/official-store');
  const [f, setF] = useState<Branding | null>(null);
  const [preview, setPreview] = useState<Branding | null>(null);
  const act = useAction();
  useEffect(() => { if (!data) return;
    const b = structuredClone(data.draft?.data ?? data.published?.data ?? data.default), s = data.store;
    // what was changed in the shop itself (Meri dukaan) is the newest, so publishing here does not undo it
    setF(data.draft ? b : { ...b, name: s.name, nameUr: s.name_ur, description: s.description, descriptionUr: s.description_ur, logoKey: s.logo_key, bannerKey: s.banner_key, colors: s.color ? { ...b.colors, primary: s.color } : b.colors }); }, [data]);
  if (error) return <Msg error={error} />;
  if (!data || !f) return null;
  const doc = encodeURIComponent(data.docKey);
  const up = (k: 'logoKey' | 'bannerKey') => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    act.run(async () => { const u = await uploadFile(file, 'official_store'); setF({ ...f, [k]: u.key }); }, 'Uploaded — Save Draft to keep it');
  };
  const color = (k: keyof Branding['colors']) => (
    <div key={k}><label>{k}</label><input type="color" value={f.colors[k]} onChange={(e) => setF({ ...f, colors: { ...f.colors, [k]: e.target.value } })} style={{ width: 70, height: 36, padding: 2 }} /></div>
  );
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Official Store branding</h1>
      <div className="alert info">Permanent store ID <code>{data.store.id}</code> · {data.store.products} products · {data.store.orders} orders. {data.note}</div>
      <div className="muted">Published: v{data.published?.version_no ?? '—'} {data.published ? `(${new Date(data.published.published_at).toLocaleString()})` : ''} · Draft: {data.draft ? `v${data.draft.version_no}` : 'none'}</div>
      <div className="two">
        <div className="card">
          <label>Store name</label><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <label>نام (اردو)</label><input dir="rtl" value={f.nameUr ?? ''} onChange={(e) => setF({ ...f, nameUr: e.target.value || null })} />
          <label>Description</label><textarea value={f.description ?? ''} onChange={(e) => setF({ ...f, description: e.target.value || null })} />
          <label>تفصیل (اردو)</label><textarea dir="rtl" value={f.descriptionUr ?? ''} onChange={(e) => setF({ ...f, descriptionUr: e.target.value || null })} />
          <label>Logo</label><input type="file" accept="image/png,image/jpeg,image/webp" onChange={up('logoKey')} /> <span className="muted">{f.logoKey ?? 'default logo'}</span>
          <label>Banner</label><input type="file" accept="image/png,image/jpeg,image/webp" onChange={up('bannerKey')} /> <span className="muted">{f.bannerKey ?? 'none'}</span>
          <div className="row">{(['primary', 'secondary', 'accent', 'background'] as const).map(color)}</div>
          <label><input type="checkbox" checked={f.badge.visible} onChange={(e) => setF({ ...f, badge: { ...f.badge, visible: e.target.checked } })} /> Show “Official” badge</label>
          <div className="row"><div><label>Badge (English)</label><input value={f.badge.labelEn} onChange={(e) => setF({ ...f, badge: { ...f.badge, labelEn: e.target.value } })} /></div>
            <div><label>بیج (اردو)</label><input dir="rtl" value={f.badge.labelUr} onChange={(e) => setF({ ...f, badge: { ...f.badge, labelUr: e.target.value } })} /></div></div>
          <label><input type="checkbox" checked={f.homepage.visible} onChange={(e) => setF({ ...f, homepage: { ...f.homepage, visible: e.target.checked } })} /> Show on homepage</label>
          <label>Homepage position (0 = top)</label><input type="number" min={0} max={1000} value={f.homepage.position} onChange={(e) => setF({ ...f, homepage: { ...f.homepage, position: Number(e.target.value) } })} />
          <label><input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} /> Store active</label>
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn secondary" disabled={act.busy} onClick={() => act.run(() => api(`/admin/config/${doc}/draft`, { method: 'PUT', body: { data: f } }), 'Draft saved').then(reload)}>Save Draft</button>
            <button className="btn ghost" disabled={act.busy} onClick={() => act.run(async () => setPreview((await api<{ draft: Branding | null; published: Branding | null }>(`/admin/config/${doc}/preview`)).draft ?? f))}>Preview</button>
            <button className="btn" disabled={act.busy} onClick={() => { const reason = askReason('publish Official Store branding'); if (reason) act.run(() => api(`/admin/config/${doc}/publish`, { method: 'POST', body: { reason } }), 'Published — live on the website now').then(reload); }}>Publish</button>
            <button className="btn danger" disabled={act.busy} onClick={() => { if (confirm('Restore the default branding (“Zahi Bazaar Official”) into a new draft? Nothing goes live until you publish.')) act.run(() => api(`/admin/config/${doc}/restore-default`, { method: 'POST' }), 'Default restored as a draft. Publish to make it live.').then(reload); }}>Restore Default</button>
          </div>
          <Msg error={act.error} ok={act.ok} />
        </div>
        <div className="card" style={{ background: (preview ?? f).colors.background, borderTop: `6px solid ${(preview ?? f).colors.primary}` }}>
          <div className="muted">{preview ? 'Saved draft preview' : 'Live preview of your edits (not saved)'}</div>
          <h2 style={{ color: (preview ?? f).colors.secondary }}>{(preview ?? f).name} {(preview ?? f).badge.visible && <span className="badge" style={{ background: (preview ?? f).colors.accent }}>{(preview ?? f).badge.labelEn}</span>}</h2>
          <div dir="rtl">{(preview ?? f).nameUr}</div>
          <p>{(preview ?? f).description}</p>
          <p className="muted">{(preview ?? f).isActive ? 'Active' : 'Inactive (hidden from customers)'} · {(preview ?? f).homepage.visible ? `On homepage at position ${(preview ?? f).homepage.position}` : 'Not on homepage'}</p>
        </div>
      </div>
    </div>
  );
}
