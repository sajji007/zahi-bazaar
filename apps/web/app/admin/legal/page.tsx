'use client';
import { useState } from 'react';
import Link from '@/components/Link';
import { api } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';

type Page = { slug: string; title_en: string; title_ur: string | null; body_en: string; body_ur: string | null; is_draft_template: boolean; version: number };
export default function Policies() {
  const { data, error, reload } = useApi<{ pages: Page[] }>('/admin/legal');
  const [edit, setEdit] = useState<Page | null>(null);
  const act = useAction();
  const save = (approved: boolean) => edit && act.run(() => api(`/admin/legal/${edit.slug}`, { method: 'PUT', body: { bodyEn: edit.body_en, bodyUr: edit.body_ur ?? '', approved } }), approved ? 'Manzoor ho gaya' : 'Draft mehfooz').then((r) => { if (r) { setEdit(null); reload(); } });
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Policies</h1>
      <p className="muted">Yeh texts website aur app dono mein nazar aate hain. Parh kar, zaroorat ho to wakeel se check karwa kar, manzoor karein. Play Store ke liye Privacy ka manzoor hona zaroori hai.</p>
      <Msg error={error ?? act.error} ok={act.ok} />
      {!edit && data?.pages.map((p) => <div key={p.slug} className="card row between"><span><b>{p.title_en}</b> <span className={`badge ${p.is_draft_template ? 'orange' : 'green'}`}>{p.is_draft_template ? 'Draft' : 'Manzoor'}</span><br /><Link href={`/legal/${p.slug}`}>/legal/{p.slug}</Link></span>
        <button className="btn secondary" onClick={() => setEdit(p)}>Kholein</button></div>)}
      {edit && <div className="card stack"><h2>{edit.title_en}</h2>
        <label>English<textarea rows={16} value={edit.body_en} onChange={(e) => setEdit({ ...edit, body_en: e.target.value })} /></label>
        <label>اردو<textarea rows={16} dir="rtl" value={edit.body_ur ?? ''} onChange={(e) => setEdit({ ...edit, body_ur: e.target.value })} /></label>
        <div className="row"><button className="btn" disabled={act.busy} onClick={() => save(true)}>Manzoor karein</button><button className="btn ghost" disabled={act.busy} onClick={() => save(false)}>Draft rakhein</button><button className="btn ghost" onClick={() => setEdit(null)}>Wapas</button></div></div>}
    </div>
  );
}
