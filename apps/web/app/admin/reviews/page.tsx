'use client';
import { useState } from 'react';
import { api, mediaUrl } from '@/lib/api';
import { Msg, useApi } from '@/components/ui';
import { useSave } from '@/components/admin';
import { Controls } from '@/components/Controls';
import { None, Tabs, when } from '@/components/form';

type R = { id: string; product_rating: number; seller_rating: number | null; body: string | null; image_keys: string[]; status: string; seller_response: string | null; hidden_reason: string | null; created_at: string; title_en: string; slug: string; business_name: string; customer: string;
  reports: { reason: string; by: string; at: string }[] | null };
export default function Reviews() {
  const [tab, setTab] = useState('reported'), [q, setQ] = useState(''), [find, setFind] = useState(''), [hide, setHide] = useState({ id: '', why: '' }), save = useSave();
  const l = useApi<{ reviews: R[]; open: number }>(`/admin/reviews?show=${tab}&limit=50&q=${encodeURIComponent(find)}`, [tab, find]);
  const go = (id: string, body: object, ok: string) => save.run(() => api(`/admin/reviews/${id}`, { method: 'POST', body }), ok, () => { setHide({ id: '', why: '' }); l.reload(); });
  return <div className="stack"><h1 style={{ margin: 0 }}>Gahakon ki raaye</h1>{save.dialog}<p className="muted" style={{ margin: 0 }}>Raaye kabhi mitti nahi, sirf chhupti hai. Chhupane ya dikhane par saman aur dukaan ke star khud dobara gine jate hain.</p>
    <Tabs on={tab} pick={setTab} items={[['reported', 'Shikayat wali', l.data?.open], ['published', 'Sab nazar aane wali'], ['hidden', 'Chhupi hui']]} />
    <form className="row" onSubmit={(e) => { e.preventDefault(); setFind(q.trim()); }}><input type="search" style={{ maxWidth: 320 }} aria-label="Raaye talash karein" placeholder="Saman, dukaan, gahak ya lafz" value={q} onChange={(e) => setQ(e.target.value)} /><button className="btn secondary">Dhoondein</button></form><Msg error={l.error} />
    {l.data?.reviews.map((r) => <div key={r.id} className="card stack"><div className="row between"><span><b>{r.title_en}</b> · {r.business_name}<br /><small className="muted">{r.customer} · {when(r.created_at)}</small></span><span className="stars" aria-label={`${r.product_rating} / 5`}>{'★'.repeat(r.product_rating)}<span style={{ opacity: .25 }}>{'★'.repeat(5 - r.product_rating)}</span></span></div>
      {r.body && <div dir="auto">{r.body}</div>}
      {r.image_keys.length > 0 && <div className="row">{r.image_keys.map((k) => <a key={k} href={mediaUrl(k)} target="_blank" rel="noreferrer">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={mediaUrl(k)} alt="Gahak ki tasveer" width={64} height={64} style={{ objectFit: 'cover', borderRadius: 8 }} /></a>)}</div>}
      {r.seller_response && <div className="muted">Dukaan ka jawab: {r.seller_response}</div>}{r.hidden_reason && <div className="alert info">Chhupi hai: {r.hidden_reason}</div>}
      {r.reports?.map((x, i) => <div key={i} className="alert err">Shikayat ({x.by}): {x.reason}</div>)}
      {hide.id === r.id ? <form className="row" onSubmit={(e) => { e.preventDefault(); void go(r.id, { action: 'hide', reason: hide.why }, 'Raaye chhup gayi'); }}><input required minLength={3} maxLength={300} style={{ flex: 1, minWidth: 180 }} aria-label="Wajah (gahak parhega)" placeholder="Wajah (gahak parhega)" value={hide.why} onChange={(e) => setHide({ ...hide, why: e.target.value })} /><button className="btn danger" disabled={save.busy}>Chhupa dein</button><button type="button" className="btn ghost" onClick={() => setHide({ id: '', why: '' })}>Rehne dein</button></form>
        : <div className="row">{r.status === 'published' ? <button type="button" className="btn ghost sm red" onClick={() => setHide({ id: r.id, why: '' })}>Chhupayein</button> : <button type="button" className="btn sm" disabled={save.busy} onClick={() => go(r.id, { action: 'show' }, 'Raaye phir nazar aa rahi hai')}>Dobara dikhayein</button>}
          {!!r.reports?.length && r.status === 'published' && <button type="button" className="btn sm" disabled={save.busy} onClick={() => go(r.id, { action: 'keep' }, 'Raaye rehne di')}>Theek hai, rehne dein</button>}</div>}</div>)}
    {l.data && !l.data.reviews.length && <None>{tab === 'reported' ? 'Kisi raaye ki shikayat nahi.' : 'Koi raaye nahi.'}</None>}
    <Controls flags={['product_reviews', 'seller_reviews', 'block_own_reviews', 'review_reply_shown', 'alert_reviews']} /></div>;
}
